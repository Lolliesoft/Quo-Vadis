using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

internal sealed record PlanStep15(string Key, string Text, string Action, string? Id = null,
    string? Source = null, int? Duration = null, int? Estimate = null,
    int? Before = null, int? After = null, int? Travel = null, bool Priority = false);

public sealed partial class DiaryStore
{
    // The visible plan is only a proposal. Recheck the current SQLite rows,
    // current work hours, vacation ranges and all bookings under the undo lock.
    private static int Schedule15(SqliteCommand command, Request request)
    {
        DateOnly monday = ParseDay(request.Start);
        if (!request.Confirmed || request.Blocks is not { Length: > 0 and <= 200 } blocks ||
            monday.DayOfWeek != DayOfWeek.Monday)
            throw new InputError("Review the proposed week before saving.");
        using var prefs = JsonDocument.Parse(ReadPrefs(command));
        var rows = ReadEntries(command);
        var booked = BusyWeek15(rows, monday);
        HashSet<string> seen = [];
        List<Entry> changes = [];
        foreach (var block in blocks)
        {
            if (block?.Key == null) throw Stale();
            var (kind, day) = ParseKey(block.Key);
            int offset = day.DayNumber - monday.DayNumber;
            if (offset is < 0 or > 6 || block.Key.EndsWith("/month", StringComparison.Ordinal)) throw Stale();
            string text = CheckBody(block.Text,kind);
            Entry target;
            if (block.Action == "template")
            {
                // A reusable week carries labels and timing only. It can never
                // create another row linked to a personal calendar or a file.
                if (block.Id != null || block.Source != null || kind == Slot.Note && !block.Key.EndsWith("/note2",StringComparison.Ordinal))
                    throw Stale();
                if (kind != Slot.Appointment && (MatchingTask(rows,block.Key,day,text) ||
                    changes.Any(r => r.Key == block.Key && string.Equals(r.Text,text,StringComparison.OrdinalIgnoreCase))))
                    throw new InputError("An item already exists at that destination. Preview the week again.");
                var detail = new EntryDetail(BufferBefore:block.Before, BufferAfter:block.After,
                    TravelMinutes:block.Travel, EstimateMinutes:block.Estimate);
                target = new Entry("",block.Key,text,kind==Slot.Priority || block.Priority,false,false,Now(command),
                    Duration:block.Duration, Detail:detail == new EntryDetail() ? null : detail);
            }
            else
            {
                if (kind != Slot.Appointment || block.Id == null || block.Source == null || !seen.Add(block.Id))
                    throw Stale();
                var source = Resolve(rows,new(block.Source,block.Id));
                var (origin, from) = ParseKey(source.Key);
                var d = source.Detail;
                if (source.Text != text || source.Carried || source.Done || source.Repeat != null ||
                    source.CalendarUid != null || source.EventKind != null || d?.TimeZone != null ||
                    d?.Private == true || d?.Waiting != null || d?.ActualStart != null ||
                    source.Key.EndsWith("/month",StringComparison.Ordinal) ||
                    from < monday.AddDays(-7) || from > monday.AddDays(6) || d?.EstimateMinutes != block.Estimate ||
                    d?.BufferBefore != block.Before || d?.BufferAfter != block.After || d?.TravelMinutes != block.Travel)
                    throw Stale();
                if (block.Action == "move")
                {
                    if (origin != Slot.Appointment || source.Priority || source.Pinned == true ||
                        from < monday || source.Key == block.Key || (source.Duration ?? 30) != block.Duration) throw Stale();
                    target = source with { Key = block.Key, Since = Now(command) };
                }
                else if (block.Action == "book" && origin != Slot.Appointment && block.Duration is >= 5 and <= 720)
                {
                    // Keep the ID, attachments, subtasks, collaborators' edits
                    // and carry history when the list item becomes a booking.
                    target = source with { Key = block.Key, Duration = block.Duration, Since = Now(command),
                        Priority = source.Priority || d?.FocusDay != null,
                        Detail = d == null ? null : d with { Order = null, FocusDay = null } };
                }
                else throw Stale();
            }
            ValidateEntry(target,kind,day);
            if (kind != Slot.Note && Away15(prefs.RootElement, day))
                throw new InputError("This day is on vacation. Review the plan again.");
            if (kind == Slot.Appointment)
            {
                if (block.Duration == null) throw Stale();
                var (start, end) = Window15(prefs.RootElement, offset);
                int before = Before15(target);
                int a = Minutes(target.Key)-before;
                int b = Minutes(target.Key)+block.Duration.Value+(target.Detail?.BufferAfter ?? 0);
                if (a < start || b > end || booked.Any(x => x.Start < b + offset*1440 && x.End > a + offset*1440))
                    throw new InputError("This time is busy or outside working hours. Preview the week again.");
                // Keep old move slots reserved throughout this batch too. No
                // selected entry may depend on a different move being selected.
                booked.Add((a+offset*1440,b+offset*1440));
            }
            changes.Add(target);
        }
        foreach (var change in changes) WriteEntry(command,change);
        return changes.Count;
    }

