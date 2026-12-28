using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using PlanMyWeek.Access;

namespace PlanMyWeek.Accounts;

public interface IIdentityVerifier
{
    Task<string> VerifyAsync(string provider,string idToken,string nonce,CancellationToken ct);
}
public sealed record Purchase(string BillingAlias,Plan Product,Subscription State,DateTimeOffset Expires,
    bool Renewing,bool NeedsAcknowledgement=false,string? ReplacedToken=null,string? OrderId=null)
{
    public bool IsEntitled(DateTimeOffset now)=>Expires>now&&
        State is Subscription.Active or Subscription.Grace or Subscription.Cancelled;
}
public interface IMarketplace
{
    Task<Purchase> VerifyAsync(string token,CancellationToken ct);
    Task AcknowledgeAsync(string token,Plan product,CancellationToken ct);
}
public sealed record VoidedOrder(string Token,string Order);
public interface IRefundFeed
{
    IAsyncEnumerable<VoidedOrder> RecentVoids(CancellationToken ct);
}

// One public OpenID application audience per provider. Only personal Microsoft
// accounts are accepted. No discovery URL, audience or issuer comes from a device.
public sealed class IdentityVerifier : IIdentityVerifier
{
    public const string MicrosoftTenant="9188040d-6c67-4c5b-b112-36a304b66dad";
    public const string GoogleIssuer="https://accounts.google.com";
    public const string MicrosoftIssuer="https://login.microsoftonline.com/"+MicrosoftTenant+"/v2.0";
    private sealed record Issuer(string Audience,string Authority,IConfigurationManager<OpenIdConnectConfiguration> Discovery);
    private readonly Dictionary<string,Issuer> sources=new();
    private readonly HashSet<string> googleClients=new(StringComparer.Ordinal);
    public IdentityVerifier(string? googleAudience,string? microsoftAudience,
        Func<string,IConfigurationManager<OpenIdConnectConfiguration>>? discovery=null,
        IEnumerable<string>? googlePresenters=null)
    {
        void Register(string provider,string? audience,string issuer)
        {
            if(string.IsNullOrWhiteSpace(audience))return;
            var endpoint=issuer+"/.well-known/openid-configuration";
            sources.Add(provider,new(audience,issuer,discovery?.Invoke(endpoint)??
                new ConfigurationManager<OpenIdConnectConfiguration>(endpoint,new OpenIdConnectConfigurationRetriever(),
                    new HttpDocumentRetriever{RequireHttps=true})));
        }
        Register("google",googleAudience,GoogleIssuer);
        foreach(var client in googlePresenters??[])
            if(!string.IsNullOrWhiteSpace(client))googleClients.Add(client);
        Register("microsoft",microsoftAudience,MicrosoftIssuer);
        if(sources.Count==0)throw new ArgumentException("Configure at least one trusted audience.");
    }
    public async Task<string> VerifyAsync(string provider,string idToken,string nonce,CancellationToken ct)
    {
        if(!sources.TryGetValue(provider,out var source)||idToken is not {Length:>0 and <=16384})
            throw new AccessDeniedException();
        var metadata=await source.Discovery.GetConfigurationAsync(ct);
        if(metadata.Issuer!=source.Authority||metadata.SigningKeys.Count==0)throw new AccessDeniedException();
        var options=new TokenValidationParameters{
            ValidateIssuer=true,ValidIssuer=source.Authority,ValidateAudience=true,ValidAudience=source.Audience,
            IgnoreTrailingSlashWhenValidatingAudience=false,RequireSignedTokens=true,ValidateIssuerSigningKey=true,
            IssuerSigningKeys=metadata.SigningKeys,RequireExpirationTime=true,ValidateLifetime=true,
            ClockSkew=TimeSpan.FromMinutes(1),ValidAlgorithms=[SecurityAlgorithms.RsaSha256]
        };
        var result=await new JsonWebTokenHandler().ValidateTokenAsync(idToken,options);
        if(!result.IsValid)
        {
            if(result.Exception is SecurityTokenSignatureKeyNotFoundException)source.Discovery.RequestRefresh();
            throw new AccessDeniedException();
        }
        string? Claim(string type)=>result.ClaimsIdentity.FindFirst(type)?.Value;
        var subject=Claim("sub");
        if(string.IsNullOrEmpty(subject)||subject.Length>255||Claim("nonce")!=nonce||
           Claim("azp") is { } azp&&azp!=source.Audience&&!(provider=="google"&&googleClients.Contains(azp))||
           provider=="microsoft"&&Claim("tid")!=MicrosoftTenant)throw new AccessDeniedException();
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(source.Authority+"\n"+subject)));
    }
}

