using Android.App;
using Android.Content;
using Android.Content.PM;
using Android.OS;
using Android.Views;
using AndroidX.Activity;

namespace QuoVadis;

[Activity(Theme = "@style/Maui.SplashTheme", MainLauncher = true, LaunchMode = LaunchMode.SingleTop,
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
        var action = intent?.Action;
        if (action is not { Length: < 80 } || !action.StartsWith(AndroidReminders.Open, StringComparison.Ordinal) ||
            intent!.Flags.HasFlag(Android.Content.ActivityFlags.LaunchedFromHistory)) return;
        var key = action[AndroidReminders.Open.Length..];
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
        if (diaryGate.Covered || Page is not { IsDiaryReady: true } page) return;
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
