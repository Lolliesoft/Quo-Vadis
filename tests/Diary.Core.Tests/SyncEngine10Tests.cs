using Diary.Core;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

internal static class SyncEngine10Tests
{
    internal sealed class Host(string folder,string device) : ISyncHost10, IExchange10
    {
        public string? Secret;
        public string DeviceName=>device;
        public bool IsOnline {get;set;}=true;
        public bool IsWifi {get;set;}=true;
        public bool DenyWrite;
        public bool BadRead;
        public byte[]? FileBytes;
        public Task<byte[]?> OpenAsync(CancellationToken token)=>Task.FromResult(FileBytes);
        public Task SaveAsync(string name,byte[] data,CancellationToken token) {FileBytes=data;return Task.CompletedTask;}
        public Task<string?> ReadSecretAsync(string name)=>Task.FromResult(Secret);
        public Task WriteSecretAsync(string name,string? value) { Secret=value; return Task.CompletedTask; }
        public Task<string?> ChooseFolderAsync(string provider)=>Task.FromResult<string?>(folder);
        private string Dir(string location) => location=="exchange" ? Directory.CreateDirectory(Path.Combine(folder,"manual")).FullName : location;
        public Task<string[]> ListFilesAsync(string location,CancellationToken token)=>Task.FromResult(
            Directory.GetFiles(Dir(location),"*.pmw").Select(x=>Path.GetFileName(x)!).ToArray());
        public Task<byte[]?> ReadFileAsync(string location,string name,CancellationToken token)
        {
            var file=Path.Combine(Dir(location),name);
            byte[]? data=File.Exists(file)?File.ReadAllBytes(file):null;
            if (BadRead && data!=null) data[^1]^=1;
            return Task.FromResult(data);
        }
        public Task WriteFileAsync(string location,string name,byte[] bytes,CancellationToken token)
        {
            if (DenyWrite) throw new IOException();
            using var stream=File.Open(Path.Combine(Dir(location),name),FileMode.CreateNew);
            stream.Write(bytes);
            return Task.CompletedTask;
        }
    }
    static void Check(bool ok,string detail)
    {
        if (!ok) throw new Exception("Sync engine check failed — "+detail);
    }
    internal static JsonNode Command(SyncEngine10 engine, string action,object? args=null,bool ok=true)
    {
        var c=JsonSerializer.SerializeToNode(args??new{})!.AsObject();
        c["op"]="sync10";c["action"]=action;
        using var document=JsonDocument.Parse(c.ToJsonString());
        var result=JsonNode.Parse(engine.HandleAsync(document.RootElement).GetAwaiter().GetResult())!;
        Check(result["ok"]!.GetValue<bool>()==ok,action+" "+result["error"]);
        return result;
    }
    static void Write(DiaryStore store,string text,string? id=null, string slot="2027-01-13/priority")
    {
        var row=JsonNode.Parse(store.Handle(JsonSerializer.Serialize(new{op="save",key=slot,text,priority=true,id})))!;
        Check(row["ok"]!.GetValue<bool>(),"save");
    }
    static string Read(DiaryStore store)=>Encoding.UTF8.GetString(store.ExportBackup());
    public static void Run()
    {
        var temp=Directory.CreateTempSubdirectory("pmw-sync-");
        try
        {
            foreach (var provider in new[]{"Google Drive","OneDrive"})
            {
                var folder=temp.CreateSubdirectory(provider).FullName;
                string Root(string id)=>temp.CreateSubdirectory(provider+id).FullName;
                var phone=new DiaryStore(Path.Combine(Root("A"),"phone.db"));
                var desktop=new DiaryStore(Path.Combine(Root("B"),"desktop.db"));
                var ha=new Host(folder,"Phone");var hb=new Host(folder,"Desktop");
                var a=new SyncEngine10(phone,Root("A"),ha);
                var b=new SyncEngine10(desktop,Root("B"),hb);
                Write(phone,"Fictional secret");
                var previous=phone.ExportBackup();
                Check(!Command(a,"status")["connected"]!.GetValue<bool>(),"default offline");
                Command(a,"create",new{provider,name="Phone"});
                var kit=Command(a,"kit");
                string code=kit["code"]!.ToString();
                Check(Convert.FromBase64String(kit["qr"]!.ToString())[0]==137,"PNG");
                ha.IsOnline=false;
                Check(Command(a,"sync")["completed"]==null && Directory.GetFiles(folder).Length==0,"offline");
                ha.IsOnline=true;ha.IsWifi=false;
                Check(Command(a,"sync")["completed"]==null,"cellular");
                ha.IsWifi=true;ha.DenyWrite=true;
                Command(a,"sync",null,false);ha.DenyWrite=false;
                Command(a,"settings",new{wifi=true,position=true});
                Command(a,"sync",new {place="week/2027-01-11/0"});
                Check(previous.SequenceEqual(phone.ExportBackup()),"first sync unchanged");
                var file=Directory.GetFiles(folder).Single();
                Check(!Encoding.UTF8.GetString(File.ReadAllBytes(file)).Contains("Fictional secret"),"encrypted");
                Check(!Command(a,"status").ToJsonString().Contains(code),"key stays hidden");
                Command(b,"join",new {provider,name="Desktop",code=code[..^1]+(code[^1]=='1'?"2":"1")},false);
                Command(b,"join",new {provider,name="Desktop",code});
                Command(b,"settings",new {wifi=true,position=true});
                var first=Command(b,"sync");
                Check(first["link"]?["place"]?.ToString()=="week/2027-01-11/0","position");
                Check(Read(desktop).Contains("Fictional secret"),"download");
                Command(a,"sync");
                int count=Directory.GetFiles(folder).Length;
                Command(b,"sync");Command(a,"sync");
                Check(count==Directory.GetFiles(folder).Length,"no-op retries");
                Write(phone,"From phone","1");Write(desktop,"From computer","1");
                var pre=desktop.ExportBackup();
                Command(a,"sync");
                var conflict=Command(b,"sync");
                Check(conflict["total"]?.ToString()=="1" && desktop.ExportBackup().SequenceEqual(pre),"conflict held");
                var decision=conflict["conflicts"]![0]!["id"]!.ToString();
                Command(b,"sync",new{choices=new Dictionary<string,string>{{decision,"both"}}});
                Command(a,"sync");
                Check(Read(phone).Contains("From computer") && Read(phone).Contains("From phone"),"both");
                var preserved=phone.ExportBackup();
                ha.BadRead=true;
                Command(a,"sync",null,false);
                Check(preserved.SequenceEqual(phone.ExportBackup()),"corruption");
                ha.BadRead=false;
                Write(phone,"One change",null,"2027-01-14/priority");
                Write(desktop,"Another change",null,"2027-01-15/priority");
                var before=Directory.GetFiles(folder);
                Command(a,"sync");
                var added=Directory.GetFiles(folder).Except(before).Single();
                File.Move(added,added+".pending");
                Command(b,"sync");
                File.Move(added+".pending",added);
                var fork=Command(b,"sync");
                Check(fork["conflicts"]==null && Read(desktop).Contains("One change") && Read(desktop).Contains("Another change"),"branch merge");
                Command(a,"sync");
                Check(Read(phone).Contains("Another change"),"converged");
                var hc=new Host(folder,"Tablet"){FileBytes=File.ReadAllBytes(Directory.GetFiles(folder).MaxBy(x=>File.GetLastWriteTimeUtc(x))!)};
                var tablet=new DiaryStore(Path.Combine(Root("C"),"tablet.db"));
                var c=new SyncEngine10(tablet,Root("C"),hc);
                Command(c,"join",new{provider,name="Tablet",exchange=true,code});
                Command(c,"sync");Command(c,"export");
                Check(hc.FileBytes!=null && Read(tablet).Contains("From computer"),"manual file exchange");
                var final=phone.ExportBackup();
                Command(a,"disconnect",new {confirm=true});
                Check(ha.Secret==null && final.SequenceEqual(phone.ExportBackup()) && File.Exists(file),"disconnect keeps diary");
            }
            Console.WriteLine("Passed encrypted peer sync, offline and Wi-Fi settings, QR, conflicts, simultaneous writes, retries, corruption, handoff and disconnection for both providers.");
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            temp.Delete(true);
        }
    }
}
