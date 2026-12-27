using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Diary.Core;

internal static class Drive11Tests
{
    const string Vault="0123456789ABCDEF0123456789ABCDEF";
    const string Writer="fedcba9876543210fedcba9876543210";
    const string Name0="PMW10-"+Vault+"-"+Writer+"-000000000001.pmw";
    const string Name1="PMW11-"+Vault+"-"+Writer+"-000000000002.pmw";
    const string Older="PMW11-"+Vault+"-"+Writer+"-000000000001.pmw";
    const string Media="PMW11-"+Vault+"-"+Vault+Vault+".media";
    const string Receipt="PMW11-"+Vault+"-"+Writer+"-"+Vault+Vault+".receipt";
    static void Check(bool yes,string reason)
    {
        if(!yes) throw new Exception("Drive 11 — "+reason);
    }

    // This handler never opens a socket. It deliberately models pagination,
    // server-issued file IDs, and interrupted or ambiguous upload responses.
    sealed class Fixture : HttpMessageHandler
    {
        internal readonly Dictionary<string,JsonObject> Objects=[];
        internal readonly Dictionary<string,byte[]> Data=[];
        internal readonly HashSet<string> Allocated=[];
        internal int TokenCalls,Refreshes,Initiations,Checks,Trashed,Pages,Chunks,Requests;
        internal string Account="fictional1";
        internal bool WrongAfterRefresh,NoAccess,Incomplete,BadLocation,Interrupt,Expired,SkipResponse,Loop;
        internal int NextStatus;
        internal string Reason="";
        internal HttpResponseMessage? Override;
        private int serial;
        private JsonObject? pending;
        private MemoryStream upload=new();

        internal Task<string?> Token(bool refresh,CancellationToken token)
        {
            TokenCalls++;
            if(refresh)
            {
                Refreshes++;
                if(WrongAfterRefresh) Account="fictional2";
            }
            return Task.FromResult<string?>(NoAccess?null:"fixture-"+Refreshes);
        }

