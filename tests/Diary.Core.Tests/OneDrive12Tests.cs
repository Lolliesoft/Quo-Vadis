using Diary.Core;
using System.Net;
using System.Text.Json;

internal static class OneDrive12Tests
{
    private const string Vault="0123456789ABCDEF0123456789ABCDEF";
    private const string FileName="PMW11-"+Vault+"-0123456789abcdef0123456789abcdef-000000000001.pmw";
    private static void Check(bool value,string detail)
    {
        if(!value)throw new Exception("OneDrive test "+detail);
    }
    private sealed class Graph : HttpMessageHandler
    {
        public bool Shared,ForeignPage,WrongRedirect,Uploaded,Trashed;
        public int Refreshes;
        public byte[] Content=[1,2,3];
        public Task<string?> Token(bool renew,CancellationToken ct)
        {
            if(renew)Refreshes++;
            return Task.FromResult<string?>(Refreshes==0?"expired":"synthetic");
        }
        private static HttpResponseMessage Reply(object value)=>new(HttpStatusCode.OK)
            { Content=new StringContent(JsonSerializer.Serialize(value)) };
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct)
        {
            var url=request.RequestUri!;
            if(url.Host=="example.1drv.com")
            {
                Check(request.Headers.Authorization==null,"token left Graph");
                return new(HttpStatusCode.OK){Content=new ByteArrayContent(Content)};
            }
            Check(url.Host=="graph.microsoft.com","foreign origin");
            if(request.Headers.Authorization?.Parameter=="expired")return new(HttpStatusCode.Unauthorized);
            Check(request.Headers.Authorization?.Parameter=="synthetic","wrong access");
            string path=Uri.UnescapeDataString(url.AbsolutePath);
            var folder=new {id="folder!x",name="PMW11-"+Vault,folder=new {},parentReference=new {driveId="owner!1",id="base"}};
            var file=new {id="item",name=FileName,file=new {},size=Content.Length,eTag="\"v1\"",
                lastModifiedDateTime="2027-01-01T00:00:00Z",parentReference=new {driveId="owner!1",id="folder!x"}};
            if(path.EndsWith("/special/approot"))
                return Reply(new {id="base",folder=new {},parentReference=new {driveId="owner!1"},shared=Shared?new {}:null});
            if(path.EndsWith("/base/children"))
            {
                if(ForeignPage)return Reply(new Dictionary<string,object>{{"value",Array.Empty<object>()},
                    {"@odata.nextLink","https://example.com/redirect"}});
                return Reply(new {value=new[]{folder}});
            }
            if(path.EndsWith("/folder!x/children"))return Reply(new {value=Uploaded ? new[]{file} : []});
            if(request.Method==HttpMethod.Put)
            {
                Check(path.EndsWith("/folder!x:/"+FileName+":/content")&&url.Query.Contains("conflictBehavior=fail"),"unsafe upload");
                Content=await request.Content!.ReadAsByteArrayAsync(ct);
                Uploaded=true;
                return Reply(file);
            }
            if(path.EndsWith("/item/content"))return new(HttpStatusCode.Found)
                { Headers={Location=new Uri(WrongRedirect?"https://example.com/bad":"https://example.1drv.com/file")} };
            if(request.Method==HttpMethod.Delete&&path.EndsWith("/item"))
            {
                Check(request.Headers.IfMatch.Single().Tag=="\"v1\"","missing version guard");
                Trashed=true;
                return new(HttpStatusCode.NoContent);
            }
            throw new Exception("Unexpected synthetic Graph request");
        }
    }
    private static async Task Refuse(string code,Func<Task> action)
    {
        try{await action();}
        catch(DriveException11 e)when(e.Code==code){return;}
        throw new Exception("OneDrive accepted "+code);
    }
    public static async Task Run()
    {
        var graph=new Graph();
        using var client=new HttpClient(graph);
        var drive=new OneDrive12(graph.Token,client);
        await Refuse("account",()=>drive.OpenAsync(Vault,"wrong-owner",false));
        graph.Shared=true;
        await Refuse("permission",()=>drive.OpenAsync(Vault,null,true));
        graph.Shared=false;
        graph.ForeignPage=true;
        await Refuse("permission",()=>drive.OpenAsync(Vault,null,true));
        graph.ForeignPage=false;
        await Refuse("conflict",()=>drive.OpenAsync(Vault,null,false,expectedFolderId:"wrong-folder"));
        Check(await drive.OpenAsync(Vault,null,false)=="folder!x"&&graph.Refreshes==1,"folder and token refresh");
        Check((await drive.InventoryAsync()).Length==0,"initial list");
        await drive.WriteAsync(FileName,[9,8,7]);
        await Refuse("conflict",()=>drive.WriteAsync(FileName,[0]));
        await Refuse("corrupt",()=>drive.WriteAsync("../file",[0]));
        Check((await drive.InventoryAsync()).Single().Name==FileName,"inventory");
        graph.WrongRedirect=true;
        await Refuse("permission",()=>drive.ReadAsync(FileName));
        graph.WrongRedirect=false;
        Check((await drive.ReadAsync(FileName))!.SequenceEqual(new byte[]{9,8,7}),"content");
        Check(!await drive.TrashAsync(FileName,[0])&&!graph.Trashed,"changed revision");
        Check(await drive.TrashAsync(FileName,[9,8,7])&&graph.Trashed,"cleanup");
        Console.WriteLine("Passed isolated OneDrive account, redirect, conflict, inventory and cleanup checks.");
    }
}
