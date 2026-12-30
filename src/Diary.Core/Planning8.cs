using Microsoft.Data.Sqlite;

namespace Diary.Core;

internal sealed record TaskStep8(string Text, bool Done = false);

public sealed partial class DiaryStore
{
    private static EntryDetail? DetachedDetail8(Entry source, string key)
    {
        if (source.Detail is not { } old) return null;
        var detail = old with { Until = null, Order = null, ActualStart = null, ActualEnd = null, Outcome = null,
            CalendarId = null, CalendarKey = null, CalendarText = null, CalendarDuration = null, CalendarLocation = null };
        if (source.Repeat == null || key == source.Key) return detail;
        string? deadline = null;
        if (detail.Deadline is string due)
        {
            int delta = ParseDay(key[..10]).DayNumber - ParseDay(source.Key[..10]).DayNumber;
            var next = ParseDay(due).AddDays(delta);
            if (next >= FirstMonday && next <= LastMonday.AddDays(6)) deadline = Day(next);
        }
        return detail with { Deadline = deadline,
            Steps = detail.Steps?.Select(step => step with { Done = false }).ToArray() };
    }

    private static void ValidateOrganise8(Entry row)
    {
        if (row.Detail is not { } d) return;
        if (d.FocusDay is int focus && (focus is < 0 or > 6 || !row.Key.Contains("/note", StringComparison.Ordinal)))
            throw new InputError("Choose a Focus day within the weekly list’s week.");
        if (d.Tags is { } tags && (tags.Length > 10 || tags.Any(t => string.IsNullOrWhiteSpace(t) ||
                t.Length > 32 || t.Contains('\0')) || tags.Distinct(StringComparer.OrdinalIgnoreCase).Count() != tags.Length) ||
            d.WaitingFor is { } who && (who.Length > 80 || who.Contains('\0')))
            throw new InputError("Check the waiting name and choose up to 10 different tags.");
        if (d.CalendarLocation is { } place && (place.Length > 240 || place.Contains('\0')) ||
            d.CalendarDuration is < 1 or > 1140)
            throw new InputError("Check the original calendar duration and location.");
        if (d.TravelMinutes is < 1 or > 1440 || d.TimeZone is { } zone && (zone.Length is 0 or > 96 ||
            zone.Contains("..", StringComparison.Ordinal) || zone.StartsWith('/') ||
            zone.Any(ch => !char.IsAsciiLetterOrDigit(ch) && ch is not ('/' or '_' or '-' or '+'))) ||
            (d.TimeZone != null || d.TravelMinutes != null) && !row.Key.Contains(':'))
            throw new InputError("Check the appointment time zone and travel time.");
        if (d.Project is { Length: > 80 } || d.Clip is { Length: > 80 } || d.Stamp is { Length: > 30 } ||
            d.Project?.Contains('\0') == true || d.Clip?.Contains('\0') == true || d.Stamp?.Contains('\0') == true)
            throw new InputError("Check the project, clip and stamp.");
        if (d.Deadline is not null) ParseDay(d.Deadline);
        if (d.EstimateMinutes is < 5 or > 720)
            throw new InputError("Choose a time estimate between 5 and 720 minutes.");
        if (d.DueReminder == true && d.Deadline == null)
            throw new InputError("Choose a deadline for the reminder.");
        if (d.BufferBefore is < 1 or > 720 || d.BufferAfter is < 1 or > 720 ||
            d.CompletionNote is { Length: > 4000 } || d.CompletionNote?.Contains('\0') == true ||
            (d.BufferBefore != null || d.BufferAfter != null || d.CompletionNote != null) && !row.Key.Contains(':'))
            throw new InputError("Check the travel buffers and appointment completion note.");
        if (d.Steps is { } steps && (steps.Length > 100 ||
            steps.Any(s => s == null || string.IsNullOrWhiteSpace(s.Text) || s.Text.Length > 180 || s.Text.Contains('\0'))))
            throw new InputError("Choose up to 100 subtasks, each with 1 to 180 characters.");
    }

