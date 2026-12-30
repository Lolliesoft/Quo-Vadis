using Microsoft.Data.Sqlite;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    // One request, one transaction, one undo token. Keep each day and time
    // relative to Monday. Refuse collisions before committing any changes.
    private static int Batch15(SqliteCommand command, Request request)
    {
        var from = ParseDay(request.Start);
        if (!request.Confirmed || from.DayOfWeek != DayOfWeek.Monday ||
            request.Selection is not { Length: > 0 and <= 500 } choices ||
            request.Key is not ("done" or "group" or "copy" or "move"))
            throw new InputError("Confirm the selected entries for one week.");
        bool copy = request.Key == "copy", shifting = copy || request.Key == "move";
        var to = shifting ? ParseDay(request.Dest) : from;
        if (shifting && (to == from || to.DayOfWeek != DayOfWeek.Monday))
            throw new InputError("Choose a different Monday.");
        var rows = ReadEntries(command);
        var seen = new HashSet<string>();
        int changed = 0;
        foreach (var choice in choices)
        {
            if (choice?.Id == null || !seen.Add(choice.Id)) throw Stale();
            var r = rows.SingleOrDefault(e => e.Id == choice.Id);
            if (r == null || r.Key != choice.Key || r.Text != choice.Expected || r.Carried || r.Repeat != null ||
                r.EventKind != null || r.CalendarUid != null || r.Detail?.Private == true || r.Key.EndsWith("/month"))
                throw Stale();
            var (kind, date) = ParseKey(r.Key);
            int day = date.DayNumber - from.DayNumber;
            if (day is < 0 or > 6) throw Stale();
            Entry update;
            if (request.Key == "done")
            {
                if (r.Done) continue;
                update = r with { Done = true };
            }
            else if (request.Key == "group")
            {
                update = r with { Detail = (r.Detail ?? new EntryDetail()) with { Category = request.Text } };
                if (string.IsNullOrEmpty(request.Text)) throw new InputError("Choose a category.");
            }
            else
            {
                var target = to.AddDays(day);
                var key = Day(target) + r.Key[10..];
                update = copy ? Detached(r,key,Now(command)) : r with { Key = key, Since = Now(command) };
                if (copy && update.Detail is { } d)
                    update = update with { Detail = d with { ActualStart = null, ActualEnd = null, Outcome = null,
                        CompletionNote = null, Waiting = null, Follow = null, WaitingFor = null, Trail = null,
                        Steps = d.Steps?.Select(s => s with { Done = false }).ToArray() } };
                if ((update.Detail ?? r.Detail) is { } detail)
                {
                    string? Shift(string? id) => id == null ? null : Day(ParseDay(id).AddDays(to.DayNumber - from.DayNumber));
                    update = update with { Detail = detail with { Deadline = Shift(detail.Deadline),
                        Waiting = Shift(detail.Waiting), Follow = Shift(detail.Follow), Order = null } };
                }
                if (kind == Slot.Appointment && Booked(rows,update,target))
                    throw new InputError("A destination time is occupied. Nothing was changed.");
                if (rows.Any(e=>e.Key==key && string.Equals(e.Text,r.Text,StringComparison.OrdinalIgnoreCase)))
                    throw new InputError("A matching entry already exists in that slot. Nothing was changed.");
            }
            WriteEntry(command,update);
            if (!copy) rows.Remove(r);
            rows.Add(update);
            changed++;
        }
        return changed;
    }
}
