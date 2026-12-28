using Diary.Core;
using System.Text.Json;
using Microsoft.Data.Sqlite;

internal static class Build15Tests
{
    internal static void Run()
    {
        var dir = Directory.CreateTempSubdirectory("pmw15-");
        string path = Path.Combine(dir.FullName,"book.db");
        var old = new DiaryStore(path);
        static void Check(bool value) { if (!value) throw new InvalidOperationException("Build 15 recovery check failed."); }
        static void Send(DiaryStore db,object change)
        {
            using var result = JsonDocument.Parse(db.Handle(JsonSerializer.Serialize(change)));
            Check(result.RootElement.GetProperty("ok").GetBoolean());
        }
        object? Sql(string statement, string? value = null)
        {
            using var connection = new SqliteConnection($"Data Source={path};Pooling=False");
            connection.Open();
            using var cmd = connection.CreateCommand();
            cmd.CommandText = statement;
            if(value != null) cmd.Parameters.AddWithValue("$value",value);
            return cmd.ExecuteScalar();
        }
        try
        {
            Send(old,new{op="save",key="2027-11-01/priority",text="Keep",priority=true});
            Send(old,new{op="save",key="2027-11-02/08:15",text="Repeat",repeat="Weekly"});
            old.MarkDelivered("2027-11-01/priority");
            const string prefs = """
                {"name":"Café 🧶", "other":{"pages":[]}, "pages": [
                  {"kind":"notebook","body":"🎄 secret","id":"id1","strokes":[[3,4]]},
                  { "kind":"journal", "day":"2027-11-01", "id":"id2","body":"November" }
                ], "bookmark":"2027-11-01/0"}
                """;
            Send(old,new{op="prefs",prefs});
            var original = old.ExportBackup();
            // Recreate the actual schema-6 layout with inline pages and its existing safety file.
            Sql("DROP TABLE notebook_page; UPDATE diary_info SET prefs=$value; PRAGMA user_version=6;",prefs);
            File.WriteAllBytes(path+".before-0.6.6.json",original);
            Directory.CreateDirectory(path+".before-v7.json");
            Check(old.Handle("""{"op":"load"}""").Contains("\"ok\":false"));
            Check((long)Sql("PRAGMA user_version")! == 6 && (string)Sql("SELECT prefs FROM diary_info")! == prefs);
            Directory.Delete(path+".before-v7.json");
            var store = new DiaryStore(path);
            Check(store.GetPreferences() == prefs);
            Send(store,new{op="load"});
            Check((long)Sql("PRAGMA user_version")! == 7);
            Check((long)Sql("SELECT count(*) FROM notebook_page")! == 2);
            Check(!((string)Sql("SELECT prefs FROM diary_info")!).Contains("secret"));
            Check(store.ExportBackup().SequenceEqual(original));
            foreach (var label in new[]{"before-0.6.6","before-v7","before-0.12.5-build21"})
                Check(File.ReadAllBytes(path+"."+label+".json").SequenceEqual(original));

            string large = """{"pages":[{"kind":"notebook","id":"pic","photos":{"one":"data:image/jpeg;base64,""" +
                new string('A',17*1024*1024) + "\"}}]}";
            Send(store,new {op="prefs",prefs=large});
            Check((long)Sql("SELECT count(*) FROM notebook_page")! == 1);
            var copy = store.ExportBackup();
            Check(copy.Length > 16*1024*1024 && store.InspectBackup(copy) == 2);
            var spare = new DiaryStore(Path.Combine(dir.FullName,"spare.db"));
            Check(spare.CompareBackup(copy) is { Pages:1, Photos:1, Total:2 });
            Check(spare.RestoreBackup(copy)==2 && spare.GetPreferences()==large);
            Check(spare.ExportBackup().SequenceEqual(copy));
            Check(spare.RestoreBackup(original)==2 && spare.GetPreferences()==prefs);
            Check(spare.ExportBackup().SequenceEqual(original));
            Console.WriteLine("Passed schema 6 to 7 recovery, rollback, exact writing migration and >16 MiB photo backup/restore.");
        }
        finally { dir.Delete(true); }
    }
}