    // Missing fields mean the caller did not edit that setting. Empty controls
    // explicitly remove it. In particular, a drag must never clear privacy.
    private static EntryDetail? PreserveOrganise8(EntryDetail? change, EntryDetail? previous, bool copy)
    {
        if (change == null) return null;
        static string? Optional(string? value) => value == "" ? null : value;
        var steps = change.Steps ?? previous?.Steps;
        var tags = change.Tags ?? previous?.Tags;
        return change with
        {
            // Store a weekday rather than a second entry or an absolute date.
            // Repeats and moves between weeks retain the chosen weekday.
            FocusDay = change.FocusDay == -1 ? null : change.FocusDay ?? previous?.FocusDay,
            Person = Optional(change.Person?.Trim() ?? previous?.Person),
            Outcome = copy ? null : Optional(change.Outcome?.Trim() ?? previous?.Outcome),
            FollowInterval = change.FollowInterval == 0 ? null : change.FollowInterval ?? previous?.FollowInterval,
            ActualStart = copy || change.ActualStart == 0 ? null : change.ActualStart ?? previous?.ActualStart,
            ActualEnd = copy || change.ActualEnd == 0 ? null : change.ActualEnd ?? previous?.ActualEnd,
            PhoneNumber = Optional(change.PhoneNumber?.Trim() ?? previous?.PhoneNumber),
            EmailAddress = Optional(change.EmailAddress?.Trim() ?? previous?.EmailAddress),
            Tags = tags is { Length: 0 } ? null : tags,
            WaitingFor = change.Waiting == null ? null : Optional(change.WaitingFor ?? previous?.WaitingFor),
            TimeZone = Optional(change.TimeZone ?? previous?.TimeZone),
            TravelMinutes = change.TravelMinutes == 0 ? null : change.TravelMinutes ?? previous?.TravelMinutes,
            EstimateMinutes = change.EstimateMinutes == 0 ? null : change.EstimateMinutes ?? previous?.EstimateMinutes,
            BufferBefore = change.BufferBefore == 0 ? null : change.BufferBefore ?? previous?.BufferBefore,
            BufferAfter = change.BufferAfter == 0 ? null : change.BufferAfter ?? previous?.BufferAfter,
            CompletionNote = copy ? null : Optional(change.CompletionNote ?? previous?.CompletionNote),
            DueReminder = Optional(change.Deadline ?? previous?.Deadline) != null &&
                (change.DueReminder ?? previous?.DueReminder) == true ? true : null,
            Project = Optional(change.Project ?? previous?.Project),
            Deadline = Optional(change.Deadline ?? previous?.Deadline),
            Steps = steps is { Length: 0 } ? null : steps,
            Private = (change.Private ?? previous?.Private) == true ? true : null,
            Clip = copy ? null : Optional(change.Clip ?? previous?.Clip),
            Stamp = Optional(change.Stamp ?? previous?.Stamp)
        };
    }

    // Resolve again inside the ordinary SQLite undo transaction. No entry
    // text is sent back to the store to move an appointment or attach a tag.
    private static int Organise8(SqliteCommand command, Request request)
    {
        var entries = ReadEntries(command);
        if (request.Op == "tomorrow8") return Tomorrow8(command, request, entries);
        if (request.Key == null) throw Stale();
        var source = Resolve(entries, new(request.Key, request.Id, request.SeriesId));
        var (kind, _) = ParseKey(request.Key);
        if (request.Dest != null)
        {
            if (kind != Slot.Appointment || request.Key == request.Dest ||
                request.SeriesId == null && source.Repeat != null)
                throw new InputError("Select a single appointment or a later occurrence.");
            var move = new Request("save", request.Key, request.Id, source.Text,
                SeriesId: request.SeriesId, Dest: request.Dest, Duration: source.Duration ?? 30);
            return request.SeriesId == null ? SaveEntry(command, move, kind) : ChangeOccurrence(command, move, kind);
        }

        if (request.Detail is not { } changes || source.Carried) throw Stale();
        if (request.SeriesId != null)
        {
            Exclude(command, source, request.Key);
            source = Detached(source, request.Key, Now(command));
        }
        var detail = source.Detail ?? new EntryDetail();
        var next = PreserveOrganise8(detail with
        {
            Project = changes.Project, Deadline = changes.Deadline, Steps = changes.Steps,
            FocusDay = changes.FocusDay ?? detail.FocusDay
        }, detail, false);
        WriteEntry(command, source with { Detail = next == new EntryDetail() ? null : next });
        return 1;
    }

    private static int Tomorrow8(SqliteCommand command, Request request, List<Entry> entries)
    {
        var from = ParseDay(request.Start);
        var to = ParseDay(request.Dest);
        if (to != from.AddDays(1) || request.Selection is not { Length: > 0 and <= 500 })
            throw new InputError("Choose the items to plan for tomorrow.");
        var monday = from.AddDays(-((int)from.DayOfWeek + 6) % 7);
        int changed = 0;
        var seen = new HashSet<(string, string)>();
        foreach (var selected in request.Selection)
        {
            var original = Resolve(entries, selected);
            var day = ParseKey(selected.Key).Date;
            bool weekly = selected.Key.EndsWith("/note2", StringComparison.Ordinal);
            if (!(weekly && day == monday || day == from && selected.Key.EndsWith("/priority", StringComparison.Ordinal)) ||
                original.EventKind != null || !seen.Add((original.Id,selected.Key))) throw Stale();
            var row = selected.SeriesId == null ? original : Detached(original, selected.Key, Now(command));
            if (row.Done || row.Carried) throw Stale();
            bool staysHere = weekly && to.DayOfWeek != DayOfWeek.Monday;
            string target = Day(to) + selected.Key[10..];
            if (!staysHere && MatchingTask(entries, target, to, row.Text, row.Detail)) continue;
            if (selected.SeriesId != null) Exclude(command, original, selected.Key);
            if (staysHere)
            {
                // A weekly To do stays in the same list. Only the selected
                // deadline changes, so there can be no duplicate within a week.
                WriteEntry(command, row with { Detail = (row.Detail ?? new()) with { Deadline = Day(to) } });
            }
            else
            {
                var next = CarriedCopy(row, selected.Key[..10], target, Now(command));
                if (weekly || next.Detail?.Deadline != null)
                    next = next with { Detail = (next.Detail ?? new()) with { Deadline = Day(to) } };
                WriteEntry(command, next);
                WriteEntry(command, row with { Carried = true, CarriedTo = Day(to) });
                entries.Add(next);
            }
            changed++;
        }
        return changed;
    }
}
