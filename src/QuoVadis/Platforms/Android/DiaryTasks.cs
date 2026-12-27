using Android.App;
using Android.Content;
using Android.Content.PM;
using Android.OS;
using Android.Views;

namespace QuoVadis;

// Resolve widget and notification taps at tap time. A PendingIntent created
// before a colour change must still resume the current editor and lock gate.
// Keep this path private, separate from the exported launcher and share sheet.
[Activity(Name = "com.lolliesoft.quovadis.DiaryRoute", Exported = false, NoHistory = true,
    ExcludeFromRecents = true, TaskAffinity = "com.lolliesoft.quovadis.launcher", Theme = "@android:style/Theme.NoDisplay")]
public sealed class DiaryRoute : Activity
{
    protected override void OnCreate(Bundle? state)
    {
        base.OnCreate(state);
        try
        {
            using var diary = DiaryTasks.Open(this);
            diary.SetAction(Intent?.Action);
            if (Intent?.Extras is { } extras) diary.PutExtras(extras);
            StartActivity(diary);
        }
        finally { Finish(); }
    }
}

internal static class DiaryTasks
{
    internal const ConfigChanges Changes = ConfigChanges.ScreenSize | ConfigChanges.Orientation | ConfigChanges.UiMode |
                                           ConfigChanges.ScreenLayout | ConfigChanges.SmallestScreenSize | ConfigChanges.Density;

    // Main thread only. A live diary always takes precedence over the saved
    // palette. A replacement is allowed solely on leaving the colour picker.
    private static WeakReference<MainActivity>? active;
    private static WeakReference<MainActivity>? replacing;
    private static string? position;
    private const string Reopen = "com.lolliesoft.quovadis.reopen";

    internal static Intent Open(Context context)
    {
        var root = active?.TryGetTarget(out var current) == true && !current.IsFinishing && !current.IsDestroyed
            ? current.GetType() : Weekfold.Root(context);
        return new Intent(context, root).AddFlags(ActivityFlags.NewTask | ActivityFlags.SingleTop);
    }

    internal static void Attach(MainActivity activity)
    {
        active = new(activity);
        if (activity.Intent?.GetBooleanExtra(Reopen, false) != true || replacing is null) return;
        activity.Intent.RemoveExtra(Reopen);
        activity.DiaryPosition = position;
        position = null;
    }

    internal static void Refresh(MainActivity activity, string view)
    {
        if (!activity.CanChangeTask || replacing != null || view.Length > 512) return;
        var root = Weekfold.Root(activity);
        if (activity.GetType() == root) return;
        using var next = new Intent(activity, root);
        next.AddFlags(ActivityFlags.NewTask | ActivityFlags.MultipleTask | ActivityFlags.PreviousIsTop | ActivityFlags.NoAnimation);
        next.PutExtra(Reopen, true);
        replacing = new(activity);
        position = view;
        try { activity.StartActivity(next); }
        catch (Exception error)
        {
            replacing = null;
            position = null;
            Android.Util.Log.Warn("PlanMyWeek", "Recent apps will refresh on next launch: " + error.GetType().Name);
        }
    }

    // Do not retire the previous card until the new diary has loaded its
    // committed entries. Never finish an unrelated or current task.
    internal static void Ready(MainActivity activity)
    {
        if (activity.DiaryPosition == null) return;
        activity.DiaryPosition = null;
        var previous = replacing;
        replacing = null;
        if (previous?.TryGetTarget(out var old) == true && !old.IsFinishing && !old.IsDestroyed &&
            old.TaskId != activity.TaskId)
            old.FinishAndRemoveTask();
    }
}

public partial class MainActivity
{
    internal string? DiaryPosition { get; set; }
    internal bool CanChangeTask => IsTaskRoot && !IsFinishing && !IsDestroyed && !IsInMultiWindowMode &&
        diaryGate.Foreground && !diaryGate.Covered && !protection.Enabled && target == null && pendingDocument == null &&
        pendingSpeech == null && pendingBackupFolder == null && calendarAccess == null && driveDialog == null;
}

