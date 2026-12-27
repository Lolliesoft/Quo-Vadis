using Android.App;
using Android.Content;
using Android.Media;
using AndroidX.Core.App;
using Diary.Core;
using System.Globalization;
using System.Text.Json;
using NativeUri = Android.Net.Uri;

namespace QuoVadis;

internal sealed record AlertOptions(int Scheme, string Sound, bool Vibrate, bool Quiet, int From, int Until,
    bool Ongoing, bool Private, HashSet<int> Archives)
{
    internal bool Hidden => Private || DiaryProtection.HideReminders;
    internal bool SilentNow
    {
        get
        {
            var clock = DateTime.Now;
            return Quiet && NoticePlan.IsQuiet(clock.Hour * 60 + clock.Minute, From, Until);
        }
    }

    internal static AlertOptions Read(DiaryStore store)
    {
        using var data = JsonDocument.Parse(store.GetPreferences());
        return Parse(data.RootElement);
    }

    internal static AlertOptions Parse(JsonElement prefs)
    {
        bool Flag(string name, bool fallback = false) =>
            prefs.TryGetProperty(name, out var v) && v.ValueKind is JsonValueKind.True or JsonValueKind.False
                ? v.GetBoolean() : fallback;
        int Number(string name, int fallback, int limit = 1440) =>
            prefs.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number &&
            v.TryGetInt32(out var n) && n >= 0 && n < limit ? n : fallback;
        var sound = prefs.TryGetProperty("alertSound", out var s) && s.ValueKind == JsonValueKind.String &&
            s.GetString() is "soft_chime" or "fountain_pen" or "morning_bells" or "silent"
                ? s.GetString()! : "system";
        HashSet<int> archives = [];
        if (prefs.TryGetProperty("archives", out var years) && years.ValueKind == JsonValueKind.Object)
            foreach (var year in years.EnumerateObject())
                if (int.TryParse(year.Name, out int n)) archives.Add(n);
        return new(Number("scheme", 0, 12), sound, Flag("vibrate", true), Flag("quietHours"),
            Number("quietFrom", 1320), Number("quietUntil", 420), Flag("ongoingAlert"), Flag("alertsPrivate"), archives);
    }

    internal bool Archived(string key) => key.Length >= 4 &&
        int.TryParse(key.AsSpan(0, 4), out int year) && Archives.Contains(Math.Max(2027, year));
}

internal sealed partial class AndroidReminders
{
    private const string Pinned = "next-appointment";
    private AlertOptions options = new(0, "system", true, false, 1320, 420, false, false, []);

    // Android owns a channel once created. Reuse bounded, stable IDs for the
    // selected profiles, without changing channel overrides in Android settings.
    private string ChannelFor(string kind, bool quiet)
    {
        if (!OperatingSystem.IsAndroidVersionAtLeast(26)) return kind;
        if (!quiet && options.Sound == "system" && options.Vibrate) return kind;
        var name = quiet ? "quiet" : options.Sound;
        var vibration = !quiet && options.Vibrate;
        string id = kind + "." + name + (vibration ? ".buzz" : "");
        if (Notifications.GetNotificationChannel(id) != null) return id;
        var label = kind == Priority ? "Diary" : kind == Monday ? "Monday" : "Weekly review";
        var description = name switch
        {
            "soft_chime" => "soft chime",
            "fountain_pen" => "fountain pen",
            "morning_bells" => "morning bells",
            "quiet" => "quiet hours",
            "silent" => "silent",
            _ => "system sound"
        };
        using var channel = new NotificationChannel(id, label + " · " + description + (vibration ? " + vibrate" : ""),
            quiet ? NotificationImportance.Low : kind == Priority ? NotificationImportance.High : NotificationImportance.Default);
        channel.EnableVibration(vibration);
        using var audio = new AudioAttributes.Builder()!
            .SetUsage(AudioUsageKind.Notification)!.SetContentType(AudioContentType.Sonification)!.Build();
        channel.SetSound(quiet ? null : Sound(), audio);
        Notifications.CreateNotificationChannel(channel);
        return id;
    }

    private NativeUri? Sound() => options.Sound switch
    {
        "silent" => null,
        "system" => RingtoneManager.GetDefaultUri(RingtoneType.Notification),
        _ => NativeUri.Parse("android.resource://" + Context.PackageName + "/raw/" + options.Sound)
    };

    private void Tune(NotificationCompat.Builder builder, bool quiet)
    {
        if (quiet) builder.SetSilent(true);
        else if (!OperatingSystem.IsAndroidVersionAtLeast(26))
        {
            if (Sound() is { } uri) builder.SetSound(uri);
            if (options.Vibrate) builder.SetVibrate([0L, 200L, 90L, 160L]);
        }
    }

    // A silent, opt-in notification, not a background service. Re-evaluate at
    // the next start time or tomorrow, whichever arrives first.
    private DateTimeOffset? ShowNext(DateTimeOffset now)
    {
        if (!options.Ongoing || !Notifications.AreNotificationsEnabled() || Blocked(Pinned))
        {
            Notifications.Cancel(Pinned, 2);
            return null;
        }
        var local = now.LocalDateTime;
        var today = DateOnly.FromDateTime(local);
        var tomorrow = new DateTimeOffset(local.Date.AddDays(1));
        var item = store.ReadRange(today, today.AddDays(30)).FirstOrDefault(e =>
            e.Key.Length == 16 && e.Key[13] == ':' && !e.Carried && !e.Done && !options.Archived(e.Key) &&
            DateTime.TryParseExact(e.Key, "yyyy-MM-dd/HH:mm", CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeLocal, out var when) && when > local);
        if (item == null)
        {
            Notifications.Cancel(Pinned, 2);
            return tomorrow;
        }
        var date = DateTime.ParseExact(item.Key, "yyyy-MM-dd/HH:mm", CultureInfo.InvariantCulture,
            DateTimeStyles.AssumeLocal);
        if (OperatingSystem.IsAndroidVersionAtLeast(26))
        {
            using var channel = new NotificationChannel(Pinned, "Next appointment", NotificationImportance.Low);
            channel.SetSound(null, null);
            channel.EnableVibration(false);
            Notifications.CreateNotificationChannel(channel);
        }
        using var launch = new Intent(Context, typeof(MainActivity));
        launch.SetAction(Open + item.Key);
        launch.SetFlags(ActivityFlags.ClearTop | ActivityFlags.SingleTop);
        using var tap = PendingIntent.GetActivity(Context, 715, launch, Flags);
        using var builder = new NotificationCompat.Builder(Context, Pinned);
        builder.SetSmallIcon(Resource.Drawable.ic_diary);
        builder.SetContentIntent(tap);
        builder.SetOngoing(true);
        builder.SetSilent(true);
        builder.SetOnlyAlertOnce(true);
        builder.SetVisibility(NotificationCompat.VisibilityPrivate);
        builder.SetPriority(NotificationCompat.PriorityLow);
        builder.SetShowWhen(false);
        var hidden = options.Hidden;
        builder.SetContentTitle(hidden ? "PlanMyWeek" :
            "Next · " + date.ToString(date.Date == local.Date ? "'Today' HH:mm" : "ddd d MMM · HH:mm", CultureInfo.InvariantCulture));
        builder.SetContentText(hidden ? "Open your diary for the next appointment" : item.Text);
        using var notification = builder.Build();
        Notifications.Notify(Pinned, 2, notification);
        return date < tomorrow.LocalDateTime ? new DateTimeOffset(date) : tomorrow;
    }
}
