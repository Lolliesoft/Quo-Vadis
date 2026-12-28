using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using PlanMyWeek.Access;

namespace PlanMyWeek.Accounts;

// Explicit opt-in composition. No default URL, development signing key,
// payment emulator, identity fallback or unauthenticated notification endpoint.
public static class AccountEndpoints
{
    public static void MapPlanMyWeekAccounts(this IEndpointRouteBuilder endpoints,IAccountApi accounts)
    {
        ArgumentNullException.ThrowIfNull(accounts);
        endpoints.MapPost("/account/v1/challenge",ctx=>Process(ctx,accounts,false));
        endpoints.MapPost("/account/v1/command",ctx=>Process(ctx,accounts,true));
    }
    public static async Task Process(HttpContext context,IAccountApi accounts,bool command)
    {
        var request=context.Request;
        var response=context.Response;
        var ct=context.RequestAborted;
        response.Headers.CacheControl="no-store";
        if(!request.IsHttps||!HttpMethods.IsPost(request.Method)){response.StatusCode=400;return;}
        try
        {
            if(!command)
            {
                var nonce=await accounts.BeginAsync(ct);
                await response.WriteAsJsonAsync(nonce,Wire.Default.Challenge,null,ct);
                return;
            }
            const int limit=48*1024;
            if(!request.HasJsonContentType()||request.ContentLength>limit){response.StatusCode=400;return;}
            var buffer=new byte[limit+1];
            int count=await request.Body.ReadAtLeastAsync(buffer,buffer.Length,false,ct);
            if(count>limit){response.StatusCode=413;return;}
            var signed=JsonSerializer.Deserialize(buffer.AsSpan(0,count),Wire.Default.SignedCall)??throw new JsonException();
            var result=await accounts.SendAsync(signed,ct);
            await response.WriteAsJsonAsync(result,Wire.Default.Response,null,ct);
        }
        catch(JsonException){response.StatusCode=400;}
        catch(AccessDeniedException){response.StatusCode=401;}
        catch(OperationCanceledException)when(ct.IsCancellationRequested){throw;}
        // Do not pass provider URLs containing purchase tokens or database errors
        // to the client or to default exception pages.
        catch(Exception)when(!response.HasStarted){response.StatusCode=503;}
    }
}
