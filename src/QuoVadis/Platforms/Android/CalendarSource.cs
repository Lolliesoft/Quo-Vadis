using System.Globalization;
using System.Text;
using System.Text.Json;

namespace QuoVadis;

// Calendar candidates are reviewed before import. A preview never changes the database.
internal sealed partial class CalendarSource(DateOnly start, DateOnly end)
{
    private static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;
    private readonly List<(string Key, string Text, string Id, bool AllDay, string? Calendar, bool Series, int? Duration, string? Location)> candidates = [];
    private readonly Dictionary<string,string> calendars = [];
    private readonly HashSet<string> included = new(StringComparer.Ordinal);
    private int skipped;
    internal static (DateOnly Start, DateOnly End) Range(JsonElement request)
    {
        var from = DateOnly.ParseExact(request.GetProperty("start").GetString()!, "yyyy-MM-dd", Invariant);
        var to = DateOnly.ParseExact(request.GetProperty("end").GetString()!, "yyyy-MM-dd", Invariant);
        if (to < from || to.DayNumber - from.DayNumber > 366) throw new InvalidDataException();
        return (from, to);
    }

    private void Add(DateTime local, bool allDay, string summary, string uid, string? calendar = null, bool series = false,
        int? duration = null, string? location = null)
    {
        var day = DateOnly.FromDateTime(local);
        if (day < start || day > end) return;
        var name = summary.Trim().Replace('\n', ' ').Replace('\r', ' ').Replace('\0', ' ');
        if (name.Length == 0 || local.Second != 0 || uid.Length > 512) { skipped++; return; }
        var key = local.ToString("yyyy-MM-dd", Invariant) + "/" +
            (allDay ? "priority" : local.ToString("HH:mm", Invariant));
        if (!included.Add(uid)) return;
        if (candidates.Count >= 2000 || name.Length > 300) { skipped++; return; }
        candidates.Add((key, name, uid, allDay, calendar, series, duration, location));
    }

    private string Result()
    {
        using var output = new MemoryStream();
        using (var writer = new Utf8JsonWriter(output))
        {
            writer.WriteStartObject();
            writer.WriteBoolean("ok", true);
            writer.WriteNumber("skipped", skipped);
            writer.WriteStartArray("calendars");
            foreach (var (id, name) in calendars)
            {
                writer.WriteStartObject();
                writer.WriteString("id", id);
                writer.WriteString("name", name);
                writer.WriteEndObject();
            }
            writer.WriteEndArray();
            writer.WriteStartArray("events");
            foreach (var item in candidates.OrderBy(t => t.Key, StringComparer.Ordinal))
            {
                writer.WriteStartObject();
                writer.WriteString("key", item.Key);
                writer.WriteString("text", item.Text);
                writer.WriteString("uid", item.Id);
                writer.WriteBoolean("allDay", item.AllDay);
                if (item.Calendar != null)
                {
                    writer.WriteString("calendarId", item.Calendar);
                    writer.WriteBoolean("series", item.Series);
                    if (item.Duration is int length) writer.WriteNumber("duration", length);
                    if (item.Location != null) writer.WriteString("location", item.Location);
                }
                writer.WriteEndObject();
            }
            writer.WriteEndArray();
            writer.WriteEndObject();
        }
        return Encoding.UTF8.GetString(output.ToArray());
    }

