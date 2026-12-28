using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

// Only a short-lived user code crosses this native UI boundary. The device code
// and tokens stay in the native process. Workers never invoke interactive UI.
public interface IMicrosoftHost12
{
    Task ShowMicrosoftCodeAsync(string code, CancellationToken token);
}

internal sealed class MicrosoftConsent12Exception(string message) : Exception(message);

internal sealed class MicrosoftGrant12(ISyncHost10 host, HttpClient? testClient=null)
{
    private const string Key="PlanMyWeek.OneDrive.12";
    private const string Endpoint="https://login.microsoftonline.com/common/oauth2/v2.0/";
    private const string Scope="offline_access https://graph.microsoft.com/Files.ReadWrite.AppFolder";
    private static readonly HttpClient Client=new(new HttpClientHandler {AllowAutoRedirect=false,UseCookies=false})
        { Timeout=TimeSpan.FromSeconds(35),MaxResponseContentBufferSize=65536 };
    private string client="",refresh="",access="";
    private long expires;
    private bool pending;
    private static string Text(JsonElement e,string key)=>e.TryGetProperty(key,out var v)&&v.ValueKind==JsonValueKind.String
        ? v.GetString()! : "";
    private static int Number(JsonElement e,string key,int fallback)=>e.TryGetProperty(key,out var v)&&
        int.TryParse(v.ToString(),out var n) ? n : fallback;
    private async Task<JsonElement> Post(string path,Dictionary<string,string> fields,CancellationToken ct)
    {
        fields.Add("client_id",client);
        try
        {
            using var form=new FormUrlEncodedContent(fields);
            using var result=await (testClient??Client).PostAsync(Endpoint+path,form,ct);
            if((int)result.StatusCode>=500)throw new DriveException11("offline");
            if((int)result.StatusCode==429)throw new DriveException11("rate");
            using var doc=JsonDocument.Parse(await result.Content.ReadAsByteArrayAsync(ct));
            var body=doc.RootElement;
            if(body.ValueKind!=JsonValueKind.Object || !result.IsSuccessStatusCode && Text(body,"error")=="")
                throw new DriveException11("auth");
            return body.Clone();
        }
        catch(OperationCanceledException) when(!ct.IsCancellationRequested){throw new DriveException11("offline");}
        catch(HttpRequestException){throw new DriveException11("offline");}
        catch(JsonException){throw new DriveException11("auth");}
    }
    private static MicrosoftConsent12Exception RegistrationError()=>new(
        "Check your Microsoft application ID, public client flows and delegated Files.ReadWrite.AppFolder permission.");

    public async Task<string> ConnectAsync(string? id,bool interactive,CancellationToken ct)
    {
        if(host is not IMicrosoftHost12 native)throw new DriveException11("auth");
        if(!interactive)
        {
            string? saved=await host.ReadSecretAsync(Key);
            if(saved==null)throw new DriveException11("auth");
            using var data=JsonDocument.Parse(saved);
            string current=Text(data.RootElement,"client");
            var secret=Text(data.RootElement,"refresh");
            if(!Guid.TryParseExact(current,"D",out _) || !string.IsNullOrEmpty(id)&&id!=current || secret=="")
                throw new DriveException11("auth");
            if(client!=current||refresh!=secret)access="";
            client=current;
            refresh=secret;
            return client;
        }
        if(!Guid.TryParseExact(id,"D",out var app)||app==Guid.Empty)throw RegistrationError();
        CancelPending();
        pending=true;
        client=app.ToString("D");
        access=refresh="";
        var response=await Post("devicecode",new(){{"scope",Scope}},ct);
        string user=Text(response,"user_code"),device=Text(response,"device_code");
        if(user.Length is < 5 or > 20||!user.All(c=>char.IsAsciiLetterOrDigit(c)||c=='-')||device=="")
            throw RegistrationError();
        int interval=Math.Clamp(Number(response,"interval",5),5,60);
        using var timeout=CancellationTokenSource.CreateLinkedTokenSource(ct);
        // The native bridge has a five-minute reply window. Leave enough
        // time for folder checks and the initial verification after consent.
        timeout.CancelAfter(TimeSpan.FromSeconds(Math.Clamp(Number(response,"expires_in",150),1,150)));
        await native.ShowMicrosoftCodeAsync(user,timeout.Token);
        while(true)
        {
            await Task.Delay(TimeSpan.FromSeconds(interval),timeout.Token);
            var grant=await Post("token",new(){
                {"grant_type","urn:ietf:params:oauth:grant-type:device_code"},{"device_code",device}
            },timeout.Token);
            switch(Text(grant,"error"))
            {
                case "authorization_pending":continue;
                case "slow_down":interval+=5;continue;
                case "":Accept(grant);return client;
                case "invalid_client" or "unauthorized_client":throw RegistrationError();
                default:throw new MicrosoftConsent12Exception("Microsoft sign-in was declined or expired. Reconnect when ready.");
            }
        }
    }
    private void Accept(JsonElement grant)
    {
        string value=Text(grant,"access_token"),renewal=Text(grant,"refresh_token");
        var scopes=Text(grant,"scope").Split(' ',StringSplitOptions.RemoveEmptyEntries)
            .Select(x=>x.Split('/').Last()).ToArray();
        if(value==""||renewal==""&&refresh==""||
            scopes.Length>0&&!scopes.Contains("Files.ReadWrite.AppFolder",StringComparer.OrdinalIgnoreCase))
            throw new DriveException11("auth");
        access=value;
        if(renewal!="")refresh=renewal;
        expires=Environment.TickCount64+1000L*Math.Clamp(Number(grant,"expires_in",300)-90,0,86400);
    }
    private Task Save()=>host.WriteSecretAsync(Key,new JsonObject {["client"]=client,["refresh"]=refresh}.ToJsonString());
    public async Task<string?> TokenAsync(bool renew,CancellationToken ct)
    {
        if(!renew&&access!=""&&expires>Environment.TickCount64)return access;
        if(refresh=="")throw new DriveException11("auth");
        var grant=await Post("token",new(){
            {"grant_type","refresh_token"},{"refresh_token",refresh},{"scope",Scope}
        },ct);
        if(Text(grant,"error")!="")throw new DriveException11("auth");
        Accept(grant);
        if(!pending)await Save();
        return access;
    }
    // Do not replace the previous grant if the chosen account failed the
    // encrypted diary, folder or identity checks.
    public async Task CommitAsync()
    {
        if(!pending)return;
        await Save();
        pending=false;
    }
    public void CancelPending()
    {
        if(!pending)return;
        pending=false;
        client=refresh=access="";
    }
    public Task DisconnectAsync()
    {
        client=refresh=access="";
        pending=false;
        return host.WriteSecretAsync(Key,null);
    }
}