        static HttpResponseMessage Json(JsonNode obj,int status=200)=>new((HttpStatusCode)status)
        {
            Content=new StringContent(obj.ToJsonString(),Encoding.UTF8,"application/json")
        };
        static HttpResponseMessage Failure(int status,string reason)=>Json(new JsonObject
        {
            ["error"]=new JsonObject {
                ["errors"]=new JsonArray(new JsonObject { ["reason"]=reason,["message"]="Private server text" })
            }
        },status);
        internal JsonObject Find(string name)=>Objects.Values.Single(o=>o["name"]?.ToString()==name);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken token)
        {
            Requests++;
            var url=request.RequestUri!;
            Check(url.Scheme=="https" && url.Host=="www.googleapis.com" && !url.Query.Contains("fixture-"),"untrusted URL");
            Check(request.Headers.Authorization?.Scheme=="Bearer" && request.Headers.Authorization.Parameter=="fixture-"+Refreshes,
                "authorization");
            token.ThrowIfCancellationRequested();
            if(Override!=null)
            {
                var result=Override;
                Override=null;
                return result;
            }
            if(NextStatus>0)
            {
                var code=NextStatus;
                NextStatus=0;
                var fail=Failure(code,Reason);
                if(code==429 || Reason=="rateLimitExceeded")
                    fail.Headers.RetryAfter=new RetryConditionHeaderValue(TimeSpan.FromSeconds(75));
                return fail;
            }
            string route=url.AbsolutePath,query=Uri.UnescapeDataString(url.Query);
            string id=route.Split('/').Last();
            if(route=="/drive/v3/about")
            {
                return Json(new JsonObject
                {
                    ["user"]=new JsonObject {["permissionId"]=Account},
                    ["storageQuota"]=new JsonObject {["usage"]="7654321",["limit"]="9876543210"}
                });
            }
            if(route=="/drive/v3/files/generateIds")
            {
                var allocated="preallocated-"+(++serial);
                Allocated.Add(allocated);
                return Json(new JsonObject {["ids"]=new JsonArray(allocated)});
            }
            if(route=="/drive/v3/files" && request.Method==HttpMethod.Get)
            {
                Check(query.Contains("appProperties has")&&query.Contains(Vault),"vault filter");
                bool folders=query.Contains("mimeType=");
                if(!folders) Check(query.Contains(" in parents and trashed=false"),"folder filter");
                var files=Objects.Values.Where(m=>folders?m["mimeType"]!.ToString()=="application/vnd.google-apps.folder":
                    m["mimeType"]!.ToString()=="application/octet-stream" && !(bool)m["trashed"]! &&
                    (!query.Contains("and name='") || query.Contains("and name='"+m["name"]+"'"))).ToArray();
                var results=new JsonArray();
                bool page2=query.Contains("pageToken=page+two&more");
                int start=page2?1:0;
                int end=page2?files.Length:Math.Min(files.Length,1);
                for(int i=start;i<end;i++)results.Add(files[i].DeepClone());
                var result=new JsonObject {["files"]=results,["incompleteSearch"]=Incomplete};
                if(Loop || end<files.Length)result["nextPageToken"]="page+two&more";
                if(page2)Pages++;
                return Json(result);
            }
            if(request.Method==HttpMethod.Post)
            {
                var m=JsonNode.Parse(await request.Content!.ReadAsStringAsync(token))!.AsObject();
                id=m["id"]!.ToString();
                Check(Allocated.Contains(id),"non-idempotent create");
                if(Objects.ContainsKey(id)) return Failure(409,"duplicate");
                Check(m["appProperties"]?["pmw11Vault"]!.ToString()==Vault,"missing marker");
                m["ownedByMe"]=true;
                m["shared"]=false;
                m["trashed"]=false;
                m["version"]="1";
                m["modifiedTime"]="2027-01-01T00:00:00Z";
                if(route=="/drive/v3/files")
                {
                    Check(m["mimeType"]!.ToString()=="application/vnd.google-apps.folder","folder type");
                    Objects.Add(id,m);
                    return Json(m);
                }
                Check(route=="/upload/drive/v3/files" && query.Contains("uploadType=resumable"),"session URL");
                Check(request.Headers.GetValues("X-Upload-Content-Type").Single()=="application/octet-stream" &&
                    long.Parse(request.Headers.GetValues("X-Upload-Content-Length").Single())>0,"missing upload headers");
                pending=m;
                upload=new();
                Initiations++;
                var ready=new HttpResponseMessage(HttpStatusCode.OK);
                ready.Headers.Location=new Uri(BadLocation ? "https://example.org/upload/drive/v3/files?secret=discard" :
                    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id="+id);
                return ready;
            }
            if(request.Method==HttpMethod.Put)
            {
                Check(route=="/upload/drive/v3/files","PUT address");
                var range=request.Content!.Headers.ContentRange!;
                var bytes=await request.Content.ReadAsByteArrayAsync(token);
                id=pending!["id"]!.ToString();
                if(Expired) {Expired=false;return Failure(404,"expired");}
                if(bytes.Length==0)
                {
                    Checks++;
                    Check(!range.HasRange,"status probe carried bytes");
                    if(Objects.TryGetValue(id,out var complete)) return Json(complete);
                }
                else
                {
                    Chunks++;
                    Check(range.From==upload.Length && range.To==upload.Length+bytes.Length-1,"resumable offset");
                    if(range.To+1<range.Length)Check(bytes.Length%(256*1024)==0,"unaligned chunk");
                    if(Interrupt)
                    {
                        Interrupt=false;
                        upload.Write(bytes,0,256*1024);
                        throw new HttpRequestException("Private transport detail");
                    }
                    upload.Write(bytes);
                    if(upload.Length==range.Length)
                    {
                        pending["size"]=upload.Length.ToString();
                        pending["sha256Checksum"]=Convert.ToHexString(SHA256.HashData(upload.ToArray())).ToLowerInvariant();
                        Data[id]=upload.ToArray();
                        Objects[id]=pending;
                        if(SkipResponse)
                        {
                            SkipResponse=false;
                            return Failure(503,"backendError");
                        }
                        return Json(pending,201);
                    }
                }
                var more=new HttpResponseMessage((HttpStatusCode)308);
                if(upload.Length>0)more.Headers.TryAddWithoutValidation("Range","bytes=0-"+(upload.Length-1));
                return more;
            }
            if(!Objects.TryGetValue(id,out var meta))return Failure(404,"notFound");
            if(request.Method==HttpMethod.Patch)
            {
                Check(request.Headers.IfMatch.Single().Tag=="\"revision\"","missing update condition");
                var changes=JsonNode.Parse(await request.Content!.ReadAsStringAsync(token))!.AsObject();
                Check(changes.Count==1 && (bool)changes["trashed"]!,"mutation outside trash");
                meta["trashed"]=true;
                Trashed++;
                return Json(meta);
            }
            Check(request.Method==HttpMethod.Get,"unexpected permanent delete");
            if(query.Contains("alt=media"))return new HttpResponseMessage(HttpStatusCode.OK)
                {Content=new ByteArrayContent(Data[id])};
            var doc=Json(meta);
            doc.Headers.ETag=new EntityTagHeaderValue("\"revision\"");
            return doc;
        }
    }

