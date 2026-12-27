using System.Globalization;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

public sealed record ReminderSettings(bool Priorities = true, bool Monday = true,
    int MorningMinutes = 480, int LeadMinutes = 15);

public sealed record Reminder(string Key, DateTimeOffset When, string Title, string Body);

public sealed partial class DiaryStore
{
    private static readonly string[] Categories = ["Phone", "Email", "To do", "Notes"];

    public ReminderSettings GetReminderSettings() => Transact(ReadSettings);

    private static ReminderSettings ReadSettings(SqliteCommand command)
    {
        command.CommandText = "SELECT priorities, monday, morning_minutes, lead_minutes FROM reminder_settings";
        using var reader = command.ExecuteReader();
        return reader.Read()
            ? new ReminderSettings(reader.GetBoolean(0), reader.GetBoolean(1), reader.GetInt32(2), reader.GetInt32(3))
            : new ReminderSettings();
    }

    public void SaveReminderSettings(ReminderSettings settings)
    {
        CheckSettings(settings);
        Transact(command =>
        {
            WriteSettings(command, settings);
            return true;
        });
    }

    private static void CheckSettings(ReminderSettings settings)
    {
        if (settings.MorningMinutes is < 0 or >= 1440 || settings.LeadMinutes is not (0 or 5 or 10 or 15 or 30 or 60))
            throw new ArgumentOutOfRangeException(nameof(settings), "Choose a valid reminder time and lead time.");
    }

    private static void WriteSettings(SqliteCommand command, ReminderSettings settings)
    {
        command.CommandText = """
            INSERT OR REPLACE INTO reminder_settings (id, priorities, monday, morning_minutes, lead_minutes)
            VALUES (1, $priorities, $monday, $morning, $lead)
            """;
        command.Parameters.AddWithValue("$priorities", settings.Priorities);
        command.Parameters.AddWithValue("$monday", settings.Monday);
        command.Parameters.AddWithValue("$morning", settings.MorningMinutes);
        command.Parameters.AddWithValue("$lead", settings.LeadMinutes);
        command.ExecuteNonQuery();
    }

    /// <summary>Claim a slot once, even if two receivers wake up at the same time.</summary>
    public bool MarkDelivered(string key) => Transact(command =>
    {
        command.CommandText = "INSERT OR IGNORE INTO delivered (slot) VALUES ($key)";
        command.Parameters.AddWithValue("$key", key);
        return command.ExecuteNonQuery() == 1;
    });

