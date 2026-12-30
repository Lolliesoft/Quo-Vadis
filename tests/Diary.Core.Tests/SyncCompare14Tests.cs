using Diary.Core;
using System.Text.Json;
using System.Text.Json.Nodes;

internal static class SyncCompare14Tests
{
    // No accounts or user files. Two isolated databases share only these bytes.
    private sealed class Host(string name,Dictionary<string,byte[]> files) : ISyncHost10
    {
        readonly Dictionary<string,string?> secrets=[];
        public string DeviceName=>name;
        public bool IsOnline=>true;
        public bool IsWifi=>true;
        public int Reads;
        public Task<string?> ReadSecretAsync(string key)=>Task.FromResult(secrets.GetValueOrDefault(key));
        public Task WriteSecretAsync(string key,string? value) { secrets[key]=value; return Task.CompletedTask; }
        public Task<string?> ChooseFolderAsync(string provider)=>Task.FromResult<string?>("fixture");
        public Task<byte[]?> ReadFileAsync(string folder,string file,CancellationToken token)
        {
            Reads++;
            return Task.FromResult(files.GetValueOrDefault(file));
        }
        public Task WriteFileAsync(string folder,string file,byte[] bytes,CancellationToken token)
        {
            files.Add(file,bytes);
            return Task.CompletedTask;
        }
        public Task<string[]> ListFilesAsync(string folder,CancellationToken token)=>Task.FromResult(files.Keys.ToArray());
    }

    internal static void Run()
    {
        static void Check(bool ok,string why)
        {
            if (!ok) throw new Exception("Device comparison failed — "+why);
        }
        static JsonNode Request(SyncEngine10 sync,string action,object? args=null,bool success=true)
        {
            var c=JsonSerializer.SerializeToNode(args??new{})!;
            c["action"]=action;
            using var doc=JsonDocument.Parse(c.ToJsonString());
            var result=JsonNode.Parse(sync.HandleAsync(doc.RootElement).GetAwaiter().GetResult())!;
            Check(result["ok"]!.GetValue<bool>()==success,action+" "+result["error"]);
            return result;
        }
        static void Save(DiaryStore store,string title,string? id=null,bool hidden=false)
        {
            var c=JsonSerializer.Serialize(new {op="save",key="2027-01-07/priority",text=title,id,priority=true,
                detail=hidden ? new { @private=true } : null});
            Check(JsonNode.Parse(store.Handle(c))!["ok"]!.GetValue<bool>(),"save");
        }
        var dir=Directory.CreateTempSubdirectory("compare14-");
        try
        {
            var desktopRoot=dir.CreateSubdirectory("desktop").FullName;
            var phoneRoot=dir.CreateSubdirectory("phone").FullName;
            var a=new DiaryStore(Path.Combine(desktopRoot,"fixture.db"));
            var b=new DiaryStore(Path.Combine(phoneRoot,"fixture.db"));
            Dictionary<string,byte[]> files=[];
            var h=new Host("Phone",files);
            var pc=new SyncEngine10(a,desktopRoot,new Host("Computer",files));
            var phone=new SyncEngine10(b,phoneRoot,h);
            Save(a,"Planning");
            var options="""{"organise14":{"sections":[{"id":"a","name":"Errands"}],"customItems":[{"id":"b","text":"Postage"}]}}""";
            Check(JsonNode.Parse(a.Handle(JsonSerializer.Serialize(new {op="prefs",prefs=options})))!["ok"]!.GetValue<bool>(),"lists");
            const string provider="Google Drive";
            var me=Request(pc,"create",new {provider,name="Computer"})["link"]!["id"]!.ToString();
            var code=Request(pc,"kit")["code"]!.ToString();
            Request(pc,"sync");
            Request(phone,"join",new {provider,name="Phone",code});
            Request(phone,"sync");
            Check(b.GetPreferences().Contains("Postage") && b.GetPreferences().Contains("Errands"),"custom lists synced");
            Check(Request(phone,"compare14",new {peer=me})["matching"]!.ToString()=="1","same on both");
            Save(a,"From PC","1");
            Save(a,"Protected title",hidden:true);
            Request(pc,"sync");
            Save(b,"From phone","1");
            Save(b,"Local");
            Save(b,"Local");
            var file=Path.Combine(phoneRoot,"devices10.link");
            var before=b.ExportBackup();
            var link=File.ReadAllBytes(file);
            int count=files.Count;
            var diff=Request(phone,"compare14",new {peer=me});
            Check(diff["different"]!.ToString()=="1" && diff["onlyHere"]!.ToString()=="2" &&
                diff["onlyOther"]!.ToString()=="1" && diff["hereRepeats"]!.ToString()=="1","counts and duplicates");
            Check(diff.ToJsonString().Contains("From PC") && diff.ToJsonString().Contains("From phone") &&
                !diff.ToJsonString().Contains("Protected title") && !diff.ToJsonString().Contains(code),"redacted preview");
            var paged=Request(phone,"compare14",new {peer=me,offset=3});
            Check(paged["items"]!.AsArray().Count==1 && paged["total"]!.ToString()=="4","pagination");
            int reads=h.Reads;
            var saved=Request(phone,"compare14",new {saved=true});
            Check(saved["otherCount"]!.ToString()=="1" && h.Reads==reads,"offline comparison");
            Request(phone,"compare14",new {peer="not a device"},false);
            Check(files.Count==count && link.SequenceEqual(File.ReadAllBytes(file)) && before.SequenceEqual(b.ExportBackup()),
                "read-only on phone, folder and link");
            var choices=Request(phone,"sync");
            Check(choices["otherDevice"]!.ToString()=="Computer" && choices["conflicts"]!.AsArray().Count>0,"conflict source");
            Console.WriteLine("Passed read-only device comparison, conflicts, private labels, custom sections and offline baseline.");
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            dir.Delete(true);
        }
    }
}
