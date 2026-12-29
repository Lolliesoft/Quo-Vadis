using System.Globalization;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    // The same reminder can apply to two different people. A missing contact
    // contributes nothing, preserving the original matching and sync keys.
    private static string ContactKey(EntryDetail? detail) =>
        detail?.PhoneNumber == null && detail?.EmailAddress == null ? "" :
            "\0" + detail?.PhoneNumber + "\0" + detail?.EmailAddress?.ToUpperInvariant();

    private static bool MatchingTask(List<Entry> rows, string key, DateOnly day, string title, EntryDetail? detail = null) =>
        rows.Any(e => (e.Key == key || Occurs(e, day, key[10..])) &&
            string.Equals(e.Text.Trim(), title.Trim(), StringComparison.OrdinalIgnoreCase) &&
            ContactKey(e.Detail) == ContactKey(detail));

    // One confirmed preview is one transaction and one undo, even if the week
    // changed through a widget after the preview was opened.
    private static int PlanBatch(SqliteCommand command, Request request)
    {
        var rows = ReadEntries(command);
        return request.Op switch
        {
            "freeBooking" => BookRun(command, request, rows),
            "calendarChanges" => RefreshCalendars(command, request, rows),
            _ => CopyDates(command, request, rows)
        };
    }

    private static int CopyDates(SqliteCommand command, Request request, List<Entry> rows)
    {
        var source = Resolve(rows, new(request.Key!, request.Id, request.SeriesId));
        string key = request.Key!;
        if (key.Length < 11 || request.Tasks is not { Length: > 0 and <= 90 })
            throw new InputError("Choose between 1 and 90 dates.");
        var kind = ParseKey(key).Kind;
        int count = 0;
        foreach (var target in request.Tasks.Distinct())
        {
            var day = ParseDay(target);
            var dest = target + key[10..];
            if (ParseKey(dest).Kind != kind || key == dest) throw Stale();
            var copy = Detached(source, dest, Now(command));
            copy = copy with { Detail = copy.Detail is null ? null :
                copy.Detail with { Waiting = null, Follow = null, Trail = null, Clip = null } };
            if (kind == Slot.Appointment ? Booked(rows, copy, day) : MatchingTask(rows, dest, day, copy.Text, copy.Detail))
                throw new InputError("A date is already in use. Preview your selection again.");
            WriteEntry(command, copy);
            rows.Add(copy);
            count++;
        }
        return count;
    }

    private static int BookRun(SqliteCommand command, Request request, List<Entry> rows)
    {
        var (kind, day) = ParseKey(request.Key ?? "");
        int prep = request.PrepMinutes, travel = request.TravelMinutes, length = request.Duration ?? 30;
        if (kind != Slot.Appointment || prep is < 0 or > 240 || travel is < 0 or > 240 ||
            length is < 15 or > 1140 || prep % 15 != 0 || length % 15 != 0 || travel % 15 != 0)
            throw new InputError("Use 15-minute steps for the appointment, preparation and travel.");
        int start = Minutes(request.Key!);
        if (start - prep < 300 || start + length + travel > 1440)
            throw new InputError("The appointment and its reserved time must fit between 5 am and midnight.");
        var label = CheckBody(request.Text, kind);
        void Book(int minute, int duration, string title, string? category)
        {
            var dest = Day(day) + "/" + TimeOnly.FromTimeSpan(TimeSpan.FromMinutes(minute)).ToString("HH:mm", CultureInfo.InvariantCulture);
            var entry = new Entry("", dest, title, false, false, false, Now(command), Duration: duration,
                Detail: category == null ? null : new EntryDetail(Notes: label, Category: category));
            if (Booked(rows, entry, day)) throw new InputError("That time is no longer free. Search again.");
            WriteEntry(command, entry);
            rows.Add(entry);
        }
        if (prep > 0) Book(start - prep, prep, "Preparation", "Other");
        Book(start, length, label, null);
        if (travel > 0) Book(start + length, travel, "Travel", "Travel");
        return 1 + (prep > 0 ? 1 : 0) + (travel > 0 ? 1 : 0);
    }

    private static int? ImportedLength9(ImportItem item, Slot slot) =>
        slot == Slot.Appointment ? item.Duration ?? ShortDefault(item.Key) : null;

    private static EntryDetail Baseline9(ImportItem item, string calendar, string text) =>
        new(CalendarKey: item.Key, CalendarText: text, CalendarId: calendar, CalendarDuration: item.Duration,
            CalendarLocation: item.Location, Location: string.IsNullOrEmpty(item.Location) ? null : item.Location);

    private static int RefreshCalendars(SqliteCommand command, Request request, List<Entry> rows)
    {
        if (request.Items is not { Length: > 0 and <= 2000 })
            throw new InputError("Choose changes to apply.");
        int count = 0;
        var changed = new HashSet<string>();
        foreach (var item in request.Items)
        {
            if (item?.Key is null || item.CalendarId is not string cal || !ValidUid(cal) ||
                item.CalendarUid is not string uid || !ValidUid(uid) || !uid.StartsWith("android:", StringComparison.Ordinal))
                throw Stale();
            var (kind, day) = ParseKey(item.Key);
            if (kind != Slot.Appointment && !item.Key.EndsWith("/priority", StringComparison.Ordinal)) throw Stale();
            var body = CheckBody(item.Text, kind);
            var baseline = Baseline9(item,cal,body);
            var old = rows.Find(e => e.Id == item.ExistingId);
            if (item.Action == "add")
            {
                if (old != null || item.ExistingId != null) throw Stale();
            }
            else if (old == null || !changed.Add(old.Id) || old.CalendarUid == null || old.CalendarUid != item.PreviousUid)
                throw Stale();
            if (old != null)
            {
                if (item.Action == "link")
                {
                    // Old phone imports have no baseline. Link only when the
                    // source still matches exactly, without changing user text.
                    if (old.Detail?.CalendarId != null || old.CalendarUid != uid || old.Key != item.Key || old.Text != body)
                        throw Stale();
                    WriteEntry(command, old with { Detail = (old.Detail ?? new()) with {
                        CalendarId = cal, CalendarKey = old.Key, CalendarText = old.Text } });
                    count++;
                    continue;
                }
                if (item.Action is not ("update" or "remove") || old.Detail?.CalendarId != cal ||
                    old.Detail != new EntryDetail(CalendarId: cal, CalendarKey: old.Key, CalendarText: old.Text,
                        CalendarDuration: old.Detail.CalendarDuration, CalendarLocation: old.Detail.CalendarLocation,
                        Location: string.IsNullOrEmpty(old.Detail.CalendarLocation) ? null : old.Detail.CalendarLocation) ||
                    old.Repeat != null || old.Done || old.Carried || old.Ink != null || old.Highlight != null ||
                    old.Pinned == true || old.EventKind != null ||
                    (old.Duration ?? 30) != (old.Detail.CalendarDuration ?? ShortDefault(old.Key) ?? 30) ||
                    old.Priority != old.Key.EndsWith("/priority", StringComparison.Ordinal))
                    throw new InputError("A local edit needs review. Refresh the calendar preview.");
                if (item.Action == "remove")
                {
                    if (uid != old.CalendarUid || old.Key != item.Key || old.Text != body) throw Stale();
                    using var delete = Mutation(command);
                    delete.CommandText = "DELETE FROM entries WHERE id=$id";
                    delete.Parameters.AddWithValue("$id", old.Id);
                    if (delete.ExecuteNonQuery() != 1) throw Stale();
                    rows.Remove(old);
                    count++;
                    continue;
                }
                if (old.CalendarUid!.Split(':')[1] != uid.Split(':')[1]) throw Stale();
                rows.Remove(old);
            }
            // Missing provider columns are unknown. Keep the last known values on a title-only change.
            if (old != null && item.Action == "update")
            {
                var updated = item with { Duration = kind == Slot.Appointment ? item.Duration ?? old.Detail?.CalendarDuration : null,
                    Location = item.Location ?? old.Detail?.CalendarLocation };
                baseline = Baseline9(updated,cal,body);
            }
            var entry = new Entry(old?.Id ?? "", item.Key, body, kind == Slot.Priority,
                false, false, Now(command), CalendarUid: uid, Detail: baseline,
                Duration: ImportedLength9(item with {Duration = baseline.CalendarDuration},kind));
            ValidateEntry(entry,kind,day);
            if (rows.Any(e => e.CalendarUid == uid) || (kind == Slot.Appointment ?
                Booked(rows, entry, day) : MatchingTask(rows, entry.Key, day, entry.Text)))
                throw new InputError("Calendar changes overlap an entry. Refresh the preview.");
            WriteEntry(command, entry);
            rows.Add(entry);
            count++;
        }
        return count;
    }
}
