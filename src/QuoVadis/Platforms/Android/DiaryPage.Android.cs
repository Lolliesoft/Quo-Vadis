using Android.Content;
using System.Text.Json;
using System.Text.Json.Serialization;
using Diary.Core;

namespace QuoVadis;

internal sealed record ReminderStatus(bool Ok, bool Priorities, bool Monday, int MorningMinutes,
    int LeadMinutes, bool Allowed, bool Exact, bool PriorityBlocked, bool MondayBlocked);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(ReminderStatus))]
internal partial class ReminderJson : JsonSerializerContext;

public sealed partial class DiaryPage
{
    internal bool IsDiaryReady { get; private set; }
    private const string WelcomePending = "firstInstallTourPending";

    // Check before the first SQLite connection creates the file. An upgrade
    // may have an empty diary and no tour preference. Keep this install flag
    // out of exported diary data so restoring a backup cannot reset it.
    internal static void PrepareWelcome(string path)
    {
        if (!Preferences.Default.ContainsKey(WelcomePending))
            Preferences.Default.Set(WelcomePending, !File.Exists(path));
    }

    private async Task<(string Response, bool Loaded)> AndroidRequestAsync(string json)
    {
        using var document = JsonDocument.Parse(json);
        var command = document.RootElement;
        string? op = command.GetProperty("op").GetString();
        // Never queue a call or draft behind a lock or across a switch of tasks.
        if (op == "contact13")
            return (await MainThread.InvokeOnMainThreadAsync(() => OpenContact(command)), false);
        if (op=="sync10" && command.TryGetProperty("background",out var background) &&
            background.ValueKind==JsonValueKind.True &&
            !await MainThread.InvokeOnMainThreadAsync(()=>Current.InForeground11 && !Current.DiaryCovered11))
            return ("""{"ok":true,"locked":true}""",false);
        await MainThread.InvokeOnMainThreadAsync(() => Current.WaitForDiaryAsync());
        const string ok = """{"ok":true}""";
        var service = AndroidReminders.Current;
        if ((op is "backup" or "cloudCopy" or "calendarExport" or "restore" ||
            op == "autoBackup" && command.GetProperty("action").GetString() is "open" or "restore" or "password")
            && await Task.Run(store.HasPrivateData)
            && !await MainThread.InvokeOnMainThreadAsync(() => Current.AuthorizePrivateAsync(true)))
            return (Failed("Private entries are locked. No file was changed."),false);
        // Never reveal journal titles or include protected writing in a manual
        // export until the owner authorises the session. Scheduled encrypted
        // backups continue privately in their existing background worker.
        if ((op is "backup" or "restore" or "cloudCopy" or "journalAccess" ||
             op == "autoBackup" && command.GetProperty("action").GetString() is "open" or "restore" or "password") &&
            !await MainThread.InvokeOnMainThreadAsync(() => Current.OpenJournalAsync()))
            return (Failed("Journal is locked. No changes were made."),false);
        switch (op)
        {
            case "recovery15": return (await RecoveryRequest15(command),false);
            case "weather16": return (await WeatherRequest16(command),false);
            case "writing16": return (await WritingRequest16(command),false);
            case "weather13": return (await Forecast13.FetchAsync(command),false);
            case "notify11":
                return (await Task.Run(()=>service.DeviceNotifications11(command)),false);
            case "sync10":
                return (await DevicesAsync(command),false);
            case "android8":
                return (await AndroidTools8Async(command),false);
            case "private8":
                bool open = command.GetProperty("open").GetBoolean();
                return (await MainThread.InvokeOnMainThreadAsync(() => Current.AuthorizePrivateAsync(open))
                    ? ok : Failed("Still locked. Use Android 11 or later with a fingerprint or screen lock."),false);
            case "journalAccess":
                return (ok,false);
            case "privacySettings":
                return (await MainThread.InvokeOnMainThreadAsync(() => Current.JournalOptionsAsync(command)),false);
            case "storageInfo":
                return (await StorageInfoAsync(),false);
            case "photo":
                return (await DocumentsAsync(op,command),false);
            case "haptic":
                // A view-level response honours Android's touch feedback setting
                // and is independent of vibration for scheduled notifications.
                string? kind = command.GetProperty("kind").GetString();
                if (kind is "page" or "done")
                    await MainThread.InvokeOnMainThreadAsync(() =>
                    {
                        if (Window?.Handler?.PlatformView is not MainActivity owner ||
                            owner != Platform.CurrentActivity || !owner.HasWindowFocus) return;
                        var feedback = kind == "page" ? Android.Views.FeedbackConstants.ClockTick :
                            OperatingSystem.IsAndroidVersionAtLeast(30) ? Android.Views.FeedbackConstants.Confirm :
                            Android.Views.FeedbackConstants.VirtualKey;
                        owner.Window?.DecorView.PerformHapticFeedback(feedback);
                    });
                return (ok, false);
            case "refreshRecents":
                var view = command.GetProperty("view").GetString();
                await MainThread.InvokeOnMainThreadAsync(() =>
                {
                    if (view != null && Window?.Handler?.PlatformView is MainActivity owner && owner == Platform.CurrentActivity)
                        DiaryTasks.Refresh(owner, view);
                });
                return (ok, false);
            case "androidTool":
                return (await MainThread.InvokeOnMainThreadAsync(() => Current.AndroidToolAsync(command)), false);
            case "lockSettings":
            case "setLock":
            case "lockNow":
                return (await MainThread.InvokeOnMainThreadAsync(() => Current.LockRequestAsync(command)), false);
            case "autoBackup":
                return (await AutoBackupAsync(command), false);
            case "calendarExport":
            case "cloudCopy":
            case "backup":
            case "restore":
            case "print":
            case "calendar":
                return (await DocumentsAsync(op, command), false);
            case "pinWidget":
                var style = command.TryGetProperty("style", out var field) ? field.GetString() : null;
                return (await MainThread.InvokeOnMainThreadAsync(() => DiaryWidget.Pin(style)) ? ok :
                    """{"ok":false,"error":"Long-press your home screen, choose Widgets, then add PlanMyWeek."}""", false);
            case "reminders":
            case "setReminders":
                try
                {
                    var settings = op == "reminders" ? null : new ReminderSettings(
                        command.GetProperty("priorities").GetBoolean(),
                        command.GetProperty("monday").GetBoolean(),
                        command.GetProperty("morningMinutes").GetInt32(),
                        command.GetProperty("leadMinutes").GetInt32());
                    var status = await Task.Run(() => service.Status(settings));
                    return (JsonSerializer.Serialize(status, ReminderJson.Default.ReminderStatus), false);
                }
                catch (Exception)
                {
                    return ("""{"ok":false,"error":"Couldn’t access reminder settings. Check the time and try again."}""", false);
                }
            case "notifications":
            case "alarms":
                await MainThread.InvokeOnMainThreadAsync(() => AndroidReminders.OpenSettings(op == "alarms"));
                return (ok, false);
            case "testReminder":
                if (!AndroidReminders.DeviceAlerts11)
                    return (Failed("Turn on reminders for this device in Sync Centre first."),false);
                return (service.Test() ? ok :
                    """{"ok":false,"error":"Allow diary notifications in Android settings first."}""", false);
            default:
                bool protect = await MainThread.InvokeOnMainThreadAsync(() => !Current.PrivateOpen);
                string response = await Task.Run(() => service.DiaryRequest(json, protect, opening: op == "load"));
                if (op != "load")
                {
                    if (op is not ("recentlyDeleted" or "previewTasks" or "history12") &&
                        response.StartsWith("{\"ok\":true",StringComparison.Ordinal))
                        SyncJobs11.Saved();
                    return (response,false);
                }
                using (var result = JsonDocument.Parse(response))
                    return (response, result.RootElement.GetProperty("ok").GetBoolean());
        }
    }

