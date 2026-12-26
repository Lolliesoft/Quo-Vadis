using Android.App;
using Android.Content.PM;
using Android.OS;
using Android.Views;
using AndroidX.Activity;

namespace QuoVadis;

[Activity(Theme = "@style/Maui.SplashTheme", MainLauncher = true, LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize,
    ConfigurationChanges = ConfigChanges.ScreenSize | ConfigChanges.Orientation | ConfigChanges.UiMode |
                           ConfigChanges.ScreenLayout | ConfigChanges.SmallestScreenSize | ConfigChanges.Density)]
public class MainActivity : MauiAppCompatActivity
{
    protected override void OnCreate(Bundle? savedInstanceState)
    {
        base.OnCreate(savedInstanceState);
        OnBackPressedDispatcher.AddCallback(this, new DiaryBack(this));
    }

    private sealed class DiaryBack(MainActivity activity) : OnBackPressedCallback(true)
    {
        private bool busy;

        public override async void HandleOnBackPressed()
        {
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
