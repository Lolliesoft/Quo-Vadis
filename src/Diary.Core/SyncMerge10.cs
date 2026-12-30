using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace Diary.Core;

public sealed record SyncScope10(bool Journal = false, bool Money = false, bool Attachments = false, bool Appearance = false, bool Fonts = false);
public sealed record SyncConflict10(string Id, string Kind, string Local, string Remote, bool CanKeepBoth);
public sealed record SyncResult10(byte[] Local, byte[] Remote, byte[] Baseline, SyncConflict10[] Conflicts,
    int Added, int Updated, int Deleted, int PagesChanged);

// Both documents are private and must be encrypted by the caller. Only the
// local baseline contains the mapping from SQLite row IDs to portable IDs.
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed record SyncFile10(int Version, Dictionary<string, Dictionary<string, JsonNode>> Groups,
    Dictionary<string, string>? Ids = null)
{
    public Dictionary<string,HashSet<string>> Removed { get; init; } = [];
    public Dictionary<string, JsonNode> Read(string name) => Groups.GetValueOrDefault(name) ?? [];
    public bool Deleted(string name, string id) => Removed.GetValueOrDefault(name)?.Contains(id) == true;
    public void Set(string name, Dictionary<string, JsonNode> items)
    {
        if (items.Count > 0) Groups[name] = items;
        else Groups.Remove(name);
    }
}

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(SyncFile10))]
internal partial class SyncJson10 : JsonSerializerContext;

public sealed partial class DiaryStore
{
    // AUTOINCREMENT may have advanced past every currently visible row.
    public long SyncHighWater10() => Transact(command =>
    {
        command.CommandText = "SELECT seq FROM sqlite_sequence WHERE name='entries'";
        return (long?)command.ExecuteScalar() ?? 0;
    });

    // This changes neither SQLite nor the cloud. Resolutions are tied to the
    // two values being compared, so a refreshed preview cannot apply a stale vote.
    public static SyncResult10 MergeSync10(byte[] current, byte[]? baseline, byte[]? remote, SyncScope10 scope,
        IReadOnlyDictionary<string, string>? choices = null, long highWater = 0, bool concurrent = false)
    {
        var source = Decode(current);
        var engine = new SyncMerge10(source, ReadWire10(baseline, true), ReadWire10(remote, false), scope, choices, highWater, concurrent);
        return engine.Run(current, baseline, remote);
    }

    private static SyncFile10 ReadWire10(byte[]? data, bool local)
    {
        if (data == null) return new(1, [], local ? [] : null);
        if (data.Length > MaxBackupBytes) throw new InvalidDataException("The sync file is too large.");
        var file = JsonSerializer.Deserialize(data, SyncJson10.Default.SyncFile10);
        if (file is not { Version: 1, Groups: not null, Removed: not null } || local != (file.Ids != null) ||
            file.Groups.Values.Any(g => g == null || g.Values.Any(v => v == null)) ||
            file.Removed.Any(g => g.Value == null || g.Value.Any(id => id == null || file.Read(g.Key).ContainsKey(id))) ||
            file.Ids != null && (file.Ids.Values.Distinct().Count() != file.Ids.Count ||
                file.Ids.Any(p => !long.TryParse(p.Key, NumberStyles.None, CultureInfo.InvariantCulture, out var n)
                    || n < 1 || !Guid.TryParseExact(p.Value, "N", out _))))
            throw new InvalidDataException("Invalid or unsupported PlanMyWeek sync file.");
        return file;
    }

    // A relay with an optional category turned off may carry that category
    // between two other devices. It must never decide between rival edits.
    public static byte[] CombineExcluded10(byte[] first, byte[] second, SyncScope10 scope)
    {
        var merged = ReadWire10(second, false);
        var prior = ReadWire10(first, false);
        foreach (var name in prior.Groups.Keys.Union(prior.Removed.Keys))
        {
            if (SyncMerge10.Included(name, scope)) continue;
            var branch = merged.Read(name);
            foreach (var (id, value) in prior.Read(name))
                if (merged.Deleted(name, id) || !branch.TryAdd(id, value) && !JsonNode.DeepEquals(branch[id], value))
                    throw new InvalidOperationException("Resolve edits on a device syncing this category.");
            merged.Set(name, branch);
            if (prior.Removed.TryGetValue(name, out var removed))
            {
                if (removed.Overlaps(branch.Keys))
                    throw new InvalidOperationException("Resolve deletions on a device syncing this category.");
                var combined = merged.Removed.GetValueOrDefault(name) ?? [];
                combined.UnionWith(removed);
                merged.Removed[name] = combined;
            }
        }
        return SyncMerge10.EncodeWire(merged);
    }