    private static int Before15(Entry e) => Math.Max(e.Detail?.BufferBefore ?? 0,e.Detail?.TravelMinutes ?? 0);

    private static List<(int Start,int End)> BusyWeek15(List<Entry> entries, DateOnly monday)
    {
        List<(int Start,int End)> booked = [];
        // Include adjacent dates for travel and cross-zone appointments.
        foreach (var row in entries.Where(e => e.Key.Contains(':')))
        {
            var original = ParseDay(row.Key[..10]);
            for (int i = -3; i <= 9; ++i)
            {
                var day = monday.AddDays(i);
                if (day != original && !Occurs(row,day,row.Key[10..])) continue;
                int time = Minutes(row.Key);
                void Reserve(int at) => booked.Add((at-Before15(row), at+(row.Duration ?? 30)+(row.Detail?.BufferAfter ?? 0)));
                Reserve(i*1440+time);
                if (row.Detail?.TimeZone != null)
                {
                    var local = LocalTime(day,new TimeOnly(time/60,time%60),AppointmentZone(row,TimeZoneInfo.Local)).LocalDateTime;
                    Reserve((DateOnly.FromDateTime(local).DayNumber-monday.DayNumber)*1440+local.Hour*60+local.Minute);
                }
            }
        }
        return booked;
    }

    private static bool Away15(JsonElement prefs, DateOnly day)
    {
        if (!prefs.TryGetProperty("breaks", out var ranges) || ranges.ValueKind != JsonValueKind.Array) return false;
        var date = Day(day);
        foreach (var range in ranges.EnumerateArray())
            if (range.ValueKind == JsonValueKind.Array && range.GetArrayLength() >= 2 &&
                range[0].ValueKind == JsonValueKind.String && range[1].ValueKind == JsonValueKind.String &&
                string.CompareOrdinal(range[0].GetString(),date) <= 0 && string.CompareOrdinal(date,range[1].GetString()) <= 0)
                return true;
        return false;
    }

    private static (int Start,int End) Window15(JsonElement prefs, int index)
    {
        if (prefs.TryGetProperty("schedule15",out var plan) && plan.ValueKind == JsonValueKind.Object &&
            plan.TryGetProperty("hours",out var hours) && hours.ValueKind == JsonValueKind.Array && hours.GetArrayLength() == 7 &&
            hours[index] is { ValueKind: JsonValueKind.Object } h && h.TryGetProperty("enabled",out var on))
        {
            if (on.ValueKind == JsonValueKind.False) return (0,0);
            if (h.TryGetProperty("from",out var start) && start.ValueKind == JsonValueKind.Number && start.TryGetInt32(out int from) &&
                h.TryGetProperty("to",out var end) && end.ValueKind == JsonValueKind.Number && end.TryGetInt32(out int to) &&
                from >= 300 && to <= 1440 && from < to) return (from,to);
        }
        return index<5 ? (540,1020) : (0,0);
    }
}
