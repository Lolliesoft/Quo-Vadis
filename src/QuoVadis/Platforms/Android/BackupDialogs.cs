using Android.App;
using Android.Content;
using Android.Text;
using Android.Views;
using Android.Widget;
using Diary.Core;
using System.Security.Cryptography;
using System.Text.Json;
using Uri = Android.Net.Uri;
using NativeDialog = Android.App.AlertDialog;

namespace QuoVadis;

public partial class MainActivity
{
    private const int BackupFolder = 4030;
    private TaskCompletionSource<Uri?>? pendingBackupFolder;

    private void BackupPickerResult(int requestCode, Result result, Intent? data)
    {
        if (requestCode != BackupFolder) return;
        var tree = result == Result.Ok && data?.Data?.Scheme == "content" ? data.Data : null;
        pendingBackupFolder?.TrySetResult(tree);
    }

    internal async Task<Uri> PickBackupFolderAsync()
    {
        await WaitForDiaryAsync();
        if (pendingBackupFolder != null) throw new InvalidOperationException();
        pendingBackupFolder = new(TaskCreationOptions.RunContinuationsAsynchronously);
        try
        {
            using var intent = new Intent(Intent.ActionOpenDocumentTree);
            intent.AddFlags(BackupPlan.Grant | ActivityFlags.GrantPersistableUriPermission |
                ActivityFlags.GrantPrefixUriPermission);
            StartActivityForResult(intent, BackupFolder);
            var tree = await pendingBackupFolder.Task ?? throw new OperationCanceledException();
            await WaitForDiaryAsync();
            return tree;
        }
        finally { pendingBackupFolder = null; }
    }

    internal async Task<bool> CompareBackupAsync(BackupComparison p)
    {
        await WaitForDiaryAsync();
        var answer = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        using var builder = new NativeDialog.Builder(this);
        builder.SetTitle("Compare with this phone");
        var text = $"{p.Total} saved entries · {p.Matching} matching\n" +
            $"{p.Pages} pages · {p.Photos} photos · {p.RepeatExceptions} repeat exceptions\n" +
            (p.RemindersDiffer ? "Reminder settings differ.\n" : "Reminder settings match.\n") +
            $"{p.NewEntries} missing entries · {p.NewPages} missing pages\n" +
            $"{p.Conflicts} entry conflicts · {p.PageConflicts} page conflicts\n" +
            $"{p.LocalOnly} entries only on this phone\n" +
            (p.SettingsDiffer ? "Settings or notebook data also differ.\n" : "") +
            "\nMerge adds missing items and keeps this phone’s versions, settings and archives. A recovery copy is saved first.";
        if (p.Additions.Length > 0) text += "\n\nTo add\n" + string.Join("\n", p.Additions) +
            (p.NewEntries + p.NewPages > p.Additions.Length ? "\n… and more" : "");
        if (p.Differences.Length > 0) text += "\n\nKept on this phone\n" + string.Join("\n\n", p.Differences) +
            (p.Conflicts + p.PageConflicts > p.Differences.Length ? "\n… and more" : "");
        builder.SetMessage(text);
        builder.SetNegativeButton("Cancel", (_, _) => answer.TrySetCanceled());
        builder.SetNeutralButton("Replace all…", (_, _) => answer.TrySetResult(false));
        if (p.NewEntries + p.NewPages > 0)
            builder.SetPositiveButton("Choose items…", (_, _) => answer.TrySetResult(true));
        using var dialog = builder.Create()!;
        dialog.Window?.AddFlags(WindowManagerFlags.Secure);
        dialog.DismissEvent += (_, _) => answer.TrySetCanceled();
        void Hide()
        {
            answer.TrySetCanceled();
            dialog.Dismiss();
        }
        DiaryHidden += Hide;
        try { dialog.Show(); return await answer.Task; }
        finally { DiaryHidden -= Hide; dialog.Dismiss(); }
    }

    internal async Task<int[]> SelectBackupItemsAsync(string[] choices)
    {
        await WaitForDiaryAsync();
        var result = new TaskCompletionSource<int[]>(TaskCreationOptions.RunContinuationsAsynchronously);
        using var builder = new NativeDialog.Builder(this);
        builder.SetTitle("Merge missing items");
        builder.SetMultiChoiceItems(choices, new bool[choices.Length], (_, _) => { });
        builder.SetNegativeButton("Cancel", (_, _) => result.TrySetCanceled());
        builder.SetNeutralButton("All missing", (_, _) => result.TrySetResult(Enumerable.Range(0, choices.Length).ToArray()));
        NativeDialog? active = null;
        builder.SetPositiveButton("Selected", (_, _) =>
        {
            var selected = Enumerable.Range(0, choices.Length).Where(i => active!.ListView!.IsItemChecked(i)).ToArray();
            if (selected.Length == 0) result.TrySetCanceled();
            else result.TrySetResult(selected);
        });
        using var dialog = builder.Create()!;
        dialog.Window?.AddFlags(WindowManagerFlags.Secure);
        dialog.DismissEvent += (_, _) => result.TrySetCanceled();
        void Hide() { result.TrySetCanceled(); dialog.Dismiss(); }
        DiaryHidden += Hide;
        try
        {
            active = dialog;
            dialog.Show();
            return await result.Task;
        }
        finally { DiaryHidden -= Hide; dialog.Dismiss(); }
    }

