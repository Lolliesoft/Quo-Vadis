using Diary.Core;
using System.Text.Json;
using Windows.Devices.Geolocation;

namespace PlanMyWeek.Windows;

internal sealed partial class PlannerWindow
{
    private async Task<string> WeatherRequest16(JsonElement c)
    {
        switch(ActionOf(c))
        {
            case "search": return await Weather16.SearchAsync(c);
            case "locate":
                if (test || locked || Hidden || !(ActiveForm == this || ContainsFocus)) return Weather16.NoLocation;
                try
                {
                    // Called once per button press on the foreground UI thread.
                    if(await Geolocator.RequestAccessAsync()!=GeolocationAccessStatus.Allowed)
                        return Weather16.NoLocation;
                    var locator=new Geolocator { DesiredAccuracy=PositionAccuracy.Default };
                    var result=await locator.GetGeopositionAsync(TimeSpan.FromMinutes(5),TimeSpan.FromSeconds(15));
                    if (IsDisposed || locked || Hidden) return Weather16.NoLocation;
                    var point=result.Coordinate.Point.Position;
                    return Weather16.Approximate(point.Latitude,point.Longitude);
                }
                catch(Exception) { return Weather16.NoLocation; }
            case "alert":
                if(!test && settings.Notifications && settings.RemindersHere && Weather16.Notice(c) is string text)
                {
                    Notify(text);
                    return Weather16.Success;
                }
                return Weather16.Silent;
            case "clear": return Weather16.Success;
            default: return Weather16.Silent;
        }
    }
}
