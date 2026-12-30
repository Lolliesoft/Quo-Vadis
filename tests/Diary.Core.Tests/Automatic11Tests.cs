using Diary.Core;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

// Exercise the actual sync engine, SQLite stores, media and encryption with
// synthetic devices. Even a failed test cannot contact a provider or a phone.
internal static class Automatic11Tests
{
    private const string Provider = "Google Drive";
    private const string Photo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB";
    private const string Document = "data:application/pdf;base64,JVBERi0xLjQK";
    private const string Slot = "2028-03-13/priority";

    private static void Check(bool ok, string message)
    {
        if (!ok) throw new Exception("Automatic sync · " + message);
    }

    private sealed class Host(string device, Dictionary<string,byte[]> usb) : ISyncHost10, IExchange10, IRelayHost11
    {
        public string DeviceName => device;
        private readonly Dictionary<string,string?> secrets=new();
        public string? Secret=>secrets.GetValueOrDefault("PlanMyWeekSync10");
        public bool IsWifi { get; set; } = true;
        public bool IsOnline { get; set; } = true;
        public byte[]? Manual;
        public readonly Dictionary<string,byte[]> Files = new();
        public Task<string?> ReadSecretAsync(string name) => Task.FromResult(secrets.GetValueOrDefault(name));
        public Task WriteSecretAsync(string name,string? value)
        {
            secrets[name]=value;
            return Task.CompletedTask;
        }
        public Task<string?> ChooseFolderAsync(string provider) => Task.FromResult<string?>("local");
        public Task<byte[]?> OpenAsync(CancellationToken ct) => Task.FromResult(Manual?.ToArray());
        public Task SaveAsync(string name, byte[] data, CancellationToken ct)
        {
            Manual=data.ToArray();
            return Task.CompletedTask;
        }
        public Task<string[]> ListFilesAsync(string folder,CancellationToken ct) => Task.FromResult(Files.Keys.ToArray());
        public Task<byte[]?> ReadFileAsync(string folder,string name,CancellationToken ct) =>
            Task.FromResult(Files.GetValueOrDefault(name)?.ToArray());
        public Task WriteFileAsync(string folder,string name,byte[] bytes,CancellationToken ct)
        {
            Check(Files.TryAdd(name,bytes.ToArray()), "attempted to overwrite an original file");
            return Task.CompletedTask;
        }
        public Task<string[]> ListRelayAsync(CancellationToken ct) => Task.FromResult(usb.Keys.ToArray());
        public Task<byte[]?> ReadRelayAsync(string name,CancellationToken ct) =>
            Task.FromResult(usb.GetValueOrDefault(name)?.ToArray());
        public Task WriteRelayAsync(string name,byte[] bytes,CancellationToken ct)
        {
            Check(usb.TryAdd(name,bytes.ToArray()),"USB revision overwritten");
            return Task.CompletedTask;
        }
    }

