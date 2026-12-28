using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

public sealed record DriveAccount11(string Id, long Usage, long? Limit);
public sealed record DriveItem11(string Name, long Size, long Modified, string Digest="");

public sealed class DriveException11(string code, int retryAfterSeconds = 0) : IOException(code switch
{
    "auth" => "Reconnect Google Drive to resume sync.",
    "account" => "Choose the Google account that you originally connected to this diary.",
    "permission" => "Check that PlanMyWeek has permission to access its private Google Drive files.",
    "quota" => "Google Drive is full. Free some space before syncing again.",
    "rate" => "Google Drive is busy. Try again later.",
    "offline" => "Google Drive is unavailable. Your local changes are safe.",
    "missing" => "The linked Google Drive folder or file is missing. Check Drive and its trash before continuing.",
    "conflict" => "Google Drive contains conflicting versions. No file has been replaced.",
    "limit" => "The Google Drive file or listing exceeds the diary size limit.",
    _ => "PlanMyWeek couldn’t verify this Google Drive file. Check the folder and try again."
})
{
    public string Code { get; } = code;
    public bool Retry => Code is "offline" or "rate";
    public int RetryAfterSeconds { get; } = retryAfterSeconds;
}

// One instance per sync pass. The native host grants drive.file and remains
// responsible for the token lifecycle. All names, parents and account bindings
// are checked again on the client, even if supplied by a filtered Drive query.
public sealed partial class Drive11(Func<bool,CancellationToken,Task<string?>> accessToken, HttpClient? http = null)
{
    private const string Api = "https://www.googleapis.com/drive/v3/";
    private const string FolderType = "application/vnd.google-apps.folder";
    private const string Binary = "application/octet-stream";
    private const string Fields = "id,name,mimeType,parents,appProperties,ownedByMe,shared,trashed,size,sha256Checksum,modifiedTime,version";
    private const string Marker = "pmw11Vault";
    private const string Checksum = "pmw11Sha256";

    public DriveAccount11? Account { get; private set; }
    private readonly SemaphoreSlim gate = new(1,1);
    private string vault = "", folder = "";
    private sealed record Item(string Id, string Name, int Size, string Digest, long Modified, string Version);
    private Dictionary<string,Item>? inventory;

    private async Task<T> Locked<T>(Func<Task<T>> work, CancellationToken token)
    {
        await gate.WaitAsync(token).ConfigureAwait(false);
        try { return await work().ConfigureAwait(false); }
        catch (JsonException) { throw new DriveException11("corrupt"); }
        catch (FormatException) { throw new DriveException11("corrupt"); }
        catch (InvalidOperationException) { throw new DriveException11("corrupt"); }
        finally { gate.Release(); }
    }

