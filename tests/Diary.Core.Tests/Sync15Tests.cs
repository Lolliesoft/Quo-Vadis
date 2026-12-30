using System.Text.Json;
using System.Text.Json.Nodes;
using Diary.Core;
using static SyncEngine10Tests;

internal static class Sync15Tests
{
    static void Require(bool value, string message)
    {
        if (!value) throw new Exception("Iteration 15 sync " + message);
    }

    public static void Run()
    {
        var temp=Directory.CreateTempSubdirectory("pmw-sync15-");
        try
        {
            foreach(string scenario in new[]{"single","bulk","conflict","missing","stale","edited","always","other-limit","remote-edit"})
            {
                var folder=temp.CreateSubdirectory(scenario);
                var one=folder.CreateSubdirectory("phone").FullName;
                var two=folder.CreateSubdirectory("pc").FullName;
                var phone=new DiaryStore(Path.Combine(one,"test.db"));
                var pc=new DiaryStore(Path.Combine(two,"test.db"));
                var a=new SyncEngine10(phone,one,new Host(folder.FullName,"Phone"));
                var b=new SyncEngine10(pc,two,new Host(folder.FullName,"Windows PC"));
                const string key="2027-01-14/priority";
                JsonNode Edit(DiaryStore d,string action,string? id=null,string? text=null)
                {
                    var result=JsonNode.Parse(d.Handle(JsonSerializer.Serialize(new{op=action,key,id,text,priority=true})))!;
                    Require(result["ok"]!.GetValue<bool>(),action+" "+result["error"]);
                    return result;
                }
                int Count(DiaryStore d)=>d.InspectBackup(d.ExportBackup());
                var empty=phone.ExportBackup();
                Edit(phone,"save",null,"First item");
                Edit(phone,"save",null,"Second item");
                Command(a,"create",new{provider="Google Drive",name="Phone"});
                Command(a,"sync");
                Command(b,"join",new{provider="Google Drive",name="Windows PC",code=Command(a,"kit")["code"]!.ToString()});
                Command(b,"sync");
                Command(a,"sync");
                if(scenario is "bulk" or "always")
                    Command(a,"settings",new{reviewAt15=scenario=="always"?1:2});
                if(scenario=="other-limit")Command(b,"settings",new{reviewAt15=1});
                if(scenario=="edited")Edit(phone,"save","1","Different item");
                if(scenario=="missing")phone.RestoreBackup(empty);
                else Edit(phone,"delete","1");
                if(scenario=="bulk")Edit(phone,"delete","2");
                if(scenario=="conflict")Edit(pc,"save","1","Important revision");
                if(scenario=="remote-edit")
                {
                    Edit(pc,"save","1","An edit uploaded before the deletion");
                    Command(b,"sync");
                }
                var up=Command(a,"sync");
                if(scenario is "missing" or "bulk" or "always" or "edited" or "remote-edit")
                {
                    Require(up["total"]!.GetValue<int>()==(scenario is "missing" or "bulk"?2:1),scenario+" needed review");
                    Require(Count(pc)==2,"review changed the other diary");
                    Require(up["previousCopy"]!.GetValue<bool>()==(up["otherDevice"]!.ToString()=="Phone"),"last upload identified");
                    continue;
                }
                Require(up["completed"]?.GetValue<bool>()==true,"single explicit removal should upload");
                var down=Command(b,"sync");
                if(scenario is "conflict" or "other-limit")
                {
                    Require(down["total"]?.GetValue<int>()==1 && down["conflicts"]![0]!["remote"]!.ToString()=="Deleted"
                        && Count(pc)==2,scenario+" blocked");
                    continue;
                }
                Require(down["completed"]?.GetValue<bool>()==true && Count(pc)==1 && Count(phone)==1,"safe removal convergence");
                Require(Command(b,"compare14")["total"]!.GetValue<int>()==0,"entries still differ");
                Require(Edit(pc,"recentlyDeleted")["deleted"]!.AsArray().Count==1,"recovery bin missing");
                Command(b,"sync");
                var preview=Command(b,"previewUndo15");
                Require(preview["added"]?.ToString()=="1" && preview["removed"]?.ToString()=="0","undo preview");
                var proof=preview["proof"]!.ToString();
                Command(b,"undo15",new{proof,confirm=false},false);
                Command(b,"undo15",new{proof="stale",confirm=true},false);
                if(scenario=="stale")
                {
                    Edit(pc,"save",null,"Newer work");
                    var before=pc.ExportBackup();
                    Command(b,"undo15",new{proof,confirm=true},false);
                    Require(pc.ExportBackup().SequenceEqual(before),"stale undo changed newer work");
                    continue;
                }
                var restored=Command(b,"undo15",new{proof,confirm=true});
                Require(Count(pc)==2 && Count(phone)==1 && restored["link"]!["until"]!.ToString()=="-1","local undo or pause");
                Require(Command(b,"sync")["completed"]==null,"unexpected sync after local undo");
                Command(b,"undo15",new{proof,confirm=true},false);
                Command(b,"settings",new{reviewAt15=0},false);
                Command(b,"settings",new{reviewAt15=101},false);
            }
            Console.WriteLine("Passed explicit sync removals, missing-copy guards, edit conflicts, bulk limits, recovery and guarded local undo.");
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            temp.Delete(true);
        }
    }
}