    private sealed class Drive : ICloudDrive11
    {
        public DriveAccount11? Account { get; set; } = new("synthetic-owner",173,100000000);
        public readonly Dictionary<string,byte[]> Files = new();
        public readonly HashSet<string> Old = new();
        public readonly HashSet<string> Trashed = new();
        public readonly List<string> Downloads = new();
        public string? Vault, Failure;
        public int RetryAfter=120;
        public bool InterruptRevision;
        public int Opens, Writes;
        public int Count(string extension) => Files.Keys.Count(k=>k.EndsWith(extension,StringComparison.Ordinal));
        public Task<string> OpenAsync(string vault,string? accountId,bool create,CancellationToken ct=default,
            string? expectedFolderId=null)
        {
            ct.ThrowIfCancellationRequested();
            Opens++;
            if(Failure!=null)throw new DriveException11(Failure,RetryAfter);
            if(!string.IsNullOrEmpty(accountId) && Account!.Id!=accountId)throw new DriveException11("account");
            if(Vault==null && create)Vault=vault;
            if(Vault!=vault || (!string.IsNullOrEmpty(expectedFolderId) && expectedFolderId!="synthetic-folder"))
                throw new DriveException11("missing");
            return Task.FromResult("synthetic-folder");
        }
        public Task<DriveItem11[]> InventoryAsync(CancellationToken ct=default) =>
            Task.FromResult(Files.Select(x=>new DriveItem11(x.Key,x.Value.Length,
                DateTimeOffset.UtcNow.AddDays(Old.Contains(x.Key)?-40:0).ToUnixTimeMilliseconds(),
                Convert.ToHexString(SHA256.HashData(x.Value)))).ToArray());
        public Task<byte[]?> ReadAsync(string name,CancellationToken ct=default)
        {
            Downloads.Add(name);
            return Task.FromResult(Files.GetValueOrDefault(name)?.ToArray());
        }
        public Task WriteAsync(string name,byte[] bytes,CancellationToken ct=default)
        {
            Check(name.StartsWith("PMW11-"+Vault+"-",StringComparison.Ordinal),"unexpected vault");
            Check(Files.TryAdd(name,bytes.ToArray()),"attempted revision overwrite");
            Writes++;
            if(InterruptRevision && name.EndsWith(".pmw",StringComparison.Ordinal))
            {
                InterruptRevision=false;
                // The provider committed this immutable revision but the app
                // never received confirmation before connectivity dropped.
                throw new DriveException11("offline");
            }
            return Task.CompletedTask;
        }
        public Task<bool> TrashAsync(string name,byte[] expected,CancellationToken ct=default)
        {
            Check(Old.Contains(name) && name.EndsWith(".pmw",StringComparison.Ordinal) &&
                Files[name].SequenceEqual(expected),"unsafe cleanup request");
            Trashed.Add(name);
            return Task.FromResult(Files.Remove(name));
        }
    }

    private sealed class TestTime : TimeProvider
    {
        public long Now=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        public override DateTimeOffset GetUtcNow()=>DateTimeOffset.FromUnixTimeMilliseconds(Now);
    }
    private sealed class Device
    {
        public readonly Host Host;
        public readonly DiaryStore Store;
        public readonly string Root;
        public Drive? NextVault;
        public readonly TestTime Clock=new();
        private readonly SyncEngine10 engine;
        public Device(DirectoryInfo temp,string name,Drive cloud,Dictionary<string,byte[]> usb,Drive? oneDrive=null)
        {
            Host=new(name,usb);
            Root=temp.CreateSubdirectory(name).FullName;
            Store=new(Path.Combine(Root,"diary.sqlite"));
            engine=new(Store,Root,Host,()=>NextVault??cloud,oneDrive==null ? null : ()=>oneDrive,Clock);
        }
        public JsonNode Send(string action,object? args=null,bool ok=true)
        {
            var c=JsonSerializer.SerializeToNode(args??new{})!.AsObject();
            c["op"]="sync10";
            c["action"]=action;
            using var doc=JsonDocument.Parse(c.ToJsonString());
            string json=action=="background" ? engine.BackgroundAsync().GetAwaiter().GetResult() :
                engine.HandleAsync(doc.RootElement).GetAwaiter().GetResult();
            var result=JsonNode.Parse(json)!;
            Check(result["ok"]!.GetValue<bool>()==ok,Host.DeviceName+" "+action+" "+result["error"]);
            return result;
        }
        public JsonNode Link => Send("status")["link"]!;
        public string Code => Send("kit")["code"]!.ToString();
        public byte[] Backup => Store.ExportBackup();
        public bool Has(string text) => Encoding.UTF8.GetString(Backup).Contains(text,StringComparison.Ordinal);
        public void Scope(bool auto=true) => Send("settings",new {wifi=true,auto,journal=true,money=true,attachments=true});
        public void Sync(string action="background") =>
            Check(Send(action)["completed"]?.GetValue<bool>()==true,Host.DeviceName+" failed to complete "+action);
        private void Change(object command)
        {
            var response=JsonNode.Parse(Store.Handle(JsonSerializer.Serialize(command)))!;
            Check(response["ok"]!.GetValue<bool>(),"synthetic diary edit");
        }
        public void Write(string text,string? id=null) => Change(new {op="save",key=Slot,text,id,priority=true});
        public void Seed()
        {
            Write("Initial appointment");
            var prefs=$$$$"""
                {"pages":[{"id":"page","kind":"notebook","body":"Photo page",
                "photos":{"pic1":"{{{{Photo}}}}","pic2":"{{{{Photo}}}}"},"photoIds":["pic1","pic2"]},
                {"id":"journal","kind":"journal","day":"2028-03-13","body":"Private spring entry"}],
                "paper8":{"clips":{"clip":{"name":"Paper","data":"{{{{Document}}}}"}}},
                "money9":{"rows":[{"id":"b","kind":"bill","name":"Fictional payment","cents":1000,
                "date":"2028-03-13","cadence":"month","paid":[]}]}}
                """;
            Change(new {op="prefs",prefs});
        }
        public void CheckContents()
        {
            var prefs=Store.GetPreferences();
            Check(Has("Initial appointment") && prefs.Contains("Private spring entry") &&
                prefs.Contains("Fictional payment") && prefs.Contains(Photo) && prefs.Contains(Document),
                "entry, journal, money or attachment missing on "+Host.DeviceName);
        }
        public void CheckRecovery(byte[] before,byte[] link)
        {
            var dir=Directory.GetDirectories(Path.Combine(Root,"recovery11")).Single();
            Check(File.ReadAllBytes(Path.Combine(dir,"before-drive.link")).SequenceEqual(link),"lost pairing checkpoint");
            var key=Convert.FromBase64String(Host.Secret!);
            Check(Directory.GetFiles(dir,"*.protected").Any(file=>
                ProtectedBackup.Open(File.ReadAllBytes(file),key).SequenceEqual(before)),"missing verified migration backup");
        }
    }