    static async Task Throws(string code,Func<Task> command)
    {
        try { await command(); }
        catch(DriveException11 e)
        {
            Check(e.Code==code,"expected "+code+", got "+e.Code);
            Check(!e.ToString().Contains("Private server")&&!e.ToString().Contains("fixture-"),"sensitive failure");
            if(code=="rate")Check(e.Retry&&e.RetryAfterSeconds==75,"missing server retry delay");
            return;
        }
        throw new Exception("Expected Drive exception "+code);
    }

    public static void Run()=>RunAsync().GetAwaiter().GetResult();
    static async Task RunAsync()
    {
        using var fake=new Fixture();
        using var http=new HttpClient(fake);
        var first=new Drive11(fake.Token,http);
        var account=await first.AccountAsync();
        Check(account.Id=="fictional1"&&account.Usage==7654321&&account.Limit==9876543210,"Drive quota");
        await Throws("account",()=>first.OpenAsync(Vault,"other",true));
        await Throws("missing",()=>first.OpenAsync(Vault,account.Id,false));
        await Throws("missing",()=>first.OpenAsync(Vault,account.Id,true,expectedFolderId:"previous"));
        Check(fake.Objects.Count==0,"unexpected auto-create");
        string folder=await first.OpenAsync(Vault,account.Id,true);
        Check(fake.Objects.Count==1 && (await first.ListAsync()).Length==0,"initial folder");
        var second=new Drive11(fake.Token,http);
        Check(await second.OpenAsync(Vault,account.Id,false,expectedFolderId:folder)==folder,"pair folder");
        await Throws("corrupt",()=>first.WriteAsync("../other",new byte[1]));
        await Throws("corrupt",()=>first.ReadAsync(Name0.Replace(Vault,Vault.ToLowerInvariant())));
        var one=RandomNumberGenerator.GetBytes(902);
        var two=RandomNumberGenerator.GetBytes(3348);
        fake.BadLocation=true;
        await Throws("permission",()=>first.WriteAsync(Name0,one));
        fake.BadLocation=false;
        fake.SkipResponse=true;
        await first.WriteAsync(Name0,one);
        Check(fake.Checks==1&&fake.Objects.Count==2,"lost successful response created duplicate");
        int started=fake.Initiations;
        await Task.WhenAll(first.WriteAsync(Name0,one),first.WriteAsync(Name0,one));
        Check(fake.Initiations==started,"existing file retransmitted");
        await Throws("conflict",()=>first.WriteAsync(Name0,two));
        Check((await second.ReadAsync(Name0))!.SequenceEqual(one),"peer download");
        Check(!await first.TrashAsync(Name0,one),"legacy revision protected");
        fake.Expired=true;
        await first.WriteAsync(Name1,two);
        Check(fake.Initiations==started+2,"expired upload");
        var media=RandomNumberGenerator.GetBytes(5*1024*1024+3);
        fake.Interrupt=true;
        await first.WriteAsync(Media,media);
        Check(fake.Checks==2&&fake.Chunks==6,"range probes");
        await first.WriteAsync(Receipt,one);
        var inventory=await second.InventoryAsync();
        Check(fake.Pages>0 && inventory.Length==4 && inventory.Single(x=>x.Name==Media).Digest==
            Convert.ToHexString(SHA256.HashData(media)),"page or inventory digest");
        Check((await second.ReadAsync(Media))!.SequenceEqual(media),"resumed media changed");
        Check(!await second.TrashAsync(Media,media) && !await second.TrashAsync(Receipt,one),"attachments and receipts protected");
        Check(!await second.TrashAsync(Name1,two),"latest revision protected");
        foreach(string name in new[]{Media,Receipt})
        {
            var other=fake.Find(name).DeepClone().AsObject();
            other["id"]="concurrent";
            other["appProperties"]!["pmw11Sha256"]=Convert.ToHexString(SHA256.HashData(two));
            other["sha256Checksum"]=other["appProperties"]!["pmw11Sha256"]!.ToString();
            other["size"]=two.Length.ToString();
            fake.Objects.Add("concurrent",other);
            fake.Data.Add("concurrent",two);
            Check((await second.ListAsync()).Length==4,"content-addressed duplicate");
            Check((await second.ReadAsync(name))!.SequenceEqual(two),"deterministic content ID");
            fake.Objects.Remove("concurrent");
            fake.Data.Remove("concurrent");
        }
        fake.NextStatus=401;
        await second.ListAsync();
        Check(fake.Refreshes==1,"missing silent refresh");
        foreach(var error in new[]{(403,"storageQuotaExceeded","quota"),(403,"forbidden","permission"),
            (403,"rateLimitExceeded","rate"),(429,"","rate"),(404,"notFound","missing")})
        {
            fake.NextStatus=error.Item1;fake.Reason=error.Item2;
            await Throws(error.Item3,()=>second.ListAsync());
        }
        fake.Incomplete=true;
        await Throws("offline",()=>second.ListAsync());
        fake.Incomplete=false;
        fake.Loop=true;
        await Throws("limit",()=>second.ListAsync());
        fake.Loop=false;
        await second.WriteAsync(Older,one);
        await Throws("conflict",()=>second.TrashAsync(Older,two));
        Check(await second.TrashAsync(Older,one) && fake.Trashed==1 && !await second.TrashAsync(Older,one),"trash behavior");
        Check((await second.ReadAsync(Older))==null,"resurrected removed file");
        var m=fake.Find(Name1);
        m["size"]=(ProtectedBackup.MaxBytes+1).ToString();
        await Throws("limit",()=>second.InventoryAsync());
        m["size"]=two.Length.ToString();
        m["shared"]=true;
        await Throws("permission",()=>second.ListAsync());
        m["shared"]=false;
        string id=m["id"]!.ToString();
        fake.Data[id][0]^=1;
        await Throws("corrupt",()=>second.ReadAsync(Name1));
        fake.Data[id][0]^=1;
        var duplicate=m.DeepClone().AsObject();
        duplicate["id"]="different";
        duplicate["sha256Checksum"]=new string('F',64);
        duplicate["appProperties"]!["pmw11Sha256"]=new string('F',64);
        fake.Objects.Add("different",duplicate);
        await Throws("conflict",()=>second.ListAsync());
        fake.Objects.Remove("different");
        fake.Objects[folder]["trashed"]=true;
        await Throws("missing",()=>second.OpenAsync(Vault,account.Id,true));
        fake.Objects[folder]["trashed"]=false;
        var duplicateFolder=fake.Objects[folder].DeepClone().AsObject();
        duplicateFolder["id"]="other-folder";
        fake.Objects.Add("other-folder",duplicateFolder);
        await Throws("conflict",()=>second.OpenAsync(Vault,account.Id,true));
        fake.Objects.Remove("other-folder");
        fake.NoAccess=true;
        await Throws("auth",()=>new Drive11(fake.Token,http).AccountAsync());
        fake.NoAccess=false;
        var last=new Drive11(fake.Token,http);
        await last.OpenAsync(Vault,account.Id,false);
        fake.WrongAfterRefresh=true;
        fake.NextStatus=401;
        await Throws("account",()=>last.ListAsync());
        using var stop=new CancellationTokenSource();
        stop.Cancel();
        try {await last.ListAsync(stop.Token);throw new Exception("Cancellation ignored");}
        catch(OperationCanceledException) {}
        fake.Override=new HttpResponseMessage(HttpStatusCode.OK)
            {Content=new ByteArrayContent(new byte[2*1024*1024+1])};
        await Throws("limit",()=>new Drive11(fake.Token,http).AccountAsync());
        Console.WriteLine("Passed isolated Google Drive account binding, pagination, immutable revisions, resumable uploads, quota, retry, cleanup and corruption checks.");
    }
}
