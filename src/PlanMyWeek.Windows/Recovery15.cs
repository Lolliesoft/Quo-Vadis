using Diary.Core;
using System.Security.Cryptography;
using System.Text.Json;

namespace PlanMyWeek.Windows;

internal sealed partial class PlannerWindow
{
    async Task<string> RecoveryRequest15(JsonElement request)
    {
        var action=ActionOf(request);
        if (action is "compare" or "restore" or "point" && NeedsUnlock && (locked || !await Verify()))
            return Fail("Unlock with Windows Hello to continue.");
        byte[]? data=null;
        try
        {
            if(action is "compare" or "restore" && request.TryGetProperty("source",out var field) && field.GetString()=="file")
            {
                if(test)throw new OperationCanceledException();
                using var picker=new OpenFileDialog {Filter="PlanMyWeek backup|*.json;*.qvb"};
                if(picker.ShowDialog(this)!=DialogResult.OK)return """{"ok":true,"cancelled":true}""";
                data=await ReadLimited(picker.FileName,ProtectedBackup.MaxBytes);
                if(data.AsSpan().StartsWith("QVB1"u8))
                {
                    var encrypted=data;
                    using var dialog=new Form {Text="Open encrypted backup",FormBorderStyle=FormBorderStyle.FixedDialog,
                        StartPosition=FormStartPosition.CenterParent,MinimizeBox=false,MaximizeBox=false,
                        ClientSize=new Size(360,135),ShowInTaskbar=false};
                    var input=new TextBox {UseSystemPasswordChar=true,MaxLength=256,Left=16,Top=42,Width=328,
                        AccessibleName="Backup password"};
                    var open=new Button {Text="Open",DialogResult=DialogResult.OK,Left=252,Top=85,Width=92,Height=32};
                    var cancel=new Button {Text="Cancel",DialogResult=DialogResult.Cancel,Left=150,Top=85,Width=92,Height=32};
                    dialog.Controls.AddRange([new Label {Text="Enter the password used to save this backup.",AutoSize=true,
                        Left=16,Top=15},input,cancel,open]);
                    dialog.AcceptButton=open;
                    dialog.CancelButton=cancel;
                    if(dialog.ShowDialog(this)!=DialogResult.OK)return """{"ok":true,"cancelled":true}""";
                    var password=input.Text;
                    input.Clear();
                    data=await Task.Run(()=>ProtectedBackup.Open(encrypted,password));
                }
            }
            if(locked || IsDisposed)return Fail("Unlock your diary first.");
            var result=await Task.Run(()=>store.Recovery15(request,data));
            if(WasSuccessful(result) && action is "discard" or "recover" or "restore")LocalCommit();
            return result;
        }
        catch(CryptographicException){return Fail("Check the password and the backup file.");}
        finally {if(data!=null)CryptographicOperations.ZeroMemory(data);}
    }
}
