using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

public sealed partial class SyncEngine10
{
    private static readonly ConcurrentDictionary<string,SemaphoreSlim> Locks=new(StringComparer.OrdinalIgnoreCase);
    private CloudSession11? cloud;
    private bool matchedRelay;
    private string[] relayFiles=[];
    public async Task<string> BackgroundAsync(CancellationToken token=default)
    {
        using var request=JsonDocument.Parse("""{"op":"sync10","action":"sync","background":true}""");
        return await HandleAsync(request.RootElement,token);
    }
    private async Task OpenDrive(Link10 link,byte[] key,bool interactive,bool create,CancellationToken ct)
    {
        activeProvider=link.Provider;
        if(link.RateUntil>RetryNow)throw new DriveException11("rate");
        if(!host.IsOnline || (link.Wifi&&!host.IsWifi))
            throw new DriveException11("offline");
        ICloudDrive11 drive;
        if(link.Provider=="OneDrive")
        {
            if(testOneDrive!=null)drive=testOneDrive();
            else
            {
                link.MicrosoftClientId=await microsoft.ConnectAsync(
                    interactive && requestedClientId.Length!=0 ? requestedClientId : link.MicrosoftClientId,interactive,ct);
                drive=new OneDrive12(microsoft.TokenAsync);
            }
        }
        else if(testDrive!=null)drive=testDrive();
        else
        {
            if(host is not IGoogleHost11 google)throw new DriveException11("auth");
            string? first=await google.AccessTokenAsync(interactive,ct);
            if(string.IsNullOrWhiteSpace(first))throw new DriveException11("auth");
            drive=new Drive11(async (refresh,cancel)=>
            {
                if(refresh) first=await google.RefreshAccessTokenAsync(cancel);
                return first;
            });
        }
        cloud=new CloudSession11(drive,root,key);
        await cloud.Open(link,create,ct);
    }

    private async Task<string> StartDrive(JsonElement command,byte[] key,bool create,CancellationToken ct)
    {
        string name=Str(command,"name").Trim();
        if(name.Length is 0 or >60)return Error("Enter a device name of up to 60 characters.");
        string provider=Str(command,"provider");
        if(provider=="")provider="Google Drive";
        if(provider is not ("Google Drive" or "OneDrive"))return Error("Choose a provider.");
        var link=new Link10 {Provider=provider,Folder="drive11",Name=name,New=create,Direct=true,Auto=false};
        await OpenDrive(link,key,true,create,ct);
        var names=Files(cloud!.Names(),key);
        if(create && names.Length!=0)return Error("A diary already exists here. Join it with its code.");
        if(!create)
        {
            if(names.Length==0)return Error("Sync the first device before pairing this one.");
            await Read(link,key,names[0],ct);
        }
        Record(link,$"{provider} connected. Choose what to share before the first sync.");
        await microsoft.CommitAsync();
        await host.WriteSecretAsync(KeyName,Convert.ToBase64String(key));
        Save(link,null,key);
        return Status(link);
    }
    private void GuardMigration(byte[] key)
    {
        // Keep the exact old mapping and a full encrypted diary, in app-private
        // storage only. Never overwrite a previous migration checkpoint.
        var folder=Path.Combine(root,"recovery11",Convert.ToHexString(key,0,16));
        Directory.CreateDirectory(folder);
        string file=Path.Combine(folder,"before-drive.link");
        if(!File.Exists(file))File.Copy(Local,file,false);
        _=Unpack(2,File.ReadAllBytes(file),key);
        var backup=store.ExportBackup();
        var target=Path.Combine(folder,"before-"+Guid.NewGuid().ToString("N")+".protected");
        using(var stream=File.Open(target,FileMode.CreateNew,FileAccess.Write))
        {
            stream.Write(ProtectedBackup.Protect(backup,key));
            stream.Flush(true);
        }
        var verified=ProtectedBackup.Open(File.ReadAllBytes(target),key);
        if(!backup.AsSpan().SequenceEqual(verified))throw new InvalidDataException();
        _=store.InspectBackup(verified);
    }

