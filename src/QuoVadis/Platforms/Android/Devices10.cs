using Android.Content;
using Android.Provider;
using Diary.Core;
using System.Text.Json;
using Uri = Android.Net.Uri;
using NativeBitmap = Android.Graphics.BitmapFactory;

namespace QuoVadis;

public sealed partial class DiaryPage
{
    // DiaryPage serializes WebView commands. A background job has its own
    // host, so it can never observe this page's pending account selection.
    private readonly AndroidSyncHost syncHost=new();
    private SyncEngine10? syncEngine;
    private async Task<string> DevicesAsync(JsonElement request)
    {
        string? action=request.GetProperty("action").GetString();
        bool auto=request.TryGetProperty("background",out var background) && background.ValueKind==JsonValueKind.True;
        if (auto && action!="sync")return Failed("Use Sync Centre for this action.");
        if (action=="scan") return await ScanCode10Async();
        if (action is "kit" or "sync" or "export" or "disconnect" or "driveConnect" or "driveJoin"
            or "rotate12" or "versions12" or "preview12" or "restore12" or "pending12" or "compare14" or "rename12"
            or "driveTest" or "drivePreview" or "driveSwitch" or "previewUndo15" or "undo15"
            or "driveStart" or "driveRevert" or "driveCleanup" or "driveStorage" or "relay")
        {
            bool privateData=await Task.Run(store.HasPrivateData);
            if (!await MainThread.InvokeOnMainThreadAsync(async () =>
            {
                if (auto && (!Current.InForeground11 || Current.DiaryCovered11 || Current.JournalLocked || privateData && !Current.PrivateOpen)) return false;
                if (privateData && !Current.PrivateOpen && !await Current.AuthorizePrivateAsync(true)) return false;
                return await Current.OpenJournalAsync();
            })) return auto ? """{"ok":true,"locked":true}""" : Failed("Unlock your private entries and journal to continue.");
        }
        syncEngine??=new SyncEngine10(store,FileSystem.AppDataDirectory,syncHost);
        bool verified=false;
        try
        {
            string response=await Task.Run(()=>syncEngine.HandleAsync(request));
            using var result=JsonDocument.Parse(response);
            verified=result.RootElement.TryGetProperty("ok",out var ok) && ok.ValueKind==JsonValueKind.True &&
                result.RootElement.TryGetProperty("connected",out var linked) && linked.ValueKind==JsonValueKind.True;
            SyncJobs11.Configure(result.RootElement);
            if (verified && result.RootElement.TryGetProperty("completed",out var done) && done.ValueKind==JsonValueKind.True &&
                result.RootElement.TryGetProperty("link",out var link) && link.GetProperty("direct").GetBoolean())
            {
                int confirmed=link.GetProperty("seen").GetArrayLength();
                global::Android.Util.Log.Info("DiaryUpgrade",$"Cloud sync verified. Confirmed devices={confirmed}");
            }
            if (result.RootElement.TryGetProperty("reload",out var reload) && reload.ValueKind==JsonValueKind.True)
                await Task.Run(()=>AndroidReminders.Current.Refresh());
            return response;
        }
        finally
        {
            if(action is "driveStart" or "driveJoin" or "driveConnect" or "driveRevert" or "driveSwitch")
                await syncHost.FinishGoogleConsent(verified);
        }
    }

    private static async Task<string> ScanCode10Async()
    {
        string file=ClipPath(".jpg");
        try
        {
            using var output=ClipUri(file);
            if (await MainThread.InvokeOnMainThreadAsync(()=>Current.Capture8Async(output))==null)
                return ClipCancelled;
            return await Task.Run(() =>
            {
                using var options=new NativeBitmap.Options { InJustDecodeBounds=true };
                using var bounds=NativeBitmap.DecodeFile(file,options);
                options.InSampleSize=1;
                while(Math.Max(options.OutWidth, options.OutHeight)/options.InSampleSize>2048)
                    options.InSampleSize*=2;
                options.InJustDecodeBounds=false;
                using var image=NativeBitmap.DecodeFile(file,options) ?? throw new InvalidDataException();
                int w=image.Width,h=image.Height;
                int[] argb=new int[w*h];
                image.GetPixels(argb,0,w,0,0,w,h);
                byte[] pixels=new byte[argb.Length*4];
                Buffer.BlockCopy(argb,0,pixels,0,pixels.Length);
                var reader=new ZXing.BarcodeReaderGeneric {AutoRotate=true};
                reader.Options.PossibleFormats=[ZXing.BarcodeFormat.QR_CODE];
                reader.Options.TryHarder=true;
                var code=reader.Decode(pixels,w,h,ZXing.RGBLuminanceSource.BitmapFormat.BGRA32)?.Text;
                if (code==null || !code.StartsWith("PMW10-",StringComparison.Ordinal) || code.Length>120 ||
                    !code[6..].All(c=>c=='-' || char.IsAsciiHexDigit(c))) throw new InvalidDataException();
                return "{\"ok\":true,\"code\":\""+code+"\"}";
            });
        }
        catch { return Failed("Couldn’t read a PlanMyWeek QR code. Centre the code in the photo or enter it by hand."); }
        finally { if(File.Exists(file)) File.Delete(file); }
    }

