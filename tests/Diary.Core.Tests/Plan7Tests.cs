using Diary.Core;
using System.Text.Json;

internal static class Plan7Tests
{
    internal static void Run()
    {
        string folder = Path.Combine(Path.GetTempPath(),"planmyweek-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        string path = Path.Combine(folder,"test.sqlite");
        var store = new DiaryStore(path);
        static void Check(bool good,string why)
        {
            if(!good) throw new InvalidOperationException(why);
        }
        JsonElement Send(object cmd,bool ok=true)
        {
            using var doc=JsonDocument.Parse(store.Handle(JsonSerializer.Serialize(cmd)));
            Check(doc.RootElement.GetProperty("ok").GetBoolean()==ok,doc.RootElement.ToString());
            return doc.RootElement.Clone();
        }
        static int Count(JsonElement doc) => doc.GetProperty("entries").GetArrayLength();
        static string Id(JsonElement row) => row.GetProperty("id").GetString()!;
        static string Title(JsonElement row) => row.GetProperty("text").GetString()!;
        try
        {
            const string key="2027-12-27/note2", start="2027-12-27", dest="2028-01-17";
            string id=Id(Send(new {op="save",key,text="Bread"}).GetProperty("entries")[0]);
            var carry=Send(new {op="review",start,dest,selection=new[]{new {id,key,action="carry"}}});
            Check(carry.GetProperty("entries")[1].GetProperty("detail").GetProperty("trail")[0].GetString()==start,"Carry history");
            store.InspectBackup(store.ExportBackup());
            Check(Count(Send(new {op="undo",token=carry.GetProperty("undoToken").GetString()}))==1,"Undo carry");
            var task=Send(new {op="copyDates",key,id,tasks=new[]{dest,"2028-02-07",dest}});
            Check(Count(task)==3,"Copy dates");
            Send(new {op="copyDates",key,id,tasks=new[]{"2028-01-10",dest}},false);
            var duplicate=Send(new {op="review",start,dest,selection=new[]{new {id,key,action="carry"}}});
            Check(Count(duplicate)==3 && duplicate.GetProperty("changed").GetInt32()==0,"Duplicate carry");
            var block=Send(new {op="freeBooking",key="2028-01-18/10:00",duration=60,travelMinutes=15,prepMinutes=30,text="Appointment"});
            Check(Count(block)==6,"Preparation, booking and travel");
            Send(new {op="freeBooking",key="2028-01-18/09:00",duration=30,travelMinutes=30,prepMinutes=15,text="Failure"},false);
            Send(new {op="freeBooking",key="2028-01-18/05:15",duration=30,prepMinutes=30,text="Too early"},false);
            Send(new {op="freeBooking",key="2028-01-18/23:45",duration=15,travelMinutes=15,text="Too late"},false);
            var rollback=Send(new {op="undo",token=block.GetProperty("undoToken").GetString()});
            Check(Count(rollback)==3,"Undo booking and buffers");
            Send(new {op="save",key="2028-01-19/priority",text="Alex",eventKind="Birthday",detail=new{originYear=2029}},false);
            var birth=Send(new {op="save",key="2028-01-19/priority",text="Alex",eventKind="Birthday",detail=new{originYear=1995}});
            Check(birth.GetProperty("entries")[3].GetProperty("detail").GetProperty("originYear").GetInt32()==1995,"Birthday year");
            const string calendarId="26", uid="android:100:123", next="android:100:456", eventKey="2028-01-19/13:00";
            var import=Send(new {op="import",items=new[]{new{key=eventKey,text="Reading group",calendarId,calendarUid=uid}}});
            var existingId=Id(import.GetProperty("entries")[4]);
            var moved=Send(new {op="calendarChanges",items=new[]{new {action="update",calendarId,existingId,calendarUid=next,previousUid=uid,key="2028-01-19/14:00",text="Book club"}}});
            var row=moved.GetProperty("entries")[4];
            Check(Title(row)=="Book club" && row.GetProperty("calendarUid").GetString()==next,"Moved appointment");
            var remove=new {op="calendarChanges",items=new[]{new {action="remove",calendarId,existingId,calendarUid=next,previousUid=next,key="2028-01-19/14:00",text="Book club"}}};
            var removed=Send(remove);
            Check(Count(removed)==4 && Send(new{op="recentlyDeleted"}).GetProperty("deleted").GetArrayLength()==1,"Safe removal");
            var restored=Send(new {op="undo",token=removed.GetProperty("undoToken").GetString()});
            Check(Count(restored)==5 && Title(restored.GetProperty("entries")[4])=="Book club","Undo removal");
            Send(new {op="save",key="2028-01-19/14:00",id=existingId,text="Edited locally",detail=new{}});
            Send(remove,false);
            var backup=store.ExportBackup();
            store.RestoreBackup(backup);
            Check(backup.SequenceEqual(store.ExportBackup()),"Planning backup round trip");
            Console.WriteLine("Passed custom carry, atomic copying and reservations, birth year, calendar updates, local conflicts, undo and backup.");
        }
        finally
        {
            foreach(var file in Directory.EnumerateFiles(folder)) File.Delete(file);
            Directory.Delete(folder);
        }
    }
}
