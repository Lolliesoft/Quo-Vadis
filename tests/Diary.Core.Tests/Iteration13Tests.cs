using System.Net;
using System.Text.Json;
using Diary.Core;

internal static class Iteration13Tests
{
    private static void Check(bool ok,string title)
    {
        if (!ok) throw new Exception("Iteration 13: " + title);
    }
    public static void Run()
    {
        var root=Directory.CreateTempSubdirectory("pmw-week13-");
        try
        {
            var db=new DiaryStore(Path.Combine(root.FullName,"test.db"));
            JsonElement Send(object c,bool success=true)
            {
                using var response=JsonDocument.Parse(db.Handle(JsonSerializer.Serialize(c)));
                var result=response.RootElement;
                if(result.GetProperty("ok").GetBoolean()!=success)
                    throw new Exception("Unexpected week plan result "+result);
                return result.Clone();
            }
            const string start="2027-11-08",dest="2027-11-15",op="weekPlan13",key=start+"/note2";
            var saved=Send(new{op="save",key,text="Print photos"});
            string id=saved.GetProperty("entries")[0].GetProperty("id").GetString()!;
            var selection=new[]{new{key,id,action="carry",expected="Print photos"}};
            var items=new[]{new{key=dest+"/priority",text="Collect book"}};
            Send(new{op,start,dest,selection,items},false);
            Send(new{op,start,dest,confirmed=true,selection=new[]{new{key,id,action="done",expected="Out of date"}}},false);
            Send(new{op,start,dest,confirmed=true,selection,items=new[]{new{key=start+"/priority",text="Wrong week"}}},false);
            var before=Send(new{op="load"}).GetProperty("entries");
            Check(before.GetArrayLength()==1&&!before[0].GetProperty("carried").GetBoolean(),"no partial carry");
            var ok=Send(new{op,start,dest,confirmed=true,selection,items});
            Check(ok.GetProperty("entries").GetArrayLength()==3,"carry plus new Focus");
            var undone=Send(new{op="undo",token=ok.GetProperty("undoToken").GetString()}).GetProperty("entries");
            Check(undone.GetArrayLength()==1&&!undone[0].GetProperty("carried").GetBoolean(),"undo entire plan");
            Send(new{op,start,dest,confirmed=true,items});
            Send(new{op,start,dest,confirmed=true,items},false);
            var now=new DateTimeOffset(2027,11,14,16,0,0,TimeSpan.Zero);
            db.SaveReminderSettings(new(false,false));
            Check(!db.GetReminders(now,TimeZoneInfo.Utc).Any(),"Sunday reminder off by default");
            Send(new{op="prefs",prefs="""{"weekPlan13":{"hour":18}}"""});
            var n=db.GetReminders(now,TimeZoneInfo.Utc).Single();
            Check(n.Key=="2027-11-14/planner13"&&n.When==now.AddHours(2),"Sunday reminder correct time");
            db.MarkDelivered(n.Key);
            Check(db.GetReminders(now,TimeZoneInfo.Utc).Single().When==n.When.AddDays(7),"no duplicate prompt");
            using var client=new HttpClient(new WeatherStub());
            string Fetch(string json)
            {
                using var doc=JsonDocument.Parse(json);
                return Forecast13.FetchAsync(doc.RootElement,client).GetAwaiter().GetResult();
            }
            Check(Fetch("""{"lat":12,"lon":-30}""").Contains("\"ok\":false"),"weather consent required");
            var ready=Fetch("""{"enabled":true,"lat":45.424,"lon":-75.698}""");
            Check(ready.Contains("clearsky_day")&&ready.Contains("12.5"),"compact forecast");
            Check(Fetch("""{"enabled":true,"lat":45.424,"lon":-75.698,"modified":"Sun, 14 Nov 2027 16:00:00 GMT"}""").Contains("unchanged"),"forecast revalidation");
            Console.WriteLine("Passed weekly planning, stale preview, rollback, undo, Sunday opt-in and simulated weather.");
        }
        finally{root.Delete(true);}
    }
    private sealed class WeatherStub:HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r,CancellationToken ct)
        {
            Check(r.RequestUri?.Query=="?lat=45.42&lon=-75.70"&&r.Headers.UserAgent.Count>0,"only rounded location");
            if(r.Headers.IfModifiedSince!=null)return Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotModified));
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){
                Content=new StringContent("""{"properties":{"timeseries":[{"time":"2027-11-14T16:00:00Z","data":{"instant":{"details":{"air_temperature":12.5}},"next_1_hours":{"summary":{"symbol_code":"clearsky_day"}}}}]}}""")});
        }
    }
}
