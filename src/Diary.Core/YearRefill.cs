using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    private static JsonObject PreferencesObject(string text) =>
        JsonNode.Parse(text, documentOptions: new JsonDocumentOptions { MaxDepth = 16 }) as JsonObject
            ?? throw new InputError("Check your diary preferences.");

    private static bool Archived(JsonObject? archives, string key) =>
        key.Length >= 4 && archives?[key[..4]] is JsonValue cover && cover.TryGetValue<int>(out _);

    // An occurrence in January can be edited even when its repeat template started
    // last year. Only dates outside the archive may be added to or removed from skip.
    private static void CheckArchive(SqliteCommand command, List<Entry> before, List<Entry> after)
    {
        if (before.Count == 0 && after.Count == 0) return;
        string raw = CompactSettings(command);
        if (!raw.Contains("\"archives\"", StringComparison.Ordinal) || raw.Contains("\"archives\":{}", StringComparison.Ordinal) ||
            PreferencesObject(raw)["archives"] is not JsonObject { Count: > 0 } years) return;
        Entry HistoricPart(Entry e) => e with { Skip = e.Skip?.Where(s => Archived(years, s)).ToArray() };
        var changed = before.Where(e => Archived(years, e.Key)).Select(HistoricPart).ToList();
        var result = after.Where(e => Archived(years, e.Key)).Select(HistoricPart).ToList();
        if (changed.Count != result.Count || Differences(changed, result).Count > 0)
            throw new InputError("This year is archived. Open Year-end refill to reopen it for editing.");
    }

    private static Response Refill(SqliteCommand command, Request request)
    {
        if (request.Year is not (>= 2026 and < 2099) || request.Cover is not (>= 0 and < 10))
            throw new InputError("Choose a year and cover.");
        int year = request.Year.Value;
        string label = year.ToString(CultureInfo.InvariantCulture);
        var diary = Capture(command, 6);
        var prefs = PreferencesObject(diary.Prefs);
        if (prefs["archives"] is not JsonObject) prefs["archives"] = new JsonObject();
        var archives = prefs["archives"]!.AsObject();
        if (Archived(archives, label)) return new Response(true, diary.Entries, Changed: 0);
        var target = new DateOnly(year + 1, 1, 1);
        while (target.DayOfWeek != DayOfWeek.Monday) target = target.AddDays(1);
        if (Archived(archives, Day(target))) throw new InputError("Reopen the destination year first.");

        if (prefs["refillIds"] is not JsonObject) prefs["refillIds"] = new JsonObject();
        var receipts = prefs["refillIds"]!.AsObject();
        if (receipts[label] is not JsonArray) receipts[label] = new JsonArray();
        var carried = receipts[label]!.AsArray();
        var done = carried.OfType<JsonValue>().Select(n => n.ToString()).ToHashSet();
        var ids = new HashSet<string>(request.Ids ?? [], StringComparer.Ordinal);
        ids.ExceptWith(done);
        var selected = diary.Entries.Where(x => ids.Contains(x.Id)).ToArray();
        if (selected.Length != ids.Count) throw Stale();
        foreach (var item in selected)
        {
            var (kind, date) = ParseKey(item.Key);
            if (date.Year != year || item.Done || item.Carried || item.EventKind != null || item.Repeat != null ||
                kind == Slot.Appointment || item.Key.EndsWith("/month", StringComparison.Ordinal))
                throw Stale();
        }
        Snapshot(command, diary, "before-refill-" + label);
        foreach (var item in selected)
        {
            string suffix = item.Key[10..] switch { "/note0" or "/note1" => "/note3", var s => s };
            var copy = CarriedCopy(item, item.Key[..10], Day(target) + suffix, Now(command));
            WriteEntry(command, copy);
            carried.Add(item.Id);
        }
        int oldCover = prefs["cover"] is JsonValue v && v.TryGetValue<int>(out int c) ? c : 5;
        var library = prefs["diaryCovers"] as JsonObject;
        if (library == null) prefs["diaryCovers"] = library = new JsonObject();
        library[label] = new JsonObject {
            ["cover"] = oldCover, ["texture"] = prefs["texture"]?.DeepClone(),
            ["six"] = prefs["six"]?.DeepClone()
        };
        archives[label] = oldCover;
        prefs["cover"] = request.Cover.Value;
        WritePrefs(command, prefs.ToJsonString());
        // Old undo tokens must not undo a source entry after it has been archived.
        command.CommandText = "DELETE FROM entry_change";
        command.ExecuteNonQuery();
        var entries = ReadEntries(command);
        if (entries.Count != diary.Entries.Count + selected.Length || Differences(diary.Entries, entries).Count != 0)
            throw new InvalidDataException("Refill verification failed.");
        return new Response(true, entries, Changed: selected.Length);
    }
}
