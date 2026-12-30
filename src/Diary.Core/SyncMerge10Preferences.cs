using System.Text.Json.Nodes;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    private sealed partial class SyncMerge10
    {
        // Only these paths may leave a device or be written by another one.
        // Native security, billing, reminder, contact, widget, calendar and
        // notification preferences are never copied across installations.
        private const string Pages = "pages", Journals = "journal", Money = "money9.rows";
        private const string Photos = "media.pages", JournalPhotos = "media.journal";
        private readonly HashSet<string> pagesWithPhotos = [];
        private bool prefsChanged;
        private static readonly string[] Settings = ["taskTemplates", "breaks", "plan7.custom", "paper7.marks", "paper8.custom"];
        private static readonly string[] Style = ["mode","scheme","pen","cover","glyphs","weekendShade","colorHolidays",
            "holidayTint","portraitHolidayTint","vacationTint","letterSize","ink","highlight","strikethrough","texture",
            "pageTurn","six","pencilCase","paper7.active","paper7.schemes","paper8.buttons","paper8.corners",
            "paper8.dates","plan7.layers","favourites9","listCategories"];
        private static readonly string[] Arrays = ["planning8.projects", "planning8.someday", "organise9.inbox",
            "organise14.sections", "organise14.customItems", "schedule15.templates", "personalFonts",
            "journal8.habits", "journal8.goals", "journal8.milestones", "journal8.reference", Money];
        private static readonly string[] Maps = ["archives", "refillIds", "diaryCovers", "weeks", "portraitWeeks",
            "plan7.goals", "paper7.notes", "paper7.ribbons", "tools13.routines", "tools13.pins", "paper8.margins", "paper8.drawings", "paper8.clips", "paper8.covers",
            "journal8.reflections", "writing16"];

        private bool Enabled(string group) => Included(group, options);
        public static bool Included(string group, SyncScope10 options) => group switch
        {
            Journals or "journal8.reflections" => options.Journal,
            JournalPhotos => options.Journal && options.Attachments,
            Photos or ClipLinks or "paper8.clips" or "paper8.covers" => options.Attachments,
            Money => options.Money,
            "personalFonts" or "writing16" => options.Fonts,
            "appearance" or "diaryCovers" or "weeks" or "portraitWeeks" => options.Appearance,
            Entries or Pages or "settings" => true,
            _ => Arrays.Contains(group) || Maps.Contains(group)
        };

        private static bool Destructive(string group) => group is Entries or Pages or Journals or "archives"
            or "plan7.goals" or "paper7.ribbons" or "tools13.routines" or "paper7.notes" or "paper8.margins" or "paper8.drawings" or "journal8.reflections"
            || Arrays.Contains(group);

        private JsonNode? Get(string path)
        {
            var parts = path.Split('.');
            return parts.Length == 1 ? prefs[path] : prefs[parts[0]]?[parts[1]];
        }

        private void Put(string path, JsonNode? item)
        {
            prefsChanged = true;
            var parts = path.Split('.');
            var target = prefs;
            if (parts.Length == 2)
            {
                prefs[parts[0]] ??= new JsonObject();
                target = prefs[parts[0]]!.AsObject();
            }
            if (item == null) target.Remove(parts[^1]);
            else target[parts[^1]] = item;
        }

        private static string IdOf(JsonNode item)
        {
            if (item is not JsonObject || item["id"]?.GetValue<string>() is not { Length: > 0 and <= 200 } id)
                throw new InvalidDataException("An item has no stable ID. Review the diary before syncing.");
            return id;
        }

        private void ProjectPrefs()
        {
            foreach (var (name, paths) in new[] { ("settings", Settings), ("appearance", Style) })
            {
                if (!Enabled(name)) continue;
                Dictionary<string, JsonNode> values = [];
                foreach (var path in paths)
                    if (Get(path) is JsonNode node) values.Add(path, node);
                local.Set(name, values);
            }
            foreach (var name in Arrays.Where(Enabled))
            {
                if (Get(name) is not JsonArray list) continue;
                Dictionary<string, JsonNode> records = [];
                foreach (var item in list)
                    if (item == null || !records.TryAdd(IdOf(item), item))
                        throw new InvalidDataException("Resolve duplicate list identifiers before syncing.");
                local.Set(name, records);
            }
            foreach (var name in Maps.Where(Enabled))
            {
                if (Get(name) is not JsonObject map) continue;
                Dictionary<string, JsonNode> records = [];
                foreach (var pair in map)
                {
                    if (pair.Value == null) continue;
                    if (name == "refillIds")
                    {
                        var ids = new JsonArray();
                        foreach (var id in pair.Value.AsArray())
                            if (id != null && baseline.Ids!.TryGetValue(id.ToString(), out var key)) ids.Add(key);
                        if (ids.Count > 0) records.Add(pair.Key, ids);
                    }
                    else records.Add(pair.Key, pair.Value);
                }
                local.Set(name, records);
            }
            if (prefs["pages"] is not JsonArray pages) return;
            Dictionary<string, JsonNode> writing = [], journals = [], photos = [], privatePhotos = [];
            foreach (var page in pages.OfType<JsonObject>())
            {
                bool journal = IsJournal(page);
                if (journal && !options.Journal) continue;
                var id = IdOf(page);
                var copy = page.DeepClone().AsObject();
                var media = SplitMedia(copy, options.Attachments);
                if (page["photos"] is JsonObject { Count: > 0 } || page["photoIds"] is JsonArray { Count: > 0 })
                    pagesWithPhotos.Add(id);
                foreach (var revision in Revisions(copy))
                {
                    if (revision["link"] is not JsonValue reference) continue;
                    revision["link"] = baseline.Ids!.GetValueOrDefault(reference.ToString());
                }
                if (!(journal ? journals : writing).TryAdd(id, copy))
                    throw new InvalidDataException("Resolve duplicate notebook IDs before syncing.");
                if (options.Attachments && media.Count > 0) (journal ? privatePhotos : photos).Add(id, media);
            }
            local.Set(Pages, writing);
            local.Set(Journals, journals);
            local.Set(Photos, photos);
            local.Set(JournalPhotos, privatePhotos);
        }

        private static bool IsJournal(JsonObject page) => page["kind"]?.ToString() == "journal";

        private static IEnumerable<JsonObject> Revisions(JsonObject page)
        {
            yield return page;
            if (page["versions"] is JsonArray versions)
                foreach (var version in versions.OfType<JsonObject>()) yield return version;
        }

        // Keep photos in their own optional collection. Version dates, rather
        // than array offsets, survive insertions into the page history.
        private static JsonObject SplitMedia(JsonObject page, bool capture = true)
        {
            var photos = new JsonObject();
            foreach (var revision in Revisions(page))
            {
                var key = revision == page ? "current" : revision["updated"]?.ToString();
                foreach (var field in new[] { "photos", "photoIds" })
                {
                    if (capture && key != null && revision[field] is JsonNode value &&
                        value is not (JsonArray { Count: 0 } or JsonObject { Count: 0 }))
                    {
                        photos[key] ??= new JsonObject();
                        photos[key]![field] = value.DeepClone();
                    }
                    revision.Remove(field);
                }
            }
            return photos;
        }

        private static void RestoreMedia(JsonObject page, JsonObject? photos)
        {
            if (photos == null) return;
            foreach (var revision in Revisions(page))
            {
                var key = revision == page ? "current" : revision["updated"]?.ToString();
                if (key == null || photos[key] is not JsonObject record) continue;
                foreach (var field in new[] { "photos", "photoIds" })
                    if (record[field] is JsonNode item) revision[field] = item.DeepClone();
            }
        }

        private int WritePreferences()
        {
            if (restoredIds.Count > 0)
            {
                if (prefs["refillIds"] is JsonObject receipts)
                    foreach (var list in receipts.Select(p => p.Value).OfType<JsonArray>())
                        for (int i = 0; i < list.Count; i++)
                            if (list[i] is JsonValue value && restoredIds.TryGetValue(value.ToString(), out var id))
                            {
                                prefsChanged = true;
                                list[i] = id;
                            }
                if (prefs["pages"] is JsonArray links)
                    foreach (var page in links.OfType<JsonObject>().SelectMany(Revisions))
                        if (page["link"] is JsonValue link && restoredIds.TryGetValue(link.ToString(), out var id))
                        {
                            prefsChanged = true;
                            page["link"] = id;
                        }
            }
            foreach (var (name, paths) in new[] { ("settings", Settings), ("appearance", Style) })
            {
                if (!Enabled(name)) continue;
                foreach (var path in paths)
                    if (Changed(name, path)) Put(path, result.Read(name).GetValueOrDefault(path)?.DeepClone());
            }
            foreach (var name in Arrays.Where(Enabled))
            {
                if (!GroupChanged(name)) continue;
                var edited = (Get(name) as JsonArray)?.DeepClone().AsArray() ?? [];
                if (ReplaceItems(edited, name) > 0) Put(name, edited);
            }
            foreach (var name in Maps.Where(Enabled))
            {
                if (!GroupChanged(name)) continue;
                var edited = (Get(name) as JsonObject)?.DeepClone().AsObject() ?? [];
                bool modified = false;
                foreach (var key in local.Read(name).Keys.Union(result.Read(name).Keys))
                {
                    if (!Changed(name, key)) continue;
                    modified = true;
                    if (!result.Read(name).TryGetValue(key, out var value)) edited.Remove(key);
                    else if (name == "refillIds")
                    {
                        var ids = new JsonArray();
                        foreach (var token in value.AsArray())
                            if (token != null && localIds.TryGetValue(token.ToString(), out var id)) ids.Add(id);
                        edited[key] = ids;
                    }
                    else edited[key] = value.DeepClone();
                }
                if (modified) Put(name, edited);
            }
            if (!GroupChanged(Pages) && !GroupChanged(Journals) && !GroupChanged(Photos) && !GroupChanged(JournalPhotos))
                return 0;
            var pages = (prefs["pages"] as JsonArray)?.DeepClone().AsArray() ?? [];
            int changed = ReplaceItems(pages, Pages);
            if (options.Journal) changed += ReplaceItems(pages, Journals);
            if (changed > 0)
            {
                Put("pages", pages);
                // Ensure an open widget editor cannot re-save a stale checklist.
                prefs["widgetRevision"] = Token(pages.ToJsonString());
            }
            return changed;
        }

        private bool Changed(string group, string key) =>
            !JsonNode.DeepEquals(local.Read(group).GetValueOrDefault(key), result.Read(group).GetValueOrDefault(key));

        private bool GroupChanged(string group) => Enabled(group) &&
            local.Read(group).Keys.Union(result.Read(group).Keys).Any(key => Changed(group, key));

        private int ReplaceItems(JsonArray target, string name)
        {
            bool pages = name is Pages or Journals;
            string media = name == Journals ? JournalPhotos : Photos;
            var positions = new Dictionary<string,int>();
            for (int i = 0; i < target.Count; i++)
                if (target[i] is JsonObject row) positions.Add(IdOf(row), i);
            List<int> deleted = [];
            int count = 0;
            foreach (var id in local.Read(name).Keys.Union(result.Read(name).Keys))
            {
                if (!Changed(name, id) && !(pages && Enabled(media) && Changed(media, id))) continue;
                int at = positions.GetValueOrDefault(id, -1);
                if (!result.Read(name).TryGetValue(id, out var next))
                {
                    if (at >= 0) deleted.Add(at);
                    continue;
                }
                if (IdOf(next) != id) throw new InvalidDataException("The sync record ID is inconsistent.");
                var item = next.DeepClone().AsObject();
                if (pages)
                {
                    if (IsJournal(item) != (name == Journals) ||
                        at >= 0 && IsJournal(target[at]!.AsObject()) != IsJournal(item))
                        throw new InvalidDataException("A journal and a notebook page have the same ID.");
                    SplitMedia(item, false);
                    JsonObject? files = options.Attachments ? result.Read(media).GetValueOrDefault(id) as JsonObject :
                        at >= 0 ? SplitMedia(target[at]!.AsObject()) : null;
                    RestoreMedia(item, files);
                    foreach (var revision in Revisions(item))
                        if (revision["link"] is JsonValue link) revision["link"] = localIds.GetValueOrDefault(link.ToString());
                }
                if (at < 0) target.Add(item);
                else target[at] = item;
                count++;
            }
            foreach (var i in deleted.OrderDescending()) target.RemoveAt(i);
            return count + deleted.Count;
        }
    }
}