public sealed record PlayOptions(string Package,Product Standard,Product Plus,bool TestPurchases=false);
public sealed class PlayMarketplace : IMarketplace,IRefundFeed,IDisposable
{
    private readonly PlayOptions options;
    private readonly Func<CancellationToken,Task<string>> publisherToken;
    private readonly HttpClient http;
    public PlayMarketplace(PlayOptions options,Func<CancellationToken,Task<string>> publisherToken,
        HttpMessageHandler? handler=null)
    {
        static bool Id(string id)=>id is {Length:>0 and <=160}&&id.All(c=>char.IsAsciiLetterOrDigit(c)||c is '.' or '_' or '-');
        if(!Id(options.Package)||!Id(options.Standard.Id)||!Id(options.Plus.Id)||
            !Id(options.Standard.AnnualBasePlan)||!Id(options.Plus.AnnualBasePlan)||options.Standard.Id==options.Plus.Id)
            throw new ArgumentException("Both Play products and their annual base plans are required.");
        this.options=options;
        this.publisherToken=publisherToken;
        http=new(handler??new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false}){
            BaseAddress=new Uri("https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"+
                options.Package+"/purchases/"),Timeout=TimeSpan.FromSeconds(15),MaxResponseContentBufferSize=65536};
    }
    private static string PathToken(string token)=>token is {Length:>0 and <=4096}&&token is not ("." or "..")&&
        !token.Any(char.IsControl)?Uri.EscapeDataString(token):throw new AccessDeniedException();
    private async Task<byte[]> Send(HttpMethod method,string path,CancellationToken ct)
    {
        var bearer=await publisherToken(ct);
        if(string.IsNullOrWhiteSpace(bearer))throw new ServiceUnavailableException();
        using var request=new HttpRequestMessage(method,path);
        request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",bearer);
        if(method==HttpMethod.Post)request.Content=new StringContent("{}",Encoding.UTF8,"application/json");
        using var response=await http.SendAsync(request,ct);
        if(response.IsSuccessStatusCode)return await response.Content.ReadAsByteArrayAsync(ct);
        if((int)response.StatusCode is 400 or 404 or 410)throw new AccessDeniedException();
        throw new ServiceUnavailableException();
    }
    public async Task<Purchase> VerifyAsync(string token,CancellationToken ct)
    {
        try
        {
            using var data=JsonDocument.Parse(await Send(HttpMethod.Get,"subscriptionsv2/tokens/"+PathToken(token),ct));
            var doc=data.RootElement;
            if(doc.TryGetProperty("testPurchase",out _)&&!options.TestPurchases)throw new AccessDeniedException();
            var items=doc.GetProperty("lineItems");
            if(items.GetArrayLength()!=1)throw new AccessDeniedException();
            var item=items[0];
            var product=new Product(item.GetProperty("productId").GetString()!,
                item.GetProperty("offerDetails").GetProperty("basePlanId").GetString()!);
            var plan=product==options.Standard?Plan.Standard:product==options.Plus?Plan.Plus:throw new AccessDeniedException();
            string alias=doc.GetProperty("externalAccountIdentifiers").GetProperty("obfuscatedExternalAccountId").GetString()!;
            if(string.IsNullOrEmpty(alias))throw new AccessDeniedException();
            var state=doc.GetProperty("subscriptionState").GetString() switch
            {
                "SUBSCRIPTION_STATE_ACTIVE"=>Subscription.Active,
                "SUBSCRIPTION_STATE_IN_GRACE_PERIOD"=>Subscription.Grace,
                "SUBSCRIPTION_STATE_CANCELED"=>Subscription.Cancelled,
                "SUBSCRIPTION_STATE_PENDING"=>Subscription.Pending,
                "SUBSCRIPTION_STATE_PAUSED"=>Subscription.Paused,
                "SUBSCRIPTION_STATE_ON_HOLD"=>Subscription.Hold,
                "SUBSCRIPTION_STATE_EXPIRED"=>Subscription.Expired,
                "SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED"=>Subscription.Revoked,
                _=>throw new AccessDeniedException()
            };
            var end=item.TryGetProperty("expiryTime",out var expiry)?expiry.GetDateTimeOffset():DateTimeOffset.MinValue;
            bool renew=item.TryGetProperty("autoRenewingPlan",out var auto)&&
                auto.TryGetProperty("autoRenewEnabled",out var enabled)&&enabled.GetBoolean();
            var pending=doc.GetProperty("acknowledgementState").GetString() switch
            {
                "ACKNOWLEDGEMENT_STATE_PENDING"=>true,
                "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED"=>false,
                _=>throw new AccessDeniedException()
            };
            string? old=doc.TryGetProperty("linkedPurchaseToken",out var link)?link.GetString():null;
            string? order=item.TryGetProperty("latestSuccessfulOrderId",out var latest)?latest.GetString():
                doc.TryGetProperty("latestOrderId",out var fallback)?fallback.GetString():null;
            return new(alias,plan,state,end,renew,pending,old,order);
        }
        catch(Exception ex)when(ex is KeyNotFoundException or InvalidOperationException or FormatException or JsonException)
        {throw new AccessDeniedException();}
    }
    public async Task AcknowledgeAsync(string token,Plan product,CancellationToken ct)
    {
        var id=product switch{Plan.Standard=>options.Standard.Id,Plan.Plus=>options.Plus.Id,_=>throw new AccessDeniedException()};
        await Send(HttpMethod.Post,"subscriptions/"+id+"/tokens/"+PathToken(token)+":acknowledge",ct);
    }
    public async IAsyncEnumerable<VoidedOrder> RecentVoids([System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken ct)
    {
        // Include subscriptions and match order IDs since consecutive renewals
        // can reuse the same Play purchase token. Skip quantity-based refunds.
        var pages=new HashSet<string>();
        string next="";
        do
        {
            string path="voidedpurchases?type=1&maxResults=20"+(next==""?"":"&token="+Uri.EscapeDataString(next));
            using var doc=JsonDocument.Parse(await Send(HttpMethod.Get,path,ct));
            var root=doc.RootElement;
            if(root.TryGetProperty("voidedPurchases",out var items))
                foreach(var item in items.EnumerateArray())
                    if(item.TryGetProperty("orderId",out var id)&&id.GetString() is {Length:>0} order&&
                       item.TryGetProperty("purchaseToken",out var token)&&token.GetString() is {Length:>0} value)
                        yield return new(value,order);
            next=root.TryGetProperty("tokenPagination",out var p)&&p.TryGetProperty("nextPageToken",out var n)
                ? n.GetString()??"" : "";
            if(!pages.Add(next)||pages.Count>1000||next.Length>4096)throw new ServiceUnavailableException();
        }while(next!="");
    }
    public void Dispose()=>http.Dispose();
}
