using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    private sealed partial class SyncMerge10
    {
        private const string Entries = "entries";
        private const string ClipLinks = "media.entries";
        private readonly Dictionary<string,Entry> existing = [];
        private readonly Dictionary<string,string> localIds = [];
        private readonly Dictionary<string,string> restoredIds = [];

        private static Entry Row(JsonNode node) => node.Deserialize(DiaryJson.Default.Entry)
            ?? throw new InvalidDataException("Invalid sync entry.");

        private static string Identity(Entry e) => e.CalendarUid is string uid ? "uid:" + uid :
            e.Key + "/" + e.Text.Trim().ToUpperInvariant() + ContactKey(e.Detail);

        // Android IDs and provider baselines are meaningful only on the importing
        // phone. Share ordinary appointments so importing a calendar on another
        // device can never update or delete rows through this phone's provider.
        private static Entry Portable(Entry row)
        {
            var detail = row.Detail is { } d ? d with { Clip = null, CalendarKey = null, CalendarText = null,
                CalendarId = null, CalendarDuration = null, CalendarLocation = null } : null;
            return row with { Detail = detail == new EntryDetail() ? null : detail,
                CalendarUid = row.CalendarUid?.StartsWith("android:", StringComparison.Ordinal) == true ? null : row.CalendarUid };
        }

        private void ProjectEntries()
        {
            var used = baseline.Ids!.Values.ToHashSet();
            foreach (var (id, token) in baseline.Ids)
            {
                highWater = Math.Max(highWater, long.Parse(id, CultureInfo.InvariantCulture));
                localIds[token] = id;
            }
            var candidates = new Dictionary<string,Queue<string>>();
            var remote = new Dictionary<string,Entry>();
            foreach (var (token, node) in cloud.Read(Entries))
            {
                var row = Row(node);
                if (row.Id != token || !Guid.TryParseExact(token, "N", out _) || row.Key == null || row.Text == null ||
                    row.Detail?.Clip != null || row.CalendarUid?.StartsWith("android:", StringComparison.Ordinal) == true ||
                    row.Detail?.CalendarId != null)
                    throw new InvalidDataException("Invalid portable diary entry.");
                remote.Add(token, row);
                if (used.Contains(token)) continue;
                string identity = Identity(row);
                if (!candidates.TryGetValue(identity, out var queue)) candidates[identity] = queue = new();
                queue.Enqueue(token);
            }

            Dictionary<string, JsonNode> projected = [], clips = [];
            var numbers = new Dictionary<string,int>();
            foreach (var row in source.Entries)
            {
                highWater = Math.Max(highWater, long.Parse(row.Id, CultureInfo.InvariantCulture));
                var shared = Portable(row);
                if (!baseline.Ids.TryGetValue(row.Id, out var token))
                {
                    string identity = Identity(shared);
                    if (candidates.TryGetValue(identity, out var queue) && queue.Count > 0)
                        token = queue.Dequeue();
                    else
                    {
                        // Identical independently created items match once. Never
                        // collapse two deliberate copies on the same device.
                        int index = numbers.GetValueOrDefault(identity);
                        do token = Token(identity + "\n" + (index++).ToString(CultureInfo.InvariantCulture));
                        while (used.Contains(token) || remote.ContainsKey(token));
                        numbers[identity] = index;
                    }
                    used.Add(token);
                    baseline.Ids.Add(row.Id, token);
                    localIds.Add(token, row.Id);
                }
                shared = shared with { Id = token };
                if (remote.TryGetValue(token, out var other) && SameEntry(shared with { Since = other.Since }, other))
                    shared = other;
                existing.Add(token, row);
                projected.Add(token, JsonSerializer.SerializeToNode(shared, DiaryJson.Default.Entry)!);
                if (options.Attachments && row.Detail?.Clip is string clip) clips[token] = clip;
            }
            local.Set(Entries, projected);
            local.Set(ClipLinks, clips);
        }

        private List<Entry> ToLocalEntries()
        {
            var rows = new List<Entry>();
            var links = result.Read(ClipLinks);
            foreach (var (token, node) in result.Read(Entries))
            {
                if (!existing.ContainsKey(token))
                {
                    var fresh = checked(++highWater).ToString(CultureInfo.InvariantCulture);
                    if (localIds.TryGetValue(token, out var prior))
                    {
                        // Preserve the old row in Recently deleted under its
                        // original ID, and reconnect pages to the restored row.
                        restoredIds.Add(prior, fresh);
                        baseline.Ids!.Remove(prior);
                    }
                    localIds[token] = fresh;
                    baseline.Ids!.Add(fresh, token);
                }
                string id = localIds[token];
                var row = Row(node) with { Id = id };
                var previous = existing.GetValueOrDefault(token);
                var clip = options.Attachments ? links.GetValueOrDefault(token)?.GetValue<string>() : previous?.Detail?.Clip;
                if (previous != null && clip == previous.Detail?.Clip &&
                    JsonNode.DeepEquals(node, local.Read(Entries).GetValueOrDefault(token)))
                {
                    // No change to the portable fields. Preserve even legacy
                    // empty details and platform-only metadata byte for byte.
                    rows.Add(previous);
                    continue;
                }
                if (clip != null) row = row with { Detail = (row.Detail ?? new()) with { Clip = clip } };
                if (previous?.CalendarUid?.StartsWith("android:", StringComparison.Ordinal) == true && row.CalendarUid == null)
                {
                    var d = previous.Detail;
                    row = row with { CalendarUid = previous.CalendarUid };
                    if (d != null)
                        row = row with { Detail = (row.Detail ?? new()) with { CalendarKey = d.CalendarKey,
                            CalendarId = d.CalendarId, CalendarText = d.CalendarText, CalendarDuration = d.CalendarDuration,
                            CalendarLocation = d.CalendarLocation } };
                }
                if (previous != null && SameEntry(row with { Since = previous.Since }, previous)) row = previous;
                rows.Add(row);
            }
            return rows.OrderBy(e => long.Parse(e.Id, CultureInfo.InvariantCulture)).ToList();
        }

        private static bool TryMergeSeries(JsonNode? a, JsonNode? b, JsonNode? old, out JsonNode? merged)
        {
            merged = null;
            if (a == null || b == null || old == null) return false;
            var left = Row(a);
            var right = Row(b);
            var original = Row(old);
            if (original.Repeat == null || !SameEntry(left with { Skip = null }, original with { Skip = null }) ||
                !SameEntry(right with { Skip = null }, original with { Skip = null })) return false;
            // Two offline devices can change different occurrences of a series.
            var x = left.Skip ?? [];
            var y = right.Skip ?? [];
            var was = original.Skip ?? [];
            var dates = x.Intersect(y).Union(x.Concat(y).Except(was)).Order(StringComparer.Ordinal).ToArray();
            merged = JsonSerializer.SerializeToNode(original with { Skip = dates.Length == 0 ? null : dates },
                DiaryJson.Default.Entry);
            return true;
        }

        private static bool SameTime(Entry a, Entry b)
        {
            if (a.Key == b.Key) return true;
            if (a.Repeat == null && b.Repeat == null) return false;
            var slot = a.Key[10..];
            return Occurs(a, ParseDay(b.Key[..10]), slot) || Occurs(b, ParseDay(a.Key[..10]), slot) ||
                a.Repeat != null && b.Repeat != null && SeriesOverlap(a, b, slot);
        }

        // Distinct portable IDs may still claim one printed slot or the same
        // journal date. A resolution selects that device's pair, preserving an
        // existing appointment at its former time when a move is declined.
        private void CheckClashes()
        {
            var appointments = result.Read(Entries).Select(pair => Row(pair.Value)).Where(e => e.Key.Contains(':'));
            var times = new Dictionary<string,List<Entry>>();
            var exact = new Dictionary<string,string>();
            foreach (var entry in appointments.ToArray())
            {
                if (entry.Key.Length != 16) throw new InvalidDataException("Invalid appointment in sync file.");
                if (exact.TryGetValue(entry.Key, out var id)) Clash(Entries, id, entry.Id);
                else exact.Add(entry.Key, entry.Id);
                if (!times.TryGetValue(entry.Key[10..], out var same)) times[entry.Key[10..]] = same = [];
                same.Add(entry);
            }
            foreach (var group in times.Values)
                foreach (var series in group.Where(e => e.Repeat != null))
                    foreach (var row in group)
                    {
                        if (row.Key == series.Key ||
                            row.Repeat != null && string.CompareOrdinal(row.Id, series.Id) <= 0) continue;
                        if (SameTime(series, row)) Clash(Entries, series.Id, row.Id);
                    }

            foreach (var group in new[] { Pages, Journals }.Where(Enabled))
            {
                Dictionary<string,string> dates = [];
                foreach (var (id, node) in result.Read(group).ToArray())
                {
                    if (node["deleted"] != null || node["kind"]?.ToString() is not ("journal" or "scratch")) continue;
                    string key = node["kind"] + "/" + (node["day"] ?? node["week"]);
                    if (!dates.TryAdd(key, id)) Clash(group, dates[key], id);
                }
            }
        }

        private void Clash(string group, string first, string second)
        {
            var output = result.Read(group);
            if (!output.ContainsKey(first) || !output.ContainsKey(second)) return;
            var a = local.Read(group);
            var b = cloud.Read(group);
            // Already coexisting on one side (e.g. real appointments taking
            // precedence over generated instances) is not a new collision.
            bool Present(Dictionary<string, JsonNode> side) =>
                JsonNode.DeepEquals(output[first], side.GetValueOrDefault(first)) &&
                JsonNode.DeepEquals(output[second], side.GetValueOrDefault(second));
            if (Present(a) || Present(b)) return;
            if (!a.ContainsKey(first) || !b.ContainsKey(second)) (first, second) = (second, first);
            var choice = Resolve(group, first + "/" + second, a.GetValueOrDefault(first),
                b.GetValueOrDefault(second), false);
            var selected = choice == "remote" ? b : a;
            foreach (var key in new[] { first, second })
                if (selected.TryGetValue(key, out var item)) output[key] = item;
                else output.Remove(key);
        }
    }
}
