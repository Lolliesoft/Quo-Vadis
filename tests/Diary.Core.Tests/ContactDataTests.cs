using Diary.Core;
using System.Text.Json;
using System.Text.Json.Nodes;

internal static class ContactDataTests
{
    private static void Check(bool ok, string label)
    {
        if (!ok) throw new InvalidOperationException("Weekly contacts: " + label);
    }

    private static JsonObject Send(DiaryStore store, object command, bool ok = true)
    {
        var result = JsonNode.Parse(store.Handle(JsonSerializer.Serialize(command)))!.AsObject();
        Check(result["ok"]!.GetValue<bool>() == ok, result["error"]?.ToString() ?? "unexpected result");
        return result;
    }

    private static JsonObject[] Entries(DiaryStore store) =>
        Send(store, new { op = "load" })["entries"]!.AsArray().OfType<JsonObject>().ToArray();

    internal static void Run()
    {
        var root = Directory.CreateTempSubdirectory("pmw-contact-");
        try
        {
            DiaryStore New(string name) => new(Path.Combine(root.FullName, name + ".db"));
            var db = New("personal");
            const string monday = "2027-11-08", next = "2027-11-15";
            const string phone = monday + "/note0", email = monday + "/note1";
            const string number = "+1 (613) 555-0142", address = "Jamie+team@example.com";
            const string text = "Check the schedule";
            Send(db, new { op = "save", key = phone, text });
            var original = db.ExportBackup();
            Check(!Entries(db)[0].ContainsKey("detail"), "legacy item gained fields");
            Send(db, new { op = "save", key = phone, id = "1", text, detail = new { phoneNumber = " " + number + " " } });
            Send(db, new { op = "save", key = email, text, detail = new { emailAddress = " " + address + " " } });
            Send(db, new { op = "save", key = phone, id = "1", text, detail = new { tags = new[] { "Team" } } });
            var rows = Entries(New("personal"));
            Check(rows[0]["detail"]?["phoneNumber"]?.ToString() == number &&
                  rows[1]["detail"]?["emailAddress"]?.ToString() == address, "trim, edit or reopen");

            var saved = db.ExportBackup();
            foreach (string bad in new[] { "tel:555", "*123#", "555\r\n123", new string('1', 41) })
                Send(db, new { op = "save", key = phone, id = "1", text, detail = new { phoneNumber = bad } }, false);
            foreach (string bad in new[] { "not-an-email", "a@example.com?bcc=b@example.org", "a@b.com\r\nbcc:c@d.com", new string('a', 250) + "@a.com" })
                Send(db, new { op = "save", key = email, id = "2", text, detail = new { emailAddress = bad } }, false);
            Check(saved.SequenceEqual(db.ExportBackup()), "invalid edit committed");

            var cleared = Send(db, new { op = "save", key = email, id = "2", text, detail = new { emailAddress = " " } });
            Check(Entries(db)[1]["detail"]?["emailAddress"] == null, "explicit clear");
            Send(db, new { op = "undo", token = cleared["undoToken"]!.ToString() });
            Check(saved.SequenceEqual(db.ExportBackup()), "undo changed the original");
            var other = New("restored");
            Check(other.RestoreBackup(saved) == 2 && other.ExportBackup().SequenceEqual(saved), "backup round trip");
            Check(other.RestoreBackup(original) == 1 && other.ExportBackup().SequenceEqual(original), "text-only backup");
            Send(db, new { op = "save", key = email, text, detail = new { emailAddress = "rink@example.com" } });
            var selection = Entries(db).Select(e => new
            {
                id = e["id"]!.ToString(), key = e["key"]!.ToString(), action = "carry", expected = text
            }).ToArray();
            Send(db, new { op = "weekPlan13", start = monday, dest = next, confirmed = true, selection });
            var copied = Entries(db).Where(e => e["key"]!.ToString().StartsWith(next)).ToArray();
            Check(copied.Length == 3 && copied[0]["detail"]?["phoneNumber"]?.ToString() == number &&
                copied[1]["detail"]?["emailAddress"]?.ToString() == address &&
                copied[2]["detail"]?["emailAddress"]?.ToString() == "rink@example.com", "carry distinct recipients");
            Send(db, new { op = "convert", key = next + "/note0", id = "4", dest = next + "/note2", detail = new { } });
            Send(db, new { op = "convert", key = next + "/note2", id = "4", dest = next + "/note0", detail = new { } });
            Check(Entries(db)[3]["detail"]?["phoneNumber"]?.ToString() == number, "contact lost after conversion");

            var peer = New("peer");
            Send(peer, new { op = "save", key = email, text, detail = new { emailAddress = "coach@example.com" } });
            var publication = DiaryStore.MergeSync10(db.ExportBackup(), null, null, new());
            var before = peer.ExportBackup();
            var sync = DiaryStore.MergeSync10(before, null, publication.Remote, new());
            Check(sync.Conflicts.Length == 0 && sync.Added == 6, "cross-device contacts collided");
            peer.ApplySync10(before, sync.Local);
            var received = Entries(peer);
            Check(received.Count(e => e["detail"]?["phoneNumber"]?.ToString() == number) == 2 &&
                  received.Count(e => e["detail"]?["emailAddress"]?.ToString() == address) == 2, "synced fields");
            Console.WriteLine("Passed weekly Phone and Email entries, validation, undo, backups, carry, conversion and sync.");
        }
        finally { root.Delete(true); }
    }
}
