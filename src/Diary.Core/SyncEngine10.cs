using System.Buffers.Binary;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using QRCoder;

namespace Diary.Core;

// One writer per device, one immutable file per change. A file contains a
// complete encrypted revision and the per-device counters it incorporates.
// Never overwrite the other computer's file, even after both worked offline.
internal sealed record Peer10(string Id, string Name, long Seq, long When);
internal sealed record Revision10(int Version, string Writer, Peer10[] Peers, string Place, long Moved);
internal sealed record SyncLog10(long When, string Text);
internal sealed class Link10
{
    public string Provider { get; set; } = "";
    public string Folder { get; set; } = "";
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string Name { get; set; } = "";
    public SyncScope10 Scope { get; set; } = new();
    public bool Wifi { get; set; } = true;
    public bool Auto { get; set; }
    public bool Direct { get; set; }
    public bool Relay { get; set; }
    public long Until { get; set; }
    public bool Review { get; set; }
    public int ReviewAt15 { get; set; } = 5;
    public string UndoBefore15 { get; set; } = "";
    public string UndoAfter15 { get; set; } = "";
    public long UndoWhen15 { get; set; }
    public string? Account { get; set; }
    public string? DriveFolder { get; set; }
    public string? MicrosoftClientId { get; set; }
    public string? OriginalProvider { get; set; }
    public Dictionary<string,long> Receipts { get; set; } = [];
    public string[] Seen { get; set; } = [];
    public long Uploaded { get; set; }
    public long Received { get; set; }
    public long RelayTime { get; set; }
    public long Retry { get; set; }
    public string RetryReason { get; set; } = "";
    public long RateUntil { get; set; }
    public int Failures { get; set; }
    public string Problem { get; set; } = "";
    public string Inventory { get; set; } = "";
    public string Notice { get; set; } = "";
    public bool Position { get; set; }
    public bool New { get; set; }
    public string Place { get; set; } = "";
    public long Moved { get; set; }
    public Peer10[] Peers { get; set; } = [];
    public long Last { get; set; }
    public string Check { get; set; } = "";
    public long Size { get; set; }
    public List<SyncLog10> History { get; set; } = [];
}
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(Link10))]
[JsonSerializable(typeof(Revision10))]
internal partial class LinkJson10 : JsonSerializerContext;

// For providers that expose only individual files in the Android picker.
// Staging is private. The owner explicitly opens or saves each cloud file.
public interface IExchange10
{
    Task<byte[]?> OpenAsync(CancellationToken token);
    Task SaveAsync(string name, byte[] data, CancellationToken token);
}

