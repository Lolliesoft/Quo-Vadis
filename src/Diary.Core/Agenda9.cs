using System.Globalization;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    // A fixed city keeps its wall-clock appointment when the phone changes zones.
    // Preserve a saved city on devices with an older zone database.
    private static TimeZoneInfo AppointmentZone(Entry row, TimeZoneInfo local)
    {
        if (row.Detail?.TimeZone is not string id) return local;
        return TimeZoneInfo.TryFindSystemTimeZoneById(id, out var zone) ? zone : local;
    }

    private static bool CustomAlert(Entry row) =>
        row.Detail?.Alerts?.Length > 0 || row.Detail?.TravelMinutes > 0;

    private static bool NextCharge(JsonElement row, DateOnly from, out DateOnly charge)
    {
        charge = default;
        static string? Field(JsonElement obj, string key) =>
            obj.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
        static bool Date(string? text, out DateOnly date) => DateOnly.TryParseExact(text, "yyyy-MM-dd",
            CultureInfo.InvariantCulture, DateTimeStyles.None, out date);
        if (row.ValueKind != JsonValueKind.Object || !Date(Field(row,"date"),out var first) ||
            first < FirstMonday || first > LastMonday.AddDays(6)) return false;
        var stop = Date(Field(row, "until"), out var end) ? end : LastMonday.AddDays(6);
        var cadence = Field(row,"cadence");
        int n = cadence switch
        {
            "week" => (from.DayNumber-first.DayNumber)/7,
            "fortnight" => (from.DayNumber-first.DayNumber)/14,
            "month" => (from.Year-first.Year)*12 + from.Month-first.Month,
            "year" => from.Year-first.Year,
            _ => 0
        };
        var paid = new HashSet<string>();
        if (row.TryGetProperty("paid",out var dates) && dates.ValueKind == JsonValueKind.Array)
            foreach (var d in dates.EnumerateArray())
                if (d.ValueKind == JsonValueKind.String) paid.Add(d.GetString()!);
        // Anchor to the original day: January 31 -> February 28 -> March 31.
        for (int i = Math.Max(0,n); ; i++)
        {
            charge = cadence switch
            {
                "week" => first.AddDays(7*i), "fortnight" => first.AddDays(14*i),
                "month" => first.AddMonths(i), "year" => first.AddYears(i), _ => first
            };
            if (charge > stop || charge > LastMonday.AddDays(6)) return false;
            if (charge >= from && !paid.Contains(Day(charge))) return true;
            if (cadence is not ("week" or "fortnight" or "month" or "year")) return false;
        }
    }

    // Read only the settings relevant to this alarm. Never place amounts,
    // names, or any writing in Android's alarm intents or delivery ledger.
    private static bool ExtraPlan9(SqliteCommand command, DateTimeOffset now, TimeZoneInfo zone,
        ReminderSettings settings, DateOnly today, List<Entry> entries, HashSet<string> delivered, List<Reminder> results)
    {
        command.CommandText = "SELECT json_extract(prefs,'$.alerts9'), json_extract(prefs,'$.money9.rows'), json_extract(prefs,'$.archives') FROM diary_info WHERE id=1";
        using var reader = command.ExecuteReader();
        if (!reader.Read() || reader.IsDBNull(0) && reader.IsDBNull(1)) return false;
        using var alerts = JsonDocument.Parse(reader.GetValue(0) as string ?? "{}");
        using var finances = JsonDocument.Parse(reader.GetValue(1) as string ?? "[]");
        using var archives = JsonDocument.Parse(reader.GetValue(2) as string ?? "{}");
        bool Archived(int year) => archives.RootElement.ValueKind == JsonValueKind.Object &&
            archives.RootElement.TryGetProperty(Math.Max(2027,year).ToString(CultureInfo.InvariantCulture),out _);
        bool Flag(string name) => alerts.RootElement.ValueKind == JsonValueKind.Object &&
            alerts.RootElement.TryGetProperty(name,out var v) && v.ValueKind == JsonValueKind.True;
        if(Flag("briefing"))
        {
            var minute=alerts.RootElement.TryGetProperty("briefAt",out var at12) && at12.TryGetInt32(out int m12) &&
                m12 is >=0 and <720 ? m12 : 480;
            var date=today<FirstMonday ? FirstMonday : today;
            for(;date<=LastMonday.AddDays(6);date=date.AddDays(1))
            {
                var due=LocalTime(date,TimeOnly.MinValue.AddMinutes(minute),zone);
                if(Archived(date.Year)||now>due.AddHours(2)||delivered.Contains(Day(date)+"/brief12"))continue;
                var monday=date.AddDays(-(((int)date.DayOfWeek+6)%7));
                var rows=entries.Where(e=>e.Detail?.Private!=true && !e.Carried && !e.Done && e.EventKind==null).ToList();
                int focus=rows.Count(e=>e.Key==Day(date)+"/priority" || Occurs(e,date,"/priority"));
                int tasks=rows.Count(e=>e.Key==Day(monday)+"/note2");
                int visits=rows.Count(e=>e.Key.Length==16 && e.Key[13]==':' &&
                    (e.Key[..10]==Day(date) || Occurs(e,date,e.Key[10..])));
                results.Add(new Reminder(Day(date)+"/brief12",due,"Morning briefing",
                    $"{visits} {(visits==1?"appointment":"appointments")} · {focus} Focus · {tasks} weekly {(tasks==1?"task":"tasks")}"));
                if(due>now)break;
            }
        }
        bool digest = Flag("digest"), open = Flag("open");
        if (digest || open)
        {
            int minute = alerts.RootElement.TryGetProperty("at",out var at) && at.ValueKind == JsonValueKind.Number &&
                at.TryGetInt32(out int m) && m is >= 0 and < 1440 ? m : settings.MorningMinutes;
            var day = today < FirstMonday ? FirstMonday : today;
            DateTimeOffset Due(DateOnly d) => LocalTime(d,TimeOnly.MinValue.AddMinutes(minute),zone);
            if (now > Due(day).AddHours(2) || delivered.Contains(Day(day)+"/digest9")) day = day.AddDays(1);
            // Return one future wake-up even when today's notification is due now.
            for (; day <= LastMonday.AddDays(6); day = day.AddDays(1))
            {
                if (Archived(day.Year) || delivered.Contains(Day(day)+"/digest9")) continue;
                int count = 0;
                string key = Day(day)+"/priority";
                foreach (var e in entries)
                {
                    if (e.Detail?.Private == true || e.EventKind != null || e.Carried) continue;
                    if (digest && Occurs(e,day,"/priority")) { count++; continue; }
                    if (e.Done || Archived(int.Parse(e.Key.AsSpan(0,4),CultureInfo.InvariantCulture))) continue;
                    bool due = digest && (e.Key == key || e.Detail?.Follow == Day(day) ||
                        e.Detail?.DueReminder == true && e.Detail.Deadline == Day(day));
                    bool behind = open && (e.Detail?.Deadline is string deadline && ParseDay(deadline) < day ||
                        e.Detail?.Follow is string follow && ParseDay(follow) < day);
                    if (due || behind) count++;
                }
                // Empty wake-ups recalculate tomorrow's membership after a quiet day.
                results.Add(new Reminder(Day(day)+"/digest9",Due(day),"Daily digest",
                    count == 0 ? "" : count == 1 ? "1 open item to review." : $"{count} open items to review."));
                if (Due(day) > now) break;
            }
        }
        if (finances.RootElement.ValueKind == JsonValueKind.Array)
        {
            var byDate = new Dictionary<DateOnly,int>();
            foreach (var row in finances.RootElement.EnumerateArray())
            {
                if (row.ValueKind != JsonValueKind.Object || !row.TryGetProperty("lead",out var value) ||
                    value.ValueKind != JsonValueKind.Number || !value.TryGetInt32(out int lead) || lead is not (0 or 1 or 3 or 7)) continue;
                var next = today < FirstMonday ? FirstMonday : today;
                while (NextCharge(row,next.AddDays(lead),out var due))
                {
                    var day = due.AddDays(-lead);
                    var time = LocalTime(day,TimeOnly.MinValue.AddMinutes(settings.MorningMinutes),zone);
                    if (!Archived(due.Year) && !Archived(day.Year) && now <= time.AddHours(2) && !delivered.Contains(Day(day)+"/money9"))
                    {
                        byDate[day] = byDate.GetValueOrDefault(day)+1;
                        if (time > now) break;
                    }
                    next=day.AddDays(1);
                }
            }
            foreach (var (day,count) in byDate)
                results.Add(new Reminder(Day(day)+"/money9",
                    LocalTime(day,TimeOnly.MinValue.AddMinutes(settings.MorningMinutes),zone),
                    "Money planner",count == 1 ? "You have a payment to review." : $"{count} payments to review."));
        }
        return digest;
    }
}
