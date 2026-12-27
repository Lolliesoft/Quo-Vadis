using System.Globalization;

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

    private static DateTimeOffset Local(DateOnly day, int minutes, TimeZoneInfo zone)
    {
        var local = day.ToDateTime(TimeOnly.MinValue).AddMinutes(minutes);
        while (zone.IsInvalidTime(local)) local = local.AddMinutes(1);
        var offset = zone.IsAmbiguousTime(local) ? zone.GetAmbiguousTimeOffsets(local).Max() : zone.GetUtcOffset(local);
        return new DateTimeOffset(local, offset);
    }

    internal static DateTimeOffset? Delay(DateTimeOffset now, TimeZoneInfo zone, int minutes, int morning)
    {
        if (minutes is 10 or 15 or 30 or 60) return now.AddMinutes(minutes);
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
}
