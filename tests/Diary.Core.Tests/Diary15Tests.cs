using System.Text.Json;
using System.Text.Json.Nodes;
using Diary.Core;

internal static class Diary15Tests
{
    internal static void Run()
    {
        var root=Directory.CreateTempSubdirectory("pmw-week15-");
        try
        {
            var db=new DiaryStore(Path.Combine(root.FullName,"test.db"));
            static void Check(bool pass){if(!pass)throw new Exception("Iteration 15 diary check failed");}
            JsonNode Call(object c,bool ok=true)
            {
                var result=JsonNode.Parse(db.Handle(JsonSerializer.Serialize(c)))!;
                if(result["ok"]!.GetValue<bool>()!=ok)throw new Exception("Diary 15 "+result["error"]);
                return result;
            }
            const string start="2027-11-08", dest="2027-11-15", a=start+"/note0",b="2027-11-10/11:00";
            Call(new{op="save",key=a,text="Call",detail=new{person="Alex",outcome="Spoke",followInterval=4,phoneNumber="6135550101"}});
            Call(new{op="save",key=b,text="Visit",detail=new{person="Alex",actualStart=1800000000000L,actualEnd=1800002700000L}});
            Call(new{op="save",key=b,id="2",text="Visit",detail=new{actualStart=200,actualEnd=100}},false);
            Call(new{op="save",key=a,id="1",text="Call",detail=new{followInterval=800}},false);
            var test=Call(new{op="save",key=a,id="1",text="Call",detail=new{tags=new[]{"work"}}});
            Check(test["entries"]![0]!["detail"]!["person"]!.ToString()=="Alex");
            var selection=new[]{new{key=a,id="1",expected="Call"},new{key=b,id="2",expected="Visit"}};
            const string op="batch15";
            var before=db.ExportBackup();
            var copy=Call(new {op,key="copy",start,dest,selection,confirmed=true});
            var copies=copy["entries"]!.AsArray().Where(e=>int.Parse(e!["id"]!.ToString())>2).ToArray();
            Check(copies.Length==2 && copies.All(x=>x!["detail"]?["actualStart"]==null && x["detail"]?["outcome"]==null));
            Call(new{op="undo",token=copy["undoToken"]!.ToString()});
            Check(db.ExportBackup().SequenceEqual(before));
            foreach (var key in new[]{"move","done","group"}){
                var change=Call(new{op,key,start,dest,text="Home",selection,confirmed=true});
                Check(change["changed"]!.GetValue<int>()==2);
                Call(new{op="undo",token=change["undoToken"]!.ToString()});
                Check(db.ExportBackup().SequenceEqual(before));
            }
            Call(new {op="save",key="2027-11-17/11:15",text="Busy"});
            var busy=db.ExportBackup();
            Call(new {op,key="move",start,dest,selection,confirmed=true},false);
            Check(busy.SequenceEqual(db.ExportBackup()));
            var restore=new DiaryStore(Path.Combine(root.FullName,"restored.db"));
            Check(restore.RestoreBackup(busy)==3 && restore.ExportBackup().SequenceEqual(busy));
            Console.WriteLine("Passed contact, check-in and follow-up round trips, multi-select, atomic rollback and undo.");
        }
        finally {root.Delete(true);}
    }
}
