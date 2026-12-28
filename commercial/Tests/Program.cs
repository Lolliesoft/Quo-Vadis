using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using PlanMyWeek.Accounts;
using PlanMyWeek.Access;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

static class Program
{
    static void Check(bool value,string scenario)
    {
        if(!value)throw new Exception("Failed: "+scenario);
    }
    static async Task Denied(Func<Task> run,string reason)
    {
        try{await run();}
        catch(AccessDeniedException){return;}
        throw new Exception("Unexpected access: "+reason);
    }
    sealed class TestTime : TimeProvider
    {
        public DateTimeOffset Now=new(2027,1,1,12,0,0,TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow()=>Now;
    }
    sealed class MemoryCache : IProtectedCache
    {
        public CachedAccess? Current;
        public Task<CachedAccess?> ReadAsync()=>Task.FromResult(Current);
        public Task WriteAsync(CachedAccess? value){Current=value;return Task.CompletedTask;}
    }
    sealed class Identity(RSA rsa,string user="subject-a") : IIdentitySource
    {
        public string? Audience;
        public string? Presenter;
        public bool WrongNonce;
        public Task<string> SignInAsync(string provider,string nonce,CancellationToken ct)
        {
            var service=provider=="google"?IdentityVerifier.GoogleIssuer:IdentityVerifier.MicrosoftIssuer;
            var claims=new Dictionary<string,object>{{"sub",user},{"nonce",WrongNonce?"incorrect":nonce}};
            if(provider=="microsoft")claims.Add("tid",IdentityVerifier.MicrosoftTenant);
            if(Presenter!=null)claims.Add("azp",Presenter);
            return Task.FromResult(new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
            {
                Issuer=service,Audience=Audience??provider,Claims=claims,Expires=DateTime.UtcNow.AddMinutes(10),
                SigningCredentials=new SigningCredentials(new RsaSecurityKey(rsa){KeyId="test"},SecurityAlgorithms.RsaSha256)
            }));
        }
    }
    sealed class Store : IMarketplace,IPlayBilling,IRefundFeed
    {
        public Dictionary<string,Purchase> Orders=new();
        public List<string> Acknowledged=new();
        public string Next="synthetic-new-paid-order";
        public string? Alias;
        public async IAsyncEnumerable<VoidedOrder> RecentVoids([System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken ct)
        {
            await Task.Yield();
            yield return new(Next,"paid-1");
        }
        public bool FailAck;
        public Task<Purchase> VerifyAsync(string token,CancellationToken ct)=>
            Task.FromResult(Orders.TryGetValue(token,out var order)?order:throw new AccessDeniedException());
        public Task AcknowledgeAsync(string token,Plan plan,CancellationToken ct)
        {
            if(FailAck)throw new ServiceUnavailableException();
            Acknowledged.Add(token);
            Orders[token]=Orders[token] with {NeedsAcknowledgement=false};
            return Task.CompletedTask;
        }
        public Task<string?> PurchaseAsync(Checkout order,CancellationToken ct)
        {
            Alias=order.ObfuscatedAccountId;
            return Task.FromResult<string?>(Next);
        }
        public Task<string[]> RestoreAsync(CancellationToken ct)=>Task.FromResult(new[]{Next});
    }
    // In-memory HTTP boundary. No sockets or provider sign-ins are used.
    sealed class Transport(AccountService service) : IAccountApi
    {
        public SignedCall? Last;
        public bool Offline;
        public async Task<Challenge> BeginAsync(CancellationToken ct)
        {
            if(Offline)throw new ServiceUnavailableException();
            var bytes=await Invoke(null);
            return JsonSerializer.Deserialize(bytes,Wire.Default.Challenge)!;
        }
        public async Task<Response> SendAsync(SignedCall data,CancellationToken ct)
        {
            Last=data;
            var result=await Invoke(JsonSerializer.SerializeToUtf8Bytes(data,Wire.Default.SignedCall));
            return JsonSerializer.Deserialize(result,Wire.Default.Response)!;
        }
        private async Task<byte[]> Invoke(byte[]? call)
        {
            var ctx=new DefaultHttpContext();
            ctx.Request.Scheme="https";ctx.Request.Method="POST";
            ctx.Request.ContentType="application/json";
            ctx.Request.Body=new MemoryStream(call??[]);
            using var output=new MemoryStream();
            ctx.Response.Body=output;
            await AccountEndpoints.Process(ctx,service,call!=null);
            if(ctx.Response.StatusCode==401)throw new AccessDeniedException();
            if(ctx.Response.StatusCode==503)throw new ServiceUnavailableException();
            Check(ctx.Response.StatusCode==200&&ctx.Response.Headers.CacheControl=="no-store","HTTP response");
            return output.ToArray();
        }
    }
    static async Task AccountLifecycle(string folder)
    {
        using var rsa=RSA.Create(2048);
        using var signing=ECDsa.Create(ECCurve.NamedCurves.nistP256);
        using var phoneKey=ECDsa.Create(ECCurve.NamedCurves.nistP256);
        using var pcKey=ECDsa.Create(ECCurve.NamedCurves.nistP256);
        using var otherKey=ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var serverKey=signing.ExportSubjectPublicKeyInfo();
        var identity=new Identity(rsa);
        var google=new IdentityVerifier("google","microsoft",endpoint=>
        {
            var cfg=new OpenIdConnectConfiguration{Issuer=endpoint[..endpoint.IndexOf("/.well-known",StringComparison.Ordinal)]};
            cfg.SigningKeys.Add(new RsaSecurityKey(rsa.ExportParameters(false)){KeyId="test"});
            return new StaticConfigurationManager<OpenIdConnectConfiguration>(cfg);
        },googlePresenters:["registered-android"]);
        var clock=new TestTime();
        var store=new Store();
        var local=new MemoryCache();
        var remote=new MemoryCache();
        string path=Path.Combine(folder,"test.sqlite");
        var protection=new EphemeralDataProtectionProvider();
        using var server=new AccountService(path,google,store,signing,protection,clock);
        var api=new Transport(server);
        var phone=new AccountClient(api,local,phoneKey,serverKey,Platform.Android,clock);
        var pc=new AccountClient(api,remote,pcKey,serverKey,Platform.Windows,clock);
        var other=new AccountClient(api,new MemoryCache(),otherKey,serverKey,Platform.Android,clock);
        Check(await phone.CurrentAsync()==Level.ReadOnly,"unconfigured account");
        identity.WrongNonce=true;
        await Denied(()=>phone.SignInAsync(identity,"google","Phone"),"nonce mismatch");
        identity.WrongNonce=false;
        identity.Audience="foreign";
        await Denied(()=>phone.SignInAsync(identity,"google","Phone"),"wrong audience");
        identity.Audience=null;
        identity.Presenter="wrong-android";
        await Denied(()=>phone.SignInAsync(identity,"google","Phone"),"unknown native presenter");
        identity.Presenter="registered-android";
        var grant=await phone.SignInAsync(identity,"google","Phone");
        identity.Presenter=null;
        Check(grant.At(clock.Now)==Level.Trial,"first launch");
        await Denied(()=>server.SendAsync(api.Last!,default),"replayed request");
        var alternate=await other.SignInAsync(identity,"microsoft","Other");
        Check(alternate.AccountId!=grant.AccountId,"cross issuer collision");
        var desktop=await pc.SignInAsync(identity,"google","Windows");
        Check(desktop.AccountId==grant.AccountId&&desktop.BillingAlias==grant.BillingAlias,"matching account");
        await pc.RenameAsync("Home PC");
        Check((await phone.DevicesAsync()).Any(d=>d.Label=="Home PC"),"device listing");
        await Denied(()=>other.RetireAsync(pc.DeviceId,true),"different owner removal");
        clock.Now=clock.Now.AddDays(3);
        Check(await phone.CurrentAsync()==Level.Trial,"day 4");
        clock.Now=clock.Now.AddDays(1);
        Check(await phone.CurrentAsync()==Level.Limited,"day 5");
        clock.Now=clock.Now.AddDays(29);
        Check(await phone.CurrentAsync()==Level.Limited,"day 34");
        clock.Now=clock.Now.AddDays(1);
        Check(await phone.CurrentAsync()==Level.ReadOnly&&License.Allows(Level.ReadOnly,Feature.Export),"day 35");
        string first=store.Next;
        store.Orders[first]=new(grant.BillingAlias,Plan.Standard,Subscription.Active,clock.Now.AddYears(1),true,true);
        await Denied(()=>pc.BuyAsync(store,Plan.Standard),"purchase from desktop");
        await Denied(()=>other.RestoreAsync(store),"purchase owned by another account");
        store.FailAck=true;
        try{await phone.BuyAsync(store,Plan.Standard);throw new Exception("Missed acknowledgement failure");}
        catch(ServiceUnavailableException){}
        store.FailAck=false;
        var annual=await phone.RefreshAsync();
        Check(annual.At(clock.Now)==Level.Standard&&store.Acknowledged.SequenceEqual([first]),"acknowledgment retry");
        Check((await pc.RestoreAsync()).At(clock.Now)==Level.Standard,"Windows access");
        await phone.RestoreAsync(store);
        Check(store.Acknowledged.Count==1,"duplicate acknowledgement");
        string next=store.Next="synthetic-replacement-order";
        store.Orders[next]=new(grant.BillingAlias,Plan.Plus,Subscription.Active,clock.Now.AddYears(1),true,true,first,"paid-1");
        await phone.BuyAsync(store,Plan.Plus);
        Check(await pc.CurrentAsync()==Level.Plus&&store.Alias==grant.BillingAlias,"Plus upgrade");
        using(var file=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
        using(var reader=new StreamReader(file))
            Check(!reader.ReadToEnd().Contains(next),"plaintext purchase token");
        var cache=remote.Current!;
        local.Current=cache;
        Check(await phone.OfflineAsync()==Level.ReadOnly,"foreign device cache");
        remote.Current!.Grant!.Body[0]^=1;
        Check(await pc.OfflineAsync()==Level.ReadOnly,"modified proof");
        await pc.RefreshAsync();
        api.Offline=true;
        clock.Now=clock.Now.AddDays(6);
        Check(await pc.CurrentAsync()==Level.Plus,"cached online check");
        clock.Now=clock.Now.AddDays(1);
        Check(await pc.CurrentAsync()==Level.ReadOnly,"offline deadline");
        api.Offline=false;
        await pc.RefreshAsync();
        clock.Now=clock.Now.AddDays(-1);
        Check(await pc.OfflineAsync()==Level.ReadOnly,"clock rollback");
        clock.Now=clock.Now.AddDays(1);
        foreach(var (state,expected) in new[]{(Subscription.Grace,Level.Plus),(Subscription.Cancelled,Level.Plus),
            (Subscription.Paused,Level.ReadOnly),(Subscription.Hold,Level.ReadOnly),(Subscription.Revoked,Level.ReadOnly)})
        {
            store.Orders[next]=store.Orders[next] with {State=state,Renewing=false};
            Check(await pc.CurrentAsync()==expected,state.ToString());
        }
        store.Orders[next]=store.Orders[next] with {State=Subscription.Active};
        Check(await server.RefreshRefundsAsync()==1&&await server.RefreshRefundsAsync()==0,"duplicate refunds");
        Check(await pc.CurrentAsync()==Level.ReadOnly,"refunded order");
        store.Next=first;
        Check((await phone.RestoreAsync(store)).At(clock.Now)==Level.ReadOnly,"replaced token resurrection");
        store.Orders[next]=store.Orders[next] with {State=Subscription.Active,Renewing=true,Expires=clock.Now.AddYears(2),OrderId="paid-2"};
        Check((await pc.RefreshAsync()).PaidUntil==clock.Now.AddYears(2),"renewal");
        store.Orders[next]=store.Orders[next] with {State=Subscription.Cancelled,Expires=clock.Now.AddHours(1)};
        await pc.RefreshAsync();
        clock.Now=clock.Now.AddHours(1);
        Check(await pc.OfflineAsync()==Level.ReadOnly,"paid deadline");
        await phone.RetireAsync(pc.DeviceId,true);
        Check(await pc.CurrentAsync()==Level.ReadOnly&&(await phone.DevicesAsync()).Length==1,"retire");
        Check((await pc.SignInAsync(identity,"google","Replacement")).AccountId==grant.AccountId,"account recovery");
        await Denied(()=>phone.DeleteAsync(new Identity(rsa,"wrong"),"google",true),"re-authentication");
        await phone.DeleteAsync(identity,"google",true);
        await Denied(()=>pc.RefreshAsync(),"deletion on paired device");
        Check((await phone.SignInAsync(identity,"google","New")).AccountId!=grant.AccountId,"erasure");
        await phone.SignOutAsync();
        Check(await phone.CurrentAsync()==Level.ReadOnly,"sign out");
        Console.WriteLine("Passed signed identity, account linking, replacement, receipt lifecycle, offline grants, retirement and deletion.");
    }
    sealed class Publisher : HttpMessageHandler
    {
        public string State="ACTIVE";
        public string Product="pmw_plus";
        public string BasePlan="annual";
        public bool Acknowledged;
        public HttpStatusCode Status=HttpStatusCode.OK;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct)
        {
            var uri=request.RequestUri!;
            Check(uri.Host=="androidpublisher.googleapis.com"&&uri.Scheme=="https"&&
                request.Headers.Authorization?.Parameter=="fixture"&&
                uri.AbsolutePath.StartsWith("/androidpublisher/v3/applications/example.diary/purchases/"),"trusted Publisher endpoint");
            if(request.Method==HttpMethod.Post)
            {
                Check(uri.AbsolutePath.EndsWith("/subscriptions/pmw_plus/tokens/test-token:acknowledge"),"ack endpoint");
                Acknowledged=true;
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.NoContent));
            }
            if(uri.AbsolutePath.EndsWith("/voidedpurchases"))
            {
                Check(uri.Query.Contains("type=1"),"missing subscription refunds");
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){
                    Content=new StringContent("""{"voidedPurchases":[{"purchaseToken":"test-token","orderId":"order-one"}]}""")});
            }
            Check(uri.AbsolutePath.EndsWith("/subscriptionsv2/tokens/test-token"),"subscription read path");
            string result=JsonSerializer.Serialize(new{
                subscriptionState="SUBSCRIPTION_STATE_"+State,acknowledgementState="ACKNOWLEDGEMENT_STATE_PENDING",
                externalAccountIdentifiers=new{obfuscatedExternalAccountId="account-fixture"},
                linkedPurchaseToken="older-token",
                lineItems=new[]{new{productId=Product,offerDetails=new{basePlanId=BasePlan},
                    expiryTime="2028-04-20T00:00:00Z",autoRenewingPlan=new{autoRenewEnabled=true}}}
            });
            return Task.FromResult(new HttpResponseMessage(Status){Content=new StringContent(result)});
        }
    }
    sealed class FakeBilling : IPlaySdk
    {
        public PurchaseState Result=PurchaseState.Pending;
        public Task<PlayPurchase> LaunchAsync(PlayOrder intent,CancellationToken ct)
        {
            Check(intent.Product==new Product("pmw_plus","annual")&&intent.OldPurchaseToken=="old-paid","replacement order");
            return Task.FromResult(new PlayPurchase(intent.Product.Id,"new-paid",Result));
        }
        public Task<PlayPurchase[]> QuerySubscriptionsAsync(CancellationToken ct)=>Task.FromResult(new PlayPurchase[]{
            new("pmw","old-paid",PurchaseState.Purchased),new("pmw_plus","unpaid",PurchaseState.Pending),
            new("foreign","unrelated",PurchaseState.Purchased)});
    }
    static async Task PublisherChecks()
    {
        var billing=new FakeBilling();
        var adapter=new AndroidCheckout(billing,new("pmw","annual"),new("pmw_plus","annual"));
        var orderIntent=new Checkout(Plan.Plus,new string('1',64),true);
        Check(await adapter.PurchaseAsync(orderIntent,default)==null,"pending purchase");
        billing.Result=PurchaseState.Purchased;
        Check(await adapter.PurchaseAsync(orderIntent,default)=="new-paid","upgrade token");
        Check((await adapter.RestoreAsync(default)).SequenceEqual(["old-paid"]),"restore filter");
        await Denied(()=>new NativeIdentitySource(null,null).SignInAsync("google","nonce",default),"absent provider");
        var handler=new Publisher();
        using var provider=new PlayMarketplace(new("example.diary",new("pmw","annual"),new("pmw_plus","annual")),
            _=>Task.FromResult("fixture"),handler);
        Task<Purchase> Read()=>provider.VerifyAsync("test-token",default);
        var order=await Read();
        Check(order.Product==Plan.Plus&&order.State==Subscription.Active&&order.BillingAlias=="account-fixture"&&
            order.ReplacedToken=="older-token"&&order.NeedsAcknowledgement,"Publisher parsing");
        await provider.AcknowledgeAsync("test-token",order.Product,default);
        Check(handler.Acknowledged,"Publisher acknowledgment");
        var voids=new List<VoidedOrder>();
        await foreach(var item in provider.RecentVoids(default))voids.Add(item);
        Check(voids.Count==1&&voids[0]==new VoidedOrder("test-token","order-one"),"voided order lookup");
        handler.State="CANCELED";
        Check((await Read()).State==Subscription.Cancelled,"cancellation");
        handler.State="ON_HOLD";
        Check((await Read()).State==Subscription.Hold,"payment hold");
        handler.State="UNKNOWN";
        await Denied(Read,"unrecognized subscription");
        handler.State="ACTIVE";
        handler.BasePlan="monthly";
        await Denied(Read,"monthly plan");
        handler.BasePlan="annual";handler.Product="unknown";
        await Denied(Read,"wrong product");
        handler.Status=HttpStatusCode.Gone;
        await Denied(Read,"removed receipt");
        Console.WriteLine("Passed simulated Android Publisher subscription lookup, annual products, states and acknowledgements.");
    }
    static async Task Main()
    {
        var folder=Directory.CreateTempSubdirectory("pmw-accounts-");
        try{await PublisherChecks();await AccountLifecycle(folder.FullName);}
        finally{folder.Delete(true);}
    }
}
