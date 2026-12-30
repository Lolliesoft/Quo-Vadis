using Diary.Core;
using System.Text.Json;

internal static class Build16Tests
{
    internal static void Run()
    {
        var dir = Directory.CreateTempSubdirectory("pmw16-");
        static JsonElement Send(DiaryStore store, object command, bool restrict=false, bool ok=true)
        {
            using var result = JsonDocument.Parse(store.Handle(JsonSerializer.Serialize(command), restrict));
            if (result.RootElement.GetProperty("ok").GetBoolean()!=ok) throw new Exception(result.RootElement.ToString());
            return result.RootElement.Clone();
        }
        static void Check(bool yes) { if (!yes) throw new Exception("Build 16 retention check failed"); }
        try
        {
            string path = Path.Combine(dir.FullName,"diary.db");
            var original = new DiaryStore(path);
            Send(original,new{op="save",key="2028-02-28/priority",text="Week",priority=true});
            Send(original,new{op="save",key="2028-02-29/12:30",text="Visit",duration=30});
            var initial = original.ExportBackup();
            File.WriteAllBytes(path+".before-0.11.5.json",initial);
            File.WriteAllBytes(path+".before-0.12.5.json",initial);
            File.WriteAllBytes(path+".before-0.12.5-build21.json",initial);
            File.WriteAllBytes(path+".before-0.13.5.json",initial);
            File.WriteAllBytes(path+".before-0.13.6.json",initial);
            File.WriteAllBytes(path+".before-0.13.7.json",initial);
            File.WriteAllBytes(path+".before-0.13.8.json",initial);
            File.WriteAllBytes(path+".before-0.14.5.json",initial);
            File.WriteAllBytes(path+".before-0.15.4.json",initial);
            var db = new DiaryStore(path);
            var load=Send(db,new{op="load"},true);
            Check(load.GetProperty("layoutCheck").GetProperty("count").GetInt32()==2);
            foreach (var version in new[]{"0.11.5","0.12.5","0.12.5-build21","0.13.5","0.13.6","0.13.7","0.13.8","0.14.5","0.15.4","0.16.3"})
                Check(initial.SequenceEqual(File.ReadAllBytes(path+".before-"+version+".json")));
            const string prefs = """
                {"pages":[{"kind":"notebook","id":"p","body":"private writing","title":"Travel","private":true},
                {"kind":"notebook","id":"q","title":"Groceries","body":"List"}],
                "paper8":{"clips":{"receipt":{"type":"application/pdf","data":"data:application/pdf;base64,QQ=="}}}}
                """;
            var edit = new{op="save",key="2028-02-29/12:30",id="2",text="Private visit",detail=new{ @private=true,clip="receipt",stamp="Paid"},prefs};
            Send(db,edit,true,false);
            Check(initial.SequenceEqual(db.ExportBackup()));
            Send(db,edit);
            var bytes=db.ExportBackup();
            Check(!db.GetMobileSettings().Contains("receipt") && !db.GetMobileSettings().Contains("private writing"));
            Check(db.HasPrivateData()&&DiaryStore.ContainsPrivateData(bytes));
            Send(db,new{op="delete",key=edit.key,id="2"},true,false);
            Check(bytes.SequenceEqual(db.ExportBackup()));
            var dest=new DiaryStore(Path.Combine(dir.FullName,"empty.db"));
            var view=dest.CompareBackup(bytes);
            Check(view.Choices.Length==4);
            Check(dest.MergeBackup(bytes,view with {Selected=[1,3]})==2);
            var stored=dest.GetPreferences();
            Check(stored.Contains("receipt")&&stored.Contains("Groceries")&&!stored.Contains("private writing"));
            Check(dest.InspectBackup(dest.ExportBackup())==1);
            try { dest.MergeBackup(bytes,view); throw new Exception("Stale selection accepted"); }
            catch (InvalidDataException) {}
            var remaining=dest.CompareBackup(bytes);
            Check(remaining.Choices.Length==2&&remaining.NewEntries==1&&remaining.NewPages==1);
            Check(dest.MergeBackup(bytes,remaining with { Selected=[] })==0);
            Check(dest.MergeBackup(bytes,remaining)==2);
            Check(dest.CompareBackup(bytes).Choices.Length==0);
            for (int i=1;i<=22;i++)
                Send(db,new { op="save",key=$"2028-02-{i:00}/priority",text=$"Daily test {i}",priority=true });
            var mixed=System.Text.Json.Nodes.JsonNode.Parse(db.GetPreferences())!.AsObject();
            mixed["journal8"]=System.Text.Json.Nodes.JsonNode.Parse("""{"habits":[{"id":"test","label":"Read","checks":["2028-02-16"]}]}""");
            mixed["planning8"]=System.Text.Json.Nodes.JsonNode.Parse("""{"projects":[{"id":"plant","title":"Garden","pages":["p"]}]}""");
            mixed["paper8"]!["margins"]=System.Text.Json.Nodes.JsonNode.Parse("""{"2028-02-22":"Skate ⛸"}""");
            Send(db,new {op="prefs",prefs=mixed.ToJsonString()});
            db.MarkDelivered("2028-02-28/priority");
            mixed["money9"]=System.Text.Json.Nodes.JsonNode.Parse("""{"rows":[{"id":"b","kind":"bill","name":"Test","cents":1499,"date":"2028-02-29","cadence":"month","paid":["2028-02-29"],"lead":0}]}""");
            mixed["alerts9"]=System.Text.Json.Nodes.JsonNode.Parse("""{"digest":true,"at":430}""");
            Send(db,new { op="prefs",prefs=mixed.ToJsonString() });
            var populated=db.ExportBackup();
            const string sample="Example recovery check";
            var transfer=ProtectedBackup.Protect(populated,ProtectedBackup.CreateKey(sample));
            var newPhone=new DiaryStore(Path.Combine(dir.FullName,"separate.db"));
            Check(newPhone.RestoreBackup(ProtectedBackup.Open(transfer,sample))==24);
            Check(newPhone.ExportBackup().SequenceEqual(populated));
            Check(newPhone.HasPrivateData());
            Console.WriteLine("Passed builds 19–27 to 28 snapshot, locked update rollback, attachments, selective merge and encrypted 24-entry recovery into a separate diary.");
        }
        finally {dir.Delete(true);}
    }
}
