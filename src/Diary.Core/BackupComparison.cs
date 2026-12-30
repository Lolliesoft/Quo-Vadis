using Microsoft.Data.Sqlite;
using System.Text.Json.Nodes;

namespace Diary.Core;

public sealed record BackupComparison(int Total, int NewEntries, int Matching, int Conflicts,
    int LocalOnly, int NewPages, int PageConflicts, bool SettingsDiffer, string[] Additions, string[] Differences,
    string Revision, string FileRevision, int Pages = 0, int Photos = 0, int RepeatExceptions = 0,
    bool RemindersDiffer = false)
{
    public string[] Choices { get; init; } = [];
    // Null requests the original full additive merge. An empty array selects nothing.
    public int[]? Selected { get; init; }
}

public sealed partial class DiaryStore
{
    private sealed record MergePlan(BackupComparison Preview, List<Entry> Entries, string Preferences);

    public BackupComparison CompareBackup(byte[] bytes)
    {
        var source = Decode(bytes);
        return Transact(cmd => Compare(Capture(cmd, 6), source).Preview);
    }

    // No edit timestamps exist for older entries. Never assume a copy is more
    // recent based on its export date. Every ambiguous row stays on the phone.
    private static MergePlan Compare(Archive local, Archive source, int[]? selected = null)
    {
        var prefs = PreferencesObject(local.Prefs);
        var previous = PreferencesObject(source.Prefs);
        var years = prefs["archives"] as JsonObject;
        var ids = local.Entries.ToDictionary(e => e.Id);
        var uids = local.Entries.Where(e => e.CalendarUid != null).ToDictionary(e => e.CalendarUid!);
        var known = local.Entries.ToLookup(e => (e.Key, e.Text, ContactKey(e.Detail)));
        var incoming = new List<Entry>();
        var timed = local.Entries.Where(e => e.Key.Contains(':')).ToList();
        var additions = new List<string>();
        var choices = new List<string>();
        var keep = selected?.ToHashSet();
        bool Include(string label)
        {
            choices.Add(label);
            return keep == null || keep.Contains(choices.Count - 1);
        }
        bool copiedFile = false;
        var conflicts = new List<string>();
        int same = 0, overlap = 0, newPages = 0, pageConflicts = 0;
        static string Short(string text) => text.Length > 70 ? text[..70] + "…" : text;
        static string Describe(Entry e)
        {
            var key = e.Key.Replace("/priority", " · Focus");
            foreach (var list in WeeklyLists) key = key.Replace("/" + list.Slot, " · " + list.Label);
            return key.Replace('/', ' ') + " · " + Short(e.Text);
        }
        foreach (var item in source.Entries)
        {
            ids.TryGetValue(item.Id, out var here);
            if (here == null && item.CalendarUid != null) uids.TryGetValue(item.CalendarUid, out here);
            here ??= known[(item.Key, item.Text, ContactKey(item.Detail))].FirstOrDefault();
            if (here != null && SameEntry(here, item with { Id = here.Id }))
            {
                same++;
                continue;
            }
            bool archived = Archived(years, item.Key);
            if (!archived && here == null && item.Key.Contains(':'))
            {
                var day = ParseDay(item.Key[..10]);
                // Keep appointments already on this phone, including generated occurrences.
                here = timed.FirstOrDefault(e =>
                    (e.Key[..10] == item.Key[..10] || Occurs(e, day, e.Key[10..]) ||
                     item.Repeat != null && Occurs(item, ParseDay(e.Key[..10]), item.Key[10..])) &&
                    Minutes(e.Key) < Minutes(item.Key) + (item.Duration ?? 30) &&
                    Minutes(item.Key) < Minutes(e.Key) + (e.Duration ?? 30));
            }
            if (archived || here != null)
            {
                overlap++;
                if (conflicts.Count < 10) conflicts.Add("Backup · " + Describe(item) + "\n" +
                    (archived ? "This year is archived" : "Phone · " + Describe(here!)));
                continue;
            }
            if (!Include(Describe(item))) continue;
            // Use the source clip only when its appointment is selected. Never
            // overwrite a different local file, even if a restored ID collides.
            if (item.Detail?.Clip is string clip && previous["paper8"] is JsonObject paper &&
                paper["clips"] is JsonObject files && files[clip] is JsonObject file)
            {
                prefs["paper8"] ??= new JsonObject();
                var target = prefs["paper8"]!.AsObject();
                target["clips"] ??= new JsonObject();
                var attachments = target["clips"]!.AsObject();
                if (attachments[clip] != null && !JsonNode.DeepEquals(attachments[clip], file))
                    throw new InvalidDataException("An attachment with the same identifier differs. Review the file first.");
                attachments[clip] ??= file.DeepClone();
                copiedFile = true;
            }
            incoming.Add(item);
            if (additions.Count < 10) additions.Add(Describe(item));
        }

        // A notebook/journal is stored in portable preferences. Never replace a
        // local page, especially an edited sketch, during an additive merge.
        if (previous["pages"] is JsonArray other)
        {
            var pages = prefs["pages"] as JsonArray ?? new JsonArray();
            var all = pages.OfType<JsonObject>().ToLookup(p => p["id"]?.ToString());
            var seen = new HashSet<string>();
            var days = pages.OfType<JsonObject>().Select(PageKey).Where(k => k != null).ToHashSet();
            foreach (var page in other.OfType<JsonObject>())
            {
                var id = page["id"]?.ToString();
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;
                var current = all[id].FirstOrDefault();
                if (current != null && JsonNode.DeepEquals(current, page)) continue;
                var date = (page["day"] ?? page["week"])?.ToString() ?? "";
                var title = Short(page["title"]?.ToString() ?? "Untitled");
                if (current != null || Archived(years, date) || PageKey(page) is string k && !days.Add(k))
                {
                    pageConflicts++;
                    if (conflicts.Count < 10) conflicts.Add("Page · " + title + " · kept on this phone");
                    continue;
                }
                if (!Include("Page · " + title + (date.Length > 0 ? " · " + date : ""))) continue;
                pages.Add(page.DeepClone());
                if (additions.Count < 10) additions.Add("Page · " + title);
                newPages++;
            }
            if (newPages > 0 && prefs["pages"] == null) prefs["pages"] = pages;
        }

        static string? PageKey(JsonObject x) => x["deleted"] != null ? null : x["kind"]?.ToString() switch
        {
            "journal" when x["day"] != null => "journal/" + x["day"],
            "scratch" when x["week"] != null => "scratch/" + x["week"],
            _ => null
        };

        var writing = previous["pages"] as JsonArray;
        var photos = writing?.OfType<JsonObject>().Sum(page => (page["photos"] as JsonObject)?.Count ?? 0) ?? 0;
        var preview = new BackupComparison(source.Entries.Count, incoming.Count, same, overlap,
            ids.Keys.Except(source.Entries.Select(e => e.Id)).Count(), newPages, pageConflicts,
            local.Reminders != source.Reminders || local.Prefs != source.Prefs,
            additions.ToArray(), conflicts.ToArray(), Checksum(local), Checksum(source), writing?.Count ?? 0,
            photos, source.Entries.Sum(e => e.Skip?.Length ?? 0), local.Reminders != source.Reminders);
        if (keep != null && keep.Any(i => i < 0 || i >= choices.Count))
            throw new InvalidDataException("Review your selection again.");
        return new MergePlan(preview with { Choices = choices.ToArray() }, incoming,
            newPages == 0 && !copiedFile ? local.Prefs : prefs.ToJsonString());
    }

