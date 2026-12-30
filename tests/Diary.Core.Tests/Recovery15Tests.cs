using Diary.Core;
using System.Text.Json;
using System.Text.Json.Nodes;

internal static class Recovery15Tests
{
    sealed class FakeClock : TimeProvider
    {
        public int Days { get; set; }
        public override DateTimeOffset GetUtcNow()=>new DateTimeOffset(2027,3,1,9,0,0,TimeSpan.Zero).AddDays(Days);
    }
    static void Check(bool valid,string message)
    {
        if(!valid)throw new InvalidOperationException("Recovery15: "+message);
    }
    internal static void Run()
    {
        var tmp=Directory.CreateTempSubdirectory("pmw-recovery15-");
        try
        {
            var clock=new FakeClock();
            var path=Path.Combine(tmp.FullName,"diary.db");
            DiaryStore Open()=>new(path,clock);
            JsonObject Call(object cmd,byte[]? data=null,bool success=true)
            {
                var response=JsonNode.Parse(Open().Recovery15(JsonSerializer.SerializeToElement(cmd),data))!.AsObject();
                Check(response["ok"]!.GetValue<bool>()==success,cmd+" "+response);
                return response;
            }
            JsonArray Save(object cmd)
            {
                var response=JsonNode.Parse(Open().Handle(JsonSerializer.Serialize(cmd)))!;
                Check(response["ok"]!.GetValue<bool>(),response["error"]?.ToString()??"save");
                return response["entries"]!.AsArray();
            }
            const string week="2027-03-01",task=week+"/note2",appointment=week+"/10:15";
            var originalPrefs=JsonSerializer.Serialize(new {
                organise14=new {
                    sections=new[]{new{id="a",name="Supplies"}},
                    customItems=new[]{new{id="item1",section="a",text="Seedlings",week,done=true,pinned=true,project="garden"}}
                },
                organise9=new {inbox=new[]{new{id="inbox1",text="A greenhouse",added=100}}},
                pages=new[]{new{id="plan",title="Garden",body="Keep this page"}}
            });
            Save(new {op="prefs",prefs=originalPrefs});
            Save(new {op="save",key=task,text="Garden tools"});
            Save(new {op="save",key=appointment,text="Plant pickup",duration=30});
            Save(new {op="save",key=week+"/note3",text="Private code",detail=new {@private=true}});
            var original=Open().ExportBackup();
            var point=Call(new {action="point"});
            Check(point["verified"]!.GetValue<bool>(),"created verified point");
            var source=point["copies"]![0]!["id"]!.ToString();
            Check(!point.ToJsonString().Contains("Private code"),"hidden history");
            Save(new {op="save",key=task,id="1",text="New garden tools"});
            Save(new {op="delete",key=appointment,id="2"});
            var overview=Call(new {action="overview"});
            Check(overview["events"]!.AsArray().Count>=6,"chronological activity");
            Check(!overview.ToJsonString().Contains("garden tools"),"metadata-only timeline");
            var comparison=Call(new {action="compare",source});
            var entries=comparison["rows"]!.AsArray();
            Check(entries.Count==2 && !comparison.ToJsonString().Contains("Private code") &&
                  entries[0]!["copy"]!.GetValue<bool>() && entries[1]!["status"]!.ToString()=="missing","copy and privacy");
            static object Select(JsonObject review,string source,string id)=>new {
                action="restore",source,id,sourceRevision=review["sourceRevision"]!.ToString(),
                currentRevision=review["currentRevision"]!.ToString()
            };
            Call(Select(comparison,source,"3"),success:false);
            Call(new {action="compare",source="../../diary.db.before-restore"},success:false);
            var same=Open().ExportBackup();
            Call(Select(comparison,"file","2"),same,false);
            Check(Open().ExportBackup().SequenceEqual(same),"mismatch did not write");
            Call(Select(comparison,source,"2"));
            Check(Save(new {op="load"}).Count==3 && File.Exists(path+".before-entry15.json"),"one missing entry restored");
            Call(Select(comparison,source,"1"),success:false);
            var selected=Call(new {action="compare",source="file"},original);
            Call(Select(selected,"file","1"),original);
            var rows=Save(new {op="load"});
            Check(rows.Count==4&&rows[0]!["text"]!.ToString()=="New garden tools"&&rows[3]!["text"]!.ToString()=="Garden tools","copy keeps existing");
            var after=Call(new {action="compare",source});
            Call(Select(after,source,"1"),success:false);
            Check(JsonNode.DeepEquals(JsonNode.Parse(Open().GetPreferences()),JsonNode.Parse(originalPrefs)),"writing unchanged");
            Call(new {action="discard",kind="inbox",id="inbox1",text="stale"},success:false);
            Call(new {action="discard",kind="inbox",id="inbox1",text="A greenhouse"});
            Call(new {action="discard",kind="list",id="item1",section="a",week,text="Seedlings"});
            var removed=Call(new {action="bin"})["removed"]!.AsArray();
            Check(removed.Count==2 && removed[0]!["days"]!.GetValue<int>()==30 &&
                removed[0]!["name"]!.ToString()=="Supplies","recoverable list and inbox");
            foreach(var r in removed) {
                var token=r!["token"]!.ToString();
                Call(new {action="recover",token});
                Call(new {action="recover",token},success:false);
            }
            Check(JsonNode.DeepEquals(JsonNode.Parse(Open().GetPreferences()),JsonNode.Parse(originalPrefs)),"project and completion recovered");
            Call(new {action="discard",kind="inbox",id="inbox1",text="A greenhouse"});
            clock.Days=30;
            Check(Call(new {action="bin"})["removed"]!.AsArray().Count==0,"expired");
            for(int i=0;i<8;i++)Call(new {action="point"});
            Check(tmp.GetFiles("diary.db.point15-*.json").Length==7,"rotating manual points");
            Console.WriteLine("Passed activity privacy, one-entry restore, stale backup refusal, undo-safe copies, checklist and Inbox recovery, expiry and retention.");
        }
        finally {tmp.Delete(true);}
    }
}
