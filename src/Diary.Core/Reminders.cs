using System.Globalization;
using System.Text.Json.Serialization;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ReminderSettings(bool Priorities = true, bool Monday = true,
    int MorningMinutes = 480, int LeadMinutes = 15);

public sealed record Reminder(string Key, DateTimeOffset When, string Title, string Body);

public sealed partial class DiaryStore
{
    private static readonly (string Slot, string Label)[] WeeklyLists =
        [("note2", "To do"), ("note3", "Notes"), ("note0", "Phone"), ("note1", "Email")];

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

    private static bool ValidDetailReminder(string key)
    {
        if (key.Length >= 17 && key[10..] is "/money9" or "/digest9" or "/brief12" or "/planner13") return true;
        if (key.Length <= 16) return false;
        static bool Id(string id) => long.TryParse(id, NumberStyles.None, CultureInfo.InvariantCulture, out long n) && n > 0;
        if (key[10..].StartsWith("/follow", StringComparison.Ordinal)) return Id(key[17..]);
        if (key[10..].StartsWith("/due14", StringComparison.Ordinal)) return Id(key[16..]);
        if (!key[10..].StartsWith("/alert", StringComparison.Ordinal)) return false;
        var parts = key[16..].Split('-');
        return parts.Length == 3 && Id(parts[0]) &&
            TimeOnly.TryParseExact(parts[1], "HHmm", CultureInfo.InvariantCulture, DateTimeStyles.None, out _) &&
            int.TryParse(parts[2], NumberStyles.None, CultureInfo.InvariantCulture, out int lead) && lead <= 10080;
    }

