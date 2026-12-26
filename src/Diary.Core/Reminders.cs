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
        if (settings.MorningMinutes is < 0 or >= 1440 || settings.LeadMinutes is not (0 or 5 or 10 or 15 or 30 or 60))
            throw new ArgumentOutOfRangeException(nameof(settings), "Choose a valid reminder time and lead time.");

        Transact(command =>
        {
            command.CommandText = """
                INSERT OR REPLACE INTO reminder_settings (id, priorities, monday, morning_minutes, lead_minutes)
                VALUES (1, $priorities, $monday, $morning, $lead)
                """;
            command.Parameters.AddWithValue("$priorities", settings.Priorities);
            command.Parameters.AddWithValue("$monday", settings.Monday);
            command.Parameters.AddWithValue("$morning", settings.MorningMinutes);
            command.Parameters.AddWithValue("$lead", settings.LeadMinutes);
            return command.ExecuteNonQuery();
        });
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
        command.CommandText = """
            SELECT slot, body, reminder_since_ms FROM entries
            WHERE (priority = 1 AND done = 0) OR slot GLOB '*/note[0-3]'
            ORDER BY slot, id
            """;
        using var reader = command.ExecuteReader();
        while (reader.Read())
        {
            var key = reader.GetString(0);
            if (delivered.Contains(key)) continue;
            var (kind, date) = ParseKey(key);
            if (kind == Slot.Note ? !settings.Monday : !settings.Priorities) continue;
            var since = DateTimeOffset.FromUnixTimeMilliseconds(reader.GetInt64(2));

            if (kind == Slot.Appointment)
            {
                var time = TimeOnly.ParseExact(key[11..], "HH:mm", CultureInfo.InvariantCulture);
                var start = LocalTime(date, time, zone);
                if (since > start || now > start.AddMinutes(15)) continue;
                var when = start.AddMinutes(-settings.LeadMinutes);
                // Marking an imminent appointment Priority still gives a timely reminder.
                if (since > when) when = TimeZoneInfo.ConvertTime(since, zone);
                var title = "Priority · " + time.ToString("h:mm tt", CultureInfo.InvariantCulture);
                result.Add(new Reminder(key, when, title, reader.GetString(1)));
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
                group.Items.Add(reader.GetString(1));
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
            var title = group.Prefix + (group.Items.Count == 1 ? " priority" : $" priorities · {group.Items.Count}");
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

    private static DateTimeOffset LocalTime(DateOnly day, TimeOnly time, TimeZoneInfo zone)
    {
        var local = day.ToDateTime(time);
        // Spring forward to the first valid minute. In autumn take the earlier occurrence once.
        while (zone.IsInvalidTime(local)) local = local.AddMinutes(1);
        var offset = zone.IsAmbiguousTime(local) ? zone.GetAmbiguousTimeOffsets(local).Max() : zone.GetUtcOffset(local);
        return new DateTimeOffset(local, offset);
    }
}