    private static bool SameRevision(byte[] first,byte[] second,byte[] key)
    {
        if(first.AsSpan().SequenceEqual(second))return true;
        var a=Unpack(1,first,key);var b=Unpack(1,second,key);
        return a.Header.AsSpan().SequenceEqual(b.Header) && a.Data.AsSpan().SequenceEqual(b.Data);
    }
    private static Peer10 ValidateName(byte[] bytes,string name,byte[] key)
    {
        var r=OpenRevision(bytes,key).Header;
        var writer=r.Peers.Single(p=>p.Id==r.Writer);
        if(FileName(key,writer)!=name)throw new InvalidDataException();
        return writer;
    }
    private async Task<string> Configure(JsonElement command,string action,Link10 link,byte[]? baseline,byte[] key,CancellationToken token)
    {
        if(action=="pause")
        {
            var value=Str(command,"until");
            link.Until=value switch
            {
                "hour"=>Now+3600000L,
                "tomorrow"=>new DateTimeOffset(DateTime.Today.AddDays(1)).ToUnixTimeMilliseconds(),
                "manual"=>-1,"resume"=>0,_=>throw new ArgumentException()
            };
            // A pause never shortens a provider's requested cooldown.
            if(link.RetryReason=="offline")link.Retry=link.RateUntil;
            Record(link,link.Until==0?"Sync resumed.":"Sync paused on this device.");
            Save(link,baseline,key);
            return Status(link);
        }
        if(action is "driveStart" or "driveJoin" && Str(command,"provider") is {Length:>0} target && target!=link.Provider)
            return Error("Preview the provider switch before changing this connection.");
        if(action=="relay")
        {
            if(link.Provider!="Google Drive"||link.Direct||host is not IRelayHost11||link.Folder=="drive11")return Error("USB exchange isn’t available for this link.");
            bool enable=Flag(command,"enabled");
            if(enable&&!link.Relay)GuardMigration(key);
            link.Relay=enable;
            if(enable)link.Auto=true;
            else if(link.Folder=="exchange")link.Auto=false;
            link.Notice="";
            Record(link,enable?"USB exchange enabled for this pair.":"USB exchange switched off.");
            Save(link,baseline,key);
            return Status(link);
        }
        if(action is "driveStorage" or "driveCleanup")
        {
            if(!link.Direct)return Error("Connect a cloud provider first.");
            if(action=="driveCleanup"&&!Flag(command,"confirm"))return Error("Review older files before continuing.");
            await OpenDrive(link,key,false,false,token);
            return await cloud!.Storage(action=="driveCleanup",token);
        }
        if(action=="driveRevert")
        {
            if(!link.Direct||link.Folder=="drive11"||!Flag(command,"confirm"))
                return Error("A previous folder is needed to return to file exchange.");
            await OpenDrive(link,key,true,false,token);
            GuardMigration(key);
            foreach(var file in Files(cloud!.Names(),key))
            {
                var revision=await cloud.Read(file,token);
                ValidateName(revision,file,key);
                var existing=await host.ReadFileAsync(link.Folder,file,token);
                if(existing!=null && !SameRevision(existing,revision,key))throw new DriveException11("conflict");
                if(existing!=null)continue;
                await host.WriteFileAsync(link.Folder,file,revision,token);
                var verified=await host.ReadFileAsync(link.Folder,file,token);
                if(!revision.AsSpan().SequenceEqual(verified))throw new IOException();
            }
            link.Direct=false;
            if(link.OriginalProvider is { } original&&original!=link.Provider)
            {
                link.Provider=original;
                link.Account=link.DriveFolder=null;
            }
            link.OriginalProvider=null;
            link.Auto=false;
            link.Notice="";
            ClearRetry(link);
            link.Seen=[];
            Record(link,"Returned to the original file exchange. Drive files retained.");
            Save(link,baseline,key);
            return Status(link);
        }
        if(link.Direct)
        {
            await OpenDrive(link,key,true,false,token);
            ClearRetry(link);
            Record(link,$"Verified {link.Provider} access.");
            await microsoft.CommitAsync();
            Save(link,baseline,key);
            return Status(link);
        }
        if(action is not ("driveStart" or "driveJoin"))return Error("Choose the first or second device.");
        if(link.Review)return Error("Review pending changes before switching to automatic sync.");
        if(link.Until<0||link.Until>Now)return Error("Resume sync before changing the connection.");
        if(!Flag(command,"confirm"))return Error("Confirm migration before starting.");
        GuardMigration(key);
        // Upload only authenticated heads. Never import unverified older files
        // into a blank cloud vault, nor give the app broad access to My Drive.
        string[] legacy=Files(await host.ListFilesAsync(link.Folder,token),key);
        if(legacy.Length>64)throw new InvalidDataException();
        await OpenDrive(link,key,true,action=="driveStart",token);
        var remote=Files(cloud!.Names(),key);
        if(action=="driveJoin"&&remote.Length==0)
            return Error("Finish the first sync on the other device first.");
        var present=new List<Peer10>();
        foreach(var file in remote)
        {
            var r=await Read(link,key,file,token);
            present.AddRange(r.Header.Peers);
        }
        var sources=new List<(string Name,Peer10 Writer)>();
        foreach(var file in legacy)
        {
            var bytes=await host.ReadFileAsync(link.Folder,file,token)??throw new IOException();
            var writer=ValidateName(bytes,file,key);
            sources.Add((file,writer));
            present.AddRange(OpenRevision(bytes,key).Header.Peers);
        }
        if(!link.Peers.All(p=>Includes(present.ToArray(),p)))return Error("Your last verified revision is missing. No link was changed.");
        foreach(var source in sources)
        {
            // Do not re-publish an older ignored file if the vault already has
            // a higher counter. Equal names must contain the same exact revision.
            if(remote.Any(n=>n[..^16]==source.Name[..^16]&&string.CompareOrdinal(n,source.Name)>0))continue;
            var bytes=await host.ReadFileAsync(link.Folder,source.Name,token)??throw new IOException();
            ValidateName(bytes,source.Name,key);
            await cloud.Publish(source.Name,bytes,token);
        }
        link.Direct=true;
        link.Auto=true;
        link.Relay=false;
        link.New=link.Peers.Length==0 && remote.Length==0 && sources.Count==0;
        link.Check="";
        ClearRetry(link);
        link.Notice="";
        if(cloud.Uploaded!=0)link.Uploaded=Now;
        Record(link,$"Connected to {link.Provider}. Original pairing and recovery copy retained.");
        await microsoft.CommitAsync();
        Save(link,baseline,key);
        return Status(link,$"{link.Provider} connected. Checking both diaries.");
    }

