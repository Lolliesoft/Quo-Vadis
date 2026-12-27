using Android.App;
using Android.Content;
using Android.Content.PM;
using Android.OS;
using Android.Util;
using NativeApplication = Android.App.Application;
using NativeColor = Android.Graphics.Color;

namespace QuoVadis;

// Switching a launcher alias must never close or recreate a diary editor.
[Activity(Name = "com.lolliesoft.quovadis.LauncherActivity")]
public sealed class LauncherActivity : Activity
{
    protected override void OnCreate(Bundle? state)
    {
        base.OnCreate(state);
        try
        {
            using var diary = DiaryTasks.Open(this);
            var action = Intent?.Action;
            if (action == Intent.ActionSend && Intent?.Type == "text/plain")
            {
                diary.SetAction(action);
                diary.SetType("text/plain");
                try { diary.PutExtra(Intent.ExtraText, Intent.GetCharSequenceExtra(Intent.ExtraText)); }
                catch (Exception) { return; }
            }
            else if (action == AndroidReminders.Open + "todo" || action == AndroidReminders.Open + "dominant"
                || action == AndroidReminders.Open + "upcoming")
                diary.SetAction(action);
            StartActivity(diary);
        }
        finally { Finish(); }
    }
}

internal static class Weekfold
{
    private static readonly (Type Root, string Component, int Graphic, string Colour)[] Icons =
    [
        (typeof(MainActivity), "crc643a3dd15664f70c6c.MainActivity", Resource.Drawable.launcher_ocean_blue, "#104C69"),
        (typeof(DarkPlumActivity), "com.lolliesoft.quovadis.launcher.dark_plum", Resource.Drawable.launcher_dark_plum, "#590632"),
        (typeof(SoftBlushActivity), "com.lolliesoft.quovadis.launcher.soft_blush", Resource.Drawable.launcher_soft_blush, "#F9CED3"),
        (typeof(DeepTealActivity), "com.lolliesoft.quovadis.launcher.deep_teal", Resource.Drawable.launcher_deep_teal, "#064C48"),
        (typeof(MidnightBlueActivity), "com.lolliesoft.quovadis.launcher.midnight_blue", Resource.Drawable.launcher_midnight_blue, "#17345C"),
        (typeof(RoyalPurpleActivity), "com.lolliesoft.quovadis.launcher.royal_purple", Resource.Drawable.launcher_royal_purple, "#493267"),
        (typeof(ForestGreenActivity), "com.lolliesoft.quovadis.launcher.forest_green", Resource.Drawable.launcher_forest_green, "#294936"),
        (typeof(SageCreamActivity), "com.lolliesoft.quovadis.launcher.sage_cream", Resource.Drawable.launcher_sage_cream, "#FFF5DE"),
        (typeof(CharcoalGoldActivity), "com.lolliesoft.quovadis.launcher.charcoal_gold", Resource.Drawable.launcher_charcoal_gold, "#25272C"),
        (typeof(TerracottaActivity), "com.lolliesoft.quovadis.launcher.terracotta", Resource.Drawable.launcher_terracotta, "#984D3E"),
        (typeof(CyberYellowActivity), "com.lolliesoft.quovadis.launcher.cyber_yellow", Resource.Drawable.launcher_cyber_yellow, "#1C090F"),
        (typeof(NeonSynthActivity), "com.lolliesoft.quovadis.launcher.neon_synth", Resource.Drawable.launcher_neon_synth, "#23183F"),
    ];

    private static volatile int selected = -1;
    internal static int Image(int n) => Icons[n].Graphic;

    // The enabled launcher is available even on the first cold start after
    // upgrading, before SQLite opens and before fingerprint authentication.
    internal static Type Root(Context context)
    {
        int current = selected;
        if (current >= 0) return Icons[current].Root;
        var packages = context.PackageManager!;
        for (int i = 1; i < Icons.Length; i++)
        {
            using var alias = new ComponentName(context.PackageName!, Icons[i].Component);
            if (packages.GetComponentEnabledSetting(alias) == ComponentEnabledState.Enabled) return Icons[i].Root;
        }
        return typeof(MainActivity);
    }

    // The caller serializes refreshes. Only revisit Android's PackageManager
    // when the saved scheme changes or the app process starts.
    internal static void Sync(int scheme)
    {
        if (scheme == selected || (uint)scheme >= Icons.Length) return;
        try
        {
            var context = NativeApplication.Context;
            var packages = context.PackageManager!;
            using var alias = new ComponentName(context.PackageName!, Icons[scheme].Component);
            var change = scheme == 0 ? ComponentEnabledState.Default : ComponentEnabledState.Enabled;
            const ComponentEnableOption flags = ComponentEnableOption.DontKillApp;
            // Always enable the next alias before retiring any other alias.
            // This also cleans up after a process exit halfway through a swap.
            if (packages.GetComponentEnabledSetting(alias) != change)
                packages.SetComponentEnabledSetting(alias, change, flags);
            for (int i = 0; i < Icons.Length; i++)
            {
                if (i == scheme) continue;
                using var old = new ComponentName(context.PackageName!, Icons[i].Component);
                var prior = packages.GetComponentEnabledSetting(old);
                if (prior == ComponentEnabledState.Enabled || i == 0 && prior == ComponentEnabledState.Default)
                    packages.SetComponentEnabledSetting(old, ComponentEnabledState.Disabled, flags);
            }
            selected = scheme;
            MainThread.BeginInvokeOnMainThread(DecorateTask);
        }
        catch (Exception e)
        {
            Log.Warn("PlanMyWeek", "Launcher update unavailable: " + e.GetType().Name);
        }
    }

    internal static void DecorateTask()
    {
        if (Platform.CurrentActivity is not MainActivity activity || activity.IsFinishing || activity.IsDestroyed)
            return;
        try
        {
            int current = selected;
            if (current < 0) current = Array.FindIndex(Icons, item => item.Root == activity.GetType());
            var (root, _, image, shade) = Icons[Math.Max(0, current)];
            var color = NativeColor.ParseColor(shade);
            // While previewing colours, in split screen, or with the lock on,
            // the existing root stays alive. Supply the artwork itself to
            // launchers that only read the task's in-memory or saved icon.
            if (root != activity.GetType() || !OperatingSystem.IsAndroidVersionAtLeast(28))
            {
                using var bitmap = Android.Graphics.BitmapFactory.DecodeResource(activity.Resources, image);
#pragma warning disable CS0618, CA1422
                using var preview = new ActivityManager.TaskDescription("PlanMyWeek", bitmap, color);
#pragma warning restore CS0618, CA1422
                activity.SetTaskDescription(preview);
                return;
            }
            if (OperatingSystem.IsAndroidVersionAtLeast(33))
            {
                using var builder = new ActivityManager.TaskDescription.Builder();
                builder.SetLabel("PlanMyWeek");
                builder.SetIcon(image);
                builder.SetPrimaryColor(color);
                using var description = builder.Build();
                activity.SetTaskDescription(description);
                return;
            }
#pragma warning disable CS0618, CA1422
            using var legacy = new ActivityManager.TaskDescription("PlanMyWeek", image, color);
            activity.SetTaskDescription(legacy);
#pragma warning restore CS0618, CA1422
        }
        catch (Exception e)
        {
            Log.Warn("PlanMyWeek", "Recent task update unavailable: " + e.GetType().Name);
        }
    }
}
