using System.Globalization;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

public sealed record DiaryItem(string Id, string Key, string Text, bool Priority, bool Done, bool Carried, bool IsEvent = false);

public sealed partial class DiaryStore
{
    private static string Day(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static string CheckBody(string? value, Slot kind)
    {
        string body = value?.Trim() ?? "";
        int limit = kind == Slot.Note ? 240 : 80;
        if (body.Length == 0 || body.Length > limit || body.Contains('\0'))
            throw new InputError($"Enter between 1 and {limit} characters.");
        return body;
    }

    private static SqliteCommand Mutation(SqliteCommand parent)
    {
        var child = parent.Connection!.CreateCommand();
        child.Transaction = parent.Transaction;
        child.Parameters.AddWithValue("$now", parent.Parameters["$now"].Value);
        return child;
    }

    private static int CarryOne(SqliteCommand parent, string key, string id, DateOnly target)
    {
        if (target > LastMonday.AddDays(6)) throw new InputError("No later page is available.");
        var row = Resolve(ReadEntries(parent), new Selection(key,id));
        if (row.Done || row.Carried) return 0;
        if (!Occurs(row,target,key[10..]))
            WriteEntry(parent,CarriedCopy(row, key[..10], Day(target)+key[10..], Now(parent)));
        WriteEntry(parent,row with { Carried=true, CarriedTo=Day(target) });
        return 1;
    }

    private static int CarryMany(SqliteCommand command, Request request, DateOnly monday)
    {
        if (monday >= LastMonday) throw new InputError("There is no following week in this diary.");
        bool legacy = request.Op == "carryWeek";
        var selected = new HashSet<string>(request.Ids ?? []);
        int count = 0;
        foreach (var row in ReadEntries(command))
        {
            if (row.Done || row.Carried || !legacy && !selected.Contains(row.Id)) continue;
            var (kind, date) = ParseKey(row.Key);
            if (date < monday || date >= monday.AddDays(7)) continue;
            bool daily = row.Key.EndsWith("/priority", StringComparison.Ordinal);
            if (kind != Slot.Note && (legacy || !daily)) continue;
            var target = (request.ToMonday ? monday : date).AddDays(7);
            count += CarryOne(command, row.Key, row.Id, target);
        }
        return count;
    }

    private static bool ValidUid(string? uid) => !string.IsNullOrWhiteSpace(uid) && uid.Length <= 512 && !uid.Contains('\0');

    private static int Import(SqliteCommand parent, ImportItem[]? items)
    {
        if (items == null || items.Length > 5000) throw new InputError("Choose up to 5,000 calendar events.");
        var existing = ReadEntries(parent);
        var uids = existing.Where(e => e.CalendarUid != null).Select(e => e.CalendarUid!).ToHashSet();
        var slots = existing.Select(e => e.Key).ToHashSet();
        var seen = existing.Select(e => (e.Key, e.Text.ToUpperInvariant())).ToHashSet();
        var series = existing.Where(e => e.Repeat != null).ToList();
        int count = 0;
        foreach (var item in items)
        {
            if (item?.Key == null || (item.CalendarUid ?? item.Uid) is not string uid || !ValidUid(uid))
                throw new InputError("Missing calendar event ID.");
            var (kind, day) = ParseKey(item.Key);
            var body = CheckBody(item.Text, kind);
            var repeat = Rule(item.Repeat);
            if (kind != Slot.Appointment && (!item.Key.EndsWith("/priority", StringComparison.Ordinal) || repeat != null))
                throw new InputError("Choose an appointment or a daily item.");
            if (uids.Contains(uid) || !seen.Add((item.Key, body.ToUpperInvariant()))) continue;
            if (kind == Slot.Appointment &&
                (slots.Contains(item.Key) || Booked(existing, new Entry("",item.Key,body,false,false,false,0),day)
                    || series.Any(s => Occurs(s, day, item.Key[10..])))) continue;
            using var command = Mutation(parent);
            command.CommandText = """
                INSERT INTO entries(slot,body,priority,reminder_since_ms,calendar_uid,repeat_rule)
                VALUES($slot,$body,$priority,$now,$uid,$repeat)
                """;
            command.Parameters.AddWithValue("$slot", item.Key);
            command.Parameters.AddWithValue("$body", body);
            command.Parameters.AddWithValue("$priority", item.Priority || kind == Slot.Priority);
            command.Parameters.AddWithValue("$uid", uid);
            command.Parameters.AddWithValue("$repeat", (object?)repeat ?? DBNull.Value);
            count += command.ExecuteNonQuery();
            slots.Add(item.Key);
            uids.Add(uid);
            if (repeat != null) series.Add(new Entry("", item.Key, body, item.Priority, false, false, 0, repeat));
        }
        return count;
    }

    private static string? Rule(string? value) => value switch
    {
        null or "" or "Never" => null,
        "Daily" or "Weekly" or "Fortnightly" or "Monthly" or "Yearly" or
            "First" or "Second" or "Third" or "Fourth" or "Last" => value,
        _ => throw new InputError("Choose a valid repeat interval.")
    };

    // A real appointment always wins. Two repeating templates at the same
    // time use the oldest series first, matching the diary page renderer.
    private static bool Occurs(Entry series, DateOnly day, string suffix)
    {
        if (series.Repeat == null || !series.Key.EndsWith(suffix, StringComparison.Ordinal)) return false;
        var start = ParseDay(series.Key[..10]);
        if (day <= start || day > LastMonday.AddDays(6) ||
            series.Detail?.Until is string until && day > ParseDay(until)) return false;
        bool matches = series.Repeat switch
        {
            "Daily" => true,
            "Weekly" => day.DayOfWeek == start.DayOfWeek,
            "Fortnightly" => (day.DayNumber - start.DayNumber) % 14 == 0,
            "Monthly" => day.Day == start.Day,
            "First" => day.DayOfWeek == start.DayOfWeek && day.Day <= 7,
            "Second" => day.DayOfWeek == start.DayOfWeek && day.Day is >= 8 and <= 14,
            "Third" => day.DayOfWeek == start.DayOfWeek && day.Day is >= 15 and <= 21,
            "Fourth" => day.DayOfWeek == start.DayOfWeek && day.Day is >= 22 and <= 28,
            "Last" => day.DayOfWeek == start.DayOfWeek && day.AddDays(7).Month != day.Month,
            "Yearly" => day.Day == start.Day && day.Month == start.Month,
            _ => false
        };
        return matches && series.Skip?.Contains(Day(day)) != true;
    }

    public List<DiaryItem> ReadRange(DateOnly first, DateOnly last) => Transact(command =>
    {
        var entries = ReadEntries(command);
        var occupied = new HashSet<string>(entries.Select(e => e.Key));
        var result = new List<DiaryItem>();
        if (first < FirstMonday) first = FirstMonday;
        if (last > LastMonday.AddDays(6)) last = LastMonday.AddDays(6);
        foreach (var row in entries)
        {
            var day = ParseKey(row.Key).Date;
            if (day >= first && day <= last)
                result.Add(new DiaryItem(row.Id, row.Key, row.Text, row.Priority, row.Done, row.Carried, row.EventKind != null));
            if (row.Repeat == null) continue;
            string suffix = row.Key[10..];
            for (var d = first; d <= last; d = d.AddDays(1))
            {
                if (!Occurs(row, d, suffix)) continue;
                string key = Day(d) + suffix;
                if (!suffix.Contains(':') || occupied.Add(key))
                    result.Add(new DiaryItem(row.Id, key, row.Text, row.Priority, false, false, row.EventKind != null));
            }
        }
        return result.OrderBy(r => r.Key, StringComparer.Ordinal).ToList();
    });

}