    // Simulate the v10 arrangement with independent phone staging and PC
    // folder, linked by two manual encrypted transfers, before any cloud API.
    private static void Pair(Device phone,Device pc)
    {
        phone.Seed();
        phone.Send("create",new {provider=Provider,name="Phone",exchange=true});
        phone.Scope();
        phone.Sync("sync");
        phone.Send("export");
        pc.Host.Files.Add(phone.Host.Files.Keys.Single(),phone.Host.Manual!.ToArray());
        pc.Send("join",new {provider=Provider,name="PC",code=phone.Code});
        pc.Scope();
        pc.Sync("sync");
        pc.CheckContents();
        phone.Host.Manual=pc.Host.Files.Single(x=>!phone.Host.Files.ContainsKey(x.Key)).Value.ToArray();
        phone.Send("import");
        phone.Sync("sync");
        Check(phone.Code==pc.Code,"original pairing code");
    }
    private static void Migrate(Device phone,Device pc,Drive drive)
    {
        Pair(phone,pc);
        string code=phone.Code;
        phone.Write("Saved offline before upgrade");
        var before=phone.Backup;
        var link=File.ReadAllBytes(Path.Combine(phone.Root,"devices10.link"));
        var original=phone.Host.Files.ToDictionary(p=>p.Key,p=>p.Value.ToArray());
        phone.Send("driveStart",ok:false);
        Check(drive.Opens==0 && phone.Backup.SequenceEqual(before),"migration without consent");
        drive.InterruptRevision=true;
        phone.Send("driveStart",new {confirm=true},false);
        Check(phone.Send("status")["exchange"]!.GetValue<bool>() && phone.Code==code &&
            File.ReadAllBytes(Path.Combine(phone.Root,"devices10.link")).SequenceEqual(link) &&
            phone.Backup.SequenceEqual(before) && drive.Count(".pmw")==1,"interrupted migration changed local state");
        phone.Send("driveStart",new {confirm=true});
        Check(phone.Backup.SequenceEqual(before) && phone.Code==code,"migration changed original diary or key");
        phone.CheckRecovery(before,link);
        Check(phone.Host.Files.Count==original.Count && original.All(p=>phone.Host.Files[p.Key].SequenceEqual(p.Value)),
            "migration touched original files");
        Check(drive.Count(".media")==2,"duplicate photos were not deduplicated or PDF was not extracted");
        phone.Sync();
        var prior=pc.Backup;
        var priorLink=File.ReadAllBytes(Path.Combine(pc.Root,"devices10.link"));
        pc.Send("driveJoin",new {confirm=true});
        pc.CheckRecovery(prior,priorLink);
        Check(pc.Code==code && pc.Backup.SequenceEqual(prior),"PC migration touched original diary");
        pc.Sync();
        phone.Sync();
        Check(pc.Has("Saved offline before upgrade"),"pre-upgrade pending item lost");
        phone.CheckContents();
        pc.CheckContents();
        Check(phone.Link["seen"]!.AsArray().Count==2 && drive.Count(".receipt")>=2,"missing receipt");
        Check(!phone.Link.ToJsonString().Contains("synthetic-") && !phone.Link.ToJsonString().Contains(code),
            "account or pairing key exposed");
        Check(drive.Files.Values.All(b=>!Encoding.UTF8.GetString(b).Contains("Private spring entry")),
            "plaintext diary in provider");
        int writes=drive.Writes;
        drive.Downloads.Clear();
        pc.Sync();phone.Sync();
        Check(writes==drive.Writes && drive.Downloads.Count==0,"unchanged sync re-uploaded or missed authenticated cache");
        string media=drive.Files.Keys.First(n=>n.EndsWith(".media",StringComparison.Ordinal));
        string cache=Path.Combine(phone.Root,"cloud11",drive.Vault!,
            Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(media)))+".bin");
        var damaged=File.ReadAllBytes(cache);
        damaged[^1]^=1;
        File.WriteAllBytes(cache,damaged);
        phone.Sync();
        Check(drive.Downloads.SequenceEqual(new[]{media}) && File.ReadAllBytes(cache).SequenceEqual(drive.Files[media]),
            "damaged cache was trusted or reloaded unrelated data");
    }

    private static void Changes(Device phone,Device pc,Drive drive)
    {
        phone.Write("Phone edit","1");
        pc.Write("PC edit","1");
        phone.Sync();
        var held=pc.Backup;
        int writes=drive.Writes;
        var conflict=pc.Send("background");
        Check(conflict["total"]?.ToString()=="1" && pc.Link["review"]!.GetValue<bool>(),"conflict not held");
        int opens=drive.Opens;
        pc.Send("background");
        Check(pc.Backup.SequenceEqual(held) && drive.Writes==writes && drive.Opens==opens,
            "background work ran during review");
        string id=conflict["conflicts"]![0]!["id"]!.ToString();
        pc.Send("sync",new {choices=new Dictionary<string,string>{{id,"both"}}});
        phone.Sync();
        Check(phone.Has("Phone edit") && phone.Has("PC edit") && !pc.Link["review"]!.GetValue<bool>(),
            "keep both lost a conflicting item");
        Check(drive.Count(".media")==2,"unchanged media uploaded again");
        phone.Write("Queued edit");
        opens=drive.Opens;
        phone.Host.IsOnline=false;
        phone.Send("background");
        phone.Host.IsOnline=true;phone.Host.IsWifi=false;
        phone.Send("background");
        phone.Host.IsWifi=true;
        phone.Send("pause",new {until="manual"});
        phone.Send("background");phone.Send("sync");
        Check(drive.Opens==opens,"ignored offline, Wi-Fi or manual pause");
        phone.Send("pause",new {until="resume"});
        drive.Failure="rate";
        phone.Send("background",ok:false);
        Check(phone.Link["retry"]!.GetValue<long>()>DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            "backoff not persisted");
        drive.Failure=null;
        opens=drive.Opens;
        phone.Send("background");
        Check(drive.Opens==opens,"ignored retry interval");
        phone.Send("sync");
        Check(drive.Opens==opens,"manual sync bypassed Retry-After");
        phone.Clock.Now=phone.Link["retry"]!.GetValue<long>()+1;
        phone.Sync("sync");
        pc.Sync();
        Check(pc.Has("Queued edit") && phone.Link["retry"]!.GetValue<long>()==0,"retry lost edit");
    }

    private static void Maintenance(Device phone,Device pc,Drive drive)
    {
        for(int i=0;i<6;i++) {phone.Write("Published item "+i);phone.Sync();}
        pc.Sync();
        drive.Old.UnionWith(drive.Files.Keys);
        var storage=pc.Send("driveStorage");
        int old=storage["old"]!.GetValue<int>();
        Check(old>0 && storage["media"]!.GetValue<long>()>0 && storage["quota"]!.GetValue<long>()==100000000,
            "storage estimate");
        pc.Send("driveCleanup",ok:false);
        Check(drive.Trashed.Count==0,"cleanup without consent");
        var preserve=drive.Files.Keys.Where(n=>n.EndsWith(".pmw",StringComparison.Ordinal))
            .GroupBy(n=>n[..^16]).SelectMany(g=>g.OrderDescending(StringComparer.Ordinal).Take(4)).ToArray();
        pc.Send("driveCleanup",new {confirm=true});
        Check(drive.Trashed.Count==old && preserve.All(drive.Files.ContainsKey) && drive.Count(".media")==2,
            "cleanup removed protected files");
        pc.Sync();phone.Sync();
        var previous=phone.Backup;
        var key=phone.Code;
        int count=drive.Files.Count;
        phone.Send("driveRevert",new {confirm=true});
        Check(phone.Send("status")["exchange"]!.GetValue<bool>() && key==phone.Code &&
            drive.Files.Count==count && previous.SequenceEqual(phone.Backup),"unsafe return to manual exchange");
        phone.Sync("sync");
        Check(phone.Has("Published item 5") && phone.Has("Queued edit"),"revert lost a revision");
    }

    private static void Fresh(Device phone,Device pc,Drive drive)
    {
        phone.Seed();
        phone.Send("driveStart",new {name="Phone"});
        phone.Scope(false);
        Check(phone.Send("background")["completed"]==null && drive.Writes==0,"auto sync off ignored");
        phone.Scope();
        phone.Sync();
        string code=phone.Code;
        pc.Send("driveJoin",new {name="PC",code=code[..^1]+(code[^1]=='1'?"2":"1")},false);
        Check(pc.Host.Secret==null && !pc.Send("status")["connected"]!.GetValue<bool>(),"bad code connected device");
        pc.Send("driveJoin",new {name="PC",code});
        pc.Scope();
        pc.Sync();
        pc.CheckContents();
        phone.Sync();
        phone.Write("Test a receipt after upload");
        phone.Sync();
        var writes=drive.Writes;
        var stale=phone.Send("compare14");
        Check(stale["source"]?.ToString()=="older" && drive.Writes==writes,"stale upload mislabeled");
        pc.Sync();
        writes=drive.Writes;
        var confirmed=phone.Send("compare14");
        Check(confirmed["source"]?.ToString()=="receipt" && confirmed["total"]?.ToString()=="0" &&
            drive.Writes==writes,"read-only confirmation of newer receipt");
        var saved=phone.Backup;
        drive.Account=new("wrong-account",0,0);
        phone.Send("sync",ok:false);
        Check(saved.SequenceEqual(phone.Backup),"account mismatch touched diary");
        drive.Account=new("synthetic-owner",173,100000000);
        var blob=drive.Files.First(x=>x.Key.EndsWith(".media",StringComparison.Ordinal)).Value;
        blob[^1]^=1;
        phone.Send("sync",ok:false);
        Check(saved.SequenceEqual(phone.Backup),"corruption changed local diary");
        blob[^1]^=1;
        phone.Sync("sync");
        phone.CheckContents();
    }

    private static void Usb(Device phone,Device pc,Dictionary<string,byte[]> usb)
    {
        Pair(phone,pc);
        pc.Send("relay",new {enabled=true});
        pc.Sync();
        Check(usb.Count==0,"unmatched computer sent a revision");
        phone.Send("relay",new {enabled=true});
        phone.Write("From phone via USB");
        phone.Host.IsOnline=false;
        phone.Sync();
        Check(usb.Count==1,"phone failed offline USB exchange");
        pc.Sync();
        Check(pc.Has("From phone via USB"),"PC did not receive USB edit");
        pc.Write("From PC via USB");
        pc.Sync();
        phone.Sync();
        Check(phone.Has("From PC via USB") && phone.Link["relayTime"]!.GetValue<long>()>0,"USB return trip");
        int count=usb.Count;
        phone.Send("relay",new {enabled=false});
        phone.Write("After opt-out");
        phone.Send("background");
        Check(usb.Count==count,"USB continued after opt-out");
    }

    private static void Retry(Device phone,Drive drive)
    {
        phone.Seed();
        phone.Send("driveStart",new {name="Phone"});
        phone.Scope();
        phone.Sync();
        string code=phone.Code;
        var original=phone.Backup;
        drive.Failure="offline";
        drive.RetryAfter=0;
        long prior=0;
        for(int i=1;i<=9;i++)
        {
            phone.Send("background",ok:false);
            long retry=phone.Link["retry"]!.GetValue<long>();
            long duration=retry-phone.Clock.Now;
            Check(duration>0&&duration<=3600000&&duration>=prior,"adaptive backoff");
            prior=duration;
            phone.Clock.Now=retry+1;
        }
        phone.Send("background",ok:false);
        drive.Failure=null;
        Check(phone.Send("sync",new {background=true,networkRestored=true})["completed"]!.GetValue<bool>(),
            "missed network return");
        Check(phone.Link["failures"]!.GetValue<int>()==0,"retries did not reset");
        drive.Failure="rate";drive.RetryAfter=5400;
        phone.Send("background",ok:false);
        long floor=phone.Link["rateUntil"]!.GetValue<long>();
        Check(floor-phone.Clock.Now==5400000,"provider delay shortened");
        int opens=drive.Opens;
        phone.Send("pause",new {until="manual"});
        phone.Send("pause",new {until="resume"});
        phone.Send("sync",new {background=true,networkRestored=true});
        phone.Send("sync");
        phone.Send("driveTest",ok:false);
        Check(drive.Opens==opens,"provider delay bypassed");
        phone.Clock.Now=floor+1;
        drive.Failure="auth";drive.RetryAfter=0;
        phone.Send("background",ok:false);
        opens=drive.Opens;
        phone.Clock.Now+=86400000;
        phone.Send("background");phone.Send("background");
        Check(drive.Opens==opens&&phone.Link["retryReason"]!.ToString()=="auth","repeated authorization");
        drive.Failure=null;
        phone.Send("driveConnect");
        phone.Sync();
        Check(phone.Link["auto"]!.GetValue<bool>()&&phone.Link["problem"]!.ToString()==""&&
            phone.Code==code&&phone.Backup.SequenceEqual(original),"reconnect changed settings, key or diary");
    }

    private static void Devices(Device phone,Device pc,Drive drive)
    {
        phone.Seed();
        phone.Send("driveStart",new {name="Phone"});
        phone.Scope();
        phone.Sync();
        var first=phone.Send("versions12")["versions"]![0]!["id"]!.ToString();
        phone.Send("rename12",new {name="Handset"});
        Check(phone.Link["name"]!.ToString()=="Handset","local rename");
        phone.Write("Updated appointment","1");
        Check(phone.Send("pending12")["groups"]!.AsArray().Count>0,"pending edit missing");
        phone.Sync();
        Check(phone.Send("pending12")["groups"]!.AsArray().Count==0,"pending after sync");
        var old=phone.Code;
        pc.Send("driveJoin",new {name="PC",code=old});
        pc.Scope();
        pc.Sync();
        phone.Sync();
        var later=phone.Backup;
        var proof=phone.Send("preview12",new {id=first})["proof"]!.ToString();
        phone.Send("restore12",new {id=first,proof="stale",confirm=true},false);
        Check(phone.Backup.SequenceEqual(later),"stale restoration changed diary");
        phone.Write("Do not replace");
        phone.Send("restore12",new {id=first,proof,confirm=true},false);
        proof=phone.Send("preview12",new {id=first})["proof"]!.ToString();
        phone.Send("restore12",new {id=first,proof,confirm=true});
        Check(phone.Has("Do not replace")&&phone.Link["until"]!.GetValue<long>()==-1,"restore lost later entries");
        phone.CheckContents();
        phone.Send("pause",new {until="resume"});
        phone.Sync();
        var id=pc.Link["id"]!.ToString();
        phone.Send("rotate12",new {id},false);
        phone.Send("rotate12",new {id=phone.Link["id"]!.ToString(),confirm=true},false);
        var saved=phone.Backup;
        int writes=drive.Writes;
        phone.NextVault=new Drive{Failure="offline"};
        phone.Send("rotate12",new {id,confirm=true},false);
        Check(old==phone.Code&&phone.Backup.SequenceEqual(saved),"failure changed key or diary");
        phone.NextVault.Failure=null;
        phone.Send("rotate12",new {id,confirm=true});
        Check(phone.Code!=old&&phone.Backup.SequenceEqual(saved)&&drive.Writes==writes&&
            phone.Link["peers"]!.AsArray().Count==1,"key rotation");
        phone.Sync();
        phone.CheckContents();
        Check(pc.Code==old&&phone.NextVault.Count(".pmw")>0,"retired device got new key");
    }

    private static void Providers(DirectoryInfo temp)
    {
        var google=new Drive();
        var one=new Drive{Account=new("other-owner",0,null)};
        var phone=new Device(temp,"phone",google,[],one);
        var pc=new Device(temp,"pc",google,[],one);
        phone.Seed();
        phone.Send("driveStart",new {name="Phone"});
        phone.Scope();
        phone.Sync();
        var code=phone.Code;
        var saved=phone.Backup;
        var old=File.ReadAllBytes(Path.Combine(phone.Root,"devices10.link"));
        var writes=google.Writes;
        var preview=phone.Send("drivePreview",new {provider="OneDrive"});
        Check(preview["heads"]!.GetValue<int>()==1&&preview["bytes"]!.GetValue<long>()>0,"wrong migration preview");
        phone.Send("driveSwitch",new {provider="OneDrive"},false);
        Check(one.Opens==0&&google.Writes==writes,"preview wrote files");
        one.InterruptRevision=true;
        var consent=new {provider="OneDrive",confirm=true};
        phone.Send("driveSwitch",consent,false);
        Check(phone.Link["provider"]!.ToString()==Provider&&saved.SequenceEqual(phone.Backup),"partial switch committed");
        phone.Send("driveSwitch",consent);
        phone.CheckRecovery(saved,old);
        Check(google.Writes==writes&&phone.Code==code&&one.Count(".media")==2,"lost provider data");
        Check(phone.Send("driveTest")["count"]!.GetValue<int>()==1,"failed destination test");
        phone.Sync();
        pc.Send("driveJoin",new {name="PC",provider="OneDrive",code});
        pc.Scope();
        pc.Sync();
        pc.CheckContents();
        pc.Write("From OneDrive");
        pc.Sync();
        phone.Sync();
        Check(phone.Has("From OneDrive"),"OneDrive background delivery");
        one.Failure="auth";
        Check(phone.Send("sync",ok:false)["error"]!.ToString().Contains("OneDrive"),"wrong provider on re-auth");
        one.Failure=null;
        phone.Send("driveSwitch",new {provider=Provider,confirm=true});
        phone.Sync();
        phone.CheckContents();
        Check(phone.Has("From OneDrive")&&phone.Code==code,"return to Google lost changes");
    }

    public static void Run()
    {
        var temp=Directory.CreateTempSubdirectory("pmw-automatic-");
        try
        {
            void Scenario(string name,Action<Device,Device,Drive,Dictionary<string,byte[]>> run)
            {
                var root=temp.CreateSubdirectory(name);
                var drive=new Drive();
                var usb=new Dictionary<string,byte[]>();
                run(new(root,"phone",drive,usb),new(root,"pc",drive,usb),drive,usb);
            }
            Scenario("migration",(phone,pc,drive,_)=>
            {
                Migrate(phone,pc,drive);
                Changes(phone,pc,drive);
                Maintenance(phone,pc,drive);
            });
            Scenario("fresh",(phone,pc,drive,_)=>Fresh(phone,pc,drive));
            Scenario("usb",(phone,pc,_,usb)=>Usb(phone,pc,usb));
            Providers(temp.CreateSubdirectory("providers"));
            Scenario("devices",(phone,pc,drive,_)=>Devices(phone,pc,drive));
            Scenario("retry",(phone,pc,drive,_)=>Retry(phone,drive));
            Console.WriteLine("Passed automatic sync migration, recovery, receipts, media, conflict hold, retries, cleanup, fresh pairing and USB tests.");
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            temp.Delete(true);
        }
    }
}
