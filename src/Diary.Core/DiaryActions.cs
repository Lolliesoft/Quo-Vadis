using System.Globalization;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

public sealed record DiaryItem(string Id, string Key, string Text, bool Priority, bool Done, bool Carried);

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
        using var command = Mutation(parent);
        command.Parameters.AddWithValue("$slot", key);
        command.Parameters.AddWithValue("$id", id);
        command.Parameters.AddWithValue("$target", Day(target));
        command.CommandText = """
            INSERT INTO entries(slot, body, priority, reminder_since_ms)
            SELECT $target || substr(slot, 11), body, priority, $now FROM entries
            WHERE slot=$slot AND id=$id AND done=0 AND carried=0
            """;
        if (command.ExecuteNonQuery() == 0) return 0;
        command.CommandText = "UPDATE entries SET carried=1, carried_to=$target WHERE id=$id";
        return command.ExecuteNonQuery();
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
                (slots.Contains(item.Key) || series.Any(s => Occurs(s, day, item.Key[10..])))) continue;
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
        "Daily" or "Weekly" or "Monthly" or "Yearly" => value,
        _ => throw new InputError("Choose a valid repeat interval.")
    };

    // A real appointment always wins. Two repeating templates at the same
    // time use the oldest series first, matching the diary page renderer.
    private static bool Occurs(Entry series, DateOnly day, string suffix)
    {
        if (series.Repeat == null || !series.Key.EndsWith(suffix, StringComparison.Ordinal)) return false;
        var start = ParseDay(series.Key[..10]);
        if (day <= start || day > LastMonday.AddDays(6)) return false;
        bool matches = series.Repeat switch
        {
            "Daily" => true,
            "Weekly" => day.DayOfWeek == start.DayOfWeek,
            "Monthly" => day.Day == start.Day,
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
                result.Add(new DiaryItem(row.Id, row.Key, row.Text, row.Priority, row.Done, row.Carried));
            if (row.Repeat == null) continue;
            string suffix = row.Key[10..];
            for (var d = first; d <= last; d = d.AddDays(1))
            {
                if (!Occurs(row, d, suffix)) continue;
                string key = Day(d) + suffix;
                if (occupied.Add(key))
                    result.Add(new DiaryItem(row.Id, key, row.Text, row.Priority, false, false));
            }
        }
        return result.OrderBy(r => r.Key, StringComparer.Ordinal).ToList();
    });

    private static int SaveAppointment(SqliteCommand command, Request request)
    {
        string source = request.Key!, target = request.Dest ?? source;
        var (kind, day) = ParseKey(target);
        if (kind != Slot.Appointment) throw new InputError("Choose an appointment time.");
        var entries = ReadEntries(command);
        var existing = entries.Find(e => e.Key == source);
        if (request.Id != null && request.Id != existing?.Id)
            throw new InputError("This appointment has changed. Reopen the week.");
        if (source != target && request.Id == null && existing != null)
            throw new InputError("Reopen the appointment before moving it.");
        if (existing == null || source != target)
        {
            if (entries.Any(e => e.Key == target || e.Id != existing?.Id && Occurs(e, day, target[10..])))
                throw new InputError("This time is already booked.");
        }
        var repeat = request.Repeat == null ? existing?.Repeat : Rule(request.Repeat);
        bool priority = request.Priority ?? existing?.Priority ?? false;
        command.Parameters.AddWithValue("$text", CheckBody(request.Text, Slot.Appointment));
        command.Parameters.AddWithValue("$target", target);
        command.Parameters.AddWithValue("$priority", priority);
        command.Parameters.AddWithValue("$rule", (object?)repeat ?? DBNull.Value);
        if (existing == null)
            command.CommandText = """
                INSERT INTO entries(slot, body, priority, reminder_since_ms, repeat_rule)
                VALUES($target, $text, $priority, $now, $rule)
                """;
        else
        {
            command.Parameters.AddWithValue("$id", existing.Id);
            command.CommandText = """
                UPDATE entries SET body=$text, slot=$target, priority=$priority, repeat_rule=$rule,
                    skip_json=CASE WHEN $rule IS NULL THEN NULL ELSE skip_json END,
                    reminder_since_ms=CASE WHEN (priority=0 AND $priority=1) OR slot!=$target
                        THEN $now ELSE reminder_since_ms END WHERE id=$id
                """;
        }
        return command.ExecuteNonQuery();
    }

    private static int ChangeOccurrence(SqliteCommand command, Request request, Slot kind)
    {
        if (kind != Slot.Appointment || request.Op is not ("save" or "delete") || request.Id != null)
            throw new InputError("Choose a repeating appointment.");
        var key = request.Key!;
        var day = ParseDay(key[..10]);
        var entries = ReadEntries(command);
        var source = entries.Find(e => Occurs(e, day, key[10..]));
        if (source == null || source.Id != request.SeriesId || entries.Any(e => e.Key == key))
            throw new InputError("This occurrence has changed. Reopen the week.");
        string[] skip = [..source.Skip ?? [], key[..10]];
        using (var update = Mutation(command))
        {
            update.CommandText = "UPDATE entries SET skip_json=$skip WHERE id=$id";
            update.Parameters.AddWithValue("$skip", JsonSerializer.Serialize(skip, DiaryJson.Default.StringArray));
            update.Parameters.AddWithValue("$id", source.Id);
            update.ExecuteNonQuery();
        }
        if (request.Op == "delete") return 1;
        return SaveAppointment(command, request with { Priority = request.Priority ?? source.Priority });
    }
}