    private long RetryNow=>(retryClock??TimeProvider.System).GetUtcNow().ToUnixTimeMilliseconds();
    private static void ClearRetry(Link10 link)
    {
        link.Retry=link.RateUntil=link.Failures=0;
        link.Problem=link.RetryReason="";
    }
    private string RememberFailure(Link10 link,DriveException11 e)
    {
        var message=ProviderMessage(e);
        if(link.Problem!=message)Record(link,message);
        link.Failures=link.RetryReason==e.Code?Math.Clamp(link.Failures+1,1,8):1;
        link.RetryReason=e.Code;
        link.Problem=message;
        int start=e.Code switch{"offline"=>30,"rate"=>60,"quota"=>1800,_=>300};
        int delay=Math.Min(3600,(start<<(link.Failures-1))+Random.Shared.Next(0,12));
        long now=RetryNow;
        // Explicit Retry-After applies to manual attempts and automatic checks.
        // Sign-in is a foreground action and never launched by a worker.
        link.RateUntil=e.Retry&&e.RetryAfterSeconds>0
            ? now+1000L*Math.Min(86400,e.RetryAfterSeconds)
            : e.Code=="rate"?now+1000L*delay:0;
        link.Retry=e.Code is "auth" or "account" or "permission"?0:
            Math.Max(link.RateUntil,now+delay*1000L);
        return message;
    }

