using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace PlanMyWeek.Access;

public enum Plan { None, Standard, Plus }
public enum Subscription { None, Active, Grace, Cancelled, Pending, Hold, Paused, Expired, Revoked }
public enum Level { ReadOnly, Limited, Trial, Standard, Plus }
public enum Feature { Read, Export, Appointment, Writing, Money, Focus, Lists, Year, Sync, History, ManageSync }
public enum Platform { Android=1, Windows }
public enum ActionKind { SignIn=1, Refresh, Purchase, Devices, Rename, Retire, Delete, SignOut }

public sealed record Challenge(string Nonce,DateTimeOffset Expires);
public sealed record Device(string Id,string Label,Platform Platform,DateTimeOffset Seen);
public sealed record Command(ActionKind Action,string Nonce,Platform Platform,string Provider="",
    string IdentityToken="",string Label="",string Target="",string PurchaseToken="",bool Confirm=false);
public sealed record SignedCall(byte[] PublicKey,byte[] Body,byte[] Signature);
public sealed record SignedAccess(byte[] Body,byte[] Signature);
public sealed record Response(SignedAccess? Grant=null,Device[]? Devices=null,bool Removed=false);
public sealed record License(string Audience,string DeviceId,string AccountId,string BillingAlias,
    string Nonce,DateTimeOffset Created,DateTimeOffset Verified,DateTimeOffset Expires,
    Subscription Status,Plan Plan,DateTimeOffset PaidUntil,bool Renewing)
{
    public const string Scope="PlanMyWeek/entitlement/v1";
    public static readonly TimeSpan MaxOffline=TimeSpan.FromDays(7);
    public static string DeviceKey(byte[] key)=>Convert.ToHexString(SHA256.HashData(key));
    public Level At(DateTimeOffset now)
    {
        if(now<Verified || now>=Expires || Expires-Verified>MaxOffline || Created>Verified)
            return Level.ReadOnly;
        if(Status is Subscription.Active or Subscription.Grace or Subscription.Cancelled && now<PaidUntil)
            return Plan switch{Plan.Standard=>Level.Standard,Plan.Plus=>Level.Plus,_=>Level.ReadOnly};
        if(Status is not (Subscription.None or Subscription.Pending))return Level.ReadOnly;
        int day=(now.UtcDateTime.Date-Created.UtcDateTime.Date).Days+1;
        return day switch{<=4=>Level.Trial,<=34=>Level.Limited,_=>Level.ReadOnly};
    }
    public static bool Allows(Level level,Feature feature)=>feature switch
    {
        Feature.Read or Feature.Export=>true,
        Feature.Sync or Feature.History or Feature.ManageSync=>level is Level.Trial or Level.Plus,
        Feature.Focus or Feature.Lists or Feature.Year=>level is Level.Trial or Level.Standard or Level.Plus,
        Feature.Appointment or Feature.Writing or Feature.Money=>level is Level.Limited or Level.Trial or Level.Standard or Level.Plus,
        _=>false
    };
}

[JsonSourceGenerationOptions(PropertyNamingPolicy=JsonKnownNamingPolicy.CamelCase,
    UnmappedMemberHandling=JsonUnmappedMemberHandling.Disallow)]
[JsonSerializable(typeof(Challenge))]
[JsonSerializable(typeof(Command))]
[JsonSerializable(typeof(SignedCall))]
[JsonSerializable(typeof(SignedAccess))]
[JsonSerializable(typeof(Response))]
[JsonSerializable(typeof(License))]
public partial class Wire : JsonSerializerContext;

public sealed class AccessDeniedException : Exception;
public sealed class ServiceUnavailableException : Exception;
public interface IAccountApi
{
    Task<Challenge> BeginAsync(CancellationToken ct);
    Task<Response> SendAsync(SignedCall request,CancellationToken ct);
}
public interface IIdentitySource
{
    // Native OpenID Connect SDK must include this exact nonce in the ID token.
    Task<string> SignInAsync(string provider,string nonce,CancellationToken ct);
}
public sealed record Checkout(Plan Plan,string ObfuscatedAccountId,bool ReplaceStandard);
public interface IPlayBilling
{
    // Android only. The host supplies Play's product details and price and
    // returns purchase tokens only for PURCHASED results.
    Task<string?> PurchaseAsync(Checkout order,CancellationToken ct);
    Task<string[]> RestoreAsync(CancellationToken ct);
}
public sealed record CachedAccess(string AccountId,DateTimeOffset LastSeen,SignedAccess? Grant);
public interface IProtectedCache
{
    // Implement with OS-protected storage. Never put grants in the WebView,
    // the user's diary SQLite file, backups, logs or cloud sync.
    Task<CachedAccess?> ReadAsync();
    Task WriteAsync(CachedAccess? value);
}
