using Diary.Core;
using Microsoft.Data.Sqlite;
using System.Text.Json;

internal static class RecoveryTests
{
    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2027, 1, 1, 6, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static void Check(bool ok, string message)
    {
        if (!ok) throw new InvalidOperationException(message);
    }

    private static string Id(JsonElement row) => row.GetProperty("id").GetString()!;
    private static string Entries(JsonElement response) => response.GetProperty("entries").GetRawText();
    private static JsonElement[] Bin(JsonElement response) => [.. response.GetProperty("deleted").EnumerateArray()];

    public static void Run()
    {
        var path = Path.Combine(Path.GetTempPath(), $"recovery-{Guid.NewGuid():N}.sqlite");
        var clock = new Clock();
        var store = new DiaryStore(path, clock);

        JsonElement Send(object request, bool success = true)
        {
            // Each request starts a new store. Neither undo nor the bin may depend on a live page.
            var response = new DiaryStore(path, clock).Handle(JsonSerializer.Serialize(request));
            using var doc = JsonDocument.Parse(response);
            Check(doc.RootElement.GetProperty("ok").GetBoolean() == success, $"Unexpected response {response}");
            return doc.RootElement.Clone();
        }

        JsonElement Undo(JsonElement edit, bool success = true) =>
            Send(new { op = "undo", token = edit.GetProperty("undoToken").GetString() }, success);
        JsonElement Redo(JsonElement undone) =>
            Send(new { op = "redo", token = undone.GetProperty("redoToken").GetString() });
        JsonElement Recent() => Send(new { op = "recentlyDeleted" });
        JsonElement Restore(params string[] ids) => Send(new { op = "restoreDeleted", ids });
        JsonElement First(string key) => Recent().GetProperty("entries").EnumerateArray()
            .First(row => row.GetProperty("key").GetString() == key);
        JsonElement Delete(string key) => Send(new { op = "delete", key, id = Id(First(key)) });
        bool HasAppointment(DateOnly day, string text) => store.ReadRange(day, day).Any(row => row.Text == text);
        void Sql(string sql)
        {
            using var db = new SqliteConnection($"Data Source={path};Pooling=False");
            db.Open();
            using var command = db.CreateCommand();
            command.CommandText = sql;
            command.ExecuteNonQuery();
        }

        try
        {
            const string first = "2027-01-05/09:30", moved = "2027-01-06/13:30";
            const string prefs = """{"mode":"Dark"}""";
            var created = Send(new { op = "save", key = first, text = "Meeting", priority = true });
            Send(new { op = "prefs", prefs });
            store.MarkDelivered(first);
            var undone = Undo(created);
            Check(created.GetProperty("undoExpiresAt").GetInt64() == clock.Now.AddMinutes(10).ToUnixTimeMilliseconds() &&
                undone.GetProperty("undoExpiresAt").GetInt64() == created.GetProperty("undoExpiresAt").GetInt64(),
                "Undo and redo must share the same expiry.");
            Check(Entries(undone) == "[]" && Bin(undone).Length == 0 && store.GetPreferences() == prefs &&
                !store.MarkDelivered(first), "Undo changed preferences, history or deleted items.");
            Undo(created, false);
            var redone = Redo(undone);
            Check(Entries(redone) == Entries(created), "Redo changed IDs or flags.");
            var move = Send(new { op = "save", key = first, id = Id(First(first)), dest = moved, text = "Late meeting" });
            Undo(redone, false);
            var original = Undo(move);
            Check(Entries(original) == Entries(created) && Entries(Redo(original)) == Entries(move),
                "Moving an appointment did not round-trip.");
            var deleted = Delete(moved);
            Check(Bin(Recent()).Single().GetProperty("daysLeft").GetInt32() == 30, "No 30-day recovery period.");
            var returned = Undo(deleted);
            Check(Entries(returned) == Entries(move) && Bin(returned).Length == 0 && Bin(Redo(returned)).Length == 1,
                "Delete undo or redo did not update both tables.");
            Console.WriteLine("Passed single-use undo, redo, appointment moves, reminder history and preference isolation.");

            string appointment = Id(Bin(Recent()).Single());
            const string note = "2027-01-04/note2";
            Send(new { op = "save", key = note, text = "Buy stamps", done = true });
            var item = First(note);
            Delete(note);
            string noteId = Id(Bin(Recent()).First());
            Send(new { op = "save", key = moved, text = "Already booked" });
            var blocked = Recent();
            Check(Bin(blocked).Single(d => Id(d) == appointment).GetProperty("conflict").GetString()!.Contains("booked"),
                "Missing conflict preview.");
            Send(new { op = "restoreDeleted", ids = new[] { noteId, appointment } }, false);
            Check(Recent().GetRawText() == blocked.GetRawText(), "Conflict left a partial restore.");
            Delete(moved);
            var batch = Restore(noteId, appointment);
            Check(batch.GetProperty("changed").GetInt32() == 2 && Bin(batch).Length == 1 &&
                First(note).GetRawText() == item.GetRawText() && First(moved).GetProperty("priority").GetBoolean(),
                "Batch restore lost metadata or unrelated deleted items.");
            var previous = Undo(batch);
            Check(Bin(previous).Length == 3 && Entries(previous) == "[]" && Entries(Redo(previous)) == Entries(batch),
                "Restored entries did not round-trip through undo.");
            Send(new { op = "restoreDeleted", ids = new[] { appointment } }, false);
            var backup = store.ExportBackup();
            var lost = Delete(note);
            store.RestoreBackup(backup);
            Undo(lost, false);
            Check(Entries(Recent()) == Entries(batch) && Bin(Recent()).First().TryGetProperty("conflict", out _),
                "Full restore reused a stale undo or duplicated a prior entry.");
            Console.WriteLine("Passed batch restore, atomic collision handling and full-restore isolation.");

            const string series = "2027-01-05/15:00", instance = "2027-01-12/15:00";
            var date = new DateOnly(2027, 1, 12);
            Send(new { op = "save", key = series, text = "Lesson", repeat = "Weekly", priority = true });
            string seriesId = Id(First(series));
            var cancel = new { op = "delete", key = instance, seriesId };
            var cancelled = Send(cancel);
            var occurrence = Bin(Recent()).First();
            Check(occurrence.GetProperty("occurrence").GetBoolean() &&
                occurrence.GetProperty("entry").GetProperty("key").GetString() == instance && !HasAppointment(date, "Lesson"),
                "Wrong date in recovery for a repeated appointment.");
            var restored = Restore(Id(occurrence));
            Check(HasAppointment(date, "Lesson") && !First(series).TryGetProperty("skip", out _) &&
                Entries(Undo(restored)) == Entries(cancelled), "Restoring the date should rejoin the existing series.");
            Delete(series);
            Restore(Id(Bin(Recent()).First()), Id(occurrence));
            Check(HasAppointment(date, "Lesson") && HasAppointment(date.AddDays(7), "Lesson") &&
                Id(First(series)) == seriesId, "Could not restore a series together with its skipped date.");
            Send(cancel);
            var orphan = Id(Bin(Recent()).First());
            Delete(series);
            Restore(orphan);
            Check(HasAppointment(date, "Lesson") && !HasAppointment(date.AddDays(7), "Lesson"),
                "A detached occurrence resurrected a deleted series.");
            var template = Id(Bin(Recent()).First());
            Send(new { op = "save", key = "2027-01-19/15:00", text = "New series", repeat = "Weekly" });
            Check(Bin(Recent()).First().TryGetProperty("conflict", out _), "Missing future overlap warning.");
            Send(new { op = "restoreDeleted", ids = new[] { template } }, false);
            Check(HasAppointment(date.AddDays(14), "New series"), "A recovery hid a newer recurring appointment.");
            Console.WriteLine("Passed recovery of recurring templates, single dates and detached occurrences.");

            var imported = Send(new { op = "import", items = new[] {
                new { key = "2027-02-01/priority", uid = "event", text = "Month start" }
            } });
            var importUndo = Undo(imported);
            Check(Entries(Redo(importUndo)) == Entries(imported), "Import replay changed UID or ID.");
            const string key = "2027-02-01/priority";
            var carry = Send(new { op = "carryBatch", monday = "2027-02-01", ids = new[] { Id(First(key)) } });
            var uncarry = Undo(carry);
            Check(Entries(uncarry) == Entries(imported) && Entries(Redo(uncarry)) == Entries(carry),
                "Undoing a carry must revert original flags and copies together.");
            Delete(key);
            string importedId = Id(Bin(Recent()).First());
            Send(new { op = "import", items = new[] { new { key, uid = "event", text = "Updated" } } });
            Check(Bin(Recent()).First().TryGetProperty("conflict", out _), "Missing calendar UID conflict.");
            Send(new { op = "restoreDeleted", ids = new[] { importedId } }, false);
            Console.WriteLine("Passed carry and calendar undo, redo and reimport protection.");

            var beforeFailure = Recent();
            Sql("CREATE TRIGGER fail_change BEFORE INSERT ON entry_change BEGIN SELECT RAISE(ABORT,'failure'); END");
            Send(new { op = "delete", key = note, id = Id(First(note)) }, false);
            Check(Recent().GetRawText() == beforeFailure.GetRawText(), "Failed history write changed an entry or bin.");
            Sql("DROP TRIGGER fail_change");
            var last = Delete(note);
            var latest = Id(Bin(Recent()).First());
            clock.Now = clock.Now.AddMinutes(10);
            Undo(last, false);
            clock.Now = clock.Now.AddDays(30).AddMinutes(-10).AddSeconds(-1);
            Check(Bin(Recent()).All(e => e.GetProperty("daysLeft").GetInt32() == 1), "Wrong expiry display.");
            clock.Now = clock.Now.AddSeconds(1);
            Check(Bin(Recent()).Length == 0, "Entries available beyond 30 days.");
            Send(new { op = "restoreDeleted", ids = new[] { latest } }, false);
            Console.WriteLine("Passed transaction rollback, stale undo rejection and 30-day expiration.");
        }
        finally
        {
            File.Delete(path);
            File.Delete(path + ".before-restore.json");
        }
    }
}
