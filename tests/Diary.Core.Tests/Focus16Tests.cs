using System.Text.Json;
using System.Text.Json.Nodes;
using Diary.Core;

internal static class Focus16Tests
{
    internal static void Run()
    {
        var root=Directory.CreateTempSubdirectory("pmw-focus16-");
        try
        {
            var db=new DiaryStore(Path.Combine(root.FullName,"trial.db"));
            static void Ensure(bool condition) { if (!condition) throw new Exception("Focus link check failed"); }
            JsonNode Call(object request,bool ok=true)
            {
                var result=JsonNode.Parse(db.Handle(JsonSerializer.Serialize(request)))!;
                if(result["ok"]!.GetValue<bool>()!=ok)throw new Exception("Focus 16 "+result["error"]);
                return result;
            }
            const string week="2027-11-08",visit="2027-11-09/14:15";
            var source=week+"/note0";
            Call(new{op="save",key=source,text="Follow up",detail=new{phoneNumber="6135550101",category="Work",focusDay=0}});
            for(int i=1;i<4;++i)
                Call(new{op="save",key=week+"/note"+i,text="Reminder",detail=new{focusDay=i}});
            var original=db.ExportBackup();
            var drag=Call(new{op="organise8",key=source,id="1",detail=new{focusDay=6}});
            Ensure(drag["entries"]!.AsArray().Count==4);
            var phone=drag["entries"]![0]!["detail"]!;
            Ensure(phone["phoneNumber"]!.ToString()=="6135550101" && phone["category"]!.ToString()=="Work" && phone["focusDay"]!.GetValue<int>()==6);
            Call(new{op="undo",token=drag["undoToken"]!.ToString()});
            Ensure(db.ExportBackup().SequenceEqual(original));
            Call(new{op="save",key=source,id="1",text="Follow up",detail=new{focusDay=7}},false);
            Call(new{op="save",key=visit,text="Meeting",detail=new{focusDay=2}},false);
            Ensure(db.ExportBackup().SequenceEqual(original));
            var unmark=Call(new{op="save",key=source,id="1",text="Follow up",detail=new{focusDay=-1}});
            Ensure(unmark["entries"]![0]!["detail"]?["focusDay"]==null);
            var toggle=Call(new{op="save",key=week+"/note1",id="2",text="Reminder",done=true});
            Ensure(toggle["entries"]![1]!["detail"]!["focusDay"]!.GetValue<int>()==1);
            var book=Call(new{op="convert",key=week+"/note2",id="3",dest=visit});
            Ensure(book["entries"]![2]!["priority"]!.GetValue<bool>() && book["entries"]![2]!["detail"]?["focusDay"]==null);
            var snapshot=db.ExportBackup();
            var other=new DiaryStore(Path.Combine(root.FullName,"restored.db"));
            Ensure(other.RestoreBackup(snapshot)==4 && other.ExportBackup().SequenceEqual(snapshot));
            Console.WriteLine("Passed Focus placement, original ID and contact retention, completion, conversion, undo and backup restore.");
        }
        finally {root.Delete(true);}
    }
}
