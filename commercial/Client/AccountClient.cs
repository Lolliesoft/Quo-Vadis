using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization.Metadata;

namespace PlanMyWeek.Access;

public sealed class AccountHttp : IAccountApi,IDisposable
{
    private readonly HttpClient http;
    public AccountHttp(Uri endpoint)
    {
        if(!endpoint.IsAbsoluteUri||endpoint.Scheme!="https"||endpoint.UserInfo!=""||endpoint.Query!=""||
           endpoint.Fragment!=""||!endpoint.AbsolutePath.EndsWith('/'))throw new ArgumentException(nameof(endpoint));
        http=new(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false}){
            BaseAddress=endpoint,Timeout=TimeSpan.FromSeconds(35),MaxResponseContentBufferSize=65536};
    }
    private async Task<T> Call<T>(string path,HttpContent? content,JsonTypeInfo<T> info,CancellationToken ct)
    {
        using var response=await http.PostAsync(path,content,ct);
        if((int)response.StatusCode>=500 || (int)response.StatusCode is 408 or 429)
            throw new ServiceUnavailableException();
        if(!response.IsSuccessStatusCode)throw new AccessDeniedException();
        return await response.Content.ReadFromJsonAsync(info,ct)??throw new AccessDeniedException();
    }
    public Task<Challenge> BeginAsync(CancellationToken ct)=>Call("challenge",null,Wire.Default.Challenge,ct);
    public Task<Response> SendAsync(SignedCall request,CancellationToken ct)=>
        Call("command",JsonContent.Create(request,Wire.Default.SignedCall),Wire.Default.Response,ct);
    public void Dispose()=>http.Dispose();
}

