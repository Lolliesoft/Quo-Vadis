using Diary.Core;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace QuoVadis;

public sealed partial class DiaryPage
{
    private async Task<string> RecoveryRequest15(JsonElement request)
    {
        string? action=request.GetProperty("action").GetString();
        string source=request.TryGetProperty("source",out var field)?field.GetString()??"":"";
        bool file=action is "compare" or "restore";
        byte[]? data=null,key=null;
        try
        {
            if(file && (source=="file" || source.StartsWith("auto-",StringComparison.Ordinal)))
            {
                if(source=="file")
                {
                    using var uri=await MainThread.InvokeOnMainThreadAsync(()=>Current.PickDocumentAsync(false,false));
                    if(uri==null)return """{"ok":true,"cancelled":true}""";
                    data=await Task.Run(()=>ReadFile(uri,ProtectedBackup.MaxBytes));
                }
                else
                {
                    await BackupScheduler.Gate.WaitAsync();
                    try {data=await Task.Run(()=>BackupPlan.Load().ReadCopy(source[5..]));}
                    finally {BackupScheduler.Gate.Release();}
                }
                if(data.AsSpan().StartsWith("QVB1"u8))
                {
                    var encrypted=data;
                    key=await BackupPlan.ReadKeyAsync();
                    if(key!=null && ProtectedBackup.UsesKey(encrypted,key))
                        data=await Task.Run(()=>ProtectedBackup.Open(encrypted,key));
                    else
                    {
                        var password=await MainThread.InvokeOnMainThreadAsync(()=>Current.BackupPromptAsync());
                        data=await Task.Run(()=>ProtectedBackup.Open(encrypted,password));
                    }
                }
            }
            if(file || action=="point")
            {
                bool protect=await Task.Run(store.HasPrivateData);
                if(!await MainThread.InvokeOnMainThreadAsync(async ()=>
                {
                    await Current.WaitForDiaryAsync();
                    if (protect && !Current.PrivateOpen && !await Current.AuthorizePrivateAsync(true))return false;
                    return await Current.OpenJournalAsync();
                }))return Failed("Unlock the diary to continue.");
            }
            var reply=await Task.Run(()=>store.Recovery15(request,data));
            var result=JsonNode.Parse(reply)!.AsObject();
            if(result["changed"]?.GetValue<bool>()==true)
            {
                SyncJobs11.Saved();
                await Task.Run(()=>AndroidReminders.Current.Refresh());
            }
            if(result["ok"]?.GetValue<bool>()==true && action is "overview" or "point")
            {
                var plan=BackupPlan.Load();
                var files=new JsonArray();
                foreach(var item in plan.History)files.Add(new JsonObject {
                    ["id"]="auto-"+item.Id,["when"]=item.When,["count"]=item.Count,["verified"]=item.Verified
                });
                result["automatic"]=files;
                result["scheduled"]=plan.Enabled;
                result["warning"]=plan.Warning.Length>0 || plan.Health.Alert(plan.Enabled,plan.Weekly,
                    plan.LastSaved,DateTimeOffset.UtcNow.ToUnixTimeMilliseconds())=="overdue";
                return result.ToJsonString();
            }
            return reply;
        }
        catch(OperationCanceledException){return """{"ok":true,"cancelled":true}""";}
        catch(CryptographicException){return Failed("Check the password and the backup file.");}
        catch(Exception){return Failed("Couldn’t access this recovery point. Check the folder or file and try again.");}
        finally
        {
            if(key!=null)CryptographicOperations.ZeroMemory(key);
            if(data!=null)CryptographicOperations.ZeroMemory(data);
        }
    }
}
