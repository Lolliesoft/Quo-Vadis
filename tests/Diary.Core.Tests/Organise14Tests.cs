using Diary.Core;
using System.Text.Json;
using System.Text.Json.Nodes;

internal static class Organise14Tests
{
    private static void Check(bool ok, string reason)
    {
        if (!ok) throw new InvalidOperationException("Organise14: " + reason);
    }

    private static JsonObject Send(DiaryStore store, object request)
    {
        var response = JsonNode.Parse(store.Handle(JsonSerializer.Serialize(request)))!.AsObject();
        Check(response["ok"]!.GetValue<bool>(), response["error"]?.ToString() ?? "command failed");
        return response;
    }

    internal static void Run()
    {
        var root = Directory.CreateTempSubdirectory("pmw-organise14-");
        try
        {
            DiaryStore New(string name) => new(Path.Combine(root.FullName, name + ".db"));
            var db = New("personal");
            const string week = "2027-11-08", key = week + "/note2";
            Send(db, new { op = "save", key = week + "/note0", text = "Call the tailor",
                detail = new { phoneNumber = "+1 (613) 555-0142" } });
            Send(db, new { op = "save", key, text = "Collect jacket", detail = new {
                deadline = "2027-11-10", dueReminder = true, steps = new[] { new { text = "Find receipt", done = true } }
            } });
            Send(db, new { op = "save", key = week + "/note3", text = "Private note", detail = new { @private = true } });
            var prior = db.ExportBackup();
            var original = Send(db, new { op = "load" })["entries"];
            var prefs = JsonSerializer.Serialize(new {
                organise14 = new {
                    sections = new[] {
                        new { id = "base-2", name = "Errands", hidden = false },
                        new { id = "custom14", name = "Shopping", hidden = false }
                    },
                    customItems = new[] { new { id = "c1", week, section = "custom14",
                        text = "Fabric & thread", done = false, pinned = true, project = "p1" } },
                    order = "abc", filter = "pinned", complete = "hide", pins = true
                },
                planning8 = new { projects = new[] { new { id = "p1", title = "Sewing" } } },
                money9 = new { rows = new[] { new { id = "f1", name = "Pattern", kind = "expense",
                    date = "2027-11-10", cents = 125, cadence = "once", project = "p1" } } }
            });
            // The key authorizes a weekly-list preference change. It must never edit the keyed task.
            Send(db, new { op = "prefs", key, prefs });
            var reopened = New("personal");
            Check(reopened.GetPreferences() == prefs, "list preferences changed on reopen");
            Check(JsonNode.DeepEquals(original, Send(reopened, new { op = "load" })["entries"]),
                "list configuration modified original entries");
            var saved = reopened.ExportBackup();
            var restored = New("restored");
            Check(restored.RestoreBackup(saved) == 3 && restored.ExportBackup().SequenceEqual(saved),
                "full backup did not preserve lists and original entries");
            Check(restored.RestoreBackup(prior) == 3 && restored.ExportBackup().SequenceEqual(prior),
                "restore before custom lists changed existing data");

            var publication = DiaryStore.MergeSync10(saved, null, null, new());
            var peer = New("peer");
            var initial = peer.ExportBackup();
            var sync = DiaryStore.MergeSync10(initial, null, publication.Remote, new());
            Check(sync.Conflicts.Length == 0, "first sync produced conflicts");
            peer.ApplySync10(initial, sync.Local);
            var received = JsonNode.Parse(peer.GetPreferences())!;
            var lists = received["organise14"]!;
            var expected = JsonNode.Parse(prefs)!;
            Check(JsonNode.DeepEquals(lists["customItems"], expected["organise14"]!["customItems"]) &&
                  JsonNode.DeepEquals(received["planning8"]?["projects"], expected["planning8"]!["projects"]),
                "sync lost the item or linked project");
            var names = lists["sections"]!.AsArray().ToDictionary(x => x!["id"]!.ToString(), x => x!["name"]!.ToString());
            Check(names["base-2"] == "Errands" && names["custom14"] == "Shopping", "sync lost list names");
            Check(lists["order"] == null && lists["filter"] == null && lists["complete"] == null &&
                  received["money9"]?["rows"] == null, "local filters or excluded finances synced");
            Console.WriteLine("Passed custom weekly list preferences, existing entries, backup restore and sync scope.");
        }
        finally { root.Delete(true); }
    }
}
