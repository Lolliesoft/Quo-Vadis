using Diary.Core;
using System.Text.Json;

internal static class Plan9Tests
{
    private sealed class Clock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(2028,1,30,6,0,0,TimeSpan.Zero);
    }

    internal static void Run()
    {
        var dir = Directory.CreateTempSubdirectory("pmw17-");
        var store = new DiaryStore(Path.Combine(dir.FullName,"diary.sqlite"),new Clock());
        static void Check(bool ok,string reason) { if (!ok) throw new Exception(reason); }
        JsonElement Send(object req, bool ok=true)
        {
            using var response = JsonDocument.Parse(store.Handle(JsonSerializer.Serialize(req)));
            var result=response.RootElement;
            Check(result.GetProperty("ok").GetBoolean()==ok,result.ToString());
            return result.Clone();
        }
        JsonElement Row(string key) => Send(new {op="load"}).GetProperty("entries").EnumerateArray().Single(e=>e.GetProperty("key").GetString()==key);
        try
        {
            const string key="2028-01-30/11:00";
            Send(new{op="save",key,text="Workshop",repeat="Daily",detail=new{
                tags=new[]{"Travel","Work"},timeZone="America/New_York",travelMinutes=45,alerts=new[]{45,37,15}}});
            var now=new DateTimeOffset(2028,1,30,8,0,0,TimeSpan.Zero);
            var alerts=store.GetReminders(now,TimeZoneInfo.Utc);
            var first=alerts.Where(r=>r.Key.StartsWith("2028-01-30/alert")).ToList();
            Check(first.Count==3 && first[0].Title.StartsWith("Leave now") && first[0].When.UtcDateTime.Hour==15
                && first[0].When.Minute==15 && first[1].When.Minute==23,"City conversion, custom interval or duplicate travel lead");
            Check(alerts.Any(r=>r.Key.StartsWith("2028-01-31/alert")),"Next zoned occurrence missing");
            var planned = store.ReadRange(new(2028,1,29),new(2028,2,1),localAppointments:true);
            var here = new DateTimeOffset(2028,1,30,16,0,0,TimeSpan.Zero).LocalDateTime;
            Check(planned.Any(e=>e.OriginalKey==key && e.Key==here.ToString("yyyy-MM-dd/HH:mm",System.Globalization.CultureInfo.InvariantCulture)),"Widget presentation");
            Check(store.Invitation("1",key)!.Contains("DTSTART:20280130T160000Z"),"Calendar invitation timezone");
            Check(System.Text.Encoding.UTF8.GetString(store.ExportAppointments(2028)).Contains("DTSTART:20280312T150000Z"),"Calendar export DST");
            var spring=store.GetReminders(new(2028,3,12,8,0,0,TimeSpan.Zero),TimeZoneInfo.Utc);
            Check(spring.First(r=>r.Key.StartsWith("2028-03-12/alert")).When.UtcDateTime.Hour==14,"Spring daylight change");
            Send(new{op="save",id="1",key,text="New title",detail=new{tags=new[]{"Home","home"}}},false);
            Send(new{op="save",id="1",key,text="New title",detail=new{travelMinutes=1441}},false);
            Send(new{op="save",key="2028-01-30/priority",text="Flowers"});
            Send(new{op="save",key="2028-01-30/priority",text="Not in digest",detail=new{@private=true}});
            Send(new{op="save",key="2028-01-24/note2",text="Call",detail=new{waiting="2028-01-24",waitingFor="Florist",follow="2028-01-29",tags=new[]{"Personal"}}});
            const string prefs="""
            {"alerts9":{"at":480,"digest":true,"open":true},"money9":{"rows":[
             {"name":"Membership","cents":555,"date":"2028-01-31","cadence":"month","paid":["2028-02-29"],"lead":1},
             {"name":"Bill","cents":700,"date":"2028-01-30","cadence":"once","paid":[],"lead":0}]},
             "organise9":{"inbox":[{"text":"Do not show"}]}}
            """;
            Send(new{op="prefs",prefs});
            Check(!store.GetMobileSettings().Contains("Membership")&&!store.GetMobileSettings().Contains("Do not show"),"Mobile reads leaked settings");
            alerts=store.GetReminders(now,TimeZoneInfo.Utc);
            Check(!alerts.Any(r=>r.Key.EndsWith("/priority")),"Duplicate daily notification");
            Check(alerts.Single(r=>r.Key=="2028-01-30/digest9").Body=="2 open items to review.","Digest ignored privacy or overdue items");
            Check(alerts.Any(r=>r.Key=="2028-01-31/digest9"),"Daily alarm missing next wakeup");
            Check(alerts.Single(r=>r.Key=="2028-01-30/money9").Body=="2 payments to review.","Payment count or privacy");
            Check(alerts.Any(r=>r.Key=="2028-03-30/money9")&&!alerts.Any(r=>r.Key=="2028-02-28/money9"),"Paid leap occurrence must not shift next due date");
            foreach(var r in alerts.Where(r=>r.When==now))store.MarkDelivered(r.Key);
            Check(!store.GetReminders(now,TimeZoneInfo.Utc).Any(r=>r.When==now),"Repeated delivery");
            const string phone="2028-04-12/17:00", uid="android:11:22", cal="12";
            Send(new {op="import",items=new[]{new {key=phone,text="Studio",calendarId=cal,calendarUid=uid,duration=75,location="Room 1"}}});
            var record=Row(phone);
            var id=record.GetProperty("id").GetString();
            Check(record.GetProperty("duration").GetInt32()==75,"Provider duration missing");
            var change=new {op="calendarChanges",items=new[]{new {action="update",calendarId=cal,existingId=id,calendarUid=uid,
                previousUid=uid,key=phone,text="Studio",duration=45,location="Room 2"}}};
            Send(change);
            var edited=Row(phone);
            Check(edited.GetProperty("duration").GetInt32()==45 && edited.GetProperty("detail").GetProperty("location").GetString()=="Room 2","Calendar baseline not updated");
            Send(new{op="save",key=phone,id,text="Studio",detail=new{location="Home",tags=new[]{"Work"}}});
            Send(change,false);
            Check(Row(phone).GetProperty("detail").GetProperty("location").GetString()=="Home","Local edit overwritten");
            var bytes=store.ExportBackup();
            var clone=new DiaryStore(Path.Combine(dir.FullName,"new.sqlite"));
            clone.RestoreBackup(bytes);
            Check(bytes.SequenceEqual(clone.ExportBackup()),"Build 17 round trip");
            Console.WriteLine("Passed tagged entries, DST and travel alerts, digest privacy, recurring payments, calendar conflict protection, deduplication and complete build 17 backup round trip.");
        }
        finally
        {
            foreach(var file in dir.GetFiles())file.Delete();
            dir.Delete();
        }
    }
}
