using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

// The free Geocoding endpoint is for personal use. A commercial distribution
// must route these searches through a licensed service or a self-hosted copy.
// Only a user-submitted query leaves the device, never a saved place label.
public static class Weather16
{
    private static readonly HttpClient Client = new(new HttpClientHandler
    {
        AllowAutoRedirect = false, UseCookies = false, AutomaticDecompression = DecompressionMethods.All
    }) { Timeout = TimeSpan.FromSeconds(10), MaxResponseContentBufferSize = 250_000 };
    private const string Failed = """{"ok":false,"error":"Could not find places. Check the connection or choose a saved location."}""";
    public const string NoLocation = """{"ok":false,"error":"No location available. Check location access in Settings or choose a city."}""";
    public const string Silent = """{"ok":false,"error":"Notification unavailable."}""";
    public const string Success = """{"ok":true}""";

    public static string Approximate(double latitude, double longitude)
    {
        if (!double.IsFinite(latitude) || !double.IsFinite(longitude) ||
            Math.Abs(latitude)>90 || Math.Abs(longitude)>180) return NoLocation;
        // Keep device positions coarser than a manually selected city centre.
        return new JsonObject { ["ok"]=true, ["lat"]=Math.Round(latitude,1), ["lon"]=Math.Round(longitude,1) }.ToJsonString();
    }

    // FSA lookup stays on the device. This avoids sending Canadian codes to a
    // provider that may return a city match for a US ZIP but none for an FSA.
    private static string CanadianArea(string code)
    {
        using var stream=typeof(Weather16).Assembly.GetManifestResourceStream("PlanMyWeek.CA16");
        if (stream==null) return Failed;
        using var input=new StreamReader(stream);
        var matches=new JsonArray();
        while(input.ReadLine() is string line)
        {
            if(!line.StartsWith(code+"\t",StringComparison.Ordinal))continue;
            string[] fields=line.Split('\t');
            if(fields.Length!=4)continue;
            var invariant=System.Globalization.CultureInfo.InvariantCulture;
            matches.Add(new JsonObject{["label"]=fields[1]+" · "+code,
                ["lat"]=double.Parse(fields[2],invariant),["lon"]=double.Parse(fields[3],invariant)});
            break;
        }
        return new JsonObject{["ok"]=true,["places"]=matches}.ToJsonString();
    }

    public static async Task<string> SearchAsync(JsonElement cmd, HttpClient? transport=null)
    {
        if (!cmd.TryGetProperty("query",out var input) || input.ValueKind!=JsonValueKind.String ||
            input.GetString()?.Trim() is not { Length: >=2 and <=80 } text ||
            text.Any(ch=>!char.IsLetterOrDigit(ch) && !" .,-’'".Contains(ch)))
            return """{"ok":false,"error":"Enter a city, postal code or ZIP code."}""";

        // Search at area level. Canadian GeoNames records use the first three
        // characters. Never send a Canadian local delivery unit or ZIP+4.
        var compact=text.Replace(" ","").Replace("-","");
        string country="";
        if ((compact.Length==3 || compact.Length==6) && compact.Where((c,i)=>i%2==0
                ? !char.IsAsciiLetter(c) : !char.IsAsciiDigit(c)).Any()==false)
        {
            return CanadianArea(compact[..3].ToUpperInvariant());
        }
        else if (compact.Length is 5 or 9 && compact.All(char.IsAsciiDigit))
        {
            text=compact[..5];
            country="&countryCode=US";
        }
        try
        {
            using var request=new HttpRequestMessage(HttpMethod.Get,
                "https://geocoding-api.open-meteo.com/v1/search?name="+Uri.EscapeDataString(text)+country+"&count=8&language=en&format=json");
            request.Headers.UserAgent.ParseAdd("PlanMyWeek (+https://github.com/Lolliesoft/Quo-Vadis)");
            using var response=await (transport??Client).SendAsync(request).ConfigureAwait(false);
            if (!response.IsSuccessStatusCode) return Failed;
            using var doc=JsonDocument.Parse(await response.Content.ReadAsStreamAsync().ConfigureAwait(false));
            var places=new JsonArray();
            if(doc.RootElement.TryGetProperty("results",out var results))
                foreach(var p in results.EnumerateArray())
                {
                    string Part(string key)=>p.TryGetProperty(key,out var s)&&s.ValueKind==JsonValueKind.String&&
                        s.GetString()?.Trim() is {Length:>0 and <=90} t&&!t.Any(char.IsControl)?t:"";
                    if(Part("name").Length==0 || !p.TryGetProperty("latitude",out var la) ||
                        !p.TryGetProperty("longitude",out var lo) || !la.TryGetDouble(out var lat) || !lo.TryGetDouble(out var lon) ||
                        !double.IsFinite(lat) || !double.IsFinite(lon) || Math.Abs(lat)>90 || Math.Abs(lon)>180)continue;
                    var name=string.Join(", ",new[]{Part("name"),Part("admin1"),Part("country_code")}
                        .Where(v=>v.Length>0).Distinct(StringComparer.OrdinalIgnoreCase));
                    places.Add(new JsonObject { ["label"]=name,["lat"]=Math.Round(lat,2),["lon"]=Math.Round(lon,2) });
                    if (places.Count==8) break;
                }
            return new JsonObject {["ok"]=true,["places"]=places}.ToJsonString();
        }
        catch(Exception ex) when(ex is HttpRequestException or OperationCanceledException or JsonException or InvalidOperationException or IOException)
        {
            return Failed;
        }
    }

    // Native alerts contain neither place names nor exact location or diary text.
    public static string? Notice(JsonElement cmd)
    {
        if (!cmd.TryGetProperty("kind",out var kind)||kind.ValueKind!=JsonValueKind.String)return null;
        var description=kind.GetString() switch {
            "thunder"=>"Thunderstorms", "snow"=>"Heavy snow", "rain"=>"Heavy rain", "wind"=>"Strong winds",
            "heat"=>"High temperatures", "cold"=>"Low temperatures", _=>null };
        return description==null ? null : description+" possible in the next 24 hours. Check your local forecast.";
    }
}
