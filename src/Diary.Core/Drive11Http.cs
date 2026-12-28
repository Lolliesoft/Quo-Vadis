using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

public sealed partial class Drive11
{
    // Redirects are deliberately disabled. A 308 from a resumable upload
    // carries a byte range, not an instruction to forward the bearer token.
    private static readonly HttpClient Standard=new(new HttpClientHandler
        { AllowAutoRedirect=false, UseCookies=false }) { Timeout=TimeSpan.FromSeconds(80) };
    private const string AboutUrl=Api+"about?fields=user(permissionId),storageQuota(usage,limit)";
    private string? bearer;

    private sealed record Reply(int Status,byte[] Body,string? Range,Uri? Location,string? ETag)
    {
        internal JsonElement Json()
        {
            using var json=JsonDocument.Parse(Body);
            if(json.RootElement.ValueKind!=JsonValueKind.Object) throw new DriveException11("corrupt");
            return json.RootElement.Clone();
        }
    }

    private static StringContent Metadata(JsonObject meta) =>
        new(meta.ToJsonString(),Encoding.UTF8,"application/json");
    private static string Reason(byte[] body)
    {
        try
        {
            using var doc=JsonDocument.Parse(body);
            var root=doc.RootElement;
            if (root.ValueKind==JsonValueKind.Object && root.TryGetProperty("error",out var error) &&
                error.ValueKind==JsonValueKind.Object && error.TryGetProperty("errors",out var list) &&
                list.ValueKind==JsonValueKind.Array && list.GetArrayLength()>0) return Field(list[0],"reason");
        }
        catch (JsonException) { }
        return "";
    }
    private static DriveException11 Error(int status,string reason,int after) => new(status switch
    {
        401 => "auth",
        403 when reason is "rateLimitExceeded" or "userRateLimitExceeded" or "sharingRateLimitExceeded" => "rate",
        403 when reason is "storageQuotaExceeded" or "teamDriveFileLimitExceeded" or "activeItemCreationLimitExceeded" => "quota",
        403 => "permission",
        404 or 410 => "missing",
        409 or 412 => "conflict",
        429 => "rate",
        408 or >=500 and <=599 => "offline",
        _ => "corrupt"
    },after);

    internal static async Task<byte[]> Limited(HttpContent content,int cap,CancellationToken ct)
    {
        long? length=content.Headers.ContentLength;
        if (length>cap) throw new DriveException11("limit");
        using var source=await content.ReadAsStreamAsync(ct).ConfigureAwait(false);
        if (length is long known)
        {
            var data=new byte[(int)known];
            await source.ReadExactlyAsync(data,ct).ConfigureAwait(false);
            if(await source.ReadAsync(new byte[1],ct)!=0) throw new DriveException11("limit");
            return data;
        }
        using var buffer=new MemoryStream();
        var block=new byte[32768];
        int count;
        while((count=await source.ReadAsync(block,ct).ConfigureAwait(false))>0)
        {
            if(buffer.Length+count>cap) throw new DriveException11("limit");
            buffer.Write(block,0,count);
        }
        return buffer.ToArray();
    }
    private static bool Allowed(Uri u) =>
        u.IsAbsoluteUri && u.Scheme==Uri.UriSchemeHttps && u.IsDefaultPort && u.UserInfo=="" &&
        u.Host=="www.googleapis.com" && u.Fragment=="" &&
        (u.AbsolutePath.StartsWith("/drive/v3/",StringComparison.Ordinal) || u.AbsolutePath=="/upload/drive/v3/files");

    private async Task<Reply> Once(HttpMethod method,string address,Func<HttpContent>? content,int cap,
        bool allowConflict,bool session,long length,string? match,CancellationToken ct)
    {
        if(!Uri.TryCreate(address,UriKind.Absolute,out var uri) || !Allowed(uri))
            throw new DriveException11("permission");
        using var request=new HttpRequestMessage(method,uri);
        request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",bearer);
        if(match!=null) request.Headers.IfMatch.Add(EntityTagHeaderValue.Parse(match));
        if(length>0)
        {
            request.Headers.Add("X-Upload-Content-Type",Binary);
            request.Headers.Add("X-Upload-Content-Length",length.ToString(System.Globalization.CultureInfo.InvariantCulture));
        }
        if(content!=null) request.Content=content();
        using var timeout=CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(90));
        try
        {
            using var response=await (http??Standard).SendAsync(request,HttpCompletionOption.ResponseHeadersRead,timeout.Token)
                .ConfigureAwait(false);
            int status=(int)response.StatusCode;
            if(status is not (200 or 201) && !(allowConflict && status==409) && !(session && status==308))
            {
                var details=status==403 ? await Limited(response.Content,64*1024,timeout.Token) : [];
                var retry=response.Headers.RetryAfter;
                int delay=(int)Math.Clamp(Math.Ceiling((retry?.Delta ??
                    (retry?.Date-DateTimeOffset.UtcNow) ?? TimeSpan.Zero).TotalSeconds),0,86400);
                throw Error(status,Reason(details),delay);
            }
            var body=await Limited(response.Content,cap,timeout.Token).ConfigureAwait(false);
            return new(status,body,response.Headers.TryGetValues("Range",out var ranges)?ranges.FirstOrDefault():null,
                response.Headers.Location,response.Headers.ETag?.ToString());
        }
        catch (DriveException11) {throw;}
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) {throw new DriveException11("offline");}
        catch (Exception e) when (e is IOException or HttpRequestException) {throw new DriveException11("offline");}
    }

    private async Task GetToken(bool refresh,CancellationToken ct)
    {
        bearer=null;
        try
        {
            string? value=await accessToken(refresh,ct).ConfigureAwait(false);
            if(string.IsNullOrWhiteSpace(value) || value.Any(char.IsControl)) throw new DriveException11("auth");
            bearer=value;
            if(Account!=null)
            {
                // A native account switch during reauthorization may never
                // redirect an already active upload to another user's Drive.
                var about=await Once(HttpMethod.Get,AboutUrl,null,65536,false,false,0,null,ct);
                if(ParseAccount(about.Json()).Id!=Account.Id) throw new DriveException11("account");
            }
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) {bearer=null;throw;}
        catch (DriveException11) {bearer=null;throw;}
        catch (Exception) {bearer=null;throw new DriveException11("auth");}
    }
    private static Task Delay(int attempt,int seconds,CancellationToken token) => Task.Delay(
        TimeSpan.FromMilliseconds(Math.Max(seconds*1000,(1000<<attempt)+Random.Shared.Next(200))),token);

    private async Task<Reply> Send(HttpMethod method,string address,CancellationToken ct,Func<HttpContent>? content=null,
        int cap=2*1024*1024,bool allowConflict=false,bool session=false,long length=0,string? match=null,bool retry=true)
    {
        bool refreshed=false;
        int attempt=0;
        while(true)
        {
            ct.ThrowIfCancellationRequested();
            if(bearer==null) await GetToken(false,ct);
            try {return await Once(method,address,content,cap,allowConflict,session,length,match,ct);}
            catch(DriveException11 e) when(e.Code=="auth" && !refreshed)
            {
                refreshed=true;
                await GetToken(true,ct);
            }
            catch(DriveException11 e) when(e.Retry && retry && attempt<2 && e.RetryAfterSeconds<=8)
            {
                await Delay(attempt++,e.RetryAfterSeconds,ct);
            }
        }
    }
}