    private string OpenContact(JsonElement command)
    {
        if (Window?.Handler?.PlatformView is not MainActivity owner || owner != Platform.CurrentActivity ||
            !owner.InForeground11 || owner.DiaryCovered11 || !owner.HasWindowFocus)
            return Failed("Return to your unlocked diary and tap again.");

        var destination = ContactAction13.Destination(command);
        if (destination == null) return Failed("Check the phone number or email address and try again.");
        bool dial = destination.Scheme == "tel";
        try
        {
            // ACTION_DIAL leaves Call to the user. SENDTO with mailto: opens
            // an email composer containing just the recipient.
            using var data = Android.Net.Uri.Parse(destination.AbsoluteUri);
            using var request = new Intent(dial ? Intent.ActionDial : Intent.ActionSendto, data);
            owner.StartActivity(request);
            return Success;
        }
        catch (Exception e) when (e is ActivityNotFoundException or Java.Lang.SecurityException)
        {
            return Failed(dial ? "Couldn’t open the dialer. Check your default phone app."
                               : "Couldn’t open a draft. Check your email app.");
        }
    }

    internal async Task ResumeDiaryAsync(string? key)
    {
        if (!IsDiaryReady || paper.Handler is null) return;
        await MainThread.InvokeOnMainThreadAsync(CheckSync11Async);
        var callback = $"window.diaryResume?.({AndroidReminders.WidgetChange})";
        bool welcome = key is null && Preferences.Default.Get(WelcomePending, false);
        if (key != null)
            callback += $";window.openReminder?.(\"{JsonEncodedText.Encode(key)}\")";
        else if (welcome)
            callback += ";window.diaryWelcome?.() === true";
        else
            callback += ";window.diaryCover?.()";
        var result = await MainThread.InvokeOnMainThreadAsync(() => paper.EvaluateJavaScriptAsync(callback));
        // Ignore interrupted loads and open editors. Once displayed, skipping
        // or finishing the guide both leave replay under About available.
        if (welcome && result?.Trim('"') == "true")
            Preferences.Default.Set(WelcomePending, false);
    }
}
