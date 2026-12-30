using Diary.Core;
using System.Text.Json;
using Microsoft.Data.Sqlite;

internal static class SixTests
{
    static void Check(bool ok, string message)
    {
        if (!ok) throw new InvalidOperationException(message);
    }
    private sealed class TestClock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(2027, 1, 1, 7, 30, 0, TimeSpan.Zero);
    }
    internal static void Run()
    {
        string path = Path.Combine(Path.GetTempPath(), "weekfold-" + Guid.NewGuid() + ".sqlite");
        var clock = new TestClock();
        var store = new DiaryStore(path, clock);
        JsonElement Send(object r, bool success = true)
        {
            var response = store.Handle(JsonSerializer.Serialize(r));
            using var doc = JsonDocument.Parse(response);
            Check(doc.RootElement.GetProperty("ok").GetBoolean() == success, response);
            return doc.RootElement.Clone();
        }
        static string Id(JsonElement r) => r.GetProperty("entries").EnumerateArray().Last().GetProperty("id").GetString()!;
        JsonElement ById(string id) => Send(new { op="load" }).GetProperty("entries").EnumerateArray()
            .Single(row=>row.GetProperty("id").GetString()==id);
        void Undo(JsonElement change) => Send(new { op="undo", token=change.GetProperty("undoToken").GetString() });
        void Sql(string sql)
        {
            using var db = new SqliteConnection($"Data Source={path};Pooling=False");
            db.Open();
            using var command=db.CreateCommand();
            command.CommandText=sql;
            command.ExecuteNonQuery();
        }
        try
        {
            const string monday = "2027-01-04", todo = monday + "/note2";
            var task = Id(Send(new {op="save", key=todo, text="Order parts", ink=4, pinned=true}));
            string template = Id(Send(new { op="save", key=monday+"/10:00", text="Original", repeat="Weekly",
                duration=60, priority=true, highlight=4 }));
            Send(new {op="delete", key="2027-01-11/10:00", seriesId=template});
            Send(new {op="prefs", prefs="""{"mode":"Dark","pen":3,"glyphs":[1,2,0,0]}"""});
            store.MarkDelivered(monday+"/10:00");
            store.SaveReminderSettings(new(MorningMinutes: 490));
            var original=store.ExportBackup();
            File.WriteAllBytes(path+".before-0.5.5.json", original);
            Sql("ALTER TABLE entries DROP COLUMN detail_json; PRAGMA user_version=5;");
            Directory.CreateDirectory(path+".before-v6.json");
            Send(new {op="load"}, false);
            Directory.Delete(path+".before-v6.json");
            store.GetReminders(clock.GetUtcNow(),TimeZoneInfo.Utc);
            var load=Send(new {op="load"});
            Check(load.GetProperty("layoutCheck").GetProperty("count").GetInt32()==2,"Missing copied row check");
            foreach (string label in new[]{"before-v6","before-0.5.5","before-0.16.3"})
                Check(original.SequenceEqual(File.ReadAllBytes(path+"."+label+".json")), "Safety copy mismatch impl. "+label);
            Check(store.ExportBackup().SequenceEqual(original), "Migration changed archive");
            Check(Send(new {op="recentlyDeleted"}).GetProperty("deleted").GetArrayLength()==1,"Lost the local bin");
            Console.WriteLine("Passed 0.5.5 in-place migration, failed snapshot rollback, alarm-first startup and record comparison.");

            string other=Id(Send(new {op="duplicate", key=todo,id=task}));
            var reorder=Send(new {op="reorder",key=todo,selection=new[]{new {key=todo,id=other},new {key=todo,id=task}}});
            Check(ById(task).GetProperty("detail").GetProperty("order").GetInt32()==1,"Reorder was lost");
            Undo(reorder);
            Check(!ById(task).TryGetProperty("detail",out _),"Reorder undo failed");
            var move=Send(new {op="convert",key=todo,id=task,dest=monday+"/12:15"});
            Check(ById(task).GetProperty("ink").GetInt32()==4 && ById(task).GetProperty("key").GetString()==monday+"/12:15","Conversion lost identity");
            Undo(move);
            Send(new {op="save",key=todo,id=task,text="Follow up",detail=new {waiting=monday,follow="2027-01-06"}});
            Check(store.GetReminders(clock.GetUtcNow(),TimeZoneInfo.Utc).Any(r=>r.Key=="2027-01-06/follow"+task),"Missing follow-up");
            var second=Id(Send(new {op="carry",key=todo,id=task}));
            var third=Id(Send(new {op="carry",key="2027-01-11/note2",id=second}));
            var trail=ById(third).GetProperty("detail").GetProperty("trail");
            Check(trail[0].GetString()==monday && trail[1].GetString()=="2027-01-11","Carry trail incomplete");
            var retry=Send(new {op="carry",key=todo,id=task});
            Check(retry.GetProperty("changed").GetInt32()==0,"Carry retry duplicated item");

            const string appt=monday+"/14:15";
            var meeting=Id(Send(new {op="save",key=appt,text="Client",duration=45,repeat="First",
                detail=new {until="2027-03-01",notes="Draft",location="Ottawa",category="Work",alerts=new[]{15,1440},countdown=true}}));
            Send(new {op="save",key=monday+"/14:30",duration=15,text="Blocked"},false);
            Send(new {op="save",key=monday+"/14:30",duration=15,text="Allowed",allowOverlap=true});
            Send(new {op="save",key=appt,text="Blocked duplicate",allowOverlap=true,createOnly=true},false);
            Send(new {op="save",key=monday+"/23:45",duration=30,text="Late"},false);
            Send(new {op="save",key=monday+"/23:45",text="Last line"});
            Send(new {op="save",key=monday+"/15:15",repeat="Last",detail=new {until="2027-02-28"},text="Last Monday"});
            var day = new DateOnly(2027,1,4);
            var range = store.ReadRange(day,day.AddMonths(4));
            Check(range.Where(r=>r.Text=="Client").Select(r=>r.Key).SequenceEqual(new[]{appt,"2027-02-01/14:15","2027-03-01/14:15"}),"Incorrect ordinal or end date");
            Check(range.Count(r=>r.Text=="Last Monday")==3,"Last weekday recurrence");
            var remove = Send(new {op="delete",key="2027-02-01/14:15",seriesId=meeting});
            Check(store.ReadRange(day,day.AddMonths(4)).Count(r=>r.Text=="Client")==2,"Skipped instance was displayed");
            Undo(remove);
            var alerts=store.GetReminders(clock.GetUtcNow(),TimeZoneInfo.Utc).Where(r=>r.Body=="Client").ToArray();
            Check(alerts.Length==2 && (alerts[1].When-alerts[0].When).TotalMinutes==1425,"Custom reminders missing");
            foreach(var a in alerts) Check(store.MarkDelivered(a.Key),"Duplicate alert");
            const string exact = monday+"/16:10";
            Send(new {op="save",key=exact,text="Exact start",duration=37,repeat="Weekly",detail=new {alerts=new[]{10}}});
            Send(new {op="save",key=exact,text="Duplicate",createOnly=true},false);
            Send(new {op="save",key=monday+"/16:46",text="Overlaps by one minute"},false);
            Send(new {op="save",key=monday+"/16:47",text="Adjacent"});
            Send(new {op="save",key=monday+"/23:59",duration=2,text="After midnight"},false);
            Send(new {op="save",key="2027-01-05/23:59",text="Last minute"});
            Check(store.ReadRange(day,day.AddDays(8)).Any(r=>r.Key=="2027-01-11/16:10"),"Lost exact repeat");
            var entries = Send(new {op="load"}).GetProperty("entries").EnumerateArray();
            Check(entries.Any(r=>r.GetProperty("key").GetString()==exact&&r.GetProperty("duration").GetInt32()==37),"Lost exact duration");
            Check(entries.Any(r=>r.GetProperty("key").GetString()=="2027-01-05/23:59"&&r.GetProperty("duration").GetInt32()==1),"Late default duration");
            Check(store.GetReminders(clock.GetUtcNow(),TimeZoneInfo.Utc).Any(r=>r.Key.EndsWith("-1610-10")&&r.When.Hour==16&&r.When.Minute==0),"Lost minute-specific alert");
            var backup=store.ExportBackup();
            store.RestoreBackup(backup);
            Check(backup.SequenceEqual(store.ExportBackup()),"Details lost in portable backup");
            Console.WriteLine("Passed quarter hours, appointment details, overlap choice, ordinal rules, follow-ups, independent alerts, carry history, conversion, ordering and undo.");
        }
        finally
        {
            if (Directory.Exists(path+".before-v6.json")) Directory.Delete(path+".before-v6.json");
            foreach(string suffix in new[]{"",".before-v6.json",".before-0.5.5.json",".before-0.16.3.json",".before-restore.json"})
                File.Delete(path+suffix);
        }
    }
}