    public int MergeBackup(byte[] bytes, BackupComparison comparison)
    {
        var source = Decode(bytes);
        return Transact(command =>
        {
            var current = Capture(command, 6);
            var plan = Compare(current, source, comparison.Selected);
            if (comparison.Revision != plan.Preview.Revision || comparison.FileRevision != plan.Preview.FileRevision)
                throw new InvalidDataException("The diary changed. Compare the backup again.");
            int count = plan.Entries.Count + plan.Preview.NewPages;
            if (count == 0) return 0;
            string[] deliveries = comparison.Selected == null ? source.Delivered : [];
            var merged = current with
            {
                Entries = current.Entries.Concat(plan.Entries).OrderBy(e => long.Parse(e.Id, System.Globalization.CultureInfo.InvariantCulture)).ToList(),
                Prefs = plan.Preferences,
                Delivered = current.Delivered.Union(deliveries).Order(StringComparer.Ordinal).ToArray()
            };
            // Refuse a merge that would make the combined diary impossible to back up.
            Decode(Encode(merged));
            Snapshot(command, current, "before-merge");
            Activity15(command,"Merged from backup",count);
            InsertEntries(command, plan.Entries);
            if (current.Prefs != merged.Prefs) WritePrefs(command, merged.Prefs);
            using var put = Mutation(command);
            put.CommandText = "INSERT OR IGNORE INTO delivered(slot) VALUES ($slot)";
            var key = put.Parameters.Add("$slot", SqliteType.Text);
            foreach (string item in deliveries)
            {
                key.Value = item;
                put.ExecuteNonQuery();
            }
            command.CommandText = "DELETE FROM entry_change";
            command.ExecuteNonQuery();
            VerifyUpgrade(merged, Capture(command, 6));
            return count;
        });
    }
}
