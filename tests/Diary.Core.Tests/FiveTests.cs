using Diary.Core;
using System.Text.Json;
using Microsoft.Data.Sqlite;

internal static class FiveTests
{
    static void Check(bool ok, string message)
    {
        if (!ok) throw new InvalidOperationException(message);
    }

    internal static void Run()
    {
        string file = Path.Combine(Path.GetTempPath(), Guid.NewGuid()+".sqlite");
        var store = new DiaryStore(file);
        JsonElement Send(object r, bool success = true)
        {
            using var doc = JsonDocument.Parse(store.Handle(JsonSerializer.Serialize(r)));
            Check(doc.RootElement.GetProperty("ok").GetBoolean() == success, doc.RootElement.ToString());
            return doc.RootElement.Clone();
        }
        string Id(JsonElement r) => r.GetProperty("entries").EnumerateArray().Last().GetProperty("id").GetString()!;
        try
        {
            const string day = "2037-11-09", monday = "2037-11-09", next = "2037-11-16";
            var d = DateOnly.ParseExact(day,"yyyy-MM-dd",null);
            var notes = monday + "/note2";
            var id = Id(Send(new {op="save", key=notes, text="Keep this"}));
            Send(new {op="prefs", prefs="{\"mode\":\"Dark\"}"});
            store.MarkDelivered(day+"/priority");
            var deleted = Id(Send(new {op="save",key=day+"/priority",text="Keep in bin"}));
            Send(new {op="delete",key=day+"/priority",id=deleted});
            byte[] original = store.ExportBackup();
            // Recreate build 11 with a previous snapshot, settings, bin and delivery history.
            using (var db = new SqliteConnection($"Data Source={file};Pooling=False"))
            {
                db.Open();
                using var sql = db.CreateCommand();
                foreach (var field in "pinned ink highlight duration event_kind span_days alert_days detail_json".Split())
                {
                    sql.CommandText = "ALTER TABLE entries DROP COLUMN " + field;
                    sql.ExecuteNonQuery();
                }
                sql.CommandText = "PRAGMA user_version=4";
                sql.ExecuteNonQuery();
            }
            File.WriteAllBytes(file + ".before-0.4.0.json", original);
            Directory.CreateDirectory(file + ".before-v5.json");
            Send(new {op="load"}, false);
            Directory.Delete(file + ".before-v5.json");
            store.ReadRange(d,d);
            Check(Send(new {op="load"}).GetProperty("layoutCheck").GetProperty("snapshotSaved").GetBoolean(), "Missing verified snapshot");
            foreach (var label in new[]{"before-v5","before-v6","before-0.4.0","before-0.12.5-build21"})
                Check(File.ReadAllBytes(file+"."+label+".json").SequenceEqual(original), "Snapshot changed");
            Check(original.SequenceEqual(store.ExportBackup()) && store.InspectBackup(original)==1, "Migration changed archive");
            Check(Send(new {op="recentlyDeleted"}).GetProperty("deleted").GetArrayLength()==1, "Lost deleted entries");
            Console.WriteLine("Passed build 11 migration, snapshot failure rollback, alarm-first load and exact archive comparison.");

            Send(new {op="save",key=notes,id,text="Routine",repeat="Weekly",ink=3,highlight=5,done=true});
            var priority = Id(Send(new {op="save",key=day+"/priority",text="Call",repeat="Daily"}));
            var dayNext = d.AddDays(7);
            Check(store.ReadRange(dayNext,dayNext).Count(e=>!e.Done)==2,"Weekly item did not reset");
            var review = Send(new {op="review",start=next,selection=new[]{
                new {key=next+"/note2",seriesId=id,action="carry"},
                new {key=next+"/priority",seriesId=priority,action="done"}}});
            Check(store.ReadRange(dayNext,dayNext).All(e=>e.Done||e.Carried),"Review missed virtual entries");
            Check(store.ReadRange(d.AddDays(14),d.AddDays(14)).Count==2,"Carry duplicated repeat");
            Send(new {op="undo",token=review.GetProperty("undoToken").GetString()});
            Check(store.ReadRange(dayNext,dayNext).All(e=>!e.Done&&!e.Carried),"Review undo failed");
            var apt = day+"/09:00";
            var meeting = Id(Send(new {op="save",key=apt,text="Meeting",duration=90,pinned=true}));
            Send(new {op="save",key=day+"/10:00",text="Overlap"},false);
            Send(new {op="save",key=day+"/23:30",text="Late",duration=60},false);
            Send(new {op="save",key=apt,text="Cannot replace",createOnly=true},false);
            Send(new {op="copy",key=apt,id=meeting,dest=day+"/11:00"});
            var routine = new { op="routine",start=monday,dest=next,selection=new[]{ new {key=apt,id=meeting}, new {key=notes,id} } };
            Check(Send(routine).GetProperty("changed").GetInt32()==1 && Send(routine).GetProperty("changed").GetInt32()==0,"Overwrote existing routine");
            Send(new {op="pin",key=notes,id,pinned=true});
            Send(new {op="save",key=day+"/priority",text="Birthday",eventKind="Birthday",alertDays=1,repeat="Yearly"});
            Send(new {op="save",key=day+"/priority",text="Travel",eventKind="Event",alertDays=-1,span=5});
            var now = new DateTimeOffset(2037,11,8,7,0,0,TimeSpan.Zero);
            Check(store.GetReminders(now,TimeZoneInfo.Utc).Any(r=>r.When==now.AddHours(1)&&r.Body=="Birthday"),"Advance alert missing");
            Check(store.GetReminders(now.AddDays(365),TimeZoneInfo.Utc).Any(r=>r.Body=="Birthday"),"Annual alert missing");
            var all = store.ExportBackup();
            store.RestoreBackup(original);
            store.RestoreBackup(all);
            Check(all.SequenceEqual(store.ExportBackup()),"Round-trip lost planning details");
            Console.WriteLine("Passed weekly review, recurring lists and Dominants, undo, durations, pins, copying, event reminders and backup round-trip.");
        }
        finally
        {
            foreach (string suffix in new[]{"",".before-v5.json",".before-v6.json",".before-0.4.0.json",".before-0.12.5-build21.json",".before-restore.json"})
                if (File.Exists(file+suffix)) File.Delete(file+suffix);
        }
    }
}
