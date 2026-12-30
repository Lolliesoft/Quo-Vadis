using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

public sealed partial class SyncEngine10
{
    private const string PendingKey = KeyName + ".rotate";

    // Switching the local link is an atomic rename. If the process stops
    // between it and the credential update, finish the commit on next open.
    private async Task<byte[]> ReadPairingKey(string saved)
    {
        var key = Convert.FromBase64String(saved);
        var pending = await host.ReadSecretAsync(PendingKey);
        if (pending == null || pending == saved) return key;
        var file = File.ReadAllBytes(Local);
        try { _ = Unpack(2, file, key); }
        catch (CryptographicException)
        {
            var candidate = Convert.FromBase64String(pending);
            _ = Unpack(2, file, candidate);
            await host.WriteSecretAsync(KeyName, pending);
            CryptographicOperations.ZeroMemory(key);
            key = candidate;
        }
        await host.WriteSecretAsync(PendingKey, null);
        return key;
    }

    private static SyncFile10 Document12(byte[] data) =>
        JsonSerializer.Deserialize(data, SyncJson10.Default.SyncFile10) ?? throw new InvalidDataException();

    private static SyncResult10 Projection12(byte[] original, byte[]? baseline, SyncScope10 scope)
    {
        var remote = baseline == null ? null : JsonSerializer.SerializeToUtf8Bytes(Document12(baseline) with { Ids=null },SyncJson10.Default.SyncFile10);
        var result = DiaryStore.MergeSync10(original,baseline,remote,scope);
        if (result.Conflicts.Length>0)
            result=DiaryStore.MergeSync10(original,baseline,remote,scope,result.Conflicts.ToDictionary(x=>x.Id,x=>"local"));
        if (result.Conflicts.Length>0) throw new InvalidDataException();
        return result;
    }

    private static JsonArray Pending12(byte[] original, byte[]? baseline, SyncScope10 scope)
    {
        var prior = baseline == null ? new SyncFile10(1, []) : Document12(baseline);
        var next = Document12(Projection12(original, baseline, scope).Baseline);
        var groups = new JsonArray();
        foreach (string group in prior.Groups.Keys.Union(next.Groups.Keys))
        {
            var a = prior.Read(group);
            var b = next.Read(group);
            int added = b.Keys.Except(a.Keys).Count(), removed = a.Keys.Except(b.Keys).Count();
            int edited = b.Keys.Intersect(a.Keys).Count(k => !JsonNode.DeepEquals(a[k], b[k]));
            if (added + removed + edited > 0)
                groups.Add(new JsonObject { ["group"]=group, ["added"]=added, ["removed"]=removed, ["changed"]=edited });
        }
        return groups;
    }