    internal static string File(byte[] bytes, DateOnly first, DateOnly last)
    {
        var source = new CalendarSource(first, last);
        var text = new UTF8Encoding(false, true).GetString(bytes).TrimStart('\uFEFF');
        if (!text.Contains("BEGIN:VCALENDAR", StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException();
        // Unfold iCalendar continuation lines before splitting properties from values.
        text = text.Replace("\r\n", "\n").Replace('\r', '\n').Replace("\n ", "").Replace("\n\t", "");
        var events = new List<Dictionary<string, (string Name, string Value)>>();
        Dictionary<string, (string Name, string Value)>? current = null;
        int nested = 0;
        using var lines = new StringReader(text);
        while (lines.ReadLine() is { } line)
        {
            if (line.Equals("BEGIN:VEVENT", StringComparison.OrdinalIgnoreCase))
            {
                current = new(StringComparer.OrdinalIgnoreCase);
                nested = 0;
                continue;
            }
            if (current == null) continue;
            if (line.Equals("END:VEVENT", StringComparison.OrdinalIgnoreCase))
            {
                if (events.Count >= 20000) throw new InvalidDataException();
                events.Add(current);
                current = null;
                continue;
            }
            if (line.StartsWith("BEGIN:", StringComparison.OrdinalIgnoreCase)) { nested++; continue; }
            if (line.StartsWith("END:", StringComparison.OrdinalIgnoreCase)) { nested--; continue; }
            if (nested != 0) continue; // Ignore alarms and nested components.
            var split = line.IndexOf(':');
            if (split < 1) continue;
            var name = line[..split];
            var property = name.Split(';')[0];
            var value = line[(split + 1)..];
            if (property.Equals("EXDATE", StringComparison.OrdinalIgnoreCase) && current.TryGetValue(property, out var previous))
            {
                if (previous.Value.Length > 16000) throw new InvalidDataException();
                value = previous.Value + "," + value;
            }
            current[property] = (name, value);
        }

        // Remove the original instance when a recurring appointment was moved or cancelled.
        var exceptions = new HashSet<(string, DateTime)>();
        foreach (var fields in events)
        {
            if (fields.TryGetValue("RECURRENCE-ID", out var recurrence) && fields.TryGetValue("UID", out var uid) &&
                TryStart(recurrence, out var original)) exceptions.Add((uid.Value, original.Local()));
        }
        var remaining = 100000;
        foreach (var fields in events)
        {
            if (fields.TryGetValue("STATUS", out var status) && status.Value.Equals("CANCELLED", StringComparison.OrdinalIgnoreCase)) continue;
            if (!fields.TryGetValue("DTSTART", out var dt) || !TryStart(dt, out var origin) ||
                !fields.TryGetValue("SUMMARY", out var title)) { source.skipped++; continue; }
            var summary = Unescape(title.Value);
            var id = fields.TryGetValue("UID", out var uid) ? uid.Value : dt.Value + ":" + summary;
            if (!fields.TryGetValue("RRULE", out var rule))
            {
                var instant = fields.TryGetValue("RECURRENCE-ID", out var rec) ? ":" + rec.Value : "";
                source.Add(origin.Local(), origin.AllDay, summary, "ics:" + id + instant);
                continue;
            }
            if (fields.TryGetValue("EXDATE", out var exclusions))
            {
                foreach (var value in exclusions.Value.Split(','))
                    if (TryStart((exclusions.Name, value), out var excluded)) exceptions.Add((id, excluded.Local()));
            }
            var parts = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var parameter in rule.Value.ToUpperInvariant().Split(';'))
            {
                var pair = parameter.Split('=', 2);
                if (pair.Length == 2) parts[pair[0]] = pair[1];
            }
            var freq = parts.GetValueOrDefault("FREQ");
            if (freq is not ("DAILY" or "WEEKLY" or "MONTHLY" or "YEARLY") ||
                parts.Keys.Any(k => k is not ("FREQ" or "INTERVAL" or "COUNT" or "UNTIL" or "WKST" or "BYDAY")) ||
                parts.ContainsKey("BYDAY") && freq != "WEEKLY")
            {
                // A single explicitly dated instance is safer than guessing a complex series.
                if (!exceptions.Contains((id, origin.Local()))) source.Add(origin.Local(), origin.AllDay, summary, "ics:" + id);
                source.skipped++;
                continue;
            }
            var weekdays = parts.GetValueOrDefault("BYDAY", "").Split(',');
            string[] codes = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
            int weekStart = Math.Max(0, Array.IndexOf(codes, parts.GetValueOrDefault("WKST", "MO")));
            int step = int.TryParse(parts.GetValueOrDefault("INTERVAL"), out var i) && i > 0 ? i : 1;
            int count = int.TryParse(parts.GetValueOrDefault("COUNT"), out var c) ? c : int.MaxValue;
            var limit = DateTime.MaxValue;
            if (parts.TryGetValue("UNTIL", out var until) && TryStart((dt.Name, until), out var stop))
                limit = stop.AllDay ? stop.Local().Date.AddHours(23).AddMinutes(59) : stop.Local();
            var begin = origin.Value;
            var after = last.AddDays(2).ToDateTime(TimeOnly.MinValue);
            if (begin >= after || begin.Year < 1800) continue;
            var date = begin;
            if (count == int.MaxValue)
            {
                var horizon = first.AddDays(-2).ToDateTime(TimeOnly.MinValue).Add(begin.TimeOfDay);
                if (date < horizon) date = horizon;
            }
            for (; date < after && count > 0; date = date.AddDays(1))
            {
                if (--remaining < 0) throw new InvalidDataException();
                var days = (date - begin).Days;
                var matches = freq switch
                {
                    "DAILY" => days % step == 0,
                    "WEEKLY" => (days + ((int)begin.DayOfWeek + 7 - weekStart) % 7) / 7 % step == 0 &&
                        (parts.ContainsKey("BYDAY") ? weekdays.Contains(codes[(int)date.DayOfWeek]) : date.DayOfWeek == begin.DayOfWeek),
                    "MONTHLY" => ((date.Year - begin.Year) * 12 + date.Month - begin.Month) % step == 0 && date.Day == begin.Day,
                    _ => (date.Year - begin.Year) % step == 0 && date.Month == begin.Month && date.Day == begin.Day
                };
                if (!matches && date != begin) continue;
                var local = origin.Local(date);
                if (local > limit) break;
                count--;
                if (!exceptions.Contains((id, local)))
                    source.Add(local, origin.AllDay, summary, "ics:" + id + ":" + date.ToString("yyyyMMddTHHmmss", Invariant));
            }
        }
        return source.Result();
    }

    private readonly record struct CalendarStart(DateTime Value, bool AllDay, TimeZoneInfo? Zone)
    {
        public DateTime Local(DateTime? candidate = null)
        {
            var date = candidate ?? Value;
            if (Zone == null) return date;
            // A repeated wall-clock time in the spring gap advances to the next valid local minute.
            while (Zone.IsInvalidTime(date)) date = date.AddMinutes(1);
            return TimeZoneInfo.ConvertTime(date, Zone, TimeZoneInfo.Local);
        }
    }

    private static bool TryStart((string Name, string Value) field, out CalendarStart start)
    {
        start = default;
        var raw = field.Value.Trim();
        bool utc = raw.EndsWith('Z'), allDay = raw.Length == 8;
        if (!DateTime.TryParseExact(utc ? raw[..^1] : raw, ["yyyyMMdd", "yyyyMMdd'T'HHmm", "yyyyMMdd'T'HHmmss"],
            Invariant, DateTimeStyles.None, out var date)) return false;
        TimeZoneInfo? zone = utc ? TimeZoneInfo.Utc : null;
        if (!utc && !allDay)
        {
            var tz = field.Name.Split(';').FirstOrDefault(s => s.StartsWith("TZID=", StringComparison.OrdinalIgnoreCase));
            if (tz != null && !TimeZoneInfo.TryFindSystemTimeZoneById(tz[5..].Trim('"'), out zone)) return false;
        }
        start = new(date, allDay, zone);
        return true;
    }

    private static string Unescape(string value)
    {
        var result = new StringBuilder();
        for (int i = 0; i < value.Length; i++)
        {
            char ch = value[i];
            if (ch == '\\' && i + 1 < value.Length)
            {
                ch = value[++i];
                if (ch is 'n' or 'N') ch = ' ';
            }
            result.Append(ch);
        }
        return result.ToString();
    }
}