    private static string Field(JsonElement e,string key) =>
        e.ValueKind==JsonValueKind.Object && e.TryGetProperty(key,out var item) && item.ValueKind==JsonValueKind.String
        ? item.GetString()! : "";
    private static bool True(JsonElement e,string key) =>
        e.ValueKind==JsonValueKind.Object && e.TryGetProperty(key,out var item) && item.ValueKind==JsonValueKind.True;
    private static long? Number(JsonElement e,string key) =>
        long.TryParse(Field(e,key),NumberStyles.None,CultureInfo.InvariantCulture,out long n) ? n : null;
    private static string Id(string id) =>
        id.Length is > 0 and <= 256 && id.All(c=>char.IsAsciiLetterOrDigit(c) || c is '_' or '-')
        ? id : throw new DriveException11("corrupt");
    private static string Hash(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes));

    private static DriveAccount11 ParseAccount(JsonElement about)
    {
        if (!about.TryGetProperty("user",out var user)) throw new DriveException11("auth");
        about.TryGetProperty("storageQuota",out var quota);
        return new(Id(Field(user,"permissionId")),Number(quota,"usage")??0,Number(quota,"limit"));
    }
    private async Task<DriveAccount11> About(CancellationToken ct)
    {
        var next=ParseAccount((await Send(HttpMethod.Get,AboutUrl,ct)).Json());
        if (Account!=null && next.Id!=Account.Id) throw new DriveException11("account");
        return Account=next;
    }

    public Task<DriveAccount11> AccountAsync(CancellationToken token=default) => Locked(()=>About(token),token);

    public Task<string> OpenAsync(string vault, string? accountId, bool create, CancellationToken token=default,
        string? expectedFolderId=null) => Locked(async () =>
    {
        inventory=null;
        folder="";
        if (vault.Length!=32 || !vault.All(char.IsAsciiHexDigitUpper)) throw new DriveException11("corrupt");
        this.vault=vault;
        var owner=Account??await About(token);
        if (!string.IsNullOrEmpty(accountId) && owner.Id!=accountId) throw new DriveException11("account");
        var found=await Discover(token);
        if (found==null && create && string.IsNullOrEmpty(expectedFolderId))
        {
            var allocated=await Allocate(token);
            var meta=new JsonObject {
                ["id"]=allocated, ["name"]="PlanMyWeek Auto Sync", ["mimeType"]=FolderType,
                ["appProperties"]=new JsonObject { [Marker]=vault }
            };
            await Send(HttpMethod.Post,Api+"files?fields=id",token,()=>Metadata(meta),allowConflict:true);
            // Check the exact allocated ID even after a lost create response.
            ValidateFolder((await FileInfoAsync(allocated,token)).Json(),allocated);
            found=await Discover(token);
            if (found==null) throw new DriveException11("offline");
            if (found!=allocated) throw new DriveException11("conflict");
        }
        if (found==null) throw new DriveException11("missing");
        if (!string.IsNullOrEmpty(expectedFolderId) && found!=expectedFolderId) throw new DriveException11("conflict");
        return folder=found;
    },token);

    private async Task<string> Allocate(CancellationToken token)
    {
        var data=(await Send(HttpMethod.Get,Api+"files/generateIds?count=1&space=drive&type=files",token)).Json();
        if (!data.TryGetProperty("ids",out var ids) || ids.ValueKind!=JsonValueKind.Array || ids.GetArrayLength()!=1)
            throw new DriveException11("corrupt");
        return Id(ids[0].GetString()??"");
    }

    private Task<Reply> FileInfoAsync(string id,CancellationToken token) =>
        Send(HttpMethod.Get,Api+"files/"+Id(id)+"?fields="+Fields,token);

    private string CheckOwner(JsonElement f,string type)
    {
        if (True(f,"trashed")) throw new DriveException11("missing");
        if (!True(f,"ownedByMe") || True(f,"shared") || Field(f,"mimeType")!=type ||
            !f.TryGetProperty("appProperties",out var p) || Field(p,Marker)!=vault)
            throw new DriveException11("permission");
        return Id(Field(f,"id"));
    }
    private void ValidateFolder(JsonElement f,string id)
    {
        if (CheckOwner(f,FolderType)!=id) throw new DriveException11("conflict");
    }

    private async Task<string?> Discover(CancellationToken ct)
    {
        string? found=null;
        await Each($"mimeType='{FolderType}' and appProperties has {{ key='{Marker}' and value='{vault}' }}",f=>
        {
            string id=CheckOwner(f,FolderType);
            if (found!=null && id!=found) throw new DriveException11("conflict");
            found=id;
        },ct);
        return found;
    }

    private async Task Each(string query,Action<JsonElement> receive,CancellationToken ct)
    {
        var list=Api+"files?spaces=drive&corpora=user&pageSize=500&fields=nextPageToken,incompleteSearch,files("+
            Fields+")&q="+Uri.EscapeDataString(query);
        var seen=new HashSet<string>();
        string page="";
        do
        {
            var url=page==""?list:list+"&pageToken="+Uri.EscapeDataString(page);
            var data=(await Send(HttpMethod.Get,url,ct)).Json();
            if (True(data,"incompleteSearch")) throw new DriveException11("offline");
            if (!data.TryGetProperty("files",out var files) || files.ValueKind!=JsonValueKind.Array)
                throw new DriveException11("corrupt");
            foreach (var f in files.EnumerateArray()) receive(f);
            page=Field(data,"nextPageToken");
            if (page.Length>8192 || !seen.Add(page) || seen.Count>1000) throw new DriveException11("limit");
        }
        while (page.Length>0);
    }

    private void EnsureOpen()
    {
        if (folder=="") throw new DriveException11("missing");
    }

    private void ValidateName(string name)
    {
        EnsureOpen();
        ValidateName(name,vault);
    }
    internal static void ValidateName(string name,string vault)
    {
        bool Valid()
        {
            if (name.Length is < 40 or > 160) return false;
            var parts=name.Split('-');
            if (parts.Length!=4 || parts[0] is not ("PMW10" or "PMW11") || parts[1]!=vault)
            {
                return parts.Length==3 && parts[0]=="PMW11" && parts[1]==vault &&
                    parts[2].Length==70 && parts[2].EndsWith(".media",StringComparison.Ordinal) &&
                    parts[2][..64].All(char.IsAsciiHexDigit);
            }
            if (parts[2].Length!=32 || !parts[2].All(char.IsAsciiHexDigitLower)) return false;
            string tail=parts[3];
            if (tail.Length==16 && tail.EndsWith(".pmw",StringComparison.Ordinal))
                return tail[..12].All(char.IsAsciiDigit) && tail[..12]!="000000000000";
            return parts[0]=="PMW11" && tail.Length==72 && tail.EndsWith(".receipt",StringComparison.Ordinal) &&
                tail[..64].All(char.IsAsciiHexDigit);
        }
        if (!Valid()) throw new DriveException11("corrupt");
    }

    private Item ParseItem(JsonElement f)
    {
        var id=CheckOwner(f,Binary);
        string name=Field(f,"name");
        ValidateName(name);
        if (!f.TryGetProperty("parents",out var parents) || parents.ValueKind!=JsonValueKind.Array ||
            parents.GetArrayLength()!=1 || parents[0].GetString()!=folder) throw new DriveException11("permission");
        var size=Number(f,"size");
        if (size is null or <=0 or >ProtectedBackup.MaxBytes) throw new DriveException11("limit");
        string hash=Field(f.GetProperty("appProperties"),Checksum);
        string actual=Field(f,"sha256Checksum");
        if (hash.Length!=64 || !hash.All(char.IsAsciiHexDigit) ||
            actual!="" && !actual.Equals(hash,StringComparison.OrdinalIgnoreCase)) throw new DriveException11("corrupt");
        if (!DateTimeOffset.TryParse(Field(f,"modifiedTime"),CultureInfo.InvariantCulture,DateTimeStyles.AssumeUniversal,
                out var modified)) throw new DriveException11("corrupt");
        return new(id,name,(int)size,hash.ToUpperInvariant(),modified.ToUnixTimeMilliseconds(),Field(f,"version"));
    }

    private async Task<Dictionary<string,Item>> Scan(CancellationToken ct,string? candidate=null)
    {
        EnsureOpen();
        var next=new Dictionary<string,Item>(StringComparer.Ordinal);
        // Each new media upload needs a fresh exact-name check. Listing the
        // entire folder per photo would be quadratic for a large notebook.
        string filter=candidate==null?"":$" and name='{candidate}'";
        await Each($"'{folder}' in parents and trashed=false and appProperties has {{ key='{Marker}' and value='{vault}' }}"+filter,f=>
        {
            var item=ParseItem(f);
            if (next.TryGetValue(item.Name,out var prior))
            {
                // Two writers can independently upload the same media with
                // different nonces. The diary authenticates both the payload
                // and its content-addressed name after downloading. Revisions
                // instead carry a writer sequence and must never differ.
                if (item.Name.EndsWith(".pmw",StringComparison.Ordinal) &&
                    (item.Size!=prior.Size || item.Digest!=prior.Digest)) throw new DriveException11("conflict");
                if (string.CompareOrdinal(prior.Id,item.Id)<=0) return;
            }
            if(next.Count>=100000) throw new DriveException11("limit");
            next[item.Name]=item;
        },ct);
        if(candidate==null) inventory=next;
        return next;
    }

    public Task<DriveItem11[]> InventoryAsync(CancellationToken token=default) => Locked(async () =>
        (await Scan(token)).Values.Select(i=>new DriveItem11(i.Name,i.Size,i.Modified,i.Digest)).ToArray(),token);
    public Task<string[]> ListAsync(CancellationToken token=default) => Locked(async () =>
        (await Scan(token)).Keys.ToArray(),token);

    private async Task<byte[]> Read(Item item,CancellationToken ct)
    {
        var reply=await Send(HttpMethod.Get,Api+"files/"+item.Id+"?alt=media",ct,cap:item.Size);
        if (reply.Body.Length!=item.Size || Hash(reply.Body)!=item.Digest) throw new DriveException11("corrupt");
        return reply.Body;
    }

    public Task<byte[]?> ReadAsync(string name,CancellationToken token=default) => Locked(async () =>
    {
        ValidateName(name);
        var records=inventory??await Scan(token);
        return records.TryGetValue(name,out var file) ? await Read(file,token) : null;
    },token);
}
