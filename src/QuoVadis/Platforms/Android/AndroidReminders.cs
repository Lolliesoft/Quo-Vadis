using Android.App;
using Android.Content;
using Android.Util;
using AndroidX.Core.App;
using Diary.Core;
using Microsoft.Extensions.DependencyInjection;
using System.Text.Json;
using Settings = Android.Provider.Settings;

namespace QuoVadis;

// One alarm wakes the diary at the next deadline, even after the app process exits.
// The receiver always rereads the diary. No appointment text lives in an alarm.
internal sealed partial class AndroidReminders(DiaryStore store)
{
    private const string Priority = "priorities";
    private const string Monday = "monday";
    private const string Review = "end-of-week";
    internal const string Open = "com.lolliesoft.quovadis.OPEN.";
    private const string Tick = "com.lolliesoft.quovadis.DUE";
    private const PendingIntentFlags Flags = PendingIntentFlags.UpdateCurrent | PendingIntentFlags.Immutable;
    private readonly object gate = new();
    private static Context Context => Android.App.Application.Context;
    private static NotificationManager Notifications =>
        (NotificationManager)Context.GetSystemService(Context.NotificationService)!;
    private static AlarmManager Alarms => (AlarmManager)Context.GetSystemService(Context.AlarmService)!;
    internal static AndroidReminders Current =>
        IPlatformApplication.Current!.Services.GetRequiredService<AndroidReminders>();

    // Device-local only. Syncing preferences must never turn another
    // installation's reminders on, nor change Android's notification grant.
    private const string AlertsKey11 = "device.reminders11";
    internal static bool DeviceAlerts11 => Preferences.Default.Get(AlertsKey11,true);
    internal string DeviceNotifications11(JsonElement command)
    {
        lock (gate)
        {
            if (command.GetProperty("action").GetString()=="set")
            {
                bool enabled=command.GetProperty("enabled").GetBoolean();
                Preferences.Default.Set(AlertsKey11,enabled);
                if (!enabled)
                {
                    try
                    {
                        foreach (var alert in Notifications.GetActiveNotifications() ?? [])
                            if (alert.Id==1 && alert.Tag is { } tag) Notifications.Cancel(tag,1);
                    }
                    catch (Exception ex) { Log.Warn("PlanMyWeek","Could not clear active reminders: "+ex.GetType().Name); }
                }
                Refresh();
            }
            return DeviceAlerts11 ? """{"ok":true,"enabled":true}""" : """{"ok":true,"enabled":false}""";
        }
    }

    private static void CreateChannels()
    {
        if (!OperatingSystem.IsAndroidVersionAtLeast(26)) return;
        Notifications.CreateNotificationChannel(new NotificationChannel(Priority, "Focus reminders",
            NotificationImportance.High) { Description = "Appointments, follow-ups, Focus items and events" });
        Notifications.CreateNotificationChannel(new NotificationChannel(Monday, "Monday review",
            NotificationImportance.Default) { Description = "One review of the week’s To do, Notes, Phone and Email lists" });
        Notifications.CreateNotificationChannel(new NotificationChannel(Review, "Weekly review",
            NotificationImportance.Default) { Description = "Optional reminder to review unfinished items" });
    }

    private static bool Blocked(string channel) => OperatingSystem.IsAndroidVersionAtLeast(26) &&
        Notifications.GetNotificationChannel(channel)?.Importance == NotificationImportance.None;
    private static bool Exact => !OperatingSystem.IsAndroidVersionAtLeast(31) || Alarms.CanScheduleExactAlarms();

