using Android.Views;
using Diary.Core;
using NativeDialog = Android.App.AlertDialog;

namespace QuoVadis;

public sealed partial class DiaryPage
{
    private sealed partial class AndroidSyncHost : IMicrosoftHost12
    {
        public Task ShowMicrosoftCodeAsync(string code,CancellationToken token) =>
            MainThread.InvokeOnMainThreadAsync(async () =>
            {
                var activity=Current;
                await activity.WaitForDiaryAsync().WaitAsync(token);
                if(!activity.InForeground11)throw new OperationCanceledException();
                var answer=new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                using var builder=new NativeDialog.Builder(activity);
                builder.SetTitle("Connect OneDrive");
                builder.SetMessage($"Use this one-time code to connect PlanMyWeek.\n\n{code}\n\n"+
                    "Keep the code private. Enter it only at microsoft.com/devicelogin in the browser that opens next. "+
                    "Check the app name and approve access only to its app folder.");
                builder.SetPositiveButton("Open Microsoft",(_,_)=>answer.TrySetResult());
                builder.SetNegativeButton("Cancel",(_,_)=>answer.TrySetCanceled());
                using var dialog=builder.Create()!;
                dialog.Window?.AddFlags(WindowManagerFlags.Secure);
                dialog.DismissEvent+=(_,_)=>answer.TrySetCanceled();
                try {dialog.Show();await answer.Task.WaitAsync(token);}
                finally {dialog.Dismiss();}
                if(!activity.InForeground11)throw new OperationCanceledException();
                await Microsoft.Maui.ApplicationModel.Browser.Default.OpenAsync(
                    new System.Uri("https://www.microsoft.com/devicelogin"),
                    Microsoft.Maui.ApplicationModel.BrowserLaunchMode.SystemPreferred);
            });
    }
}