    // Passwords never enter the WebView, its message bridge or the diary.
    // A backgrounded, locked diary must also hide an open native dialog.
    internal async Task<string> BackupPromptAsync(bool setup = false, string? confirmation = null)
    {
        await WaitForDiaryAsync();
        var result = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        using var builder = new NativeDialog.Builder(this);
        using var fields = new LinearLayout(this) { Orientation = Android.Widget.Orientation.Vertical };
        int margin = (int)(20 * Resources!.DisplayMetrics!.Density);
        fields.SetPadding(margin, margin / 2, margin, 0);

        EditText Field(string hint)
        {
            var input = new EditText(this)
            {
                Hint = hint,
                InputType = InputTypes.ClassText | InputTypes.TextVariationPassword,
                SaveEnabled = false
            };
            input.SetSingleLine();
            fields.AddView(input);
            return input;
        }

        using var first = confirmation == null ? Field("Backup password") : null;
        using var again = setup ? Field("Repeat password") : null;
        if (confirmation == null) builder.SetView(fields);
        builder.SetTitle(confirmation != null ? "Restore this diary?" : setup ? "Set backup password" : "Open encrypted backup");
        builder.SetMessage(confirmation ?? (setup
            ? "Use at least 12 characters. Keep this password safe for recovery on another phone. Earlier copies still need their original password."
            : "Enter the password used when this backup was created."));
        builder.SetNegativeButton("Cancel", (_, _) => result.TrySetCanceled());
        builder.SetPositiveButton(confirmation != null ? "Restore" : setup ? "Save" : "Open", (_, _) =>
        {
            if (setup && (string.IsNullOrWhiteSpace(first!.Text) || first.Text.Length is < 12 or > 256 ||
                first.Text != again!.Text))
                result.TrySetException(new ArgumentException());
            else result.TrySetResult(first?.Text ?? "");
        });
        using var dialog = builder.Create()!;
        dialog.Window?.AddFlags(WindowManagerFlags.Secure);
        dialog.DismissEvent += (_, _) => result.TrySetCanceled();
        void Hide()
        {
            result.TrySetCanceled();
            dialog.Dismiss();
        }
        DiaryHidden += Hide;
        try
        {
            dialog.Show();
            return await result.Task;
        }
        finally
        {
            DiaryHidden -= Hide;
            if (first != null) first.Text = "";
            if (again != null) again.Text = "";
            dialog.Dismiss();
        }
    }
}

