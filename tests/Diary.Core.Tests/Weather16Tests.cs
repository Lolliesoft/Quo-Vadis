using System.Net;
using System.Text.Json;
using Diary.Core;

internal static class Weather16Tests
{
    static void Check(bool pass,string feature)
    {
        if(!pass)throw new InvalidOperationException("Weather 16 "+feature);
    }
    public static void Run()
    {
        using var handler=new WeatherStub();
        using var client=new HttpClient(handler);
        string Search(string value)
        {
            using var command=JsonDocument.Parse(JsonSerializer.Serialize(new{query=value}));
            return Weather16.SearchAsync(command.RootElement,client).GetAwaiter().GetResult();
        }
        Check(Forecast13.IsRequest("""{"op":"weather16","action":"search"}""")&&
            !Forecast13.IsRequest("""{"op":"weather16","action":"locate"}"""),"only remote fetches bypass the command queue");
        Check(Search("https://invalid.test").Contains("false")&&handler.Last==null,"reject invalid search");
        var canadian=Search("k1a 0a6");
        Check(handler.Last==null&&Search("M5V").Contains("Toronto")&&Search("M5V 3A8")==Search("m5v")&&handler.Last==null,"Canadian area offline and full code never transmitted");
        using(var result=JsonDocument.Parse(canadian))
        {
            var places=result.RootElement.GetProperty("places");
            Check(places.GetArrayLength()==1&&places[0].GetProperty("label").GetString()!.StartsWith("Ottawa, ON")&&
                places[0].GetProperty("lat").GetDouble()==45.42&&!canadian.Contains("metadata"),"compact geocoding response");
        }
        Search("00501-1234");Check(handler.Last!.Host=="geocoding-api.open-meteo.com"&&handler.Last.Query.StartsWith("?name=00501&countryCode=US&"),"ZIP+4 privacy");
        Search("Saint John, NB");Check(handler.Last.Query.Contains("Saint%20John%2C%20NB"),"qualifier encoded");
        Search("London");Check(handler.Last.Query.StartsWith("?name=London&count="),"no country assumption for town");
        Check(Search("Missing").Contains("false"),"search unavailable");
        Check(Weather16.Approximate(45.418,-75.721).Contains("45.4")&&
            !Weather16.Approximate(45.418,-75.721).Contains("45.41")&&
            Weather16.Approximate(91,0)==Weather16.NoLocation,"one-time position rounded");
        using var cmd=JsonDocument.Parse("""{"enabled":true,"lat":45.42,"lon":-75.70,"kind":"thunder","name":"Private"}""");
        var forecast=Forecast13.FetchAsync(cmd.RootElement,client).GetAwaiter().GetResult();
        Check(forecast.Contains("\"wind\":19")&&forecast.Contains("\"mm\":15")&&!handler.Last.Query.Contains("Private"),"significant conditions only");
        Check(Weather16.Notice(cmd.RootElement)?.StartsWith("Thunderstorms")==true&&!Weather16.Notice(cmd.RootElement)!.Contains("Private"),"no personal data in alert");
        Console.WriteLine("Passed search input, Canadian and US area lookup, coarse location, weather alert data and privacy.");
    }
    sealed class WeatherStub:HttpMessageHandler
    {
        public Uri? Last;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct)
        {
            Last=request.RequestUri!;
            Check(request.Headers.UserAgent.Count>0&&Last.Scheme=="https","HTTPS and identifiable requests");
            var content = Last.Host=="api.met.no"?
                """{"properties":{"timeseries":[{"time":"2027-01-04T14:00:00Z","data":{"instant":{"details":{"air_temperature":12,"wind_speed":19}},"next_1_hours":{"summary":{"symbol_code":"heavyrain"},"details":{"precipitation_amount":15}}}}]}}""":
                """{"results":[{"name":"Ottawa","admin1":"Ontario","country_code":"CA","latitude":45.424,"longitude":-75.698,"metadata":3},{"name":"Invalid","latitude":900,"longitude":4}]}""";
            return Task.FromResult(new HttpResponseMessage(Last.Query.Contains("Missing")?HttpStatusCode.ServiceUnavailable:HttpStatusCode.OK)
                {Content=new StringContent(content)});
        }
    }
}
