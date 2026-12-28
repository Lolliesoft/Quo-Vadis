using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Data.Sqlite;
using PlanMyWeek.Access;

namespace PlanMyWeek.Accounts;

// Single-process reference service. Serialize account mutations and use
// SQLite transactions for replacements. Provider credentials and signing
// keys are supplied by a separate host, never accepted from a client.
public sealed class AccountService : IAccountApi,IDisposable
{
    private readonly IIdentityVerifier login;
    private readonly IMarketplace market;
    private readonly ECDsa issuer;
    private readonly IDataProtector protector;
    private readonly TimeProvider clock;
    private readonly SqliteConnection db;
    private SqliteTransaction? transaction;
    private readonly SemaphoreSlim gate=new(1,1);
    private readonly Dictionary<string,DateTimeOffset> pending=new();
    private DateTimeOffset Now=>clock.GetUtcNow();
    public AccountService(string file,IIdentityVerifier login,IMarketplace market,ECDsa issuer,
        IDataProtectionProvider protection,TimeProvider? clock=null)
    {
        if(issuer.KeySize!=256 || !Path.IsPathFullyQualified(file))throw new ArgumentException();
        this.login=login;
        this.market=market;
        this.issuer=issuer;
        this.clock=clock??TimeProvider.System;
        protector=protection.CreateProtector("PlanMyWeek.Accounts.Purchases.v1");
        db=new(new SqliteConnectionStringBuilder{DataSource=file,Pooling=false,ForeignKeys=true}.ToString());
        db.Open();
        Write("""
            PRAGMA secure_delete=ON;
            CREATE TABLE IF NOT EXISTS account(
                id TEXT PRIMARY KEY, subject TEXT UNIQUE NOT NULL, alias TEXT UNIQUE NOT NULL, created INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS device(
                id TEXT PRIMARY KEY, owner TEXT REFERENCES account(id) ON DELETE CASCADE,
                platform INTEGER NOT NULL, label TEXT NOT NULL, seen INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS purchase(
                hash TEXT PRIMARY KEY, owner TEXT REFERENCES account(id) ON DELETE CASCADE, secret TEXT,
                status INTEGER NOT NULL, product INTEGER NOT NULL, paid INTEGER NOT NULL,
                disabled INTEGER NOT NULL DEFAULT 0);
            CREATE INDEX IF NOT EXISTS devices_by_owner ON device(owner);
            CREATE INDEX IF NOT EXISTS purchases_by_owner ON purchase(owner);
            CREATE TABLE IF NOT EXISTS refunded(
                fingerprint TEXT PRIMARY KEY, owner TEXT REFERENCES account(id) ON DELETE CASCADE);
            """);
    }
    private SqliteCommand Query(string sql,params object[] args)
    {
        var command=db.CreateCommand();
        command.Transaction=transaction;
        command.CommandText=sql;
        for(int i=0;i<args.Length;i++)command.Parameters.AddWithValue("$"+i,args[i]);
        return command;
    }
    private void Atomic(Action work)
    {
        using var local=db.BeginTransaction();
        transaction=local;
        try{work();local.Commit();}
        finally{transaction=null;}
    }
    private int Write(string sql,params object[] args)
    {
        using var command=Query(sql,args);
        return command.ExecuteNonQuery();
    }
    private string? Value(string sql,params object[] args)
    {
        using var command=Query(sql,args);
        return command.ExecuteScalar() as string;
    }
    private static string RandomId()=>Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    private static string Fingerprint(string token)=>Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    private static string Label(string value)=>value is {Length:>0 and <=60}&&!string.IsNullOrWhiteSpace(value)&&
        !value.Any(char.IsControl)?value.Trim():throw new AccessDeniedException();
    private sealed record Account(string Id,string Alias,DateTimeOffset Started);
    private Account FindAccount(string device,Platform platform)
    {
        using var command=Query("""
            SELECT a.id,a.alias,a.created FROM account a JOIN device d ON d.owner=a.id
            WHERE d.id=$0 AND d.platform=$1
            """,device,(int)platform);
        using var row=command.ExecuteReader();
        if(!row.Read())throw new AccessDeniedException();
        return new(row.GetString(0),row.GetString(1),DateTimeOffset.FromUnixTimeSeconds(row.GetInt64(2)));
    }
    private Device[] Devices(string owner)
    {
        using var command=Query("SELECT id,label,platform,seen FROM device WHERE owner=$0 ORDER BY seen DESC",owner);
        using var rows=command.ExecuteReader();
        var devices=new List<Device>();
        while(rows.Read())devices.Add(new(rows.GetString(0),rows.GetString(1),(Platform)rows.GetInt32(2),
            DateTimeOffset.FromUnixTimeSeconds(rows.GetInt64(3))));
        return devices.ToArray();
    }
    public Task<Challenge> BeginAsync(CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        lock(pending)
        {
            foreach(var item in pending.Where(x=>x.Value<=Now).ToArray())pending.Remove(item.Key);
            if(pending.Count>=2048)throw new ServiceUnavailableException();
            var challenge=new Challenge(RandomId(),Now.AddMinutes(5));
            pending.Add(challenge.Nonce,challenge.Expires);
            return Task.FromResult(challenge);
        }
    }
    private Command Check(SignedCall call)
    {
        if(call.PublicKey is not {Length:>0 and <=256}||call.Body is not {Length:>0 and <=24576}||
           call.Signature is not {Length:64})throw new AccessDeniedException();
        using var device=ECDsa.Create();
        try
        {
            device.ImportSubjectPublicKeyInfo(call.PublicKey,out var n);
            if(n!=call.PublicKey.Length||device.KeySize!=256||
               !device.VerifyData(call.Body,call.Signature,HashAlgorithmName.SHA256))throw new AccessDeniedException();
            var cmd=JsonSerializer.Deserialize(call.Body,Wire.Default.Command)??throw new AccessDeniedException();
            if(!Enum.IsDefined(cmd.Platform)||!Enum.IsDefined(cmd.Action)||cmd.Nonce is not {Length:64})throw new AccessDeniedException();
            lock(pending)
                if(!pending.Remove(cmd.Nonce,out var end)||end<=Now)throw new AccessDeniedException();
            return cmd;
        }
        catch(Exception ex)when(ex is JsonException or CryptographicException or ArgumentException)
        {throw new AccessDeniedException();}
    }
    public async Task<Response> SendAsync(SignedCall call,CancellationToken ct)
    {
        var command=Check(call);
        string id=License.DeviceKey(call.PublicKey);
        string? subject=null;
        if(command.Action is ActionKind.SignIn or ActionKind.Delete)
        {
            if(string.IsNullOrEmpty(command.Provider))throw new AccessDeniedException();
            subject=await login.VerifyAsync(command.Provider,command.IdentityToken,command.Nonce,ct);
            if(string.IsNullOrWhiteSpace(subject))throw new AccessDeniedException();
        }
        await gate.WaitAsync(ct);
        try
        {
            var timestamp=Now.ToUnixTimeSeconds();
            if(command.Action==ActionKind.SignIn)Atomic(()=>
            {
                var label=Label(command.Label);
                Write("INSERT OR IGNORE INTO account VALUES($0,$1,$2,$3)",RandomId(),subject!,RandomId(),timestamp);
                string owner=Value("SELECT id FROM account WHERE subject=$0",subject!)??throw new AccessDeniedException();
                string? prior=Value("SELECT owner FROM device WHERE id=$0",id);
                if(prior!=null&&prior!=owner||prior==null&&Devices(owner).Length>=32)throw new AccessDeniedException();
                Write("INSERT OR REPLACE INTO device VALUES($0,$1,$2,$3,$4)",id,owner,(int)command.Platform,label,timestamp);
            });
            var account=FindAccount(id,command.Platform);
            Write("UPDATE device SET seen=$0 WHERE id=$1",timestamp,id);
            switch(command.Action)
            {
                case ActionKind.Delete:
                    if(!command.Confirm||Write("DELETE FROM account WHERE id=$0 AND subject=$1",account.Id,subject!)!=1)
                        throw new AccessDeniedException();
                    return new(Removed:true);
                case ActionKind.SignOut:
                    Write("DELETE FROM device WHERE id=$0",id);
                    return new(Removed:true);
                case ActionKind.Rename:
                    Write("UPDATE device SET label=$0 WHERE id=$1",Label(command.Label),id);
                    break;
                case ActionKind.Retire:
                    if(!command.Confirm||command.Target==id||command.Target is not {Length:64}||
                       Write("DELETE FROM device WHERE id=$0 AND owner=$1",command.Target,account.Id)!=1)
                        throw new AccessDeniedException();
                    break;
                case ActionKind.Purchase:
                    if(command.Platform!=Platform.Android||command.PurchaseToken is not {Length:>0 and <=4096})
                        throw new AccessDeniedException();
                    break;
            }
            var purchase=await VerifyPurchase(account,command.Action==ActionKind.Purchase?command.PurchaseToken:null,ct);
            var now=Now;
            var expiry=now+License.MaxOffline;
            if(purchase!=null&&purchase.IsEntitled(now)&&purchase.Expires<expiry)expiry=purchase.Expires;
            var body=new License(License.Scope,id,account.Id,account.Alias,command.Nonce,account.Started,
                now,expiry,purchase?.State??Subscription.None,purchase?.Product??Plan.None,
                purchase?.Expires??DateTimeOffset.MinValue,purchase?.Renewing??false);
            byte[] data=JsonSerializer.SerializeToUtf8Bytes(body,Wire.Default.License);
            var signed=new SignedAccess(data,issuer.SignData(data,HashAlgorithmName.SHA256));
            return new(signed,command.Action==ActionKind.Devices?Devices(account.Id):null);
        }
        finally{gate.Release();}
    }
    private async Task<Purchase?> VerifyPurchase(Account account,string? submitted,CancellationToken ct)
    {
        var tokens=new HashSet<string>(StringComparer.Ordinal);
        if(submitted!=null)tokens.Add(submitted);
        using(var query=Query("SELECT secret FROM purchase WHERE owner=$0 AND disabled=0",account.Id))
        using(var rows=query.ExecuteReader())
            while(rows.Read())tokens.Add(protector.Unprotect(rows.GetString(0)));
        if(tokens.Count>16)throw new AccessDeniedException();
        var checkedOrders=new Dictionary<string,(string Token,Purchase Order)>();
        foreach(var token in tokens)
        {
            string hash=Fingerprint(token);
            if(Value("SELECT owner FROM purchase WHERE hash=$0",hash) is { } owner&&owner!=account.Id)
                throw new AccessDeniedException();
            if(Value("SELECT owner FROM purchase WHERE hash=$0 AND disabled=1",hash)!=null)continue;
            Purchase order;
            try{order=await market.VerifyAsync(token,ct);}
            catch(AccessDeniedException)when(token!=submitted)
            {
                // Play can stop serving a long-expired token. Never grant it.
                order=new(account.Alias,Plan.None,Subscription.Revoked,DateTimeOffset.MinValue,false);
            }
            if(order.BillingAlias!=account.Alias||order.State==Subscription.None||
                !Enum.IsDefined(order.State)||!Enum.IsDefined(order.Product))throw new AccessDeniedException();
            if(order.OrderId is {Length:>0} orderId && Value("SELECT owner FROM refunded WHERE fingerprint=$0",
                Fingerprint(hash+"/"+orderId))==account.Id)
                order=order with {State=Subscription.Revoked,Renewing=false,NeedsAcknowledgement=false};
            if(order.ReplacedToken is {Length:>0} prior && (prior==token||
                Value("SELECT owner FROM purchase WHERE hash=$0",Fingerprint(prior)) is { } other&&other!=account.Id))
                throw new AccessDeniedException();
            checkedOrders.Add(hash,(token,order));
        }
        var replaced=new HashSet<string>();
        Atomic(()=>
        {
            foreach(var (hash,(token,order)) in checkedOrders)
            {
                Write("""
                    INSERT INTO purchase(hash,owner,secret,status,product,paid) VALUES($0,$1,$2,$3,$4,$5)
                    ON CONFLICT(hash) DO UPDATE SET secret=excluded.secret,status=excluded.status,
                    product=excluded.product,paid=excluded.paid
                    """,hash,account.Id,protector.Protect(token),(int)order.State,(int)order.Product,order.Expires.ToUnixTimeSeconds());
                if(order.IsEntitled(Now)&&order.ReplacedToken is {Length:>0} old)replaced.Add(Fingerprint(old));
            }
            foreach(var hash in replaced)
                Write("""
                    INSERT INTO purchase(hash,owner,status,product,paid,disabled) VALUES($0,$1,$2,0,0,1)
                    ON CONFLICT(hash) DO UPDATE SET secret=NULL,disabled=1
                    """,hash,account.Id,(int)Subscription.Revoked);
        });
        // Entitlement committed before acknowledgement. A failed callback is
        // retried on the next sync using the same protected purchase token.
        foreach(var (hash,(token,order)) in checkedOrders)
            if(!replaced.Contains(hash)&&order.NeedsAcknowledgement&&order.IsEntitled(Now))
                await market.AcknowledgeAsync(token,order.Product,ct);
        return checkedOrders.Where(x=>!replaced.Contains(x.Key)).Select(x=>x.Value.Order)
            .OrderByDescending(x=>x.IsEntitled(Now)).ThenByDescending(x=>x.Product)
            .ThenByDescending(x=>x.Expires).FirstOrDefault();
    }
    // Called by the backend scheduler only. No public endpoint accepts
    // refund declarations. Retain only a digest bound to a known account.
    public async Task<int> RefreshRefundsAsync(CancellationToken ct=default)
    {
        if(market is not IRefundFeed feed)throw new InvalidOperationException();
        int added=0;
        await foreach(var item in feed.RecentVoids(ct))
        {
            await gate.WaitAsync(ct);
            try
            {
                string hash=Fingerprint(item.Token);
                added+=Write("INSERT OR IGNORE INTO refunded SELECT $0,owner FROM purchase WHERE hash=$1",
                    Fingerprint(hash+"/"+item.Order),hash);
            }
            finally{gate.Release();}
        }
        return added;
    }
    public void Dispose(){db.Dispose();gate.Dispose();}
}