    private async Task<string> RunSync(JsonElement command,Link10 link,byte[]? baseline,byte[] key,CancellationToken ct)
    {
        bool background=Flag(command,"background");
        long retryNow=RetryNow;
        bool onlineAgain=Flag(command,"networkRestored")&&link.RetryReason=="offline";
        if(background&&(!link.Auto||link.Review||link.RetryReason is "auth" or "account" or "permission"||
            link.Retry>retryNow&&!onlineAgain))return Status(link);
        if(link.RateUntil>retryNow)return Status(link,"Your provider requested a delay. Changes are safe on this device.");
        if(link.Until<0||link.Until>Now)return Status(link,"Sync is paused on this device.");
        if((link.Direct || link.Folder!="exchange")&&(!host.IsOnline||link.Wifi&&!host.IsWifi))
            return Status(link,"Waiting for a connection. Changes are safe on this device.");
        try
        {
            if(link.Direct)await OpenDrive(link,key,false,false,ct);
            if(link.Relay&&!link.Direct)await ReceiveRelay(link,key,ct);
            return await Sync(command,link,baseline,key,ct);
        }
        catch(DriveException11 e)
        {
            string message=RememberFailure(link,e);
            Save(link,baseline,key);
            return Error(message);
        }
    }

    // USB is an explicit local option for an existing paired diary. Never send
    // data to a computer, phone or vault just because a cable is attached.
    private async Task ReceiveRelay(Link10 link,byte[] key,CancellationToken ct)
    {
        if(host is not IRelayHost11 relay)return;
        matchedRelay=false;
        relayFiles=[];
        try {relayFiles=Files(await relay.ListRelayAsync(ct),key);}
        catch(IOException)when(link.Folder!="exchange"){return;}
        if(relayFiles.Length>64)throw new InvalidDataException();
        foreach(var name in relayFiles)
        {
            var bytes=await relay.ReadRelayAsync(name,ct)??throw new IOException();
            var writer=ValidateName(bytes,name,key);
            if(!link.Peers.Any(p=>p.Id==writer.Id))continue;
            if(writer.Id!=link.Id)matchedRelay=true;
            if(writer.Seq<=Sequence(link.Peers,writer.Id))continue;
            var existing=await host.ReadFileAsync(link.Folder,name,ct);
            if(existing!=null&&!SameRevision(existing,bytes,key))throw new InvalidDataException();
            if(existing==null)
            {
                await host.WriteFileAsync(link.Folder,name,bytes,ct);
                var check=await host.ReadFileAsync(link.Folder,name,ct);
                if(!bytes.AsSpan().SequenceEqual(check))throw new IOException();
                link.RelayTime=Now;
            }
        }
    }
    private async Task SendRelay(Link10 link,byte[] key,CancellationToken ct)
    {
        if(host is not IRelayHost11 relay)return;
        if((relay.RequiresRemoteMatch||link.Folder!="exchange")&&!matchedRelay)
        {
            link.Notice="Google Drive folder checked. Waiting for the paired USB phone.";
            return;
        }
        var me=link.Peers.Single(p=>p.Id==link.Id);
        var name=FileName(key,me);
        if(!relayFiles.Contains(name))
        {
            var file=await host.ReadFileAsync(link.Folder,name,ct)??throw new IOException();
            ValidateName(file,name,key);
            await relay.WriteRelayAsync(name,file,ct);
            var saved=await relay.ReadRelayAsync(name,ct);
            if(!file.AsSpan().SequenceEqual(saved))throw new IOException();
        }
        if(matchedRelay)link.RelayTime=Now;
    }
}
