using Microsoft.Data.Sqlite;

namespace Diary.Core;

internal sealed record PlannedTask(string Text, string? Conflict = null);

public sealed partial class DiaryStore
{
    // One task becomes one ordinary series. Applying a template never modifies
    // an existing task or the exceptions that record its completed occurrences.
    private static List<PlannedTask> PlanTasks(SqliteCommand command, Request request, List<Entry> rows)
    {
        string key = request.Key ?? "";
        var (kind, start) = ParseKey(key);
        if (key.Length < 11 || key[10..] is not ("/priority" or "/note2" or "/note3") ||
            request.Tasks is not { Length: > 0 and <= 100 })
            throw new InputError("Choose Focus, To do or Notes and enter up to 100 tasks.");
        string? repeat = Rule(request.Repeat);
        if (repeat is not (null or "Daily" or "Weekly") || repeat == "Daily" && kind != Slot.Priority)
            throw new InputError("Use daily repeats for Focus or weekly repeats for a weekly list.");
        DateOnly end = repeat == null ? start : LastMonday.AddDays(6);
        if (request.Detail?.Until is string until)
        {
            end = ParseDay(until);
            if (repeat == null || end < start)
                throw new InputError("Choose an end date on or after the first task.");
        }
        int step = repeat == "Weekly" ? 7 : 1;
        // Flexible schedules are ordinary bounded series with exceptions.
        // The same selected dates drive preview, duplicate checks and commit.
        // No new repeat values or backup fields are needed on older devices.
        HashSet<DateOnly>? selected = null;
        if (request.Selection != null)
        {
            if (request.Selection.Length == 0 || request.Tasks.Length != 1 ||
                key[10..] is not ("/priority" or "/note2") || repeat == null || request.Detail?.Until == null)
                throw new InputError("Choose a bounded routine for Focus or To do.");
            selected = [];
            foreach (var choice in request.Selection)
            {
                if (choice?.Action != "schedule13" || choice.Key is not { Length: >= 11 } ||
                    choice.Key[10..] != key[10..])
                    throw new InputError("Check the destination of each routine date.");
                var (_, day) = ParseKey(choice.Key);
                if (day < start || day > end || (day.DayNumber - start.DayNumber) % step != 0 || !selected.Add(day))
                    throw new InputError("Choose distinct dates within the routine.");
            }
            if (!selected.Contains(start) || !selected.Contains(end))
                throw new InputError("The first and last routine dates must be selected.");
        }
        DateOnly OnOrAfter(DateOnly day) => day <= start ? start :
            day.AddDays((step - (day.DayNumber - start.DayNumber) % step) % step);

        // An open-ended series may intersect a locked year after its first
        // occurrence. Validate every year it would actually touch.
        var archives = PreferencesObject(CompactSettings(command))["archives"] as System.Text.Json.Nodes.JsonObject;
        if (archives is { Count: > 0 })
            for (int y = start.Year; y <= end.Year; y++)
            {
                var first = OnOrAfter(new DateOnly(y, 1, 1));
                if (first <= end && (selected == null || selected.Any(d => d.Year == y)) && Archived(archives, Day(first)))
                    throw new InputError("This routine includes an archived year. Change the dates or reopen that year first.");
            }

        static string Normal(string text) =>
            string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        var tasks = new Dictionary<string, PlannedTask>(StringComparer.OrdinalIgnoreCase);
        foreach (string? line in request.Tasks)
        {
            string body = CheckBody(line, kind);
            tasks.TryAdd(Normal(body), new PlannedTask(body));
        }
        foreach (var row in rows)
        {
            if (row.EventKind != null || row.Key.Length < 11) continue;
            string suffix = row.Key[10..];
            // Legacy phone and email entries are part of the visible Notes list.
            if (suffix != key[10..] && !(key.EndsWith("/note3", StringComparison.Ordinal) &&
                suffix is "/note0" or "/note1")) continue;
            var body = Normal(row.Text);
            if (!tasks.TryGetValue(body, out var task)) continue;
            var origin = ParseDay(row.Key[..10]);
            var finish = row.Repeat == null ? origin :
                row.Detail?.Until is string limit ? ParseDay(limit) : end;
            if (finish > end) finish = end;
            if (task.Conflict != null && ParseDay(task.Conflict) <= finish)
                finish = ParseDay(task.Conflict).AddDays(-1);
            for (var d = OnOrAfter(origin); d <= finish; d = d.AddDays(step))
            {
                if (selected != null && !selected.Contains(d)) continue;
                if (d != origin && !Occurs(row, d, suffix)) continue;
                tasks[body] = task with { Conflict = Day(d) };
                break;
            }
        }
        return tasks.Values.ToList();
    }

    private static int ApplyTasks(SqliteCommand command, Request request)
    {
        // Recheck the selected lines within the write transaction in case a
        // widget or another editor changed the diary since preview.
        var tasks = PlanTasks(command, request, ReadEntries(command));
        if (tasks.Any(t => t.Conflict != null))
            throw new InputError("A task is already scheduled. Go back and preview these dates again.");
        string key = request.Key!;
        var detail = request.Detail?.Until is string until ? new EntryDetail(Until: until) : null;
        string[]? skip = null;
        if (request.Selection != null)
        {
            var dates = request.Selection.Select(x => x.Key[..10]).ToHashSet();
            var end = ParseDay(detail!.Until!);
            var step = request.Repeat == "Weekly" ? 7 : 1;
            var exceptions = new List<string>();
            for (var day = ParseDay(key[..10]); day < end; day = day.AddDays(step))
                if (!dates.Contains(Day(day))) exceptions.Add(Day(day));
            if (exceptions.Count != 0) skip = exceptions.ToArray();
        }
        foreach (var task in tasks)
            WriteEntry(command, new Entry("", key, task.Text, key.EndsWith("/priority", StringComparison.Ordinal),
                false, false, Now(command), Rule(request.Repeat), Skip: skip, Detail: detail));
        return tasks.Count;
    }
}
