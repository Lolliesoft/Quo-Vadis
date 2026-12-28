using System.Globalization;
using System.Text.Json;

namespace QuoVadis;

// Device-local reminders re-evaluate wall-clock times when Android reports a
// time-zone change. Short snoozes remain elapsed minutes in any time zone.
internal static class NoticePlan
{
    internal static bool IsDominant(string key) => Date(key) is not null;

    // The badge mirrors the daily Dominant box. Marked appointments and
    // monthly planning entries have their own reminder actions.
    internal static bool OpenDominant(string key, bool done, bool carried, bool isEvent) =>
        !done && !carried && !isEvent && key.EndsWith("/priority", StringComparison.Ordinal);

    internal static DateOnly? Date(string key)
    {
        if (key.Length == 13 && key.EndsWith("/month", StringComparison.Ordinal))
            key = key[..7] + "-01/priority";
        if (key.Length < 12 || key[10] != '/' ||
            !DateOnly.TryParseExact(key[..10], "yyyy-MM-dd", CultureInfo.InvariantCulture,
                DateTimeStyles.None, out var day)) return null;
        if (key[11..] == "priority") return day;
        if (AlertSlot(key) != null) return day;
        return TimeOnly.TryParseExact(key[11..], "HH:mm", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out var time) && time.Hour >= 5 && time.Minute % 15 == 0 ? day : null;
    }

    internal static (string Key, string Id)? AlertSlot(string key)
    {
        if (key.Length < 24 || !key.AsSpan(10).StartsWith("/alert", StringComparison.Ordinal)) return null;
        var parts = key[16..].Split('-');
        if (parts.Length != 3 || !long.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out long row) || row <= 0 ||
            !TimeOnly.TryParseExact(parts[1], "HHmm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var time) ||
            time.Hour < 5 || time.Minute % 15 != 0 ||
            !int.TryParse(parts[2], NumberStyles.None, CultureInfo.InvariantCulture, out int lead) || lead > 10080) return null;
        return (key[..11] + parts[1].Insert(2, ":"), parts[0]);
    }

    internal static bool IsQuiet(int minutes, int start, int stop) =>
        start < stop ? minutes >= start && minutes < stop :
        start > stop && (minutes >= start || minutes < stop);

    internal static DateTimeOffset Local(DateOnly day, int minutes, TimeZoneInfo zone)
    {
        var local = day.ToDateTime(TimeOnly.MinValue).AddMinutes(minutes);
        while (zone.IsInvalidTime(local)) local = local.AddMinutes(1);
        var offset = zone.IsAmbiguousTime(local) ? zone.GetAmbiguousTimeOffsets(local).Max() : zone.GetUtcOffset(local);
        return new DateTimeOffset(local, offset);
    }

    internal static DateTimeOffset? Delay(DateTimeOffset now, TimeZoneInfo zone, int minutes, int morning)
    {
        if (minutes is >= 1 and <= 1439) return now.AddMinutes(minutes);
        if (minutes != -1 || morning is < 0 or >= 1440) return null;
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
        return Local(today.AddDays(1), morning, zone);
    }

    internal static (DateOnly Monday, DateTimeOffset When)? Review(DateTimeOffset now,
        TimeZoneInfo zone, string? option, int lastMonday)
    {
        var hour = option switch { "sun18" => 18, "sun20" => 20, "mon07" => 7, _ => -1 };
        if (hour < 0) return null;
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        // Monday morning closes the previous week, not the one just started.
        if (hour == 7) monday = monday.AddDays(-7);
        while (true)
        {
            var when = Local(monday.AddDays(hour == 7 ? 7 : 6), hour * 60, zone);
            if (monday.DayNumber > lastMonday && now <= when.AddHours(4)) return (monday, when);
            monday = monday.AddDays(7);
        }
    }

    // Resolve a daily wall-clock time once per local date, including when
    // Android delivers a little late, or the clock jumps forward/back.
    internal static (DateOnly Day, DateTimeOffset When) Daily(DateTimeOffset now,
        TimeZoneInfo zone, int minutes, int lastDay)
    {
        var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
        var due = Local(day, minutes, zone);
        if (day.DayNumber == lastDay || now > due.AddHours(2))
        {
            day = day.AddDays(1);
            due = Local(day, minutes, zone);
        }
        return (day, due);
    }
}

