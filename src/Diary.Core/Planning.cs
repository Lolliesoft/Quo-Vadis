using System.Globalization;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    private static void BindExtras(SqliteCommand sql, Entry row)
    {
        void Set(string name, object? value) => sql.Parameters.AddWithValue(name, value ?? DBNull.Value);
        Set("$pin", row.Pinned);
        Set("$ink", row.Ink);
        Set("$highlight", row.Highlight);
        Set("$duration", row.Duration);
        Set("$kind", row.EventKind);
        Set("$span", row.Span);
        Set("$alert", row.AlertDays);
        Set("$detail", row.Detail == null ? null : JsonSerializer.Serialize(row.Detail, DiaryJson.Default.EntryDetail));
    }

    private static void ValidateEntry(Entry row, Slot kind, DateOnly day)
    {
        ValidateOrganise8(row);
        if (row.Ink is < 1 or > 6 || row.Highlight is < 1 or > 6)
            throw new InputError("Choose an ink and highlighter from the palette.");
        if (row.Duration is int duration && (kind != Slot.Appointment || duration is < 1 or > 1140 ||
            Minutes(row.Key) + duration > 1440))
            throw new InputError("Choose a duration that ends by midnight.");
        if (row.Detail is { } d)
        {
            if (d.Person is { Length: > 100 } || d.Outcome is { Length: > 500 } ||
                d.Person?.Contains('\0') == true || d.Outcome?.Contains('\0') == true || d.FollowInterval is < 1 or > 365)
                throw new InputError("Check the contact, outcome and follow-up interval.");
            if (d.ActualStart is < 1 or > 253402300799999 || d.ActualEnd is < 1 or > 253402300799999 ||
                d.ActualEnd.HasValue && (!d.ActualStart.HasValue || d.ActualEnd < d.ActualStart))
                throw new InputError("Check the actual start and finish.");
            if (d.PhoneNumber is string phone && !ContactAction13.ValidPhone(phone))
                throw new InputError("Check the phone number or leave it blank.");
            if (d.EmailAddress is string email && !ContactAction13.ValidEmail(email))
                throw new InputError("Enter one email address or leave it blank.");
            if (d.OriginYear is int year && (year < 1 || year > day.Year))
                throw new InputError("Choose a starting year on or before this date.");
            if (d.CalendarId != null && (!ValidUid(d.CalendarId) || d.CalendarText is not { Length: > 0 and <= 80 } ||
                d.CalendarKey is not { Length: 16 or 19 }))
                throw new InputError("Check the original calendar information.");
            if (d.Notes?.Length > 4000 || d.Location?.Length > 240 || d.Notes?.Contains('\0') == true ||
                d.Location?.Contains('\0') == true || d.Order < 0 ||
                d.Category is not (null or "Personal" or "Work" or "Family" or "Health" or "Travel" or "Other"
                    or "Finance" or "School" or "Home" or "Social" or "Fitness" or "Creative"))
                throw new InputError("Check the entry details.");
            if (d.Until != null && (row.Repeat == null || ParseDay(d.Until) < day))
                throw new InputError("Choose a repeat end date on or after the first date.");
            if (d.Waiting != null && (kind == Slot.Appointment || row.Key.EndsWith("/month")))
                throw new InputError("Use Waiting for on a daily or weekly item.");
            if (d.Follow != null && (d.Waiting == null || ParseDay(d.Follow) < ParseDay(d.Waiting)))
                throw new InputError("Follow-up cannot come before the waiting date.");
            if (d.Waiting != null) ParseDay(d.Waiting);
            if (d.Trail != null) foreach (var date in d.Trail) ParseDay(date);
            if (d.Alerts is { } alerts && (kind != Slot.Appointment || alerts.Length > 10 ||
                alerts.Any(m => m is < 0 or > 10080) || alerts.Distinct().Count() != alerts.Length))
                throw new InputError("Choose distinct appointment reminders up to one week before.");
        }
        if (row.EventKind != null)
        {
            if (!row.Key.EndsWith("/priority", StringComparison.Ordinal) ||
                row.EventKind is not ("Birthday" or "Anniversary" or "Event") ||
                row.Span is < 1 or > 366 || row.AlertDays is not (null or -1 or 0 or 1 or 7) ||
                day.AddDays((row.Span ?? 1) - 1) > LastMonday.AddDays(6))
                throw new InputError("Check the event dates and reminder.");
        }
        else if (row.Span != null || row.AlertDays != null)
            throw new InputError("Choose the kind of event first.");
        if (row.Repeat != null && (row.Key.EndsWith("/month", StringComparison.Ordinal) ||
            kind == Slot.Note && row.Repeat is not ("Weekly" or "Fortnightly")))
            throw new InputError("Choose a valid repeat for that list.");
    }

    private static int Minutes(string key) =>
        int.Parse(key.AsSpan(11, 2), CultureInfo.InvariantCulture) * 60 +
        int.Parse(key.AsSpan(14, 2), CultureInfo.InvariantCulture);

    // Null is the legacy 30-minute default. Keep it for ordinary starts so
    // opening or syncing an older diary never rewrites unchanged entries.
    private static int? ShortDefault(string key) =>
        key.Length == 16 && key[13] == ':' && Minutes(key) > 1410 ? 1440 - Minutes(key) : null;

    private static bool Booked(IEnumerable<Entry> entries, Entry target, DateOnly day, string? ignore = null,
        bool allowOverlap = false)
    {
        int start = Minutes(target.Key);
        foreach (var e in entries)
        {
            if (e.Id == ignore || e.Key.Length != 16 || e.Key[13] != ':') continue;
            if (!e.Key.StartsWith(target.Key[..10], StringComparison.Ordinal) && !Occurs(e, day, e.Key[10..])) continue;
            int time = Minutes(e.Key);
            if (time == start || !allowOverlap && time < start + (target.Duration ?? 30) && start < time + (e.Duration ?? 30)) return true;
        }
        return false;
    }

    // All changes share the caller's SQLite transaction and the existing undo journal.
    private static void WriteEntry(SqliteCommand parent, Entry e)
    {
        var (kind, day) = ParseKey(e.Key);
        ValidateEntry(e, kind, day);
        using var sql = Mutation(parent);
        sql.CommandText = e.Id == "" ? """
            INSERT INTO entries(slot,body,priority,done,carried,reminder_since_ms,repeat_rule,skip_json,
                carried_to,pinned,ink,highlight,duration,event_kind,span_days,alert_days,detail_json,calendar_uid)
            VALUES($slot,$body,$priority,$done,$carried,$since,$rule,$skip,$target,$pin,$ink,$highlight,$duration,$kind,$span,$alert,$detail,$uid)
            """ : """
            UPDATE entries SET slot=$slot,body=$body,priority=$priority,done=$done,carried=$carried,
                reminder_since_ms=$since,repeat_rule=$rule,skip_json=$skip,carried_to=$target,pinned=$pin,
                ink=$ink,highlight=$highlight,duration=$duration,event_kind=$kind,span_days=$span,alert_days=$alert,
                detail_json=$detail,calendar_uid=$uid
            WHERE id=$id
            """;
        sql.Parameters.AddWithValue("$id", e.Id);
        sql.Parameters.AddWithValue("$slot", e.Key);
        sql.Parameters.AddWithValue("$body", e.Text);
        sql.Parameters.AddWithValue("$priority", e.Priority);
        sql.Parameters.AddWithValue("$done", e.Done);
        sql.Parameters.AddWithValue("$carried", e.Carried);
        sql.Parameters.AddWithValue("$since", e.Since);
        sql.Parameters.AddWithValue("$rule", (object?)e.Repeat ?? DBNull.Value);
        sql.Parameters.AddWithValue("$skip", e.Skip == null ? DBNull.Value : JsonSerializer.Serialize(e.Skip, DiaryJson.Default.StringArray));
        sql.Parameters.AddWithValue("$target", (object?)e.CarriedTo ?? DBNull.Value);
        sql.Parameters.AddWithValue("$uid", (object?)e.CalendarUid ?? DBNull.Value);
        BindExtras(sql, e);
        if (sql.ExecuteNonQuery() != 1) throw Stale();
    }

    private static InputError Stale() => new("This entry has changed. Reopen the week and try again.");
    private static long Now(SqliteCommand command) => (long)command.Parameters["$now"].Value!;
    private static Entry Detached(Entry e, string key, long since) =>
        e with { Id = "", Key = key, CalendarUid = null, Since = since, Repeat = null, Skip = null,
            Done = false, Carried = false, CarriedTo = null,
            Detail = DetachedDetail8(e,key) };

    private static Entry CarriedCopy(Entry e, string fromDate, string key, long since)
    {
        var copy = Detached(e, key, since);
        var detail = copy.Detail ?? new();
        return copy with { Detail = detail with { Trail = [.. detail.Trail ?? [], fromDate] } };
    }

    private static Entry Resolve(List<Entry> rows, Selection choice)
    {
        if (choice?.Key == null) throw Stale();
        var (kind, day) = ParseKey(choice.Key);
        if (choice.SeriesId == null) return rows.Find(e => e.Id == choice.Id && e.Key == choice.Key) ?? throw Stale();
        if (choice.Id != null || choice.Key.Length < 11) throw Stale();
        bool appointment = kind == Slot.Appointment;
        if (appointment && rows.Any(e => e.Key == choice.Key)) throw Stale();
        var source = rows.Find(e => (appointment || e.Id == choice.SeriesId) && Occurs(e, day, choice.Key[10..]));
        if (source?.Id != choice.SeriesId) throw Stale();
        return source;
    }

    private static void Exclude(SqliteCommand parent, Entry source, string key)
    {
        using var sql = Mutation(parent);
        string[] skip = [.. source.Skip ?? [], key[..10]];
        sql.CommandText = "UPDATE entries SET skip_json=$skip WHERE id=$id";
        sql.Parameters.AddWithValue("$skip", JsonSerializer.Serialize(skip, DiaryJson.Default.StringArray));
        sql.Parameters.AddWithValue("$id", source.Id);
        sql.ExecuteNonQuery();
    }

    private static int SaveEntry(SqliteCommand command, Request r, Slot kind)
    {
        var entries = ReadEntries(command);
        var original = r.Id != null ? Resolve(entries, new(r.Key!, r.Id)) :
            kind == Slot.Appointment ? entries.Find(e => e.Key == r.Key) : null;
        var dest = r.Dest ?? r.Key!;
        var (targetKind, day) = ParseKey(dest);
        if (targetKind != kind || kind != Slot.Appointment && dest != r.Key ||
            original != null && r.Id == null && (dest != r.Key || r.CreateOnly)) throw Stale();
        return SaveDraft(command, entries, r, original, dest, kind, day);
    }

    private static int SaveDraft(SqliteCommand command, List<Entry> entries, Request r, Entry? original,
        string dest, Slot kind, DateOnly day)
    {
        var row = original ?? new Entry("", dest, "", false, false, false, Now(command));
        string? rule = r.Repeat == null ? row.Repeat : Rule(r.Repeat);
        string? ev = (r.EventKind ?? row.EventKind) is { Length: > 0 } value ? value : null;
        bool priority = kind == Slot.Priority || (r.Priority ?? row.Priority);
        bool done = r.Done ?? row.Done;
        var details = r.Detail ?? row.Detail;
        if (details != null) details = details with { Until = rule == null ? null : details.Until,
            Order = row.Detail?.Order, Trail = row.Detail?.Trail, CalendarKey = row.Detail?.CalendarKey,
            CalendarText = row.Detail?.CalendarText, CalendarId = row.Detail?.CalendarId,
            CalendarLocation = row.Detail?.CalendarLocation, CalendarDuration = row.Detail?.CalendarDuration };
        details = PreserveOrganise8(details, row.Detail, r.Op is "copy" or "duplicate");
        var change = row with
        {
            Key = dest, Text = CheckBody(r.Text, kind), Priority = priority, Done = done,
            Since = row.Key != dest || !row.Priority && priority || row.Done && !done ? Now(command) : row.Since,
            Repeat = rule, Skip = rule == null ? null : row.Skip, Pinned = r.Pinned ?? row.Pinned,
            Ink = r.Ink == 0 ? null : r.Ink ?? row.Ink, Highlight = r.Highlight == 0 ? null : r.Highlight ?? row.Highlight,
            Detail = details == new EntryDetail() ? null : details,
            Duration = r.Duration ?? row.Duration ?? ShortDefault(dest),
            EventKind = ev, Span = ev == null ? null : r.Span ?? row.Span,
            AlertDays = ev == null ? null : r.AlertDays ?? row.AlertDays
        };
        ValidateEntry(change, kind, day);
        if (kind == Slot.Appointment && (row.Id == "" || dest != row.Key || change.Duration != row.Duration) &&
            Booked(entries, change, day, row.Id, r.AllowOverlap)) throw new InputError("This time is already booked.");
        WriteEntry(command, change);
        return 1;
    }

    private static int ChangeOccurrence(SqliteCommand command, Request r, Slot kind)
    {
        var rows = ReadEntries(command);
        var source = Resolve(rows, new(r.Key!, r.Id, r.SeriesId));
        if (r.Op == "carry" && kind != Slot.Appointment)
        {
            var date = ParseDay(r.Key![..10]);
            var to = r.Dest == null ? date.AddDays(7) : ParseDay(r.Dest);
            if (to <= date || kind == Slot.Note && to.DayOfWeek != DayOfWeek.Monday) throw new InputError("Choose a later week.");
            if (!Occurs(source, to, r.Key![10..]) && MatchingTask(rows, Day(to) + r.Key![10..], to, source.Text, source.Detail))
                return 0;
            Exclude(command, source, r.Key!);
            var copy = Detached(source, r.Key!, Now(command));
            WriteEntry(command, copy with { Carried = true, CarriedTo = Day(to) });
            if (!Occurs(source, to, r.Key![10..]))
                WriteEntry(command, CarriedCopy(copy, r.Key![..10], Day(to) + r.Key![10..], Now(command)));
            return 1;
        }
        Exclude(command, source, r.Key!);
        if (r.Op == "delete") return 1;
        if (r.Op != "save") throw new InputError("Choose a repeating entry.");
        string dest = r.Dest ?? r.Key!;
        var (targetKind, day) = ParseKey(dest);
        if (targetKind != kind || dest != r.Key && kind != Slot.Appointment) throw Stale();
        return SaveDraft(command, ReadEntries(command), r, Detached(source, r.Key!, Now(command)), dest, kind, day);
    }

    private static int Pin(SqliteCommand command, Request r)
    {
        var source = Resolve(ReadEntries(command), new(r.Key!, r.Id, r.SeriesId));
        WriteEntry(command, source with { Pinned = r.Pinned ?? throw Stale() });
        return 1;
    }

    private static int Copy(SqliteCommand command, Request r)
    {
        var rows = ReadEntries(command);
        var source = Resolve(rows, new(r.Key!, r.Id, r.SeriesId));
        if (ParseKey(r.Dest ?? "").Kind != Slot.Appointment || ParseKey(r.Key!).Kind != Slot.Appointment) throw Stale();
        return SaveDraft(command, rows, r with { Text = r.Text ?? source.Text, Repeat = "Never", Done = false },
            Detached(source, r.Key!, Now(command)), r.Dest!, Slot.Appointment, ParseDay(r.Dest![..10]));
    }

    private static int Reorder(SqliteCommand command, Request request)
    {
        if (request.Selection is not { Length: >= 2 } selected ||
            request.Key == null || ParseKey(request.Key).Kind == Slot.Appointment)
            throw new InputError("Choose a list to reorder.");
        var rows = ReadEntries(command);
        var seen = new HashSet<string>();
        int order = 0;
        foreach (var item in selected)
        {
            if (item?.Key != request.Key) throw Stale();
            var row = Resolve(rows, item);
            if (!seen.Add(row.Id)) throw Stale();
            var detail = row.Detail ?? new EntryDetail();
            WriteEntry(command, row with { Detail = detail with { Order = order++ } });
        }
        return seen.Count;
    }

    // Conversions keep the original identifier, edits and carry history. A converted
    // virtual occurrence becomes a single exception. The undo journal captures both.
    private static int Transfer(SqliteCommand command, Request r)
    {
        var rows = ReadEntries(command);
        var source = Resolve(rows, new(r.Key!, r.Id, r.SeriesId));
        bool copy = r.Op == "duplicate";
        var dest = r.Dest ?? r.Key!;
        var (kind, day) = ParseKey(dest);
        var (from, _) = ParseKey(r.Key!);
        if (copy && from != kind || !copy && (source.Carried || source.EventKind != null ||
            source.Repeat != null && r.SeriesId == null || from == Slot.Appointment ||
            r.Key!.EndsWith("/month") || dest == r.Key || dest.EndsWith("/month")))
            throw new InputError("Only a single unfinished list item can be converted.");
        if (copy)
            source = Detached(source, r.Key!, Now(command)) with { Detail = source.Detail == null ? null :
                source.Detail with { Trail = null, Order = null, Until = null, Clip = null } };
        else if (r.SeriesId != null)
        {
            Exclude(command, source, r.Key!);
            source = Detached(source, r.Key!, Now(command));
        }
        var detail = r.Detail ?? source.Detail ?? new EntryDetail();
        bool linked = (detail.FocusDay ?? source.Detail?.FocusDay ?? -1) >= 0;
        bool focused = kind == Slot.Priority || kind == Slot.Appointment && (linked || copy && source.Priority);
        var next = detail with
        {
            FocusDay = kind == Slot.Note ? detail.FocusDay ?? source.Detail?.FocusDay : null,
            EstimateMinutes = detail.EstimateMinutes ?? source.Detail?.EstimateMinutes,
            Person = detail.Person ?? source.Detail?.Person,
            Outcome = copy ? null : detail.Outcome ?? source.Detail?.Outcome,
            FollowInterval = detail.FollowInterval ?? source.Detail?.FollowInterval,
            ActualStart = copy ? null : detail.ActualStart ?? source.Detail?.ActualStart,
            ActualEnd = copy ? null : detail.ActualEnd ?? source.Detail?.ActualEnd,
            PhoneNumber = detail.PhoneNumber ?? source.Detail?.PhoneNumber,
            EmailAddress = detail.EmailAddress ?? source.Detail?.EmailAddress,
            Project = detail.Project ?? source.Detail?.Project, Deadline = detail.Deadline ?? source.Detail?.Deadline,
            DueReminder = kind == Slot.Appointment ? null : detail.DueReminder ?? source.Detail?.DueReminder,
            Steps = detail.Steps ?? source.Detail?.Steps, Private = detail.Private ?? source.Detail?.Private,
            Clip = copy ? null : detail.Clip ?? source.Detail?.Clip, Stamp = detail.Stamp ?? source.Detail?.Stamp,
            Tags = detail.Tags ?? source.Detail?.Tags,
            WaitingFor = kind == Slot.Appointment ? null : detail.WaitingFor ?? source.Detail?.WaitingFor,
            Waiting = kind == Slot.Appointment ? null : detail.Waiting,
            Follow = kind == Slot.Appointment ? null : detail.Follow,
            Order = null, Until = null, Trail = source.Detail?.Trail
        };
        source = source with { Detail = next, Priority = focused };
        return SaveDraft(command, rows, r with
        {
            Text = r.Text ?? source.Text, Repeat = "Never", Done = !copy && (r.Done ?? source.Done),
            Priority = copy ? r.Priority ?? source.Priority : focused, Detail = next
        }, source, dest, kind, day);
    }

    private static int Batch(SqliteCommand command, Request request)
    {
        var start = ParseDay(request.Start);
        bool review = request.Op == "review";
        var dest = review && request.Dest == null ? start.AddDays(7) : ParseDay(request.Dest);
        if (review && dest <= start) throw new InputError("Choose a later week to carry into.");
        if (start.DayOfWeek != DayOfWeek.Monday || dest.DayOfWeek != DayOfWeek.Monday || dest == start ||
            request.Selection is not { Length: > 0 and <= 5000 }) throw new InputError("Choose a different week and at least one entry.");
        var rows = ReadEntries(command);
        var visited = new HashSet<(string, string)>();
        int count = 0;
        foreach (var selected in request.Selection)
        {
            var source = Resolve(rows, selected);
            var (kind, day) = ParseKey(selected.Key);
            if (day < start || day >= start.AddDays(7) || selected.Key.Length < 11 ||
                !visited.Add((selected.Key, source.Id))) throw Stale();
            var target = review && request.ToMonday ? dest : dest.AddDays(day.DayNumber - start.DayNumber);
            var key = Day(target) + selected.Key[10..];
            if (review)
            {
                if (kind == Slot.Appointment || selected.Action is not ("done" or "carry")) throw Stale();
                var entry = selected.SeriesId == null ? source : Detached(source, selected.Key, Now(command));
                if (entry.Done || entry.Carried) throw Stale();
                bool carry = selected.Action == "carry";
                if (carry)
                {
                    if (target > LastMonday.AddDays(6)) throw new InputError("No following week is available.");
                    if (!Occurs(source, target, selected.Key[10..]))
                    {
                        if (MatchingTask(rows, key, target, entry.Text, entry.Detail)) continue;
                        var copy = CarriedCopy(entry, selected.Key[..10], key, Now(command));
                        WriteEntry(command, copy);
                        rows.Add(copy);
                    }
                }
                if (selected.SeriesId != null)
                {
                    Exclude(command, source, selected.Key);
                    rows = ReadEntries(command);
                }
                var updated = entry with { Done = !carry, Carried = carry, CarriedTo = carry ? Day(target) : null };
                WriteEntry(command, updated);
                if (entry.Id != "") rows[rows.IndexOf(source)] = updated;
            }
            else
            {
                var copy = Detached(source, key, Now(command));
                if (copy.Detail?.Clip != null) copy = copy with { Detail = copy.Detail with { Clip = null } };
                if (kind == Slot.Appointment ? Booked(rows, copy, target) :
                    MatchingTask(rows, key, target, copy.Text, copy.Detail)) continue;
                WriteEntry(command, copy);
                rows.Add(copy);
            }
            count++;
        }
        return count;
    }
}