    private async Task<string> Manage12(JsonElement command, string action, Link10 link, byte[]? baseline,
        byte[] key, CancellationToken ct)
    {
        if (action == "rename12")
        {
            var name = Str(command,"name").Trim();
            if (name.Length is 0 or >60 || name.Any(char.IsControl)) return Error("Enter a name up to 60 characters.");
            link.Name = name;
            link.Check = "";
            Save(link, baseline, key);
            return Status(link, "Device renamed. Sync to share the new name.");
        }
        if (action == "pending12")
            return new JsonObject { ["ok"]=true, ["groups"]=Pending12(store.ExportBackup(), baseline, link.Scope) }.ToJsonString();
        if (!link.Direct) return Error("Connect automatic cloud sync first.");
        if (action == "rotate12")
        {
            if (!Flag(command,"confirm") || link.Review || link.New ||
                !link.Peers.Any(p => p.Id != link.Id && p.Id == Str(command,"id")))
                return Error("Check the device and sync before changing the recovery code.");
            return await Rotate12(link,key,ct);
        }
        await OpenDrive(link,key,false,false,ct);
        var versions = cloud!.Versions12();
        if (action == "versions12")
        {
            var rows = new JsonArray();
            foreach (var row in versions.Take(100))
                rows.Add(new JsonObject { ["id"]=Hash(System.Text.Encoding.UTF8.GetBytes(row.Name)),
                    ["when"]=row.When, ["size"]=row.Size });
            return new JsonObject { ["ok"]=true, ["versions"]=rows }.ToJsonString();
        }
        var revision = versions.FirstOrDefault(x => Hash(System.Text.Encoding.UTF8.GetBytes(x.Name)) == Str(command,"id"));
        if (revision.Name == null) return Error("Refresh the list and choose a version.");
        var old = await Read(link,key,revision.Name,ct);
        var current = store.ExportBackup();
        var projection = Projection12(current,baseline,link.Scope);
        // Overlay the selected version on the current projection. Newer
        // additions remain present, including excluded local collections.
        var target = Document12(projection.Remote);
        var prior = Document12(old.Data);
        foreach (var (group, values) in prior.Groups)
        {
            var items = target.Read(group);
            foreach (var (id,value) in values)
            {
                items[id]=value;
                target.Removed.GetValueOrDefault(group)?.Remove(id);
            }
            target.Set(group,items);
        }
        var changes = DiaryStore.MergeSync10(current,projection.Baseline,
            JsonSerializer.SerializeToUtf8Bytes(target,SyncJson10.Default.SyncFile10),link.Scope,
            highWater:store.SyncHighWater10());
        if (changes.Deleted!=0 || changes.Conflicts.Length>0)
            return Error("This version would remove or conflict with current entries. Use backup comparison instead.");
        var proof = Hash(current) + Hash(old.Data);
        if (action=="preview12")
            return new JsonObject { ["ok"]=true, ["proof"]=proof, ["added"]=changes.Added, ["edited"]=changes.Updated,
                ["pages"]=changes.PagesChanged, ["when"]=old.Header.Peers.Single(p=>p.Id==old.Header.Writer).When }.ToJsonString();
        if (action!="restore12" || !Flag(command,"confirm") || proof!=Str(command,"proof"))
            return Error("This diary changed. Review the version again.");
        GuardMigration(key);
        store.ApplySync10(current,changes.Local);
        var response = JsonNode.Parse(Status(link,"Recovered on this device. Review the result before resuming.",true))!;
        link.Until=-1;
        Save(link,baseline,key);
        response["link"]!["until"]=-1;
        response["reload"]=true;
        return response.ToJsonString();
    }

    private async Task<string> Rotate12(Link10 link,byte[] key,CancellationToken ct)
    {
        var original=store.ExportBackup();
        if (Hash(original)!=link.Check) return Error("Sync the latest changes on this device first.");
        GuardMigration(key);
        var fresh=RandomNumberGenerator.GetBytes(48);
        try
        {
            var next=new Link10 { Name=link.Name, Folder="drive11", Provider=link.Provider, Direct=true, New=true,
                Scope=link.Scope, Position=link.Position, Wifi=link.Wifi, Auto=link.Auto, Account=link.Account, ReviewAt15=link.ReviewAt15,
                MicrosoftClientId=link.MicrosoftClientId };
            await OpenDrive(next,fresh,false,true,ct);
            if(cloud!.Names().Length!=0) throw new InvalidDataException();
            var copy=DiaryStore.MergeSync10(original,null,null,next.Scope);
            var owner=new Peer10(next.Id,next.Name,1,Now);
            next.Peers=[owner];
            var header=new Revision10(1,next.Id,next.Peers,"",0);
            var file=FileName(fresh,owner);
            var bytes=Pack(1,JsonSerializer.SerializeToUtf8Bytes(header,LinkJson10.Default.Revision10),copy.Remote,fresh);
            await cloud.Publish(file,bytes,ct);
            if(!(await Read(next,fresh,file,ct)).Data.AsSpan().SequenceEqual(copy.Remote))throw new InvalidDataException();
            if(!original.AsSpan().SequenceEqual(store.ExportBackup()))return Error("The diary changed. Sync and retry.");
            next.Last=next.Uploaded=Now;
            next.Size=bytes.Length;
            next.Check=Hash(original);
            next.New=false;
            Record(next,"New pairing created. Reconnect trusted devices with the new code.");
            var secret=Convert.ToBase64String(fresh);
            await host.WriteSecretAsync(PendingKey,secret);
            if(await host.ReadSecretAsync(PendingKey)!=secret)throw new IOException();
            Save(next,copy.Baseline,fresh);
            await host.WriteSecretAsync(KeyName,secret);
            await host.WriteSecretAsync(PendingKey,null);
            return Status(next,"Save the new recovery kit before reconnecting trusted devices.");
        }
        finally { CryptographicOperations.ZeroMemory(fresh); }
    }
}
