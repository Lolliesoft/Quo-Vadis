using System.Globalization;
using System.Text;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

public sealed record DiaryItem(string Id, string Key, string Text, bool Priority, bool Done, bool Carried, bool IsEvent = false, string? OriginalKey = null);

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
        {
            if (MatchingTask(ReadEntries(parent), Day(target)+key[10..], target, row.Text, row.Detail)) return 0;
            WriteEntry(parent,CarriedCopy(row, key[..10], Day(target)+key[10..], Now(parent)));
        }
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
            var length = ImportedLength9(item, kind);
            if (kind == Slot.Appointment &&
                (slots.Contains(item.Key) || Booked(existing, new Entry("",item.Key,body,false,false,false,0, Duration:length),day)
                    || series.Any(s => Occurs(s, day, item.Key[10..])))) continue;
            var original = item.CalendarId is { } calendar && uid.StartsWith("android:",StringComparison.Ordinal)
                ? Baseline9(item,calendar,body) : null;
            var imported = new Entry("", item.Key, body, item.Priority || kind == Slot.Priority,
                false, false, Now(parent), Repeat: repeat, CalendarUid: uid, Detail: original, Duration: length);
            ValidateEntry(imported,kind,day);
            WriteEntry(parent, imported);
            existing.Add(imported);
            count++;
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

    // A public appointment may still have a reminder in the notification
    // shade when it becomes private. Match only that slot or series.
    public string[] PrivateAlertTags(string[] tags) => Transact(command =>
    {
        var hidden = ReadEntries(command).Where(row => row.Detail?.Private == true).ToList();
        bool Matches(Entry e, string tag)
        {
            if (e.Key == tag) return true;
            if (tag.Length <= 11 || tag[10] != '/') return false;
            var tail = tag[11..];
            if (tail == "event" + e.Id || tail == "follow" + e.Id || tail == "due14" + e.Id ||
                tail.StartsWith("alert" + e.Id + "-",StringComparison.Ordinal)) return true;
            if (e.Repeat == null || !e.Key.EndsWith(tag[10..],StringComparison.Ordinal) ||
                !DateOnly.TryParseExact(tag[..10],"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out var d))
                return false;
            return Occurs(e,d,tag[10..]);
        }
        return tags.Where(tag=>hidden.Any(e=>Matches(e,tag))).ToArray();
    });

    // A single occurrence for the Android share sheet. Never include diary
    // notes, contacts, private entries, alarms or other dates in this file.
    public string? Invitation(string id, string key) => Transact<string?>(command =>
    {
        if (key.Length != 16 || key[10] != '/' || key[13] != ':' ||
            !DateTime.TryParseExact(key,"yyyy-MM-dd/HH:mm",CultureInfo.InvariantCulture,
                DateTimeStyles.None,out var start)) return null;
        var date = DateOnly.FromDateTime(start);
        var entries = ReadEntries(command);
        var item = entries.FirstOrDefault(e => e.Key == key) ??
            entries.FirstOrDefault(e => e.Key.Contains(':') && Occurs(e,date,key[10..]));
        if (item == null || item.Id != id || item.Detail?.Private == true || item.Carried) return null;
        static string Utc(DateTime d) => d.ToUniversalTime().ToString("yyyyMMdd'T'HHmmss'Z'",CultureInfo.InvariantCulture);
        static string Text(string s) => s.Replace("\\","\\\\").Replace(",","\\,").Replace(";","\\;").ReplaceLineEndings("\\n");
        var result = new StringBuilder();
        void Field(string value)
        {
            int bytes = 0;
            foreach (var rune in value.EnumerateRunes())
            {
                if (bytes + rune.Utf8SequenceLength > 75) { result.Append("\r\n "); bytes = 1; }
                result.Append(rune.ToString());
                bytes += rune.Utf8SequenceLength;
            }
            result.Append("\r\n");
        }
        Field("BEGIN:VCALENDAR");
        Field("VERSION:2.0");
        Field("PRODID:-//Chunky Corduroy Studios Inc.//PlanMyWeek//EN");
        Field("CALSCALE:GREGORIAN");
        Field("BEGIN:VEVENT");
        Field("UID:" + item.Id + "-" + Day(date) + "@planmyweek.local");
        Field("DTSTAMP:" + Utc((clock ?? TimeProvider.System).GetUtcNow().UtcDateTime));
        if (item.Detail?.TimeZone != null)
            start = LocalTime(date,TimeOnly.FromDateTime(start),AppointmentZone(item,TimeZoneInfo.Local)).UtcDateTime;
        Field("DTSTART:" + Utc(start));
        Field("DTEND:" + Utc(start.AddMinutes(item.Duration ?? 30)));
        Field("SUMMARY:" + Text(item.Text));
        if (!string.IsNullOrEmpty(item.Detail?.Location)) Field("LOCATION:" + Text(item.Detail.Location));
        Field("END:VEVENT");
        Field("END:VCALENDAR");
        return result.ToString();
    });

    public List<DiaryItem> ReadRange(DateOnly first, DateOnly last, bool skipPrivate = false,
        bool localAppointments = false) => Transact(command =>
    {
        var entries = ReadEntries(command);
        var result = new List<DiaryItem>();
        var min = first; var max = last;
        bool shift = localAppointments && entries.Any(r => r.Detail?.TimeZone != null);
        if (shift)
        {
            first = DateOnly.FromDayNumber(Math.Max(0,first.DayNumber-2));
            last = DateOnly.FromDayNumber(Math.Min(DateOnly.MaxValue.DayNumber,last.DayNumber+2));
        }
        void Add(Entry row,string key,DateOnly date,bool done,bool carried)
        {
            string? original = null;
            if (shift && row.Detail?.TimeZone != null && key.Contains(':'))
            {
                original = key;
                var time = TimeOnly.ParseExact(key[11..],"HH:mm",CultureInfo.InvariantCulture);
                var at = LocalTime(date,time,AppointmentZone(row,TimeZoneInfo.Local)).LocalDateTime;
                key = at.ToString("yyyy-MM-dd/HH:mm",CultureInfo.InvariantCulture);
                date = DateOnly.FromDateTime(at);
            }
            if (date >= min && date <= max) result.Add(new DiaryItem(row.Id,key,row.Text,row.Priority,done,carried,row.EventKind!=null,original));
        }
        var occupied = new HashSet<string>(entries.Select(e => e.Key));
        if (first < FirstMonday) first = FirstMonday;
        if (last > LastMonday.AddDays(6)) last = LastMonday.AddDays(6);
        foreach (var row in entries)
        {
            if (skipPrivate && row.Detail?.Private == true) continue;
            var day = ParseKey(row.Key).Date;
            if (day >= first && day <= last)
                Add(row,row.Key,day,row.Done,row.Carried);
            if (row.Repeat == null) continue;
            string suffix = row.Key[10..];
            for (var d = first; d <= last; d = d.AddDays(1))
            {
                if (!Occurs(row, d, suffix)) continue;
                string key = Day(d) + suffix;
                if (!suffix.Contains(':') || occupied.Add(key))
                    Add(row,key,d,false,false);
            }
        }
        return result.OrderBy(r => r.Key, StringComparer.Ordinal).ToList();
    });

}