    /// <summary>Rebuild from the current pages and local clock, including recent alerts delayed by Android.</summary>
    public List<Reminder> GetReminders(DateTimeOffset now, TimeZoneInfo zone) => Transact(command =>
    {
        var settings = ReadSettings(command);
        var result = new List<Reminder>();


        var delivered = new HashSet<string>();
        command.CommandText = "SELECT slot FROM delivered";
        using (var history = command.ExecuteReader())
            while (history.Read()) delivered.Add(history.GetString(0));

        // Filter each priority against its own creation time before grouping. Keep list
        // items in entry order and the Monday categories in printed page order.
        var priorities = new Dictionary<string, (DateTimeOffset When, string Prefix, List<string> Items)>();
        var reviews = new Dictionary<string, HashSet<string>>();
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
        command.CommandText = "SELECT json_extract(prefs,'$.weekPlan13.hour') FROM diary_info WHERE id=1";
        if (command.ExecuteScalar() is long hour and (17 or 18 or 19 or 20 or 21))
        {
            var sunday = today.AddDays((7 - (int)today.DayOfWeek) % 7);
            for (int i = 0; i < 2; i++, sunday = sunday.AddDays(7))
            {
                var when = LocalTime(sunday, new TimeOnly((int)hour, 0), zone);
                string key = Day(sunday) + "/planner13";
                if (when < now.AddHours(-2) || sunday < FirstMonday || sunday >= LastMonday || delivered.Contains(key)) continue;
                result.Add(new Reminder(key, when, "Plan next week", "Look back at your week and choose what comes next."));
                break;
            }
        }
        if (!settings.Priorities && !settings.Monday) return result;
        var entries = ReadEntries(command);
        bool digest = settings.Priorities && ExtraPlan9(command, now, zone, settings, today, entries, delivered, result);
        if (settings.Priorities && !digest)
        {
            foreach (var row in entries)
            {
                if (row.Done || row.Carried || row.Detail?.Private == true) continue;
                void MorningAlert(string day, string kind, string title)
                {
                    var at = LocalTime(ParseDay(day), TimeOnly.MinValue.AddMinutes(settings.MorningMinutes), zone);
                    string token = day + "/" + kind + row.Id;
                    if (!delivered.Contains(token) && now <= at.AddHours(2) && DateTimeOffset.FromUnixTimeMilliseconds(row.Since) <= at)
                        result.Add(new Reminder(token, at, title, row.Text));
                }
                if (row.Detail?.Follow is string follow) MorningAlert(follow, "follow", "Follow up");
                // A same-day Focus or follow-up reminder already includes this entry.
                if (row.Detail is { DueReminder: true, Deadline: string deadline } && deadline != row.Detail.Follow &&
                    (row.Key != deadline + "/priority" || row.EventKind != null))
                    MorningAlert(deadline, "due14", "Due today");
            }
        }
        var occurrences = UpcomingOccurrences(entries, today, delivered, settings);
        foreach (var row in entries.Concat(occurrences).OrderBy(e => e.Key, StringComparer.Ordinal))
        {
            if (row.Detail?.Private == true) continue;
            var key = row.Key;
            bool custom = CustomAlert(row);
            if (row.Carried || row.Done || !row.Priority && !custom && !key.Contains("/note", StringComparison.Ordinal)) continue;
            if (row.EventKind == null && !custom && delivered.Contains(key)) continue;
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
                var appointmentZone = AppointmentZone(row,zone);
                var start = LocalTime(date, time, appointmentZone);
                string clock = time.ToString("h:mm tt", CultureInfo.InvariantCulture);
                if (row.Detail?.TimeZone != null) clock += " · " +
                    TimeZoneInfo.ConvertTime(start,zone).ToString("ddd h:mm tt",CultureInfo.InvariantCulture) + " local";
                if (since > start || now > start.AddMinutes(15)) continue;
                if (custom)
                {
                    var leads = new HashSet<int>(row.Detail!.Alerts ?? []);
                    if (leads.Count == 0 && row.Priority) leads.Add(settings.LeadMinutes);
                    if (row.Detail.TravelMinutes is int travel) leads.Add(travel);
                    foreach (var lead in leads)
                    {
                        string token = key[..10] + "/alert" + row.Id + "-" + key[11..13] + key[14..] + "-" +
                            lead.ToString(CultureInfo.InvariantCulture);
                        var at = start.AddMinutes(-lead);
                        if (delivered.Contains(token) || since > at || now > at.AddMinutes(15)) continue;
                        string prefix = row.Detail.TravelMinutes == lead ? "Leave now" : "Appointment";
                        result.Add(new Reminder(token, at, prefix + " · " + clock, row.Text));
                    }
                    continue;
                }
                var when = start.AddMinutes(-settings.LeadMinutes);
                // Marking an imminent appointment Priority still gives a timely reminder.
                if (since > when) when = TimeZoneInfo.ConvertTime(since, zone);
                var title = "Focus · " + clock;
                result.Add(new Reminder(key, when, title, row.Text));
                continue;
            }

            if (digest && key.EndsWith("/priority", StringComparison.Ordinal)) continue;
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
            categories.Add(key[11..]);
        }

        foreach (var (key, group) in priorities)
        {
            var title = group.Prefix + (group.Items.Count == 1 ? " Focus" : $" Focus · {group.Items.Count}");
            result.Add(new Reminder(key, group.When, title, string.Join("\n", group.Items)));
        }
        foreach (var (key, categories) in reviews)
        {
            var when = LocalTime(ParseDay(key[..10]), TimeOnly.MinValue.AddMinutes(settings.MorningMinutes), zone);
            var labels = WeeklyLists.Where(list => categories.Contains(list.Slot)).Select(list => list.Label);
            result.Add(new Reminder(key, when, "This week", string.Join(", ", labels)));
        }
        result.Sort((a, b) => a.When == b.When ? string.CompareOrdinal(a.Key, b.Key) : a.When.CompareTo(b.When));
        return result;
    });

    // Android queues one alarm. Include today's possible late delivery and only
    // the next real future occurrence, then recompute when that alarm fires.
    private static IEnumerable<Entry> UpcomingOccurrences(List<Entry> entries, DateOnly today,
        HashSet<string> delivered, ReminderSettings settings)
    {
        var series = entries.Where(e => e.Repeat != null && e.Detail?.Private != true).ToList();
        if (!series.Any(e => ((e.Priority || CustomAlert(e)) && settings.Priorities || e.Key.Contains("/note") && settings.Monday)
            && ParseDay(e.Key[..10]) <= today)) yield break;
        var occupied = entries.Select(e => e.Key).ToHashSet();
        var last = series.Max(e => e.Detail?.Until == null ? LastMonday.AddDays(6) : ParseDay(e.Detail.Until));
        // A birthday can alert a week ahead. Look past the next booked time
        // until even the longest lead cannot precede the next alarm.
        // Keep the guard and horizon anchored to today, but a city across the
        // date line may still be on yesterday's appointment.
        var from = series.Any(e => e.Detail?.TimeZone != null) ? today.AddDays(-2) : today;
        for (var day = from < FirstMonday ? FirstMonday : from; day <= last; day = day.AddDays(1))
        {
            foreach (var row in series)
            {
                var suffix = row.Key[10..];
                if (!Occurs(row, day, suffix)) continue;
                var key = Day(day) + suffix;
                if (suffix.Contains(':') && !occupied.Add(key)) continue;
                bool note = suffix.StartsWith("/note", StringComparison.Ordinal);
                bool custom = CustomAlert(row);
                if (note ? !settings.Monday : !row.Priority && !custom || !settings.Priorities) continue;
                string token = note ? Day(day) + "/review" : row.EventKind == null ? key : Day(day) + "/event" + row.Id;
                if (!custom && delivered.Contains(token) || row.AlertDays == -1) continue;
                yield return row with { Key = key, Done = false, Carried = false, CarriedTo = null };
                var due = day.AddDays(-(row.AlertDays ?? 0));
                if (due > today && due.AddDays(10) < last) last = due.AddDays(10);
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