// Portable preferences shared by the scheduler and the in-app widget panel.
// An older diary opts into no new alerts and retains its original sound.
internal sealed class DailyPlan
{
    internal static readonly string[] Topics =
        ["appointment", "dominant", "event", "monday", "weekly", "briefing", "evening", "journal"];
    internal Dictionary<string, int> Times { get; } = [];
    internal string Review { get; private set; } = "";
    private readonly Dictionary<string, string> sounds = [];
    private readonly HashSet<string> mute = [];
    private readonly List<(DateOnly Start, DateOnly End)> breaks = [];

    internal static DailyPlan Read(JsonElement prefs)
    {
        var plan = new DailyPlan();
        if (!prefs.TryGetProperty("alerts7", out var alerts) || alerts.ValueKind != JsonValueKind.Object) return plan;
        if (prefs.TryGetProperty("reviewTime", out var review) && review.ValueKind == JsonValueKind.String)
            plan.Review = review.GetString() ?? "";
        foreach (var topic in Topics)
        {
            if (topic is "briefing" or "evening" or "journal" &&
                alerts.TryGetProperty(topic, out var active) && active.ValueKind == JsonValueKind.True &&
                alerts.TryGetProperty(topic + "At", out var t) && t.ValueKind == JsonValueKind.Number &&
                t.TryGetInt32(out int minutes) && minutes is >= 0 and < 1440)
                plan.Times[topic] = minutes;
            if (alerts.TryGetProperty("sounds", out var s) && s.ValueKind == JsonValueKind.Object &&
                s.TryGetProperty(topic, out var profile) && profile.ValueKind == JsonValueKind.String &&
                profile.GetString() is "soft_chime" or "fountain_pen" or "morning_bells" or "silent" or "system")
                plan.sounds[topic] = profile.GetString()!;
        }
        if (alerts.TryGetProperty("mute", out var flags) && flags.ValueKind == JsonValueKind.Array)
            foreach (var f in flags.EnumerateArray())
                if (f.ValueKind == JsonValueKind.String && f.GetString() is string name && Topics.Contains(name))
                    plan.mute.Add(name);
        if (prefs.TryGetProperty("breaks", out var vacations) && vacations.ValueKind == JsonValueKind.Array)
            foreach (var v in vacations.EnumerateArray())
                if (v.ValueKind == JsonValueKind.Array && v.GetArrayLength() == 2 &&
                    v[0].ValueKind == JsonValueKind.String && v[1].ValueKind == JsonValueKind.String &&
                    DateOnly.TryParseExact(v[0].GetString(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start) &&
                    DateOnly.TryParseExact(v[1].GetString(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var end) &&
                    start <= end) plan.breaks.Add((start, end));
        return plan;
    }

    internal string Sound(string topic, string fallback) => sounds.GetValueOrDefault(topic, fallback);
    // Keep one audible nudge when the owner chooses identical times. The
    // Monday list and week-end reviews retain their own tap destinations.
    internal bool Coincides(string topic, DateOnly day, bool mondayEnabled, int morningMinutes)
    {
        if (!Times.TryGetValue(topic, out int minute)) return false;
        if (day.DayOfWeek == DayOfWeek.Monday &&
            (mondayEnabled && minute == morningMinutes && !Muted("monday", day) ||
            Review == "mon07" && minute == 420 && !Muted("weekly", day))) return true;
        if (day.DayOfWeek == DayOfWeek.Sunday && !Muted("weekly", day) &&
            (Review == "sun18" && minute == 1080 || Review == "sun20" && minute == 1200)) return true;
        foreach (var other in new[] { "briefing", "evening", "journal" })
        {
            if (other == topic) break;
            if (Times.GetValueOrDefault(other, -1) == minute && !Muted(other, day)) return true;
        }
        return false;
    }
    internal bool Muted(string topic, DateOnly date) => mute.Contains(topic) &&
        breaks.Any(v => v.Start <= date && date <= v.End);

    internal static string Topic(string key)
    {
        var slot = key[(key.IndexOf('/') + 1)..];
        return slot switch
        {
            "review" => "monday",
            "weeklyReview" or "planner13" => "weekly",
            "briefing" or "evening" or "journal" => slot,
            _ when slot.StartsWith("event", StringComparison.Ordinal) => "event",
            _ when slot.Contains(':') || slot.StartsWith("alert", StringComparison.Ordinal) => "appointment",
            _ => "dominant"
        };
    }
}