public sealed partial class DiaryPage
{
    private Task<string> AutoBackupAsync(JsonElement command) => Task.Run(async () =>
    {
        byte[]? key = null;
        string? action = command.GetProperty("action").GetString();
        try
        {
            if (action is not ("status" or "save" or "now" or "folder" or "password" or "open" or "restore"
                or "verify" or "verifyOpen" or "alerts"))
                return Failed("Choose a backup action.");
            bool restore = action is "open" or "restore";
            key = await BackupPlan.ReadKeyAsync();
            Verification? verification = null;
            if (restore || action is "verify" or "verifyOpen")
                verification = await InspectProtectedAsync(command, action is "open" or "verifyOpen", key, restore);

            // Do not hold a scheduler gate over a picker or password dialog.
            var preview = BackupPlan.Load();
            if (action == "save") preview.Change(command);
            bool configure = action == "now" || action == "save" && preview.Enabled;
            bool setup = action == "password" || configure && key == null;
            using var folder = action == "folder" || configure && preview.Tree.Length == 0
                ? await MainThread.InvokeOnMainThreadAsync(() => Current.PickBackupFolderAsync()) : null;
            if (setup)
            {
                var password = await MainThread.InvokeOnMainThreadAsync(() => Current.BackupPromptAsync(setup: true));
                if (key != null) CryptographicOperations.ZeroMemory(key);
                key = ProtectedBackup.CreateKey(password);
            }

            await BackupScheduler.Gate.WaitAsync();
            try
            {
                var plan = BackupPlan.Load();
                if (action == "save") plan.Change(command);
                if (action == "alerts") plan.SetAlerts(command);
                if (folder != null) plan.SelectFolder(folder);
                if (setup)
                {
                    await BackupPlan.SetKeyAsync(key!);
                    plan.Warning = "";
                }
                if (verification?.Id is { } id)
                {
                    // A password prompt may have overlapped retention. Never
                    // re-add a document that no longer belongs to this plan.
                    int index = plan.History.FindIndex(copy => copy.Id == id);
                    if (index >= 0)
                    {
                        plan.History[index] = plan.History[index] with { Verified = verification.When };
                        plan.Save();
                    }
                }
                if (action is "save" or "alerts" || folder != null || setup)
                    BackupScheduler.Arm(plan);
                if (action == "now")
                {
                    try { plan.Write(store, key!, manual: true); }
                    catch (Exception)
                    {
                        plan.Health.Record(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), false);
                        plan.Warning = "Backup failed. Check the folder and available space, then try again.";
                        throw;
                    }
                    finally { BackupScheduler.Arm(plan); }
                }
                return plan.Response(key != null, restore, verification);
            }
            finally { BackupScheduler.Gate.Release(); }
        }
        catch (OperationCanceledException) { return Failed("Cancelled. Your diary is unchanged."); }
        catch (ArgumentException) when (action is "password" or "save" or "now")
        {
            return Failed("Enter the same password twice. Use 12 to 256 characters.");
        }
        catch (CryptographicException)
        {
            return Failed("Check the backup password and file. Your diary is unchanged.");
        }
        catch (Exception ex)
        {
            Android.Util.Log.Warn("QuoVadis", "Encrypted backup failed: " + ex.GetType().Name);
            if (action is "verify" or "verifyOpen")
                return Failed("Couldn’t verify this copy. Check the file, folder access and password. Your diary is unchanged.");
            return Failed(action is "open" or "restore"
                ? "Couldn’t open this backup. Choose a complete .qvb file and check your password."
                : "Couldn’t save the backup. Check storage, then select a writable folder and try again.");
        }
        finally { if (key != null) CryptographicOperations.ZeroMemory(key); }
    });

    private static async Task<byte[]> PickProtectedAsync()
    {
        using var file = await MainThread.InvokeOnMainThreadAsync(() => Current.PickDocumentAsync(false, false))
            ?? throw new OperationCanceledException();
        await MainThread.InvokeOnMainThreadAsync(() => Current.WaitForDiaryAsync());
        return BackupPlan.Read(file);
    }

    private async Task<Verification?> InspectProtectedAsync(JsonElement command, bool pick, byte[]? key, bool restore)
    {
        byte[] encrypted;
        string? id = pick ? null : command.GetProperty("id").GetString();
        if (pick) encrypted = await PickProtectedAsync();
        else
        {
            await BackupScheduler.Gate.WaitAsync();
            try { encrypted = BackupPlan.Load().ReadCopy(id); }
            finally { BackupScheduler.Gate.Release(); }
        }

        byte[] data;
        if (key != null && ProtectedBackup.UsesKey(encrypted, key))
            data = ProtectedBackup.Open(encrypted, key);
        else
        {
            string password = await MainThread.InvokeOnMainThreadAsync(() => Current.BackupPromptAsync());
            data = ProtectedBackup.Open(encrypted, password);
        }
        try
        {
            if (!restore)
                return new Verification(id, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), store.InspectBackup(data));
            await ReviewBackupAsync(data);
            return null;
        }
        finally { CryptographicOperations.ZeroMemory(data); }
    }

    private async Task ReviewBackupAsync(byte[] data)
    {
        if (await Task.Run(() => DiaryStore.ContainsPrivateData(data)) &&
            !await MainThread.InvokeOnMainThreadAsync(() => Current.AuthorizePrivateAsync(true)))
            throw new OperationCanceledException();
        var plan = await Task.Run(() => store.CompareBackup(data));
        var merge = await MainThread.InvokeOnMainThreadAsync(() => Current.CompareBackupAsync(plan));
        if (merge)
        {
            var selected = await MainThread.InvokeOnMainThreadAsync(() => Current.SelectBackupItemsAsync(plan.Choices));
            if (selected.Length == 0) throw new OperationCanceledException();
            if (selected.Length < plan.Choices.Length) plan = plan with { Selected = selected };
        }
        if (!merge)
            await MainThread.InvokeOnMainThreadAsync(() => Current.BackupPromptAsync(confirmation:
                $"Replace all entries and settings with this backup of {plan.Total} entries? " +
                "Newer entries on this phone will be replaced. A recovery copy will be saved first."));
        await MainThread.InvokeOnMainThreadAsync(() => Current.WaitForDiaryAsync());
        await Task.Run(() => AndroidReminders.Current.Restore(data, merge ? plan : null));
    }
}
