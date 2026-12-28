namespace PlanMyWeek.Access;

// Callbacks are bound to the device's registered SDKs in the store build.
// A missing platform integration can never silently enable a plan.
public sealed class NativeIdentitySource(
    Func<string,CancellationToken,Task<string>>? google,
    Func<string,CancellationToken,Task<string>>? microsoft) : IIdentitySource
{
    public Task<string> SignInAsync(string provider,string nonce,CancellationToken ct)
    {
        var signIn=provider switch{"google"=>google,"microsoft"=>microsoft,_=>null};
        if(signIn==null)throw new AccessDeniedException();
        return signIn(nonce,ct);
    }
}

public enum PurchaseState { Unknown, Pending, Purchased, Cancelled }
public sealed record Product(string Id,string AnnualBasePlan);
public sealed record PlayPurchase(string Id,string Token,PurchaseState State);
public sealed record PlayOrder(Product Product,string ObfuscatedAccountId,string? OldPurchaseToken);
public interface IPlaySdk
{
    // Query Play product details and display Play's localized price. Select the
    // granted offer for this annual base plan. Never present a card form.
    Task<PlayPurchase> LaunchAsync(PlayOrder intent,CancellationToken ct);
    Task<PlayPurchase[]> QuerySubscriptionsAsync(CancellationToken ct);
}
public sealed class AndroidCheckout(IPlaySdk sdk,Product standard,Product plus) : IPlayBilling
{
    private bool Eligible(PlayPurchase p)=>p.State==PurchaseState.Purchased&&
        p.Token is {Length:>0 and <=4096}&&(p.Id==standard.Id||p.Id==plus.Id);
    public async Task<string?> PurchaseAsync(Checkout order,CancellationToken ct)
    {
        if(order.ObfuscatedAccountId is not {Length:64}||!order.ObfuscatedAccountId.All(char.IsAsciiHexDigit)||
           standard.Id==plus.Id)throw new AccessDeniedException();
        var target=order.Plan switch{Plan.Standard=>standard,Plan.Plus=>plus,_=>throw new AccessDeniedException()};
        string? prior=null;
        if(order.ReplaceStandard)
        {
            var available=await sdk.QuerySubscriptionsAsync(ct);
            var old=available.Where(x=>Eligible(x)&&x.Id==standard.Id).ToArray();
            if(old.Length!=1||order.Plan!=Plan.Plus)throw new AccessDeniedException();
            prior=old[0].Token;
        }
        var result=await sdk.LaunchAsync(new(target,order.ObfuscatedAccountId,prior),ct);
        return Eligible(result)&&result.Id==target.Id?result.Token:null;
    }
    public async Task<string[]> RestoreAsync(CancellationToken ct)=>
        (await sdk.QuerySubscriptionsAsync(ct)).Where(Eligible).Select(x=>x.Token).Distinct().ToArray();
}