    /// <summary>Rebuild from the current pages and local clock, including recent alerts delayed by Android.</summary>
    public List<Reminder> GetReminders(DateTimeOffset now, TimeZoneInfo zone) => Transact(command =>
    {
        var settings = ReadSettings(command);
        var result = new List<Reminder>();
        if (!settings.Priorities && !settings.Monday) return result;

        var delivered = new HashSet<string>();
        command.CommandText = "SELECT slot FROM delivered";
        using (var history = command.ExecuteReader())
            while (history.Read()) delivered.Add(history.GetString(0));

        // Filter each priority against its own creation time before grouping. Keep list
        // items in entry order and the Monday categories in printed page order.
        var priorities = new Dictionary<string, (DateTimeOffset When, string Prefix, List<string> Items)>();
        var reviews = new Dictionary<string, List<string>>();
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
        var entries = ReadEntries(command);
        var occurrences = UpcomingOccurrences(entries, today, delivered, settings);
        foreach (var row in entries.Concat(occurrences).OrderBy(e => e.Key, StringComparer.Ordinal))
        {
            var key = row.Key;
            if (row.Carried || row.Done || !row.Priority && !key.Contains("/note", StringComparison.Ordinal)) continue;
            if (row.EventKind == null && delivered.Contains(key)) continue;
            var (kind, date) = ParseKey(key);
            if (kind == Slot.Note ? !settings.Monday : !settings.Priorities) continue;
            var since = DateTimeOffset.FromUnixTimeMilliseconds(row.Since);

            if (row.EventKind != null)
            {
                if (row.AlertDays is not int lead || lead < 0) continue;
                var identifier = key[..10] + "/event" + row.Id;
                var at = LocalTime(date.AddDays(-lead), TimeOnly.MinValue.AddMinutes(settings.MorningMinutes), zone);
                if (delivered.Contains(identifier) || since > at || now > at.AddHours(2)) continue;
                result.Add(new Reminder(identifier, at, row.EventKind + " · " + date.ToString("ddd d MMM", CultureInfo.InvariantCulture), row.Text));
                continue;
            }
            if (kind == Slot.Appointment)
            {
                var time = TimeOnly.ParseExact(key[11..], "HH:mm", CultureInfo.InvariantCulture);
                var start = LocalTime(date, time, zone);
                if (since > start || now > start.AddMinutes(15)) continue;
                var when = start.AddMinutes(-settings.LeadMinutes);
                // Marking an imminent appointment Priority still gives a timely reminder.
                if (since > when) when = TimeZoneInfo.ConvertTime(since, zone);
                var title = "Dominant · " + time.ToString("h:mm tt", CultureInfo.InvariantCulture);
                result.Add(new Reminder(key, when, title, row.Text));
                continue;
            }

            var morning = LocalTime(date, TimeOnly.MinValue.AddMinutes(settings.MorningMinutes), zone);
            if (since > morning || now > morning.AddHours(2)) continue;
            if (kind == Slot.Priority)
            {
                if (!priorities.TryGetValue(key, out var group))
                {
                    var prefix = key.EndsWith("/month", StringComparison.Ordinal)
                        ? date.ToString("MMMM", CultureInfo.InvariantCulture) : "Daily";
                    priorities[key] = group = (morning, prefix, []);
                }
                group.Items.Add(row.Text);
                continue;
            }

            var review = key[..10] + "/review";
            if (delivered.Contains(review)) continue;
            if (!reviews.TryGetValue(review, out var categories))
                reviews[review] = categories = [];
            var category = Categories[key[^1] - '0'];
            if (!categories.Contains(category)) categories.Add(category);
        }

        foreach (var (key, group) in priorities)
        {
            var title = group.Prefix + (group.Items.Count == 1 ? " Dominant" : $" Dominant · {group.Items.Count}");
            result.Add(new Reminder(key, group.When, title, string.Join("\n", group.Items)));
        }
        foreach (var (key, categories) in reviews)
        {
            var when = LocalTime(ParseDay(key[..10]), TimeOnly.MinValue.AddMinutes(settings.MorningMinutes), zone);
            result.Add(new Reminder(key, when, "This week", string.Join(", ", categories)));
        }
        result.Sort((a, b) => a.When == b.When ? string.CompareOrdinal(a.Key, b.Key) : a.When.CompareTo(b.When));
        return result;
    });

    // Android queues one alarm. Include today's possible late delivery and only
    // the next real future occurrence, then recompute when that alarm fires.
    private static IEnumerable<Entry> UpcomingOccurrences(List<Entry> entries, DateOnly today,
        HashSet<string> delivered, ReminderSettings settings)
    {
        var series = entries.Where(e => e.Repeat != null).ToList();
        if (!series.Any(e => (e.Priority && settings.Priorities || e.Key.Contains("/note") && settings.Monday)
            && ParseDay(e.Key[..10]) <= today)) yield break;
        var occupied = entries.Select(e => e.Key).ToHashSet();
        var last = LastMonday.AddDays(6);
        // A birthday can alert a week ahead. Look past the next booked time
        // until even the longest lead cannot precede the next alarm.
        for (var day = today < FirstMonday ? FirstMonday : today; day <= last; day = day.AddDays(1))
        {
            foreach (var row in series)
            {
                var suffix = row.Key[10..];
                if (!Occurs(row, day, suffix)) continue;
                var key = Day(day) + suffix;
                if (suffix.Contains(':') && !occupied.Add(key)) continue;
                bool note = suffix.StartsWith("/note", StringComparison.Ordinal);
                if (note ? !settings.Monday : !row.Priority || !settings.Priorities) continue;
                string token = note ? Day(day) + "/review" : row.EventKind == null ? key : Day(day) + "/event" + row.Id;
                if (delivered.Contains(token) || row.AlertDays == -1) continue;
                yield return row with { Key = key, Done = false, Carried = false, CarriedTo = null };
                var due = day.AddDays(-(row.AlertDays ?? 0));
                if (due > today && due.AddDays(7) < last) last = due.AddDays(7);
            }
        }
    }

    private static DateTimeOffset LocalTime(DateOnly day, TimeOnly time, TimeZoneInfo zone)
    {
        var local = day.ToDateTime(time);
        // Spring forward to the first valid minute. In autumn take the earlier occurrence once.
        while (zone.IsInvalidTime(local)) local = local.AddMinutes(1);
        var offset = zone.IsAmbiguousTime(local) ? zone.GetAmbiguousTimeOffsets(local).Max() : zone.GetUtcOffset(local);
        return new DateTimeOffset(local, offset);
    }
}