    private void Show(string key, string title, string body, string channel, bool silently = false)
    {
        if (!DeviceAlerts11) return;
        if (options.Hidden)
        {
            title = "PlanMyWeek";
            body = "Diary reminder";
        }
        // Distinct actions keep simultaneous Monday, monthly and daily taps independent.
        using var intent = new Intent(Context, typeof(DiaryRoute));
        intent.SetAction(Open + key);
        intent.SetFlags(ActivityFlags.ClearTop | ActivityFlags.SingleTop);
        using var tap = PendingIntent.GetActivity(Context, 0, intent, Flags);
        bool quiet = silently || options.SilentNow;
        string topic = DailyPlan.Topic(key), sound = options.Daily.Sound(topic, options.Sound);
        using var builder = new NotificationCompat.Builder(Context, ChannelFor(channel, topic, sound, quiet));
        Tune(builder, sound, quiet);
        builder.SetSmallIcon(Resource.Drawable.ic_diary);
        builder.SetColor(unchecked((int)0xff006494));
        builder.SetContentTitle(title);
        builder.SetContentText(body);
        builder.SetStyle(new NotificationCompat.BigTextStyle().BigText(body));
        builder.SetCategory(NotificationCompat.CategoryReminder);
        builder.SetVisibility(NotificationCompat.VisibilityPrivate);
        builder.SetPriority(channel == Priority ? NotificationCompat.PriorityHigh : NotificationCompat.PriorityDefault);
        builder.SetAutoCancel(true);
        builder.SetOnlyAlertOnce(true);
        builder.SetContentIntent(tap);
        // The notification itself is Open. Mutating actions pass through the
        // diary's normal unlock gate and confirm the intended items first.
        if (channel == Priority && NoticePlan.IsDominant(key))
        {
            void ActionButton(string route, string label)
            {
                using var action = new Intent(Context, typeof(DiaryRoute));
                action.SetAction(Open + route + "." + key);
                action.SetFlags(ActivityFlags.ClearTop | ActivityFlags.SingleTop);
                using var pending = PendingIntent.GetActivity(Context, 0, action, Flags);
                builder.AddAction(0, label, pending);
            }
            ActionButton("done", "Done");
            ActionButton("snooze", "Snooze");
            if (topic == "appointment") ActionButton("move", "Reschedule");
            else ActionButton("tomorrow", "Tomorrow");
        }
        using var notification = builder.Build();
        Notifications.Notify(key, 1, notification);
    }

    internal void RefreshPrivacy()
    {
        lock (gate)
        {
            // Redact reminders already in the shade, preserving their original tap targets.
            options = AlertOptions.Read(store);
            if (!options.Hidden && options.DominantBadge)
            {
                // Unhiding the badge also needs to re-arm its midnight rollover.
                Refresh();
                return;
            }
            if (options.Hidden)
            {
                Notifications.Cancel(Badge, 3);
                try
                {
                    foreach (var alert in Notifications.GetActiveNotifications() ?? [])
                    {
                        if (alert.Id != 1 || alert.Tag is not { } key) continue;
                        string channel = key.EndsWith("/review", StringComparison.Ordinal) ? Monday :
                            (key.EndsWith("/weeklyReview", StringComparison.Ordinal) || key.EndsWith("/planner13", StringComparison.Ordinal)) ? Review : Priority;
                        Show(key, "PlanMyWeek", "Diary reminder", channel);
                    }
                }
                catch (Exception)
                {
                    try { Notifications.CancelAll(); }
                    catch (Exception) { Log.Warn("QuoVadis", "Could not clear previous reminders."); }
                }
            }
            try { ShowNext(DateTimeOffset.UtcNow); }
            catch (Exception) { Notifications.Cancel(Pinned, 2); }
            DiaryWidget.Refresh(store);
        }
    }

    private static void Arm(DateTimeOffset? when)
    {
        using var intent = new Intent(Context, typeof(ReminderReceiver));
        intent.SetAction(Tick);
        // Deliver calendar deadlines on Android's foreground broadcast queue. An
        // exact alarm can otherwise wait behind unrelated background receivers.
        // This changes broadcast priority only and never opens the diary UI.
        intent.AddFlags(ActivityFlags.ReceiverForeground);
        // UpdateCurrent retains the old broadcast flags across an app update.
        // Discard the previous token so even an existing diary gets the new priority.
        using var previous = PendingIntent.GetBroadcast(Context, 0, intent,
            PendingIntentFlags.NoCreate | PendingIntentFlags.Immutable);
        if (previous != null)
        {
            Alarms.Cancel(previous);
            previous.Cancel();
        }
        if (when == null) return;

        using var tick = PendingIntent.GetBroadcast(Context, 0, intent, PendingIntentFlags.Immutable)!;
        long at = when.Value.ToUnixTimeMilliseconds();
        if (Exact)
        {
            try
            {
                Alarms.SetExactAndAllowWhileIdle(AlarmType.RtcWakeup, at, tick);
                return;
            }
            catch (Java.Lang.SecurityException) { /* Fall back if access changed. */ }
        }
        Alarms.SetAndAllowWhileIdle(AlarmType.RtcWakeup, at, tick);
    }