    // Check for background saves inside the same transaction as the safety
    // copy, bin, replacement and read-back. Never replace device alarm state.
    public int ApplySync10(byte[] expected, byte[] replacement) => ApplySyncRows(expected, replacement, false);

    private int ApplySyncRows(byte[] expected, byte[] replacement, bool undo)
    {
        var merged = Decode(replacement);
        return Transact(command =>
        {
            var current = Capture(command, 6);
            if (!Encode(current).AsSpan().SequenceEqual(expected) ||
                merged.Reminders != current.Reminders || !merged.Delivered.SequenceEqual(current.Delivered))
                throw new InvalidDataException("The diary changed. Review the sync again.");
            if (expected.AsSpan().SequenceEqual(replacement)) return current.Entries.Count;
            var additions = Differences(merged.Entries, current.Entries);
            var previous = Differences(current.Entries, merged.Entries);
            Remember12(command,previous,additions);
            command.CommandText = "SELECT seq FROM sqlite_sequence WHERE name='entries'";
            var seq = (long?)command.ExecuteScalar() ?? 0;
            var oldIds = previous.Select(e => e.Id).ToHashSet();
            if (!undo && additions.Any(e => !oldIds.Contains(e.Id) && long.Parse(e.Id, CultureInfo.InvariantCulture) <= seq))
                throw new InvalidDataException("An entry number changed. Review the sync again.");

            Snapshot(command, current, undo ? "before-undo-sync" : "before-sync");
            if (previous.Count != 0 || additions.Count != 0)
            {
                var retained = additions.Select(e => e.Id).ToHashSet();
                var deleted = previous.Where(e => !retained.Contains(e.Id)).Select(e =>
                    new DeletedItem(Guid.NewGuid().ToString("N"), e, Now(command), false)).ToList();
                UpdateBin(command, deleted, []);
                command.CommandText = "DELETE FROM entries WHERE id=$id";
                var id = command.Parameters.Add("$id", Microsoft.Data.Sqlite.SqliteType.Text);
                foreach (var row in previous)
                {
                    id.Value = row.Id;
                    if (command.ExecuteNonQuery() != 1) throw new InvalidDataException("An entry changed during sync.");
                }
                InsertEntries(command, additions);
                command.CommandText = "DELETE FROM entry_change";
                command.ExecuteNonQuery();
            }
            if (current.Prefs != merged.Prefs)
            {
                RecoverSyncedLists15(command, current.Prefs, merged.Prefs);
                WritePrefs(command, merged.Prefs);
            }
            VerifyUpgrade(merged, Capture(command, 6));
            return merged.Entries.Count;
        });
    }