public sealed partial class SyncEngine10(DiaryStore store, string root, ISyncHost10 host, Func<ICloudDrive11>? testDrive=null,
    Func<ICloudDrive11>? testOneDrive=null,TimeProvider? retryClock=null)
{
    private const string KeyName = "PlanMyWeekSync10";
    private const int Limit = ProtectedBackup.MaxBytes;
    private readonly SemaphoreSlim gate = Locks.GetOrAdd(Path.GetFullPath(root),_=>new(1,1));
    private string Local => Path.Combine(root, "devices10.link");
    private static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    private static string Str(JsonElement c, string key) =>
        c.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";
    private static bool Flag(JsonElement c, string key) =>
        c.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.True;
    private static string Hash(byte[] b) => Convert.ToHexString(SHA256.HashData(b));
    private static bool Hex(string id) => id.Length == 32 && id.All(char.IsAsciiHexDigit);
    private static string Prefix(byte[] key) => "PMW10-" + Convert.ToHexString(key,0,16) + "-";
    private static string FileName(byte[] key, Peer10 writer) =>
        Prefix(key) + writer.Id + "-" + writer.Seq.ToString("D12",System.Globalization.CultureInfo.InvariantCulture) + ".pmw";
    private static string Error(string text) => new JsonObject { ["ok"]=false, ["error"]=text }.ToJsonString();
    private static JsonNode? Node<T>(T data, System.Text.Json.Serialization.Metadata.JsonTypeInfo<T> type) =>
        JsonSerializer.SerializeToNode(data, type);

    // Type tags live inside the authenticated payload. A backup, local
    // link and remote revision cannot be substituted for one another.
    private static byte[] Pack(byte tag, byte[] header, byte[] data, byte[] key)
    {
        if (header.Length > 65536 || data.Length > Limit) throw new InvalidDataException();
        using var packed = new MemoryStream();
        packed.WriteByte(tag);
        Span<byte> length = stackalloc byte[4];
        BinaryPrimitives.WriteInt32LittleEndian(length,header.Length);
        packed.Write(length);
        packed.Write(header);
        using (var zip = new BrotliStream(packed,CompressionLevel.Fastest,true)) zip.Write(data);
        return ProtectedBackup.Protect(packed.ToArray(),key);
    }
    private static (byte[] Header, byte[] Data) Unpack(byte tag, byte[] bytes, byte[] key)
    {
        var body = ProtectedBackup.Open(bytes,key);
        if (body.Length < 6 || body[0]!=tag) throw new InvalidDataException();
        int length = BinaryPrimitives.ReadInt32LittleEndian(body.AsSpan(1,4));
        if (length is < 2 or > 65536 || length+5 >= body.Length) throw new InvalidDataException();
        using var input = new MemoryStream(body,5+length,body.Length-5-length,false);
        using var zip = new BrotliStream(input,CompressionMode.Decompress);
        using var output = new MemoryStream();
        var buffer = new byte[65536];
        int n;
        while ((n=zip.Read(buffer))>0)
        {
            if (output.Length+n > Limit) throw new InvalidDataException();
            output.Write(buffer,0,n);
        }
        return (body[5..(5+length)],output.ToArray());
    }
    private static (Revision10 Header, byte[] Data) OpenRevision(byte[] bytes, byte[] key)
    {
        var (header,data) = Unpack(1,bytes,key);
        var r = JsonSerializer.Deserialize(header,LinkJson10.Default.Revision10);
        if (r is not { Version: 1 } || r.Peers.Length is 0 or > 64 ||
            r.Peers.Any(p=> !Hex(p.Id) || p.Seq is <1 or >999999999999 || p.Name.Length > 60) ||
            r.Peers.DistinctBy(p=>p.Id).Count()!=r.Peers.Length ||
            !r.Peers.Any(p=>p.Id==r.Writer) || r.Place.Length > 180 || data.Length==0)
            throw new InvalidDataException();
        return (r,data);
    }
    private void Save(Link10 link,byte[]? baseline, byte[] key)
    {
        Directory.CreateDirectory(root);
        var data = Pack(2,JsonSerializer.SerializeToUtf8Bytes(link,LinkJson10.Default.Link10),baseline??[],key);
        using (var stream=new FileStream(Local+".next",FileMode.Create,FileAccess.Write,FileShare.None))
        {
            stream.Write(data);
            stream.Flush(true);
        }
        File.Move(Local+".next",Local,true);
    }
    private static string DisplayKey(byte[] key) => "PMW10-" + string.Join("-",Convert.ToHexString(key).Chunk(8).Select(s=>new string(s)));
    private static byte[] ParseKey(string code)
    {
        string cleaned = string.Concat(code.Where(c=>c!='-' && !char.IsWhiteSpace(c))).ToUpperInvariant();
        if (cleaned.StartsWith("PMW10",StringComparison.Ordinal)) cleaned = cleaned[5..];
        if (cleaned.Length!=96 || !cleaned.All(char.IsAsciiHexDigit))
            throw new InvalidDataException();
        return Convert.FromHexString(cleaned);
    }
    private static void Record(Link10 link, string text)
    {
        link.History.Insert(0,new(Now,text));
        if (link.History.Count>16) link.History.RemoveRange(16,link.History.Count-16);
    }

    public async Task<string> HandleAsync(JsonElement command, CancellationToken token=default)
    {
        await gate.WaitAsync(token);
        byte[]? key=null;
        cloud=null;
        activeProvider="";
        requestedClientId=Str(command,"clientId").Trim();
        try
        {
            var action=Str(command,"action");
            if(action=="sync"&&Flag(command,"background")&&!File.Exists(Local))return Status(null);
            if (action=="disconnect")
            {
                if (!Flag(command,"confirm")) return Error("Confirm disconnection first.");
                File.Delete(Local);
                if(host is IGoogleHost11 native){try{await native.RevokeAsync(token);}catch(Exception){/* clear the device key even if provider is offline */}}
                if(host is IMicrosoftHost12)await microsoft.DisconnectAsync();
                await host.WriteSecretAsync(PendingKey,null);
                await host.WriteSecretAsync(KeyName,null);
                return Status(null);
            }
            if (!File.Exists(Local))
            {
                if (action=="status") return Status(null);
                if(action is "driveStart" or "driveJoin")
                {
                    key=action=="driveStart"?RandomNumberGenerator.GetBytes(48):ParseKey(Str(command,"code"));
                    return await StartDrive(command,key,action=="driveStart",token);
                }
                if (action is not ("create" or "join")) return Error("Connect a folder first.");
                string provider=Str(command,"provider");
                if (provider is not ("OneDrive" or "Google Drive")) return Error("Choose a provider.");
                bool exchange = host is IExchange10 && Flag(command,"exchange");
                var name=Str(command,"name").Trim();
                if (name.Length is 0 or > 60) return Error("Enter a device name of up to 60 characters.");
                key = action=="join" ? ParseKey(Str(command,"code")) : RandomNumberGenerator.GetBytes(48);
                var folder=exchange ? "exchange" : await host.ChooseFolderAsync(provider);
                if (string.IsNullOrEmpty(folder)) throw new OperationCanceledException();
                var setup=new Link10 {Provider=provider, Folder=folder, Name=name, New=action=="create"};
                if (exchange && !setup.New) await Import(setup,key,token);
                var names=await host.ListFilesAsync(folder,token);
                if (setup.New && !exchange && names.Any(n=>n.StartsWith("PMW10-",StringComparison.OrdinalIgnoreCase)))
                    return Error("This folder already has a diary. Pair using its code or choose an empty folder.");
                if (!setup.New)
                {
                    var first=Files(names,key).FirstOrDefault();
                    if (first==null) return Error("No matching diary in that folder. Check the code and wait for the first device to finish uploading.");
                    await Read(setup,key,first,token);
                }
                Record(setup,setup.New?"Folder selected. Ready for first sync.":"Code verified. Ready to compare diaries.");
                await host.WriteSecretAsync(KeyName,Convert.ToBase64String(key));
                Save(setup,null,key);
                return Status(setup);
            }
            if(action is "join" or "create") return Error("Disconnect this device before choosing a new diary.");
            var saved=await host.ReadSecretAsync(KeyName);
            if(saved==null) return Error("The device key is unavailable. Reconnect using the recovery kit. Your local diary is intact.");
            key=await ReadPairingKey(saved);
            var (head,body)=Unpack(2,File.ReadAllBytes(Local),key);
            var link=JsonSerializer.Deserialize(head,LinkJson10.Default.Link10) ?? throw new InvalidDataException();
            byte[]? baseline=body.Length==0?null:body;
            if (action=="status") return Status(link, check:Flag(command,"check"));
            if (action is "previewUndo15" or "undo15") return Undo15(command,link,baseline,key,action=="undo15");
            if (action=="compare14") return await CompareDevice14(command,link,baseline,key,token);
            if(action is "rename12" or "rotate12" or "pending12" or "versions12" or "preview12" or "restore12")
                return await Manage12(command,action,link,baseline,key,token);
            if(action is "driveTest" or "drivePreview" or "driveSwitch")
                return await ProviderCommand(command,action,link,baseline,key,token);
            if (action is "driveStart" or "driveJoin" or "driveConnect" or "driveRevert" or "driveStorage" or "driveCleanup" or "pause" or "relay")
                return await Configure(command,action,link,baseline,key,token);
            if (action=="kit")
            {
                var code=DisplayKey(key);
                using var gen=new QRCodeGenerator();
                using var data=gen.CreateQrCode(code,QRCodeGenerator.ECCLevel.M);
                using var qr=new PngByteQRCode(data);
                return new JsonObject { ["ok"]=true, ["code"]=code, ["qr"]=Convert.ToBase64String(qr.GetGraphic(6)) }.ToJsonString();
            }
            if (action=="settings")
            {
                if (command.TryGetProperty("reviewAt15",out var limit))
                {
                    if(limit.ValueKind!=JsonValueKind.Number || !limit.TryGetInt32(out int count) || count is <1 or >100)
                        return Error("Choose a review threshold between 1 and 100.");
                    link.ReviewAt15=count;
                }
                link.Scope=new(Flag(command,"journal"),Flag(command,"money"),Flag(command,"attachments"),Flag(command,"appearance"),Flag(command,"fonts"));
                link.Position=Flag(command,"position");
                if(!link.Position){link.Place="";link.Moved=0;}
                link.Wifi=Flag(command,"wifi");
                link.Auto=Flag(command,"auto") && (link.Direct || link.Relay || link.Folder!="exchange");
                link.Check="";
                Save(link,baseline,key);
                return Status(link);
            }
            if (action=="import" && !link.Direct && link.Folder=="exchange")
            {
                await Import(link,key,token);
                Record(link,"Opened an encrypted file. Sync to compare it with this diary.");
                link.Check="";
                Save(link,baseline,key);
                return Status(link);
            }
            if(action=="export" && !link.Direct && link.Folder=="exchange" && host is IExchange10 manual)
            {
                var me=link.Peers.FirstOrDefault(p=>p.Id==link.Id);
                if(me==null) return Error("Sync this device first.");
                string name=FileName(key,me);
                var bytes=await host.ReadFileAsync(link.Folder,name,token) ?? throw new IOException();
                OpenRevision(bytes,key);
                await manual.SaveAsync(name,bytes,token);
                Record(link,"Saved encrypted file using the file picker.");
                Save(link,baseline,key);
                return Status(link);
            }
            if (action!="sync") return Error("Unknown sync action.");
            return await RunSync(command,link,baseline,key,token);
        }
        catch(GoogleConsent11Exception e){return Error(e.Message);}
        catch(MicrosoftConsent12Exception e){return Error(e.Message);}
        catch(DriveException11 e){return Error(ProviderMessage(e));}
        catch (OperationCanceledException) {return Error("Cancelled. Reopen Sync Centre to check the last successful sync.");}
        catch (CryptographicException) {return Error("Couldn’t verify this encrypted diary. Check the recovery code or try another copy.");}
        catch (UnauthorizedAccessException) {return Error("Folder access was lost. Reconnect with your recovery kit.");}
        catch (InvalidDataException) {return Error("Check the recovery code and file. Use a complete PlanMyWeek revision under 64 MB.");}
        catch (IOException) {return Error("Couldn’t verify the folder or file. Check available space, folder permissions and your connection, then try again.");}
        catch (Exception) {return Error("Sync paused. Reopen the diary, review your changes and try again.");}
        finally { cloud=null; microsoft.CancelPending(); if(key!=null) CryptographicOperations.ZeroMemory(key); gate.Release(); }
    }
    private string Status(Link10? link, string message="", bool check=false)
    {
        var result=new JsonObject {
            ["ok"]=true,["connected"]=link!=null,["online"]=host.IsOnline,["onWifi"]=host.IsWifi,
            ["oneDriveAvailable"]=host is IMicrosoftHost12 || testOneDrive!=null,
            ["oneDriveClientId"]=link?.MicrosoftClientId??"",
            ["device"]=host.DeviceName,["googleAvailable"]=host is IGoogleHost11 || testDrive!=null,["relayAvailable"]=host is IRelayHost11,["message"]=message,["manualAvailable"]=host is IExchange10
        };
        if (link!=null)
        {
            var fields=Node(link,LinkJson10.Default.Link10)!.AsObject();
            fields.Remove("folder");
            fields.Remove("check");
            fields.Remove("undoBefore15");
            fields.Remove("undoAfter15");
            fields.Remove("account");
            fields.Remove("driveFolder");
            fields.Remove("microsoftClientId");
            fields.Remove("originalProvider");
            fields.Remove("inventory");
            result["link"]=fields;
            result["canRevert"]=link.Direct && link.Folder!="drive11";
            result["exchange"]=!link.Direct && link.Folder=="exchange";
            result["pending"]=link.Check=="" || check && Hash(store.ExportBackup())!=link.Check;
        }
        return result.ToJsonString();
    }
    private async Task Import(Link10 link,byte[] key,CancellationToken token)
    {
        var bytes=await ((IExchange10)host).OpenAsync(token) ?? throw new OperationCanceledException();
        var (header,_)=OpenRevision(bytes,key);
        var name=FileName(key,header.Peers.Single(p=>p.Id==header.Writer));
        var existing=await host.ReadFileAsync(link.Folder,name,token);
        if(existing==null) await host.WriteFileAsync(link.Folder,name,bytes,token);
        else if(!SameRevision(existing,bytes,key)) throw new InvalidDataException();
    }
    private static string[] Files(string[] names,byte[] key)
    {
        var prefix=Prefix(key);
        return names.Where(n=>n.Length==prefix.Length+49 && n.StartsWith(prefix,StringComparison.Ordinal) &&
            n.EndsWith(".pmw",StringComparison.Ordinal) && Hex(n.Substring(prefix.Length,32)) &&
            n[^17]=='-' && n[^16..^4].All(char.IsAsciiDigit))
            .GroupBy(n=>n.Substring(prefix.Length,32))
            .Select(g=>g.Max(StringComparer.Ordinal)!).Order(StringComparer.Ordinal).ToArray();
    }
    private async Task<(Revision10 Header, byte[] Data)> Read(Link10 link,byte[] key,string name,CancellationToken token)
    {
        var bytes=cloud==null ? await host.ReadFileAsync(link.Folder,name,token) ?? throw new IOException() : await cloud.Read(name,token);
        var result=OpenRevision(bytes,key);
        if (FileName(key,result.Header.Peers.Single(p=>p.Id==result.Header.Writer))!=name)
            throw new InvalidDataException();
        return result;
    }

    private static bool Includes(Peer10[] peers, Peer10 p) => peers.Any(q=>q.Id==p.Id && q.Seq>=p.Seq);
    private static long Sequence(Peer10[] peers,string id) => peers.FirstOrDefault(p=>p.Id==id)?.Seq ?? 0;
    private async Task<string> Sync(JsonElement command, Link10 link, byte[]? baseline, byte[] key, CancellationToken token)
    {
        var names=Files(cloud?.Names() ?? await host.ListFilesAsync(link.Folder,token),key);
        if (names.Length>64) return Error("This diary has more than 64 writers. Create a new folder and reconnect.");
        if (names.Length==0 && !link.New) return Error("No matching file. Check the folder and wait for the other device to finish uploading.");
        if(cloud!=null && Flag(command,"background") && !Flag(command,"moved") &&
           (!link.Position || link.Place!="" || Str(command,"place")=="") &&
           link.Inventory!="" && link.Inventory==cloud.InventoryStamp() && link.Problem=="" &&
           link.Check!="" && link.Check==Hash(store.ExportBackup()) && Now-link.Last<900000 && cloud.CacheIntact())
        {
            // Frequent idle checks should not unpack large photographs,
            // re-compress the baseline or rewrite the encrypted link.
            var seen=link.Seen;
            link.Last=Now;
            await cloud.Acknowledge(link,token);
            if(!seen.SequenceEqual(link.Seen) || link.Notice!="")
            {
                link.Notice="";
                Save(link,baseline,key);
            }
            var idle=JsonNode.Parse(Status(link,"No changes."))!.AsObject();
            idle["completed"]=true;
            idle["reload"]=false;
            return idle.ToJsonString();
        }
        var oldBaseline=baseline;
        var heads=new List<(Revision10 Header,byte[] Data)>();
        foreach (string name in names)
        {
            token.ThrowIfCancellationRequested();
            var revision=await Read(link,key,name,token);
            var writer=revision.Header.Peers.Single(p=>p.Id==revision.Header.Writer);
            if (heads.Any(h=>Includes(h.Header.Peers,writer))) continue;
            heads.RemoveAll(h=>Includes(revision.Header.Peers,h.Header.Peers.Single(p=>p.Id==h.Header.Writer)));
            heads.Add(revision);
            if(heads.Count>6) return Error("Too many simultaneous edits. Reconcile changes on a second device first.");
        }
        var peers=heads.SelectMany(h=>h.Header.Peers).GroupBy(p=>p.Id)
            .Select(g=>g.MaxBy(p=>p.Seq)!).ToList();
        if (!link.Peers.All(p=>Includes(peers.ToArray(),p)))
            return Error("This copy is older than your last sync. Wait for the latest file before continuing.");
        var choices=new Dictionary<string,string>();
        if (command.TryGetProperty("choices",out var answers))
            foreach(var item in answers.EnumerateObject()) choices[item.Name]=item.Value.GetString()??"";
        var original=store.ExportBackup();
        var current=original;
        long highest=store.SyncHighWater10();
        var explicitDeletes=heads.Count==1 && baseline!=null ? store.DeletedHere15(link.Last) : null;
        byte[]? merged=null;
        int add=0,edit=0,remove=0,pages=0;
        // Start with a branch that already contains the device baseline.
        // Additional independent branches may never silently overwrite it.
        heads=heads.OrderByDescending(h=>link.Peers.All(p=>Includes(h.Header.Peers,p)))
            .ThenByDescending(h=>h.Header.Writer==link.Id).ToList();
        for (var i=0;i<Math.Max(heads.Count,1);i++)
        {
            var data=heads.Count==0?null:heads[i].Data;
            bool fork=i!=0 || heads.Count>0 && !link.Peers.All(p=>Includes(heads[i].Header.Peers,p));
            var result=DiaryStore.MergeVerified15(current,baseline,data,link.Scope,choices,highest,fork,
                explicitDeletes,link.ReviewAt15);
            if (result.Conflicts.Length>0)
            {
                link.Review=true;
                link.Notice="Review changes";
                Record(link,"Sync paused for conflict review.");
                Save(link,oldBaseline,key);
                var items=new JsonArray();
                foreach (var c in result.Conflicts.Take(50))
                    items.Add(new JsonObject { ["id"]=c.Id,["kind"]=c.Kind,["local"]=c.Local,
                        ["remote"]=c.Remote,["both"]=c.CanKeepBoth });
                var author=heads.Count==0?null:heads[i].Header.Peers.Single(p=>p.Id==heads[i].Header.Writer);
                return new JsonObject { ["ok"]=true,["conflicts"]=items,["total"]=result.Conflicts.Length,
                    ["otherDevice"]=author?.Name,["published"]=author?.When,["combined"]=i>0,
                    ["previousCopy"]=author?.Id==link.Id }.ToJsonString();
            }
            current=result.Local;
            baseline=result.Baseline;
            if (merged==null) merged=result.Remote;
            else
            {
                try { merged=DiaryStore.CombineExcluded10(merged,result.Remote,link.Scope); }
                catch(InvalidOperationException)
                {
                    return Error("An excluded collection changed on two devices. Reconcile it on a device that syncs that collection.");
                }
            }
            add+=result.Added;edit+=result.Updated;remove+=result.Deleted;pages+=result.PagesChanged;
        }
        var latest=heads.Select(h=>h.Header).MaxBy(h=>h.Moved);
        string place=latest?.Place??"";
        long moved=latest?.Moved??0;
        string local=Str(command,"place");
        if (link.Position && local.Length is >0 and <=180 && (place=="" || link.Last>0 && local!=link.Place && Flag(command,"moved")))
        {
            place=local;
            moved=Now;
        }
        bool publish=peers.Any(p=>p.Id==link.Id && p.Name!=link.Name) || heads.Count!=1 || !heads[0].Data.AsSpan().SequenceEqual(merged) ||
            Sequence(peers.ToArray(),link.Id)==0 || latest?.Place!=place;
        bool applied=!original.AsSpan().SequenceEqual(current);
        // Accept conflict choices only for the exact values compared by the
        // merge layer. A widget or reminder may have edited SQLite meanwhile.
        token.ThrowIfCancellationRequested();
        if(!original.AsSpan().SequenceEqual(store.ExportBackup())) return Error("Your diary changed during sync. Please compare again.");
        if(publish)
        {
            if(peers.Count>=64 && peers.All(p=>p.Id!=link.Id)) return Error("Start a new folder to connect more devices.");
            var writer=new Peer10(link.Id,link.Name,1+Sequence(peers.ToArray(),link.Id),Now);
            peers.RemoveAll(p=>p.Id==link.Id);
            peers.Add(writer);
            var header=new Revision10(1,link.Id,peers.ToArray(),place,moved);
            var bytes=Pack(1,JsonSerializer.SerializeToUtf8Bytes(header,LinkJson10.Default.Revision10),merged!,key);
            var name=FileName(key,writer);
            if(!Files(cloud!=null ? await cloud.List(token) : await host.ListFilesAsync(link.Folder,token),key).SequenceEqual(names))
                return Error("Another device just synced. Please compare again.");
            if(cloud!=null) await cloud.Publish(name,bytes,token);
            else
            {
                await host.WriteFileAsync(link.Folder,name,bytes,token);
                var verified=await host.ReadFileAsync(link.Folder,name,token);
                if(verified==null || !bytes.AsSpan().SequenceEqual(verified)) throw new IOException();
            }
            link.Uploaded=Now;
            link.Size=bytes.Length;
        }
        if (applied)
        {
            try { store.ApplySync10(original,current); }
            catch (InvalidDataException) { return Error("The diary changed or could not be verified. Reopen it and compare again before applying changes."); }
            link.UndoBefore15=DiaryStore.Stamp15(original);
            link.UndoAfter15=DiaryStore.Stamp15(current);
            link.UndoWhen15=Now;
        }
        link.Review=false;
        ClearRetry(link);
        link.New=false;
        if(applied)link.Received=Now;
        link.Peers=peers.ToArray();
        link.Last=Now;
        link.Place=link.Position?place:"";
        link.Moved=link.Position?moved:0;
        link.Check=Hash(current);
        link.Inventory=cloud?.InventoryStamp()??"";
        string summary=(publish?(cloud!=null?$"Uploaded to {link.Provider}. ":"Encrypted file verified. "):applied?"Diary updated. ":"No changes. ")+
            (add+edit+remove+pages==0?"":$"{add} added · {edit} updated · {remove} removed · {pages} pages changed");
        if(publish||applied||!Flag(command,"background"))Record(link,summary.Trim());
        link.Notice="";
        if(publish||applied)link.Seen=[];
        Save(link,baseline,key);
        var priorSeen=link.Seen;
        var priorRelay=link.RelayTime;
        try
        {
            if(cloud!=null)
            {
                await cloud.Acknowledge(link,token);
                if(cloud.Uploaded>0 && link.Uploaded==0)link.Uploaded=Now;
            }
            if(link.Relay&&cloud==null)await SendRelay(link,key,token);
        }
        catch(DriveException11 e)
        {
            RememberFailure(link,e);
            link.Notice="Waiting to confirm receipt.";
        }
        catch(Exception)
        {
            link.Notice=cloud!=null ? "Waiting to confirm receipt." : "Waiting for USB transfer.";
        }
        if(!priorSeen.SequenceEqual(link.Seen)||priorRelay!=link.RelayTime||link.Notice!="")Save(link,baseline,key);
        var status=JsonNode.Parse(Status(link,link.Notice.Length!=0?link.Notice:summary.Trim()))!.AsObject();
        status["reload"]=applied;
        status["completed"]=true;
        return status.ToJsonString();
    }
}