    private void Schedule()
    {
        bool priorPrivate = options.Private;
        options = AlertOptions.Read(store);
        Weekfold.Sync(options.Scheme);
        if (!priorPrivate && options.Private) RefreshPrivacy();
        CreateChannels();
        bool granted=Notifications.AreNotificationsEnabled();
        if (!granted || !DeviceAlerts11)
        {
            Notifications.Cancel(Pinned, 2);
            Notifications.Cancel(Badge, 3);
            Arm(null);
            if (granted) UpdateShortcut();
            else Notifications.Cancel(LockShortcut,4);
            return;
        }
        var now = DateTimeOffset.UtcNow;
        bool mondayBlocked = Blocked(Monday), priorityBlocked = Blocked(Priority);
        var next = ReviewAndSnoozes(now, priorityBlocked);
        var daily = DailyReminders(now);
        if (daily.HasValue && (!next.HasValue || daily < next)) next = daily;
        try
        {
            UpdateShortcut();
            var extra = ExtraReminders(now);
            if (extra.HasValue && (!next.HasValue || extra < next)) next = extra;
        }
        catch (Exception ex)
        {
            Log.Warn("PlanMyWeek", "Quick shortcut or daily reminder unavailable: " + ex.GetType().Name);
        }
        try
        {
            var midnight = RefreshBadge(now);
            if (midnight.HasValue && (!next.HasValue || midnight < next)) next = midnight;
        }
        catch (Exception ex)
        {
            Notifications.Cancel(Badge, 3);
            Log.Warn("PlanMyWeek", "Unable to update app badge: " + ex.GetType().Name);
        }
        try
        {
            var rollover = ShowNext(now);
            if (rollover.HasValue && (!next.HasValue || rollover < next)) next = rollover;
        }
        catch (Exception ex)
        {
            Notifications.Cancel(Pinned, 2);
            Log.Warn("PlanMyWeek", "Unable to update next appointment: " + ex.GetType().Name);
        }
        var reminders = store.GetReminders(now, TimeZoneInfo.Local);
        foreach (var reminder in reminders)
        {
            if (options.Archived(reminder.Key)) continue;
            bool review = reminder.Key.EndsWith("/review", StringComparison.Ordinal);
            bool planner = reminder.Key.EndsWith("/planner13", StringComparison.Ordinal);
            if (planner ? Blocked(Review) : review ? mondayBlocked : priorityBlocked) continue;
            if (reminder.When > now)
            {
                if (next == null || reminder.When < next) next = reminder.When;
                break;
            }
            if (reminder.Body.Length > 0 && !options.Daily.Muted(DailyPlan.Topic(reminder.Key), DateOnly.FromDateTime(reminder.When.LocalDateTime)))
                Show(reminder.Key, reminder.Title, reminder.Body, planner ? Review : review ? Monday : Priority);
            store.MarkDelivered(reminder.Key);
        }
        Arm(next);
        if (checkAfterUpgrade)
        {
            checkAfterUpgrade = false;
            Log.Info("DiaryUpgrade", $"Reminder plan verified candidates={reminders.Count} alarm={next.HasValue}");
        }
    }

    private bool checkAfterUpgrade;

    internal void Refresh(bool upgraded = false)
    {
        lock (gate)
        {
            checkAfterUpgrade |= upgraded;
            try { Schedule(); }
            catch (Exception ex)
            {
                // A temporary failure must not undo a successful diary save or drop later alarms.
                Log.Warn("QuoVadis", "Reminder refresh failed: " + ex.GetType().Name);
                try { Arm(DateTimeOffset.UtcNow.AddMinutes(2)); }
                catch (Exception) { Log.Warn("QuoVadis", "Unable to set retry alarm."); }
            }
            DiaryWidget.Refresh(store);
        }
    }

