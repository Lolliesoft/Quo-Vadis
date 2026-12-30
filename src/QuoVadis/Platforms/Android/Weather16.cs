using Android.App;
using Android.Content;
using Android.Locations;
using Android.OS;
using AndroidX.Core.App;
using Diary.Core;
using System.Text.Json;

namespace QuoVadis;

public sealed partial class DiaryPage
{
    private async Task<string> WeatherRequest16(JsonElement c)
    {
        switch(c.GetProperty("action").GetString())
        {
            case "search": return await Weather16.SearchAsync(c);
            case "locate": return await MainThread.InvokeOnMainThreadAsync(LocateForWeather16);
            case "alert":
                return Weather16.Notice(c) is string text && WeatherAlert16(text) ? Weather16.Success : Weather16.Silent;
            case "clear":
                try { (Android.App.Application.Context.GetSystemService(Context.NotificationService) as NotificationManager)?.Cancel(5516); }
                catch(Exception) { }
                return Weather16.Success;
            default: return Weather16.Silent;
        }
    }

    // Only ask for the network provider. The built-in MAUI location permission
    // can also ask for GPS access, which is unnecessary for a local forecast.
    private sealed class WeatherPermission16 : Permissions.BasePlatformPermission
    {
        public WeatherPermission16() {}
        public override (string androidPermission,bool isRuntime)[] RequiredPermissions =>
            [(Android.Manifest.Permission.AccessCoarseLocation,true)];
    }
    private sealed class WeatherFix16 : Java.Lang.Object, ILocationListener
    {
        public readonly TaskCompletionSource<string> Result=new(TaskCreationOptions.RunContinuationsAsynchronously);
        public void OnLocationChanged(Android.Locations.Location location) =>
            Result.TrySetResult(Weather16.Approximate(location.Latitude,location.Longitude));
        public void OnProviderDisabled(string provider)=>Result.TrySetResult(Weather16.NoLocation);
        public void OnProviderEnabled(string provider) { }
        public void OnStatusChanged(string? provider,Availability status,Bundle? extras) { }
    }
    private static async Task<string> LocateForWeather16()
    {
        try
        {
            if (Platform.CurrentActivity is not MainActivity owner || !owner.HasWindowFocus ||
                await Permissions.RequestAsync<WeatherPermission16>() != PermissionStatus.Granted)
                return Weather16.NoLocation;
            // The permission result can arrive a frame before OnResume.
            for(int i=0; i<20 && !owner.InForeground11; i++) await Task.Delay(50);
            if (owner != Platform.CurrentActivity || !owner.InForeground11 || owner.DiaryCovered11 ||
                owner.GetSystemService(Context.LocationService) is not LocationManager manager ||
                !manager.IsProviderEnabled(LocationManager.NetworkProvider))return Weather16.NoLocation;
            using var fix=new WeatherFix16();
            try
            {
                manager.RequestLocationUpdates(LocationManager.NetworkProvider,0L,0f,fix,Looper.MainLooper);
                for(int i=0; i<60 && !fix.Result.Task.IsCompleted; i++)
                {
                    if(owner != Platform.CurrentActivity || !owner.InForeground11 || owner.DiaryCovered11)
                        return Weather16.NoLocation;
                    await Task.WhenAny(fix.Result.Task,Task.Delay(250));
                }
                if(!fix.Result.Task.IsCompleted)return Weather16.NoLocation;
                var result = await fix.Result.Task;
                return owner == Platform.CurrentActivity && owner.InForeground11 && !owner.DiaryCovered11
                    ? result : Weather16.NoLocation;
            }
            finally { manager.RemoveUpdates(fix); }
        }
        catch(Exception) { return Weather16.NoLocation; }
    }

    private static bool WeatherAlert16(string text)
    {
        try
        {
            var app=Android.App.Application.Context;
            if (!AndroidReminders.DeviceAlerts11 ||
                app.GetSystemService(Context.NotificationService) is not NotificationManager manager ||
                !manager.AreNotificationsEnabled())return false;
            const string channel="diary.weather16";
            if(OperatingSystem.IsAndroidVersionAtLeast(26))
            {
                using var info=new NotificationChannel(channel,"Weather outlook",NotificationImportance.Default)
                    { Description="Optional reminders about significant conditions in the next day" };
                manager.CreateNotificationChannel(info);
                if(manager.GetNotificationChannel(channel)?.Importance==NotificationImportance.None)return false;
            }
            using var intent=new Intent(app,typeof(DiaryRoute));
            intent.SetFlags(ActivityFlags.SingleTop|ActivityFlags.ClearTop);
            using var tap=PendingIntent.GetActivity(app,5516,intent,PendingIntentFlags.Immutable|PendingIntentFlags.UpdateCurrent);
            using var builder=new NotificationCompat.Builder(app,channel);
            builder.SetSmallIcon(Resource.Drawable.ic_diary);
            builder.SetContentTitle("PlanMyWeek");
            builder.SetContentText(DiaryProtection.HideReminders ? "Diary reminder" : text);
            builder.SetVisibility(NotificationCompat.VisibilityPrivate);
            builder.SetContentIntent(tap);
            builder.SetOnlyAlertOnce(true);
            builder.SetAutoCancel(true);
            builder.SetTimeoutAfter(6*3600000L);
            using var notice=builder.Build();
            manager.Notify(5516,notice);
            return true;
        }
        catch(Exception) { return false; }
    }
}
