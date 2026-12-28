using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

public sealed partial class SyncEngine10
{
    private string activeProvider="", requestedClientId="";
    private readonly MicrosoftGrant12 microsoft=new(host);
    private string ProviderMessage(DriveException11 e)=>activeProvider=="OneDrive"
        ? e.Message.Replace("Google Drive","OneDrive").Replace("Google account","Microsoft account")
            .Replace("Check Drive and its trash","Check OneDrive and its recycle bin")
        : e.Message;

    private async Task<string> ProviderCommand(JsonElement c,string action,Link10 link,
        byte[]? baseline,byte[] key,CancellationToken ct)
    {
        var target=Str(c,"provider");
        bool test=action=="driveTest";
        if(!test)
        {
            if(target is not ("Google Drive" or "OneDrive") || target==link.Provider && link.Direct)
                return Error("Choose a different automatic sync provider.");
            if(link.Review)return Error("Resolve pending changes before switching providers.");
            if(link.Until<0||link.Until>Now)return Error("Resume sync before switching providers.");
            if(action=="driveSwitch"&&!Flag(c,"confirm"))return Error("Confirm the switch first.");
        }
        if(link.Direct)await OpenDrive(link,key,false,false,ct);
        var source=cloud;
        async Task<string[]> Heads() => Files(source!=null ? await source.List(ct)
            : await host.ListFilesAsync(link.Folder,ct),key);
        async Task<byte[]> Load(string file) => source!=null ? await source.Read(file,ct)
            : await host.ReadFileAsync(link.Folder,file,ct)??throw new IOException();
        var names=source==null ? await Heads() : Files(source.Names(),key);
        if(names.Length>64)throw new InvalidDataException();
        if(names.Length==0&&!link.New)return Error("No matching diary was found. Check the original provider.");
        var peers=new List<Peer10>();
        long bytes=0;
        foreach(var file in names)
        {
            var body=await Load(file);
            ValidateName(body,file,key);
            peers.AddRange(OpenRevision(body,key).Header.Peers);
            bytes+=body.Length;
        }
        if(!link.Peers.All(p=>Includes(peers.ToArray(),p)))
            return Error("Your last synced version is missing. Your connection has not changed.");
        if(test || action=="drivePreview")
        {
            string message=test
                ? $"{link.Provider} access verified. Checked {names.Length} current encrypted versions."
                : $"Copy the current encrypted versions and their attachments to {target}. A verified local recovery copy will be kept. The original files stay in place. Switch each other device separately.";
            return new JsonObject{
                ["ok"]=true,["from"]=link.Provider,["provider"]=test ? link.Provider : target,
                ["count"]=names.Length,["heads"]=names.Length,["bytes"]=bytes,["message"]=message
            }.ToJsonString();
        }

        // Neither the original pairing nor its cloud data is modified during
        // transfer. A failed or interrupted copy may be safely retried.
        GuardMigration(key);
        var before=link.Provider;
        link.OriginalProvider??=before;
        link.Provider=target;
        link.Account=link.DriveFolder=null;
        await OpenDrive(link,key,true,true,ct);
        var dest=cloud!;
        var remote=Files(dest.Names(),key);
        if(remote.Length>64)throw new InvalidDataException();
        foreach(var name in remote)ValidateName(await dest.Read(name,ct),name,key);
        foreach(var file in names)
        {
            var body=await Load(file);
            ValidateName(body,file,key);
            if(remote.Any(n=>n[..^16]==file[..^16]&&string.CompareOrdinal(n,file)>0))continue;
            await dest.Publish(file,body,ct);
        }
        var currentHeads=await Heads();
        if(!names.SequenceEqual(currentHeads))
            return Error("Another device synced during the transfer. Preview the switch again.");
        var copied=Files(await dest.List(ct),key);
        foreach(var file in names)
        {
            var head=copied.SingleOrDefault(n=>n[..^16]==file[..^16]);
            if(head==null||string.CompareOrdinal(head,file)<0)throw new DriveException11("missing");
            var body=await dest.Read(head,ct);
            ValidateName(body,head,key);
            if(head==file&&!SameRevision(await Load(file),body,key))throw new DriveException11("conflict");
        }
        link.Direct=true;
        if(link.Relay||link.Folder=="exchange"&&source==null)link.Auto=true;
        link.Relay=false;
        link.New=link.Peers.Length==0&&copied.Length==0;
        link.Seen=[];
        link.Check=link.Notice=link.Problem=link.Inventory="";
        link.Retry=0;
        if(dest.Uploaded!=0)link.Uploaded=Now;
        Record(link,$"Switched from {before} to {target}. A local recovery copy was verified.");
        await microsoft.CommitAsync();
        Save(link,baseline,key);
        return Status(link,$"{target} connected. Switch your other devices separately.");
    }
}
