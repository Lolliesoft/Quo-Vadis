using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

// Isolated, optional city forecast. No diary path, credentials or device
// location permissions are available to this client.
public static class Forecast13
{
    private static readonly HttpClient Client = new(new HttpClientHandler
    {
        UseCookies = false, AllowAutoRedirect = false, AutomaticDecompression = DecompressionMethods.All
    }) { Timeout = TimeSpan.FromSeconds(10), MaxResponseContentBufferSize = 2_000_000 };
    private const string Unavailable = """{"ok":false,"error":"Weather is unavailable. Your diary still works offline."}""";

    public static bool IsRequest(ReadOnlySpan<char> json)
    {
        if (json.Length > 512 || !json.Contains("weather", StringComparison.Ordinal)) return false;
        try
        {
            using var doc = JsonDocument.Parse(json.ToString());
            return doc.RootElement.ValueKind == JsonValueKind.Object &&
                doc.RootElement.TryGetProperty("op", out var op) &&
                (op.ValueEquals("weather13") || op.ValueEquals("weather16") &&
                    doc.RootElement.TryGetProperty("action",out var action) && action.ValueEquals("search"));
        }
        catch (JsonException) { return false; }
        catch (InvalidOperationException) { return false; }
    }

    public static async Task<string> FetchAsync(JsonElement cmd, HttpClient? transport = null)
    {
        try
        {
            if (!cmd.TryGetProperty("enabled", out var active) || active.ValueKind != JsonValueKind.True ||
                !cmd.GetProperty("lat").TryGetDecimal(out decimal lat) || lat < -90 || lat > 90 ||
                !cmd.GetProperty("lon").TryGetDecimal(out decimal lon) || lon < -180 || lon > 180)
                return Unavailable;
            var path = FormattableString.Invariant($"https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={lat:F2}&lon={lon:F2}");
            using var request = new HttpRequestMessage(HttpMethod.Get, path);
            request.Headers.UserAgent.ParseAdd("PlanMyWeek/0.16.3 (+https://github.com/Lolliesoft/Quo-Vadis)");
            if (cmd.TryGetProperty("modified", out var modified) && modified.ValueKind == JsonValueKind.String &&
                DateTimeOffset.TryParseExact(modified.GetString(),"R",CultureInfo.InvariantCulture,DateTimeStyles.AssumeUniversal,out var since))
                request.Headers.IfModifiedSince = since;
            using var response = await (transport ?? Client).SendAsync(request).ConfigureAwait(false);
            var now = DateTimeOffset.UtcNow;
            var expires = response.Content.Headers.Expires ?? now.AddHours(1);
            if (expires < now.AddMinutes(30)) expires = now.AddMinutes(30);
            var output = new JsonObject { ["ok"] = true, ["expires"] = expires.ToUnixTimeMilliseconds() };
            if (response.StatusCode == HttpStatusCode.NotModified)
            {
                output["unchanged"] = true;
                return output.ToJsonString();
            }
            if (!response.IsSuccessStatusCode) return Unavailable;
            using var doc = JsonDocument.Parse(await response.Content.ReadAsStreamAsync().ConfigureAwait(false));
            var points = new JsonArray();
            foreach (var period in doc.RootElement.GetProperty("properties").GetProperty("timeseries").EnumerateArray())
            {
                var data = period.GetProperty("data");
                var details=data.GetProperty("instant").GetProperty("details");
                if (!details.TryGetProperty("air_temperature", out var temp) ||
                    !temp.TryGetDouble(out var c) || c < -100 || c > 80) continue;
                string? symbol = null;
                foreach (var name in new[] { "next_1_hours", "next_6_hours", "next_12_hours" })
                    if (data.TryGetProperty(name, out var interval) && interval.TryGetProperty("summary", out var summary)
                        && summary.TryGetProperty("symbol_code", out var code)) { symbol = code.GetString(); break; }
                var point=new JsonObject { ["time"] = period.GetProperty("time").GetDateTimeOffset().ToUnixTimeMilliseconds(),
                    ["temp"] = c, ["symbol"] = symbol };
                if (details.TryGetProperty("wind_speed",out var wind) && wind.TryGetDouble(out var speed) && speed is >=0 and <=200)
                    point["wind"]=speed;
                if(data.TryGetProperty("next_1_hours",out var hour) && hour.TryGetProperty("details",out var extra) &&
                    extra.TryGetProperty("precipitation_amount",out var precip) && precip.TryGetDouble(out var mm) && mm is >=0 and <=1000)
                    point["mm"]=mm;
                points.Add(point);
                if (points.Count == 300) break;
            }
            if (points.Count == 0) return Unavailable;
            output["points"] = points;
            output["modified"] = response.Content.Headers.LastModified?.ToString("R", CultureInfo.InvariantCulture);
            return output.ToJsonString();
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or JsonException or FormatException
            or KeyNotFoundException or InvalidOperationException or IOException) { return Unavailable; }
    }
}
