using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

// One run, one bound drive. App-folder permissions only. Objects use the
// existing authenticated revision/media format, including the same pairing code.
public sealed class OneDrive12(Func<bool,CancellationToken,Task<string?>> accessToken,HttpClient? http=null)
    : ICloudDrive11
{
    private const string Api="https://graph.microsoft.com/v1.0/me/drive/";
    private const string Fields="id,name,parentReference,file,folder,shared,remoteItem,deleted,size,eTag,lastModifiedDateTime";
    private const string Fail="?@microsoft.graph.conflictBehavior=fail";
    private static readonly HttpClient Client=new(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false})
        {Timeout=TimeSpan.FromSeconds(90)};
    private sealed record Item(string Id,string Etag,DriveItem11 Info);
    private readonly Dictionary<string,Item> inventory=new(StringComparer.Ordinal);
    private string vault="",folder="";
    public DriveAccount11? Account{get;private set;}

    private static string Text(JsonElement value,string name)=>value.ValueKind==JsonValueKind.Object &&
        value.TryGetProperty(name,out var field)&&field.ValueKind==JsonValueKind.String ? field.GetString()! : "";
    private static bool Has(JsonElement value,string name)=>value.ValueKind==JsonValueKind.Object &&
        value.TryGetProperty(name,out var field)&&field.ValueKind==JsonValueKind.Object;
    private static string Id(string id)=>id.Length is >0 and <=256 &&
        id.All(c=>char.IsAsciiLetterOrDigit(c)||c is '-' or '_' or '!' or '.' or '~') && id is not ("." or "..")
        ? id : throw new DriveException11("corrupt");
    private static string Items(string id)=>Api+"items/"+Uri.EscapeDataString(Id(id));
    private static string Owner(JsonElement value)
    {
        if(Has(value,"remoteItem")||Has(value,"deleted")||Has(value,"shared")||!Has(value,"parentReference"))
            throw new DriveException11("permission");
        return Id(Text(value.GetProperty("parentReference"),"driveId"));
    }
    private string Check(JsonElement value,string parent,bool directory)
    {
        if(Owner(value)!=Account?.Id||Text(value.GetProperty("parentReference"),"id")!=parent ||
            !Has(value,directory?"folder":"file"))throw new DriveException11("permission");
        return Id(Text(value,"id"));
    }
    private Item Parse(JsonElement value)
    {
        var name=Text(value,"name");
        Drive11.ValidateName(name,vault);
        var id=Check(value,folder,false);
        if(!value.TryGetProperty("size",out var n)||n.ValueKind!=JsonValueKind.Number||
            !n.TryGetInt64(out var size)||size is <=0 or >ProtectedBackup.MaxBytes)
            throw new DriveException11("limit");
        if(!DateTimeOffset.TryParse(Text(value,"lastModifiedDateTime"),out var stamp))
            throw new DriveException11("corrupt");
        var file=value.GetProperty("file");
        string digest=Has(file,"hashes")?Text(file.GetProperty("hashes"),"sha256Hash"):"";
        // Graph often omits SHA-256. In that case skip the digest cache and
        // use authenticated downloads. Neither ETags nor quickXorHash prove content.
        if(digest.Length!=64||!digest.All(char.IsAsciiHexDigit))digest="";
        return new(id,Text(value,"eTag"),new(name,size,stamp.ToUnixTimeMilliseconds(),digest.ToUpperInvariant()));
    }
    private static JsonElement Json(byte[] bytes)
    {
        try
        {
            using var doc=JsonDocument.Parse(bytes);
            if(doc.RootElement.ValueKind!=JsonValueKind.Object)throw new DriveException11("corrupt");
            return doc.RootElement.Clone();
        }
        catch(JsonException){throw new DriveException11("corrupt");}
    }
    private static bool Allowed(Uri uri,bool download)
    {
        if(!uri.IsAbsoluteUri||uri.Scheme!="https"||!uri.IsDefaultPort||uri.UserInfo!=""||uri.Fragment!="")return false;
        if(!download)return uri.Host=="graph.microsoft.com"&&uri.AbsolutePath.StartsWith("/v1.0/",StringComparison.Ordinal);
        return uri.Host.EndsWith(".sharepoint.com",StringComparison.Ordinal)||
            uri.Host.EndsWith(".sharepoint-df.com",StringComparison.Ordinal)||
            uri.Host.EndsWith(".1drv.com",StringComparison.Ordinal)||
            uri.Host.EndsWith(".live.com",StringComparison.Ordinal)||
            uri.Host.EndsWith(".onedrive.com",StringComparison.Ordinal);
    }
    private async Task<byte[]> Request(HttpMethod method,string address,CancellationToken ct,
        Func<HttpContent>? body=null,string? match=null,int limit=4*1024*1024,bool content=false)
    {
        using var timeout=CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(95));
        var cancel=timeout.Token;
        try
        {
            if(!Uri.TryCreate(address,UriKind.Absolute,out var uri))throw new DriveException11("permission");
            bool refresh=false,download=false;
            while(true)
            {
                if(!Allowed(uri,download))throw new DriveException11("permission");
                using var req=new HttpRequestMessage(method,uri);
                if(!download)
                {
                    var token=await accessToken(refresh,cancel);
                    if(string.IsNullOrEmpty(token))throw new DriveException11("auth");
                    req.Headers.Authorization=new AuthenticationHeaderValue("Bearer",token);
                }
                if(match!=null)req.Headers.IfMatch.Add(EntityTagHeaderValue.Parse(match));
                if(body!=null)req.Content=body();
                using var result=await (http??Client).SendAsync(req,HttpCompletionOption.ResponseHeadersRead,cancel);
                int status=(int)result.StatusCode;
                if(status==401&&!download&&!refresh){refresh=true;continue;}
                if(content&&!download&&status==302&&result.Headers.Location is { } redirect)
                {
                    // Download URLs are pre-authorized. Never forward the Microsoft grant.
                    download=true;
                    uri=redirect;
                    continue;
                }
                if(status is 200 or 201 or 204)
                    return await Drive11.Limited(result.Content,limit,cancel);
                var retry=result.Headers.RetryAfter;
                int delay=(int)Math.Clamp(Math.Ceiling((retry?.Delta??
                    (retry?.Date-DateTimeOffset.UtcNow)??TimeSpan.Zero).TotalSeconds),0,86400);
                throw new DriveException11(status switch
                {
                    401=>"auth",403=>"permission",404 or 410=>"missing",409 or 412=>"conflict",
                    413=>"limit",429=>"rate",507=>"quota",408 or >=500=>"offline",_=>"corrupt"
                },delay);
            }
        }
        catch(HttpRequestException){throw new DriveException11("offline");}
        catch(OperationCanceledException)when(!ct.IsCancellationRequested){throw new DriveException11("offline");}
    }
    private async Task Each(string parent,Action<JsonElement> add,CancellationToken ct)
    {
        string url=Items(parent)+"/children?$select="+Fields+"&$top=200";
        var pages=new HashSet<string>();
        do
        {
            if(url.Length>16384||!pages.Add(url)||pages.Count>1000)throw new DriveException11("limit");
            var body=Json(await Request(HttpMethod.Get,url,ct));
            if(!body.TryGetProperty("value",out var rows)||rows.ValueKind!=JsonValueKind.Array)
                throw new DriveException11("corrupt");
            foreach(var row in rows.EnumerateArray())add(row);
            url=Text(body,"@odata.nextLink");
        }while(url!="");
    }
    public async Task<string> OpenAsync(string vault,string? accountId,bool create,
        CancellationToken token=default,string? expectedFolderId=null)
    {
        if(vault.Length!=32||!vault.All(char.IsAsciiHexDigitUpper))throw new DriveException11("corrupt");
        this.vault=vault;
        inventory.Clear();
        folder="";
        var root=Json(await Request(HttpMethod.Get,Api+"special/approot?$select="+Fields,token));
        var parent=Id(Text(root,"id"));
        var owner=Owner(root);
        if(!Has(root,"folder")||!string.IsNullOrEmpty(accountId)&&accountId!=owner||
            Account!=null&&Account.Id!=owner)throw new DriveException11("account");
        Account=new(owner,0,null);
        string wanted="PMW11-"+vault;
        await Each(parent,row=>
        {
            if(!Text(row,"name").Equals(wanted,StringComparison.OrdinalIgnoreCase))return;
            if(folder!=""||Text(row,"name")!=wanted)throw new DriveException11("conflict");
            folder=Check(row,parent,true);
        },token);
        if(folder==""&&create&&string.IsNullOrEmpty(expectedFolderId))
        {
            var body=new JsonObject{["name"]=wanted,["folder"]=new JsonObject(),
                ["@microsoft.graph.conflictBehavior"]="fail"};
            var result=Json(await Request(HttpMethod.Post,Items(parent)+"/children"+Fail,token,
                ()=>new StringContent(body.ToJsonString(),Encoding.UTF8,"application/json")));
            if(Text(result,"name")!=wanted)throw new DriveException11("conflict");
            folder=Check(result,parent,true);
        }
        if(folder=="")throw new DriveException11("missing");
        if(!string.IsNullOrEmpty(expectedFolderId)&&folder!=expectedFolderId)throw new DriveException11("conflict");
        return folder;
    }
    public async Task<DriveItem11[]> InventoryAsync(CancellationToken token=default)
    {
        inventory.Clear();
        await Each(folder,row=>
        {
            if(!Text(row,"name").StartsWith("PMW11-"+vault+"-",StringComparison.Ordinal))return;
            var item=Parse(row);
            if(inventory.Count>=100000)throw new DriveException11("limit");
            if(!inventory.TryAdd(item.Info.Name,item))throw new DriveException11("conflict");
        },token);
        return inventory.Values.Select(x=>x.Info).ToArray();
    }
    public async Task<byte[]?> ReadAsync(string name,CancellationToken token=default)
    {
        Drive11.ValidateName(name,vault);
        if(!inventory.TryGetValue(name,out var item))return null;
        var bytes=await Request(HttpMethod.Get,Items(item.Id)+"/content",token,limit:(int)item.Info.Size,content:true);
        if(bytes.Length!=item.Info.Size||item.Info.Digest!=""&&
            Convert.ToHexString(SHA256.HashData(bytes))!=item.Info.Digest)throw new DriveException11("corrupt");
        return bytes;
    }
    public async Task WriteAsync(string name,byte[] data,CancellationToken token=default)
    {
        Drive11.ValidateName(name,vault);
        if(inventory.ContainsKey(name))throw new DriveException11("conflict");
        if(data.Length is <=0 or >ProtectedBackup.MaxBytes)throw new DriveException11("limit");
        var url=Items(folder)+":/"+Uri.EscapeDataString(name)+":/content"+Fail;
        var item=Parse(Json(await Request(HttpMethod.Put,url,token,
            ()=>new ByteArrayContent(data){Headers={ContentType=new("application/octet-stream")}})));
        if(item.Info.Name!=name||item.Info.Size!=data.Length)throw new DriveException11("conflict");
        inventory.Add(name,item);
    }
    public async Task<bool> TrashAsync(string name,byte[] expected,CancellationToken token=default)
    {
        if(!name.EndsWith(".pmw",StringComparison.Ordinal)||!inventory.TryGetValue(name,out var item)||
            !EntityTagHeaderValue.TryParse(item.Etag,out var tag)||tag.Tag=="*")return false;
        var current=await ReadAsync(name,token);
        if(!expected.AsSpan().SequenceEqual(current))return false;
        await Request(HttpMethod.Delete,Items(item.Id),token,match:item.Etag);
        return inventory.Remove(name);
    }
}