// Some launchers display the actual task root's icon in the overview.
// These activities are private and do not create extra home-screen icons.
[Activity(Name = "com.lolliesoft.quovadis.task.DarkPlum", Exported = false,
    Icon = "@drawable/launcher_dark_plum", RoundIcon = "@drawable/launcher_dark_plum",
    Theme = "@style/Maui.SplashTheme", LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize, ConfigurationChanges = DiaryTasks.Changes)]
public sealed class DarkPlumActivity : MainActivity { }

[Activity(Name = "com.lolliesoft.quovadis.task.SoftBlush", Exported = false,
    Icon = "@drawable/launcher_soft_blush", RoundIcon = "@drawable/launcher_soft_blush",
    Theme = "@style/Maui.SplashTheme", LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize, ConfigurationChanges = DiaryTasks.Changes)]
public sealed class SoftBlushActivity : MainActivity { }

[Activity(Name = "com.lolliesoft.quovadis.task.DeepTeal", Exported = false,
    Icon = "@drawable/launcher_deep_teal", RoundIcon = "@drawable/launcher_deep_teal",
    Theme = "@style/Maui.SplashTheme", LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize, ConfigurationChanges = DiaryTasks.Changes)]
public sealed class DeepTealActivity : MainActivity { }

[Activity(Name = "com.lolliesoft.quovadis.task.MidnightBlue", Exported = false,
    Icon = "@drawable/launcher_midnight_blue", RoundIcon = "@drawable/launcher_midnight_blue",
    Theme = "@style/Maui.SplashTheme", LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize, ConfigurationChanges = DiaryTasks.Changes)]
public sealed class MidnightBlueActivity : MainActivity { }

[Activity(Name = "com.lolliesoft.quovadis.task.RoyalPurple", Exported = false,
    Icon = "@drawable/launcher_royal_purple", RoundIcon = "@drawable/launcher_royal_purple",
    Theme = "@style/Maui.SplashTheme", LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize, ConfigurationChanges = DiaryTasks.Changes)]
public sealed class RoyalPurpleActivity : MainActivity { }

[Activity(Name = "com.lolliesoft.quovadis.task.ForestGreen", Exported = false,
    Icon = "@drawable/launcher_forest_green", RoundIcon = "@drawable/launcher_forest_green",
    Theme = "@style/Maui.SplashTheme", LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize, ConfigurationChanges = DiaryTasks.Changes)]
public sealed class ForestGreenActivity : MainActivity { }

[Activity(Name = "com.lolliesoft.quovadis.task.SageCream", Exported = false,
    Icon = "@drawable/launcher_sage_cream", RoundIcon = "@drawable/launcher_sage_cream",
    Theme = "@style/Maui.SplashTheme", LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize, ConfigurationChanges = DiaryTasks.Changes)]
public sealed class SageCreamActivity : MainActivity { }

[Activity(Name = "com.lolliesoft.quovadis.task.CharcoalGold", Exported = false,
    Icon = "@drawable/launcher_charcoal_gold", RoundIcon = "@drawable/launcher_charcoal_gold",
    Theme = "@style/Maui.SplashTheme", LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize, ConfigurationChanges = DiaryTasks.Changes)]
public sealed class CharcoalGoldActivity : MainActivity { }

[Activity(Name = "com.lolliesoft.quovadis.task.Terracotta", Exported = false,
    Icon = "@drawable/launcher_terracotta", RoundIcon = "@drawable/launcher_terracotta",
    Theme = "@style/Maui.SplashTheme", LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize, ConfigurationChanges = DiaryTasks.Changes)]
public sealed class TerracottaActivity : MainActivity { }

[Activity(Name = "com.lolliesoft.quovadis.task.CyberYellow", Exported = false,
    Icon = "@drawable/launcher_cyber_yellow", RoundIcon = "@drawable/launcher_cyber_yellow",
    Theme = "@style/Maui.SplashTheme", LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize, ConfigurationChanges = DiaryTasks.Changes)]
public sealed class CyberYellowActivity : MainActivity { }

[Activity(Name = "com.lolliesoft.quovadis.task.NeonSynth", Exported = false,
    Icon = "@drawable/launcher_neon_synth", RoundIcon = "@drawable/launcher_neon_synth",
    Theme = "@style/Maui.SplashTheme", LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize, ConfigurationChanges = DiaryTasks.Changes)]
public sealed class NeonSynthActivity : MainActivity { }
