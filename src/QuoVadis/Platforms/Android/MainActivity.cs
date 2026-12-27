using Android.App;
using Android.Content;
using Android.Content.PM;
using Android.OS;
using Android.Views;
using AndroidX.Activity;

namespace QuoVadis;

[IntentFilter(new[] { Android.Content.Intent.ActionSend },
    Categories = new[] { Android.Content.Intent.CategoryDefault }, DataMimeType = "text/plain")]
[Activity(Name = "com.lolliesoft.quovadis.MainActivity", Theme = "@style/Maui.SplashTheme", Exported = true, LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize,
    ConfigurationChanges = ConfigChanges.ScreenSize | ConfigChanges.Orientation | ConfigChanges.UiMode |
                           ConfigChanges.ScreenLayout | ConfigChanges.SmallestScreenSize | ConfigChanges.Density)]
public partial class MainActivity : MauiAppCompatActivity
{
    private const string Asked = "askedPostNotifications";
    private string? target;
    private static DiaryPage? Page =>
        Microsoft.Maui.Controls.Application.Current?.Windows.FirstOrDefault()?.Page as DiaryPage;

    protected override void OnCreate(Bundle? savedInstanceState)
    {
        if (savedInstanceState == null) ReadTarget(Intent);
        base.OnCreate(savedInstanceState);
        InitializeDiaryLock();
        OnBackPressedDispatcher.AddCallback(this, new DiaryBack(this));
    }

    private void ReadTarget(Intent? intent)
    {
        if (intent is null || intent.Flags.HasFlag(Android.Content.ActivityFlags.LaunchedFromHistory)) return;
        if (intent.Action == Android.Content.Intent.ActionSend && intent.Type == "text/plain")
        {
            // Treat a share as an unsaved draft only. Never use incoming text
            // as a route or pass it through the JS evaluation callback.
            try
            {
                sharedText = intent.GetCharSequenceExtra(Android.Content.Intent.ExtraText);
                target = "shared";
            }
            catch (Exception) { sharedText = null; }
            return;
        }
        var action = intent.Action;
        if (action is not { Length: < 80 } || !action.StartsWith(AndroidReminders.Open, StringComparison.Ordinal)) return;
        var key = action[AndroidReminders.Open.Length..];
        // Only the widget's immutable intent may launch the microphone directly.
        if (key == "voice" && !DiaryWidget.IsVoiceTap(intent)) key = "quick";
        if (key != "test") target = key;
    }

    protected override void OnNewIntent(Intent? intent)
    {
        base.OnNewIntent(intent);
        ReadTarget(intent);
        ResumeDiary();
    }

    protected override void OnResume()
    {
        base.OnResume();
        Weekfold.DecorateTask();
        ResumeDiaryLock();
        ResumeDiary();
    }

    protected override void OnPause()
    {
        PauseDiaryLock();
        base.OnPause();
    }

    public override void OnRequestPermissionsResult(int requestCode, string[] permissions,
        [Android.Runtime.GeneratedEnum] Permission[] grantResults)
    {
        base.OnRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == CalendarPermission)
            calendarAccess?.TrySetResult(grantResults is [Permission.Granted, ..]);
        if (requestCode == 2027) ResumeDiary();
    }

    internal void DiaryOpened()
    {
        BackupScheduler.Refresh();
        if (OperatingSystem.IsAndroidVersionAtLeast(33) && !Preferences.Default.Get(Asked, false))
        {
            Preferences.Default.Set(Asked, true);
            if (CheckSelfPermission(Android.Manifest.Permission.PostNotifications) != Permission.Granted)
                RequestPermissions([Android.Manifest.Permission.PostNotifications], 2027);
        }
        ResumeDiary();
    }

    private async void ResumeDiary()
    {
        if (!diaryGate.Foreground || diaryGate.Covered || Page is not { IsDiaryReady: true } page) return;
        var key = target;
        target = null;
        try
        {
            await page.ResumeDiaryAsync(key);
            await Task.Run(() => AndroidReminders.Current.Refresh());
        }
        catch (Exception ex)
        {
            Android.Util.Log.Warn("QuoVadis", "Unable to resume reminders: " + ex.GetType().Name);
        }
    }

    private sealed class DiaryBack(MainActivity activity) : OnBackPressedCallback(true)
    {
        private bool busy;

        public override async void HandleOnBackPressed()
        {
            if (activity.diaryGate.Covered)
            {
                activity.MoveTaskToBack(true);
                return;
            }
            if (busy) return;
            busy = true;
            try
            {
                var window = Microsoft.Maui.Controls.Application.Current?.Windows.FirstOrDefault();
                if (window?.Page is DiaryPage page && await page.HandleBackAsync()) return;
                activity.MoveTaskToBack(true);
            }
            finally { busy = false; }
        }
    }
}