    private sealed partial class SyncMerge10(Archive source, SyncFile10 before, SyncFile10 cloud,
        SyncScope10 scope, IReadOnlyDictionary<string,string>? choices, long watermark, bool concurrent)
    {
        private readonly SyncFile10 local = new(1, []);
        private readonly SyncFile10 result = new(1, new(cloud.Groups)) { Removed = new(cloud.Removed) };
        private readonly SyncFile10 baseline = new(1, new(before.Groups), new(before.Ids!)) { Removed = new(before.Removed) };
        private readonly List<SyncConflict10> conflicts = [];
        private readonly JsonObject prefs = PreferencesObject(source.Prefs);
        private readonly SyncScope10 options = scope;
        private long highWater = watermark;

        public SyncResult10 Run(byte[] current, byte[]? previous, byte[]? remote)
        {
            ProjectEntries();
            ProjectPrefs();
            InspectDeletions15();
            foreach (var group in local.Groups.Keys.Union(before.Groups.Keys).Union(cloud.Groups.Keys))
            {
                if (!Enabled(group)) continue;
                result.Set(group, MergeGroup(group));
            }
            CheckClashes();
            if (conflicts.Count != 0)
                return new(current, remote ?? [], previous ?? [], [.. conflicts], 0, 0, 0, 0);

            // Skipped collections retain BOTH their former baseline and any
            // existing cloud data. Enabling them later still compares all edits.
            foreach (var group in before.Groups.Keys.Union(result.Groups.Keys).Union(local.Groups.Keys)
                .Union(cloud.Groups.Keys).Union(before.Removed.Keys).Union(cloud.Removed.Keys).Where(Enabled))
            {
                baseline.Set(group, result.Read(group));
                // Store IDs only. A missing ID on another independent branch
                // is a new addition here unless that branch explicitly removed it.
                HashSet<string> removed = new(cloud.Removed.GetValueOrDefault(group) ?? []);
                removed.UnionWith(before.Removed.GetValueOrDefault(group) ?? []);
                removed.UnionWith(before.Read(group).Keys);
                removed.UnionWith(cloud.Read(group).Keys);
                removed.UnionWith(local.Read(group).Keys);
                removed.ExceptWith(result.Read(group).Keys);
                if (removed.Count > 0) baseline.Removed[group] = result.Removed[group] = removed;
                else { baseline.Removed.Remove(group); result.Removed.Remove(group); }
            }
            CarryDeletions15();
            var rows = ToLocalEntries();
            int pages = WritePreferences();
            var target = source with { Entries = rows, Prefs = prefsChanged ? prefs.ToJsonString() : source.Prefs };
            byte[] updated = Encode(target);
            Decode(updated); // Recheck slot, recurrence, UID, checksum, bounds and maximum size before upload.
            var old = source.Entries.ToDictionary(e => e.Id);
            int added = rows.Count(e => !old.ContainsKey(e.Id));
            int changed = rows.Count(e => old.TryGetValue(e.Id, out var row) && !SameEntry(e, row));
            return new(updated, EncodeWire(result), EncodeWire(baseline), [], added, changed,
                old.Count + added - rows.Count, pages);
        }

        public static byte[] EncodeWire(SyncFile10 document)
        {
            var bytes = JsonSerializer.SerializeToUtf8Bytes(document, SyncJson10.Default.SyncFile10);
            if (bytes.Length > MaxBackupBytes) throw new InvalidDataException("The combined sync file is too large.");
            return bytes;
        }

        private static string Token(string text) =>
            Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)), 0, 16).ToLowerInvariant();

        private Dictionary<string,JsonNode> MergeGroup(string name)
        {
            var a = local.Read(name);
            var b = cloud.Read(name);
            var old = before.Read(name);
            Dictionary<string, JsonNode> merged = [];
            foreach (var id in b.Keys.Union(a.Keys))
            {
                var left = a.GetValueOrDefault(id);
                var right = b.GetValueOrDefault(id);
                var last = old.GetValueOrDefault(id);
                JsonNode? winner;
                if (JsonNode.DeepEquals(left, right)) winner = right;
                // First-time setup materialises empty arrays in the UI, even
                // on devices where the owner has never used these tools.
                else if (name == "settings" && last == null && left is JsonArray { Count: 0 } && right != null) winner = right;
                else if (name == "settings" && last == null && right is JsonArray { Count: 0 } && left != null) winner = left;
                // An older restored diary or a replaced cloud file can look
                // just like a batch deletion. Confirm removals of user data.
                else if (concurrent && right == null && !cloud.Deleted(name,id)) winner = left;
                else if (concurrent && left == null && last == null && !before.Deleted(name,id)) winner = right;
                else if (name == Entries && agreedDeletes15.Contains(id)) winner = null;
                else if ((last != null && (left == null || right == null) ||
                    left == null && before.Deleted(name,id) && concurrent ||
                    right == null && cloud.Deleted(name,id) && !before.Deleted(name,id)) && Destructive(name))
                    winner = Resolve(name, id, left, right, false) == "remote" ? right : left;
                else if (!concurrent && JsonNode.DeepEquals(last, left)) winner = right;
                else if (!concurrent && JsonNode.DeepEquals(last, right)) winner = left;
                else if (!concurrent && name == Entries && TryMergeSeries(left, right, last, out var combined)) winner = combined;
                else
                {
                    bool both = CanDuplicate(name, id, left, right);
                    var choice = Resolve(name, id, left, right, both);
                    winner = choice == "remote" ? right : left;
                    if (choice == "both")
                    {
                        string copy = Token(name + "/" + id + "/" + right!.ToJsonString());
                        var other = right.DeepClone();
                        other["id"] = copy;
                        if (other["versions"] is JsonArray history)
                            foreach (var item in history.OfType<JsonObject>()) item["id"] = copy;
                        merged.Add(copy, other);
                    }
                }
                if (winner != null) merged.Add(id, winner);
            }
            return merged;
        }

        private bool CanDuplicate(string group, string id, JsonNode? a, JsonNode? b)
        {
            if (a == null || b == null) return false;
            return group switch
            {
                Entries => new[] { a, b }.All(node => node["repeat"] == null && node["calendarUid"] == null &&
                    node["carriedTo"] == null && !node["key"]!.ToString().Contains(':')),
                Pages => !pagesWithPhotos.Contains(id) && !cloud.Read(Photos).ContainsKey(id) &&
                    new[] { a, b }.All(node => node["kind"]?.ToString() is "notebook" or "template" or "list" &&
                        node["deleted"] == null && node["private"]?.ToString() != "true"),
                "organise9.inbox" or "planning8.someday" or "organise14.customItems" => true,
                _ => false
            };
        }

        private string Resolve(string group, string key, JsonNode? a, JsonNode? b, bool both)
        {
            var id = Token(group + "/" + key + "\n" + a?.ToJsonString() + "\n" + b?.ToJsonString());
            var choice = choices?.GetValueOrDefault(id);
            if (choice is "local" or "remote" || both && choice == "both") return choice;
            static bool Private(JsonNode? node) => node is JsonObject o &&
                (o["private"]?.ToString() == "true" || o["detail"]?["private"]?.ToString() == "true");
            string Label(JsonNode? item)
            {
                if (item == null) return "Deleted";
                if (group is Journals or "journal8.reflections") return "Journal entry";
                if (group == "money9.rows") return "Payment";
                if (group is "personalFonts" or "writing16") return "Personal font";
                if (Private(a) || Private(b)) return "Private item";
                if (group is Photos or JournalPhotos or "paper8.clips" or "paper8.covers" or ClipLinks) return "Saved attachment";
                if (item is JsonArray list) return list.Count == 1 ? "1 item" : list.Count + " items";
                if (item is not JsonObject value)
                    return group == "appearance" && item.ToString().Length <= 32 ? item.ToString() : "Saved value";
                if (value["deleted"] != null) return "Recently deleted";
                string text = (value["title"] ?? value["text"] ?? value["label"] ?? value["name"])?.ToString() ?? "Saved item";
                if (text.Length > 90) text = text[..90] + "…";
                return group == Entries ? value["key"] + " · " + text : text;
            }
            string kind = group switch
            {
                Entries => "Diary entry", Pages => "Notebook page", Journals => "Daily journal",
                "money9.rows" => "Payment", "planning8.projects" => "Project", "organise9.inbox" => "Inbox",
                "organise14.sections" => "Weekly section", "organise14.customItems" => "Weekly list item",
                "schedule15.templates" => "Week template",
                "personalFonts" or "writing16" => "Personal fonts",
                "journal8.reflections" => "Reflection", "journal8.habits" => "Habit",
                "paper7.ribbons" => "Weekly bookmark", "paper7.notes" => "Sticky note",
                "tools13.routines" => "Flexible routine", "tools13.pins" => "Countdown",
                "appearance" => "Appearance · " + key,
                "settings" => key switch { "taskTemplates" => "Task templates", "breaks" => "Vacations",
                    "paper7.marks" => "Bookmarks", _ => "Custom dates" },
                Photos or JournalPhotos or "paper8.clips" or "paper8.covers" or ClipLinks => "Attachment",
                _ => "Diary setting"
            };
            conflicts.Add(new(id, kind, Label(a), Label(b), both));
            return "local";
        }
    }
}
