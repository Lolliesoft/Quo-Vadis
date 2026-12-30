using Diary.Core;
using System.Text.Json;
using System.Text.Json.Nodes;

internal static class Schedule15Tests
{
    internal static void Run()
    {
        string root = Directory.CreateTempSubdirectory("pmw-schedule15-").FullName;
        try
        {
            var db = new DiaryStore(Path.Combine(root,"calendar.db"));
            JsonObject Send(object action,bool success=true)
            {
                var response = JsonNode.Parse(db.Handle(JsonSerializer.Serialize(action)))!.AsObject();
                if(response["ok"]!.GetValue<bool>()!=success) throw new InvalidOperationException("Unexpected scheduling result "+response["error"]);
                return response;
            }
            void Check(bool result)
            {
                if(!result) throw new InvalidOperationException("Unexpected planning state");
            }
            const string monday="2027-11-08", key=monday+"/note2";
            var prefs=JsonSerializer.Serialize(new{
                schedule15=new { hours=Enumerable.Range(0,7).Select(i=>new {enabled=i<5,from=i==0?600:540,to=1020}).ToArray() },
                breaks=new[]{new[]{"2027-11-10","2027-11-10"}}
            });
            Send(new {op="prefs",prefs});
            Send(new {op="save",key,text="Call",detail=new {estimateMinutes=45,project="p1",steps=new[]{new {text="Print",done=true}}}});
            Send(new {op="save",key,id="1",text="Call",detail=new {notes="Preserve me"}});
            Send(new {op="save",key,text="Too long",detail=new {estimateMinutes=721}},false);
            Send(new {op="save",key="2027-11-08/11:00",text="Visit",duration=45,detail=new {bufferBefore=15,bufferAfter=15,@private=true}});
            Send(new {op="save",key="2027-11-11/09:00",text="Flexible",duration=45,detail=new {travelMinutes=10}});
            Send(new {op="save",key="2027-11-04/14:00",text="Regular",repeat="Weekly",duration=60});
            Send(new {op="save",key="2027-11-14/22:00",text="Overnight",duration=110,detail=new {bufferAfter=720}});
            Send(new {op="save",key,text="Private task",detail=new {@private=true}});
            var before=db.ExportBackup();
            object Book(string dest="2027-11-08/10:00",string text="Call",int expected=45) =>
                new {action="book",source=key,id="1",key=dest,text,duration=45,estimate=expected};
            object Event(string dest)=>new {action="template",key=dest,text="New routine",duration=30};
            void Reject(params object[] blocks)
            {
                Send(new {op="schedule15",start=monday,blocks,confirmed=true},false);
                Check(before.SequenceEqual(db.ExportBackup()));
            }
            Reject(Book("2027-11-08/09:00")); // Personal hours
            Reject(Book("2027-11-08/10:10")); // Before a private booking
            Reject(Book("2027-11-08/11:50")); // After a private booking
            Reject(Book("2027-11-10/10:00")); // Vacation
            Reject(Book("2027-11-14/10:00")); // Day off
            Reject(Book("2027-11-11/14:30")); // Repeated appointment
            Reject(Book(text:"Changed"));
            Reject(Book(expected:60));
            Reject(Book(),Event("2027-11-08/10:15")); // Batch overlap
            Reject(new {action="book",source=key,id="6",key="2027-11-08/10:00",text="Private task",duration=20});
            Reject(new {action="template",key,text="Call"}); // Weekly duplicate
            Send(new {op="schedule15",start="2027-11-15",confirmed=true,blocks=new[]{Event("2027-11-15/10:00")}},false);
            Send(new {op="schedule15",start=monday,confirmed=false,blocks=new[]{Book()}},false);
            Check(before.SequenceEqual(db.ExportBackup()));
            var change=Send(new {op="schedule15",start=monday,confirmed=true,blocks=new object[]{
                Book(),Event("2027-11-11/15:00"),
                new {action="move",source="2027-11-11/09:00",id="3",key="2027-11-12/11:00",text="Flexible",duration=45,travel=10},
                new {action="template",key,text="Prepare",estimate=25}
            }});
            Check(change["changed"]!.GetValue<int>()==4);
            var booked=change["entries"]!.AsArray().Single(x=>x!["id"]!.ToString()=="1")!;
            var detail=booked["detail"]!;
            Check(booked["key"]!.ToString()=="2027-11-08/10:00"&&booked["duration"]!.GetValue<int>()==45&&
                detail["estimateMinutes"]!.GetValue<int>()==45&&detail["steps"]![0]!["done"]!.GetValue<bool>()&&
                detail["project"]!.ToString()=="p1"&&detail["notes"]!.ToString()=="Preserve me");
            var saved=db.ExportBackup();
            var copy=new DiaryStore(Path.Combine(root,"copy.db"));
            Check(copy.RestoreBackup(saved)==8&&saved.SequenceEqual(copy.ExportBackup()));
            Send(new {op="undo",token=change["undoToken"]!.ToString()});
            Check(before.SequenceEqual(db.ExportBackup()));
            Console.WriteLine("Passed guarded week planning, work hours, vacations, private bookings, travel, templates, undo and restore.");
        }
        finally{Directory.Delete(root,true);}
    }
}