    private sealed partial class AndroidSyncHost : ISyncHost10, IExchange10
    {
        private static string Staging => Directory.CreateDirectory(Path.Combine(FileSystem.AppDataDirectory,"exchange10")).FullName;
        public string DeviceName => DeviceInfo.Model;
        public bool IsOnline => Connectivity.Current.NetworkAccess==NetworkAccess.Internet;
        public bool IsWifi => Connectivity.Current.ConnectionProfiles.Any(p=>p is ConnectionProfile.WiFi or ConnectionProfile.Ethernet);
        public Task<string?> ReadSecretAsync(string name) => SecureStorage.Default.GetAsync(name);
        public async Task WriteSecretAsync(string name,string? value)
        {
            if(value==null) SecureStorage.Default.Remove(name);
            else await SecureStorage.Default.SetAsync(name,value);
        }

        public async Task<string?> ChooseFolderAsync(string provider)
        {
            using var tree=await MainThread.InvokeOnMainThreadAsync(()=>Current.PickBackupFolderAsync());
            Resolver.TakePersistableUriPermission(tree, BackupPlan.Grant);
            return tree.ToString();
        }

        private static Dictionary<string,string> Documents(string folder)
        {
            using var tree=Uri.Parse(folder) ?? throw new IOException();
            using var children=DocumentsContract.BuildChildDocumentsUriUsingTree(tree,DocumentsContract.GetTreeDocumentId(tree))
                ?? throw new IOException();
            using var rows=Resolver.Query(children,["document_id","_display_name"],null,null,null) ?? throw new IOException();
            var documents=new Dictionary<string,string>(StringComparer.Ordinal);
            while(rows.MoveToNext())
            {
                string? name=rows.GetString(1);
                if (name==null || !name.StartsWith("PMW10-",StringComparison.Ordinal) || !name.EndsWith(".pmw",StringComparison.Ordinal)) continue;
                using var file=DocumentsContract.BuildDocumentUriUsingTree(tree,rows.GetString(0)) ?? throw new IOException();
                if(!documents.TryAdd(name,file.ToString()!)) throw new IOException();
            }
            return documents;
        }

        public Task<string[]> ListFilesAsync(string folder,CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            return Task.FromResult(folder=="exchange" ?
                Directory.GetFiles(Staging,"*.pmw").Select(p=>Path.GetFileName(p)!).ToArray() :
                Documents(folder).Keys.ToArray());
        }

        public Task<byte[]?> ReadFileAsync(string folder,string name,CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            if(folder=="exchange")
            {
                string path=Path.Combine(Staging,name);
                return Task.FromResult(File.Exists(path)?File.ReadAllBytes(path):null);
            }
            var location=Documents(folder).GetValueOrDefault(name);
            if(location==null) return Task.FromResult<byte[]?>(null);
            using var uri=Uri.Parse(location) ?? throw new IOException();
            return Task.FromResult<byte[]?>(ReadFile(uri,ProtectedBackup.MaxBytes));
        }

        private static void Write(Uri uri,byte[] data)
        {
            using var stream=Resolver.OpenOutputStream(uri,"w") ?? throw new IOException();
            stream.Write(data);
            stream.Flush();
        }
        public async Task WriteFileAsync(string folder,string name,byte[] data,CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            if(folder=="exchange")
            {
                string path=Path.Combine(Staging,name);
                await File.WriteAllBytesAsync(path+".part",data,token);
                File.Move(path+".part",path);
                return;
            }
            using var tree=Uri.Parse(folder) ?? throw new IOException();
            using var parent=DocumentsContract.BuildDocumentUriUsingTree(tree,DocumentsContract.GetTreeDocumentId(tree))
                ?? throw new IOException();
            if(Documents(folder).ContainsKey(name)) throw new IOException();
            using var file=DocumentsContract.CreateDocument(Resolver,parent,"application/octet-stream",name)
                ?? throw new IOException();
            Write(file,data);
        }
        public async Task<byte[]?> OpenAsync(CancellationToken token)
        {
            using var file=await MainThread.InvokeOnMainThreadAsync(()=>Current.PickDocumentAsync(false,false));
            return file==null?null:ReadFile(file,ProtectedBackup.MaxBytes);
        }
        public async Task SaveAsync(string name,byte[] data,CancellationToken token)
        {
            using var file=await MainThread.InvokeOnMainThreadAsync(()=>
                Current.PickDocumentAsync(true,false,name,"application/octet-stream")) ?? throw new OperationCanceledException();
            Write(file,data);
        }
    }
}