    internal int Restore(byte[] data, BackupComparison? merge = null)
    {
        lock (gate)
        {
            if (merge != null)
            {
                int added = store.MergeBackup(data, merge);
                Refresh();
                return added;
            }
            int count = store.RestoreBackup(data);
            try { AlertState.Edit()!.Clear()!.Commit(); }
            catch (Exception) { Log.Warn("QuoVadis", "Could not clear postponed alerts."); }
            try { Notifications.CancelAll(); }
            catch (Exception ex) { Log.Warn("QuoVadis", "Old alert removal failed: " + ex.GetType().Name); }
            Refresh();
            return count;
        }
    }

    internal string DiaryRequest(string json, bool restrictPrivate = false, bool opening = false)
    {
        lock (gate)
        {
            var response = store.Handle(json, restrictPrivate);
            if (response.Contains("\"private\":true",StringComparison.Ordinal))
            {
                try
                {
                    var displayed = Notifications.GetActiveNotifications()?.Where(n=>n.Id==1)
                        .Select(n=>n.Tag).OfType<string>().ToArray();
                    if (displayed is { Length: > 0 })
                        foreach (var tag in store.PrivateAlertTags(displayed)) Notifications.Cancel(tag,1);
                }
                catch (Exception error)
                {
                    Log.Warn("PlanMyWeek","Could not remove stale private reminder: " + error.GetType().Name);
                }
            }
            // Avoid holding the first frame behind alarm and widget work. Refresh
            // still reads the latest committed diary under gate. Mutations wait
            // for their refresh so notifications cannot outlive an edit.
            if (opening)
                _ = Task.Run(() => {
                    try { Refresh(); }
                    catch (Exception ex) { Log.Warn("PlanMyWeek","Startup refresh failed: " + ex.GetType().Name); }
                });
            else Refresh();
            return response;
        }
    }

    internal ReminderStatus Status(ReminderSettings? settings = null)
    {
        lock (gate)
        {
            if (settings != null)
            {
                store.SaveReminderSettings(settings);
                SyncJobs11.Saved();
                Refresh();
            }
            CreateChannels();
            var s = store.GetReminderSettings();
            return new(true, s.Priorities, s.Monday, s.MorningMinutes, s.LeadMinutes,
                Notifications.AreNotificationsEnabled(), Exact, Blocked(Priority), Blocked(Monday));
        }
    }

    internal bool Test()
    {
        CreateChannels();
        if (!Notifications.AreNotificationsEnabled() || (Blocked(Priority) && Blocked(Monday))) return false;
        Show("test", "PlanMyWeek", "Test reminder · Your diary can send notifications.",
            Blocked(Priority) ? Monday : Priority);
        return true;
    }

    internal static void OpenSettings(bool alarm)
    {
        var activity = Platform.CurrentActivity ?? throw new InvalidOperationException();
        var package = Android.Net.Uri.Parse("package:" + activity.PackageName);
        try
        {
            if (alarm && OperatingSystem.IsAndroidVersionAtLeast(31))
            {
                activity.StartActivity(new Intent(Settings.ActionRequestScheduleExactAlarm, package));
                return;
            }
            if (!alarm && OperatingSystem.IsAndroidVersionAtLeast(26))
            {
                activity.StartActivity(new Intent(Settings.ActionAppNotificationSettings)
                    .PutExtra(Settings.ExtraAppPackage, activity.PackageName));
                return;
            }
        }
        catch (ActivityNotFoundException) { /* Some phones only expose app details. */ }
        activity.StartActivity(new Intent(Settings.ActionApplicationDetailsSettings, package));
    }
}

[BroadcastReceiver(Enabled = true, Exported = false)]
[IntentFilter(new[] { Intent.ActionBootCompleted, Intent.ActionMyPackageReplaced, Intent.ActionTimeChanged,
    Intent.ActionTimezoneChanged, "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED",
    "android.app.action.APP_BLOCK_STATE_CHANGED", "android.app.action.NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED" })]
public sealed class ReminderReceiver : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent)
    {
        var pending = GoAsync();
        bool upgraded = intent?.Action == Intent.ActionMyPackageReplaced;
        _ = Task.Run(() =>
        {
            try
            {
                // Android may have changed zones while the .NET runtime was alive.
                TimeZoneInfo.ClearCachedData();
                AndroidReminders.Current.Refresh(upgraded);
            }
            finally { pending?.Finish(); }
        });
    }
}