// Personal builds do not reference this library. Both commercial clients use
// the same signed account policy. The caller owns the per-installation key.
public sealed class AccountClient
{
    private readonly IAccountApi api;
    private readonly IProtectedCache cache;
    private readonly ECDsa deviceKey;
    private readonly byte[] issuerKey,publicKey;
    private readonly Platform platform;
    private readonly TimeProvider clock;
    private readonly SemaphoreSlim gate=new(1);
    public string DeviceId {get;}
    public AccountClient(IAccountApi api,IProtectedCache cache,ECDsa installation,byte[] pinnedIssuer,
        Platform platform,TimeProvider? clock=null)
    {
        if(installation.KeySize!=256||!Enum.IsDefined(platform))throw new ArgumentException();
        this.api=api;
        this.cache=cache;
        this.platform=platform;
        this.clock=clock??TimeProvider.System;
        deviceKey=installation;
        issuerKey=pinnedIssuer.ToArray();
        publicKey=installation.ExportSubjectPublicKeyInfo();
        DeviceId=License.DeviceKey(publicKey);
    }
    private License Verify(SignedAccess signed,string? account,string? nonce)
    {
        using var issuer=ECDsa.Create();
        issuer.ImportSubjectPublicKeyInfo(issuerKey,out int count);
        if(count!=issuerKey.Length||issuer.KeySize!=256||signed.Body is not {Length:>0 and <=4096}||
            signed.Signature is not {Length:64}||!issuer.VerifyData(signed.Body,signed.Signature,HashAlgorithmName.SHA256))
            throw new AccessDeniedException();
        var grant=JsonSerializer.Deserialize(signed.Body,Wire.Default.License)??throw new AccessDeniedException();
        if(grant.Audience!=License.Scope||grant.DeviceId!=DeviceId||string.IsNullOrWhiteSpace(grant.AccountId)||
            account!=null&&grant.AccountId!=account||nonce!=null&&grant.Nonce!=nonce||
            grant.Verified>clock.GetUtcNow().AddMinutes(2)||grant.Expires<=grant.Verified||
            grant.Expires-grant.Verified>License.MaxOffline||!Enum.IsDefined(grant.Status)||!Enum.IsDefined(grant.Plan))
            throw new AccessDeniedException();
        return grant;
    }
    public async Task<Level> OfflineAsync()
    {
        await gate.WaitAsync();
        try
        {
            var stored=await cache.ReadAsync();
            if(stored?.Grant==null)return Level.ReadOnly;
            var grant=Verify(stored.Grant,stored.AccountId,null);
            var now=clock.GetUtcNow();
            if(now<stored.LastSeen||now>=grant.Expires)throw new AccessDeniedException();
            await cache.WriteAsync(stored with {LastSeen=now});
            return grant.At(now);
        }
        catch(Exception e)when(e is AccessDeniedException or JsonException or CryptographicException or FormatException)
        {
            await cache.WriteAsync(null);
            return Level.ReadOnly;
        }
        finally{gate.Release();}
    }
    private async Task<(Response Reply,License? License)> Execute(Command cmd,IIdentitySource? login,CancellationToken ct)
    {
        await gate.WaitAsync(ct);
        bool signedOut=false;
        try
        {
            signedOut=(await cache.ReadAsync())?.AccountId=="";
            if(signedOut&&cmd.Action!=ActionKind.SignIn)throw new AccessDeniedException();
            var challenge=await api.BeginAsync(ct);
            if(challenge.Nonce is not {Length:64}||!challenge.Nonce.All(char.IsAsciiHexDigit))
                throw new AccessDeniedException();
            var token=login==null?"":await login.SignInAsync(cmd.Provider,challenge.Nonce,ct);
            var body=JsonSerializer.SerializeToUtf8Bytes(cmd with {Nonce=challenge.Nonce,IdentityToken=token},Wire.Default.Command);
            var signature=deviceKey.SignData(body,HashAlgorithmName.SHA256);
            var result=await api.SendAsync(new(publicKey,body,signature),ct);
            if(result.Removed && cmd.Action is ActionKind.SignOut or ActionKind.Delete)
            {
                await cache.WriteAsync(null);
                return (result,null);
            }
            var expected=cmd.Action==ActionKind.SignIn?null:(await cache.ReadAsync())?.AccountId;
            var grant=Verify(result.Grant??throw new AccessDeniedException(),expected,challenge.Nonce);
            await cache.WriteAsync(new(grant.AccountId,clock.GetUtcNow(),result.Grant));
            return (result,grant);
        }
        catch(Exception e)when(e is AccessDeniedException or CryptographicException or JsonException)
        {
            if(!signedOut)await cache.WriteAsync(null);
            throw new AccessDeniedException();
        }
        finally{gate.Release();}
    }
    public async Task<License> SignInAsync(IIdentitySource login,string provider,string label,CancellationToken ct=default)=>
        (await Execute(new(ActionKind.SignIn,"",platform,provider,Label:label),login,ct)).License!;
    public async Task<License> RefreshAsync(CancellationToken ct=default)=>
        (await Execute(new(ActionKind.Refresh,"",platform),null,ct)).License!;
    public async Task<Level> CurrentAsync(CancellationToken ct=default)
    {
        try{return (await RefreshAsync(ct)).At(clock.GetUtcNow());}
        catch(AccessDeniedException){return Level.ReadOnly;}
        catch(Exception e)when(e is HttpRequestException or ServiceUnavailableException ||
            e is TaskCanceledException&&!ct.IsCancellationRequested){return await OfflineAsync();}
    }
    public async Task<Device[]> DevicesAsync(CancellationToken ct=default)=>
        (await Execute(new(ActionKind.Devices,"",platform),null,ct)).Reply.Devices??[];
    public async Task RenameAsync(string label,CancellationToken ct=default)=>
        await Execute(new(ActionKind.Rename,"",platform,Label:label),null,ct);
    public async Task RetireAsync(string deviceId,bool confirmed,CancellationToken ct=default)=>
        await Execute(new(ActionKind.Retire,"",platform,Target:deviceId,Confirm:confirmed),null,ct);
    public async Task DeleteAsync(IIdentitySource login,string provider,bool confirmed,CancellationToken ct=default)
    {
        if(!confirmed)throw new OperationCanceledException();
        await Execute(new(ActionKind.Delete,"",platform,provider,Confirm:true),login,ct);
    }
    public async Task SignOutAsync(CancellationToken ct=default)
    {
        try{await Execute(new(ActionKind.SignOut,"",platform),null,ct);}
        finally{await cache.WriteAsync(new("",clock.GetUtcNow(),null));}
    }
    public async Task<License> BuyAsync(IPlayBilling billing,Plan choice,CancellationToken ct=default)
    {
        if(platform!=Platform.Android||choice is not (Plan.Standard or Plan.Plus))throw new AccessDeniedException();
        var existing=await RefreshAsync(ct);
        var current=existing.At(clock.GetUtcNow());
        if(current==Level.Plus||current==Level.Standard&&choice!=Plan.Plus)throw new InvalidOperationException();
        string? purchase=await billing.PurchaseAsync(new(choice,existing.BillingAlias,current==Level.Standard),ct);
        if(string.IsNullOrWhiteSpace(purchase))throw new OperationCanceledException();
        return await Submit(purchase,ct);
    }
    public async Task<License> RestoreAsync(IPlayBilling? billing=null,CancellationToken ct=default)
    {
        if(platform==Platform.Android&&billing!=null)
            foreach(var token in (await billing.RestoreAsync(ct)).Distinct().Take(8))
                await Submit(token,ct);
        return await RefreshAsync(ct);
    }
    private async Task<License> Submit(string token,CancellationToken ct)=>
        (await Execute(new(ActionKind.Purchase,"",platform,PurchaseToken:token),null,ct)).License!;
}
