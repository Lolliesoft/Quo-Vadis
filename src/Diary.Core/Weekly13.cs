using Microsoft.Data.Sqlite;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    // ApplyWithRecovery owns the transaction. A rejected preview must leave
    // neither a partially carried list nor a partially written Focus.
    private static int Weekly13(SqliteCommand command, Request request)
    {
        var start = ParseDay(request.Start);
        var next = ParseDay(request.Dest);
        var choices = request.Selection ?? [];
        var additions = request.Items ?? [];
        if (!request.Confirmed || start.DayOfWeek != DayOfWeek.Monday ||
            start < FirstMonday || next > LastMonday || next != start.AddDays(7) ||
            choices.Length > 5000 || additions.Length > 7 || additions.Length + choices.Length == 0)
            throw new InputError("Review the week and confirm your plan.");
        var rows = ReadEntries(command);
        foreach (var choice in choices)
        {
            var entry = Resolve(rows, choice);
            if (entry.Detail?.Private == true || entry.EventKind != null ||
                entry.Text != choice.Expected || choice.Key[10..] is not ("/priority" or "/note2" or "/note3" or "/note0" or "/note1"))
                throw new InputError("An item changed. Review the week again before saving.");
        }
        int count = choices.Length == 0 ? 0 : Batch(command, request with { Op = "review" });
        if (count != choices.Length)
            throw new InputError("An item is already in next week. Leave its original here and review the plan again.");
        var days = new HashSet<DateOnly>();
        if (choices.Length > 0 && additions.Length > 0) rows = ReadEntries(command);
        foreach (var focus in additions)
        {
            var (kind, day) = ParseKey(focus.Key);
            if (kind != Slot.Priority || focus.Key[10..] != "/priority" ||
                day < next || day >= next.AddDays(7) || !days.Add(day))
                throw new InputError("Choose one new Focus for each day of next week.");
            var text = CheckBody(focus.Text, kind);
            if (MatchingTask(rows, focus.Key, day, text))
                throw new InputError("That Focus is already in the plan. Remove the duplicate before saving.");
            count += SaveDraft(command, rows, new Request("save", Key:focus.Key, Text:text, CreateOnly:true),
                null, focus.Key, kind, day);
        }
        return count;
    }
}
