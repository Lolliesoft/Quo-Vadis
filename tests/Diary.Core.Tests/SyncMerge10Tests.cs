using Diary.Core;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

internal static class SyncMerge10Tests
{
    private static void Require(bool ok, string message)
    {
        if (!ok) throw new Exception("Sync · " + message);
    }

    private static JsonObject Send(DiaryStore store, object request)
    {
        var result = JsonNode.Parse(store.Handle(JsonSerializer.Serialize(request)))!.AsObject();
        Require(result["ok"]!.GetValue<bool>(), result["error"]?.ToString() ?? "save");
        return result;
    }

    private static JsonObject[] Entries(DiaryStore store) =>
        Send(store, new { op = "load" })["entries"]!.AsArray().OfType<JsonObject>().ToArray();

    private static SyncResult10 Sync(DiaryStore store, byte[]? baseline, byte[]? remote, SyncScope10? options = null,
        Dictionary<string,string>? choices = null)
    {
        var current = store.ExportBackup();
        var result = DiaryStore.MergeSync10(current, baseline, remote, options ?? new(), choices, store.SyncHighWater10());
        Require(result.Conflicts.Length == 0, "Unexpected conflict " + string.Join(", ", result.Conflicts.Select(c => c.Kind)));
        store.ApplySync10(current, result.Local);
        Require(store.ExportBackup().SequenceEqual(result.Local), "re-read committed sync");
        return result;
    }

