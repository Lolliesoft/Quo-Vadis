using System.Diagnostics;
using Diary.Core;

namespace PlanMyWeek.Windows;

internal sealed partial class WindowsSyncHost : IMicrosoftHost12
{
    public async Task ShowMicrosoftCodeAsync(string code,CancellationToken token)
    {
        bool proceed=await owner.InvokeAsync(()=>MessageBox.Show(owner,
            $"Use this one-time code to connect PlanMyWeek to OneDrive.\n\n{code}\n\n"+
            "Keep the code private. Enter it only at microsoft.com/devicelogin in the browser that opens next. "+
            "Check the app name and approve access only to its app folder.",
            "Connect OneDrive",MessageBoxButtons.OKCancel,MessageBoxIcon.Information)==DialogResult.OK,token);
        token.ThrowIfCancellationRequested();
        if(!proceed)throw new OperationCanceledException();
        Process.Start(new ProcessStartInfo("https://www.microsoft.com/devicelogin"){UseShellExecute=true});
    }
}