    internal static void Run()
    {
        var dir = Directory.CreateTempSubdirectory("planmyweek-sync-");
        try
        {
            DiaryStore New(string name) => new(Path.Combine(dir.FullName, name + ".sqlite"));
            var weekly = New("lists");
            var weeklyPeer = New("lists-peer");
            var lists = new[] { "note0", "note1", "note2", "note3" }.Select(slot => "2027-12-27/" + slot).ToArray();
            foreach (var key in lists) Send(weekly, new { op = "save", key, text = "Check in" });
            Send(weekly, new { op = "prefs", prefs = """{"listCategories":4,"weeks":{"2027-12-27":12}}""" });
            var style = new SyncScope10(Appearance:true);
            var publication = Sync(weekly, null, null, style);
            Sync(weeklyPeer, null, publication.Remote, style);
            Require(Entries(weeklyPeer).Select(e => e["key"]!.ToString()).Order().SequenceEqual(lists),
                "same-title weekly entries merged across sections");
            var visibility = JsonNode.Parse(weeklyPeer.GetPreferences())!;
            Require(visibility["listCategories"]!.GetValue<int>() == 4 && visibility["weeks"]!["2027-12-27"]!.GetValue<int>() == 12,
                "hidden Phone or Email selection lost on peer");
            var originals = Entries(weeklyPeer);
            Send(weeklyPeer, new { op = "refill", year = 2027, cover = 5, ids = originals.Select(e => e["id"]!.ToString()).ToArray() });
            var nextMonday = new DateOnly(2028, 1, 3);
            Require(weeklyPeer.ReadRange(nextMonday, nextMonday).Select(e => e.Key[11..]).Order()
                .SequenceEqual(lists.Select(k => k[11..])), "refill changed a list destination");
            Require(Entries(weeklyPeer).Take(4).Select(e => e.ToJsonString()).SequenceEqual(originals.Select(e => e.ToJsonString())),
                "refill changed an archived weekly entry");
            const string slot = "2028-01-03/11:00", task = "2028-01-03/priority";
            var a = New("phone");
            var b = New("windows");
            Send(a, new { op = "save", key = slot, text = "Lunch", detail = new { clip = "secretClip" } });
            const string prefs = """
                {"pages":[{"id":"page","kind":"notebook","title":"Page","body":"Notes","link":"1",
                    "photos":{"secretPic":"secretPhoto"},"photoIds":["secretPic"],
                    "versions":[{"id":"page","link":"1","kind":"notebook","updated":123,"photoIds":["secretPic"]}]},
                    {"id":"journal","day":"2028-01-03","kind":"journal","body":"secretJournal"}],
                "refillIds":{"2027":["1"]},"paper8":{"clips":{"secretClip":{"name":"secretFile"}}},
                "android8":{"contacts":["secretContact"]},"money9":{"rows":[{"id":"paid","name":"secretPayment"}]},
                "journal8":{"reflections":{"2028-01-03":{"text":"secretReflection"}}},
                "weekPlan13":{"hour":20},"paper7":{"ribbons":{"red":{"name":"Home week"}},"notes":{"slip":{"text":"A reminder","strokes":[[0,0,[1,2]]]}}},
                "tools13":{"routines":{"r1":{"text":"Prepare album"}},"pins":{"date-1":true}},
                "widget":"secretWidget","mode":"Dark","unknownFutureSetting":"secretFuture"}
                """;
            Send(a, new { op = "prefs", prefs });
            byte[] original = a.ExportBackup();
            var one = Sync(a, null, null);
            Require(original.SequenceEqual(one.Local), "first publish changed data");
            Require(!Encoding.UTF8.GetString(one.Remote).Contains("secret"), "excluded values leaked");
            Send(b, new { op = "save", key = task, text = "Windows item" });
            Send(b, new { op = "save", key = task, text = "Deleted" });
            Send(b, new { op = "delete", key = task, id = "2" });
            Send(b, new { op = "prefs", prefs = """{"mode":"Light","widget":"local","android8":{"contacts":["personal"]}}""" });
            var two = Sync(b, null, one.Remote);
            var extra = JsonNode.Parse(Send(b,new{op="load"})["prefs"]!.ToString())!;
            Require(extra["paper7"]?["ribbons"]?["red"]?["name"]?.ToString()=="Home week" &&
                extra["paper7"]?["notes"]?["slip"]?["strokes"]?.AsArray().Count==1 &&
                extra["tools13"]?["routines"]?["r1"]?["text"]?.ToString()=="Prepare album" &&
                extra["tools13"]?["pins"]?["date-1"]?.GetValue<bool>()==true &&
                extra["weekPlan13"]==null,"new weekly tools should travel without device reminder settings");
            Require(two.Added == 1 && two.PagesChanged == 1, "incorrect incoming preview");
            string file = Path.Combine(dir.FullName, "windows.sqlite.before-sync.json");
            Require(File.Exists(file) && b.InspectBackup(File.ReadAllBytes(file)) == 1, "verified recovery copy");
            var fromA = Entries(b).Single(row => row["key"]!.ToString() == slot);
            var imported = JsonNode.Parse(b.GetPreferences())!;
            Require(fromA["id"]!.ToString() == "3" && imported["pages"]![0]!["link"]!.ToString() == "3" &&
                imported["pages"]![0]!["versions"]![0]!["link"]!.ToString() == "3" &&
                imported["refillIds"]!["2027"]![0]!.ToString() == "3", "wrong SQLite references");
            Require(imported["mode"]!.ToString() == "Light" && b.GetPreferences().Contains("personal") &&
                !b.GetPreferences().Contains("secret"), "local preference replaced");
            var three = Sync(a, one.Baseline, two.Remote);
            Require(three.Added == 1 && Entries(a).Length == 2 && Entries(a)[0]["detail"]!["clip"]!.ToString() == "secretClip",
                "local clip or independent additions lost");
            var same = Sync(a, three.Baseline, three.Remote);
            Require(three.Remote.SequenceEqual(same.Remote) && three.Baseline.SequenceEqual(same.Baseline) &&
                three.Local.SequenceEqual(same.Local), "sync did not converge");

            var all = new SyncScope10(true, true, true, true);
            var full = Sync(a, same.Baseline, same.Remote, all);
            string text = Encoding.UTF8.GetString(full.Remote);
            Require(text.Contains("secretPhoto") && text.Contains("secretPayment") && text.Contains("secretJournal") &&
                !text.Contains("secretFuture") && !text.Contains("secretContact"), "optional data filters");
            var relay = Sync(b, two.Baseline, full.Remote);
            Require(relay.Remote.SequenceEqual(full.Remote) && !b.GetPreferences().Contains("secret"),
                "disabled data deleted or imported");
            var reader = New("reader");
            var contents = Sync(reader, null, full.Remote, all);
            Require(reader.GetPreferences().Contains("secretPhoto") && reader.GetPreferences().Contains("secretFile") &&
                reader.GetPreferences().Contains("secretJournal") && reader.GetPreferences().Contains("secretPayment") &&
                reader.GetPreferences().Contains("Dark") && !reader.GetPreferences().Contains("secretWidget"), "optional data missing");
            var combined = DiaryStore.CombineExcluded10(full.Remote, same.Remote, new());
            Require(Encoding.UTF8.GetString(combined).Contains("secretJournal"), "concurrent excluded data dropped");
            var other = JsonNode.Parse(reader.GetPreferences())!;
            other["money9"]!["rows"]![0]!["name"] = "Different";
            Send(reader, new { op = "prefs", prefs = other.ToJsonString() });
            var alternate = Sync(reader, contents.Baseline, contents.Remote, all);
            bool rejected = false;
            try { DiaryStore.CombineExcluded10(full.Remote, alternate.Remote, new()); }
            catch (InvalidOperationException) { rejected = true; }
            Require(rejected, "excluded payment silently overwritten");

            Send(a, new { op = "save", key = task, id = "2", text = "Phone edit" });
            Send(b, new { op = "save", key = task, id = "1", text = "Laptop edit" });
            var changed = Sync(b, relay.Baseline, relay.Remote);
            var pending = DiaryStore.MergeSync10(a.ExportBackup(), full.Baseline, changed.Remote, new());
            var conflict = pending.Conflicts.Single();
            Require(conflict.CanKeepBoth && conflict.Local.Contains("Phone edit") && conflict.Remote.Contains("Laptop edit"),
                "conflict reasons or choices missing");
            var both = Sync(a, full.Baseline, changed.Remote, choices: new() { [conflict.Id] = "both" });
            var peers = Sync(b, changed.Baseline, both.Remote);
            Require(Entries(a).Length == 3 && Entries(b).Length == 3, "keep both");
            Send(a, new { op = "delete", key = task, id = "2" });
            var deletion = DiaryStore.MergeSync10(a.ExportBackup(), both.Baseline, peers.Remote, new());
            var removal = deletion.Conflicts.Single();
            Require(!removal.CanKeepBoth && removal.Local == "Deleted", "missing deletion preview");
            var removed = Sync(a, both.Baseline, peers.Remote, choices: new() { [removal.Id] = "local" });
            var check = DiaryStore.MergeSync10(b.ExportBackup(), peers.Baseline, removed.Remote, new());
            var applied = Sync(b, peers.Baseline, removed.Remote, choices: new() { [check.Conflicts.Single().Id] = "remote" });
            Require(applied.Deleted == 1 && Entries(b).Length == 2 &&
                Send(b, new { op = "recentlyDeleted" })["deleted"]!.AsArray().Count == 2, "deleted item recovery");
            var stale = b.ExportBackup();
            Send(b, new { op = "save", key = task, text = "Changed after preview" });
            rejected = false;
            try { b.ApplySync10(stale, applied.Local); } catch (InvalidDataException) { rejected = true; }
            Require(rejected && Entries(b).Length == 3, "stale preview overwritten");

            var c = New("repeats");
            var d = New("occurrences");
            Send(c, new { op = "save", key = slot, text = "Weekly lunch", repeat = "Weekly" });
            var series = Sync(c, null, null);
            var twin = Sync(d, null, series.Remote);
            Send(c, new { op = "delete", key = "2028-01-10/11:00", seriesId = "1" });
            Send(d, new { op = "delete", key = "2028-01-17/11:00", seriesId = "1" });
            var x = Sync(c, series.Baseline, twin.Remote);
            var y = Sync(d, twin.Baseline, x.Remote);
            Require(Entries(d).Single()["skip"]!.AsArray().Count == 2, "lost independent series exclusions");
            var e = New("clash");
            Send(e, new { op = "save", key = "2028-01-24/11:00", text = "Private title", detail = new { @private = true } });
            var clash = DiaryStore.MergeSync10(e.ExportBackup(), null, y.Remote, new());
            Require(!clash.Conflicts.Single().CanKeepBoth && !JsonSerializer.Serialize(clash.Conflicts).Contains("Private title"),
                "recurrence clash or private conflict text");
            var f = New("copies");
            Send(f, new { op = "save", key = slot, text = "Weekly lunch", repeat = "Weekly" });
            Sync(f, null, series.Remote);
            Require(Entries(f).Length == 1, "same entry doubled");
            var divergent = DiaryStore.MergeSync10(f.ExportBackup(), series.Baseline, x.Remote, new(), concurrent: true);
            Require(divergent.Conflicts.Length == 1, "divergent edits accepted without review");
            var g = New("branch");
            Send(g, new { op = "save", key = task, text = "Created concurrently" });
            var branch = Sync(g, null, null);
            var union = DiaryStore.MergeSync10(g.ExportBackup(), branch.Baseline, series.Remote, new(), concurrent: true);
            Require(union.Conflicts.Length == 0 && union.Added == 1 && g.InspectBackup(union.Local) == 2, "independent branch additions");
            g.ApplySync10(branch.Local, union.Local);
            var otherSide = Sync(f, series.Baseline, union.Remote);
            Require(Entries(f).Length == 2, "disjoint branch union lost data");
            Send(g, new { op = "delete", key = task, id = "1" });
            var deleted = DiaryStore.MergeSync10(g.ExportBackup(), union.Baseline, otherSide.Remote, new());
            var accepted = Sync(g, union.Baseline, otherSide.Remote, choices: new() { [deleted.Conflicts.Single().Id] = "local" });
            var fork = DiaryStore.MergeSync10(f.ExportBackup(), otherSide.Baseline, accepted.Remote, new(), concurrent: true);
            Require(fork.Conflicts.Single().Remote == "Deleted", "divergent deletion seen as a new row");
            Send(f, new { op = "prefs", prefs = """{"pages":[{"id":"ref","kind":"notebook","link":"1"}]}""" });
            var linked = Sync(f, otherSide.Baseline, otherSide.Remote);
            Send(f, new { op = "delete", key = slot, id = "1" });
            var ask = DiaryStore.MergeSync10(f.ExportBackup(), linked.Baseline, linked.Remote, new());
            Sync(f, linked.Baseline, linked.Remote, choices: new() { [ask.Conflicts.Single().Id] = "remote" });
            var restored = Entries(f).Single(item => item["key"]!.ToString() == slot)["id"]!.ToString();
            Require(restored != "1" && JsonNode.Parse(f.GetPreferences())!["pages"]![0]!["link"]!.ToString() == restored,
                "declined deletion did not restore appointment links");
            Console.WriteLine("Passed device ID mapping, selective sync, merge choices, deletion recovery, recurrence, branch reconciliation and stale sync rejection.");
        }
        finally { dir.Delete(recursive: true); }
    }
}
