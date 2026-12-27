using System.Globalization;
using System.Text.Json;
using Android.App;
using Android.Appwidget;
using Android.Content;
using Android.Content.Res;
using Android.Widget;
using Diary.Core;
using WidgetColor = Android.Graphics.Color;

namespace QuoVadis;

[BroadcastReceiver(Name = "com.lolliesoft.quovadis.DiaryWidget", Label = "Quo Vadis", Enabled = true, Exported = false)]
[IntentFilter(new[] { "android.appwidget.action.APPWIDGET_UPDATE" })]
[MetaData("android.appwidget.provider", Resource = "@xml/diary_widget_info")]
public sealed class DiaryWidget : BroadcastReceiver
{
    private static readonly string[] Light = ["#104C69", "#590632", "#590632", "#064C48", "#17345C", "#493267",
        "#294936", "#38553C", "#25272C", "#984D3E", "#880425", "#001EFF"];
    private static readonly string[] Dark = ["#6EDDD7", "#FFB4C1", "#F9CED3", "#95DFC9", "#88C8EF", "#D0B6EE",
        "#BAD5A5", "#FFF5DE", "#D8B471", "#F4BE9F", "#F3E600", "#00FFFF"];
    private static Context App => Android.App.Application.Context;
    private static ComponentName Component => new(App, Java.Lang.Class.FromType(typeof(DiaryWidget)));
    private static readonly object WidgetGate = new();
    private const string VoicePermit = "quickVoicePermit";

    // The launcher activity is exported. A hand-written VIEW intent must not
    // be able to trigger dictation. Only issue this extra to the widget.
    private static string VoiceToken()
    {
        var token = Preferences.Default.Get(VoicePermit, "");
        if (token.Length > 0) return token;
        token = Guid.NewGuid().ToString("N");
        Preferences.Default.Set(VoicePermit, token);
        return token;
    }

    internal static bool IsVoiceTap(Intent intent)
    {
        try
        {
            return intent.GetStringExtra(VoicePermit) is { Length: 32 } token &&
                token == Preferences.Default.Get(VoicePermit, "");
        }
        catch (Exception) { return false; }
    }

    private static void Shortcut(RemoteViews views, int view, string key)
    {
        using var launch = new Intent(App, typeof(MainActivity));
        launch.SetAction(AndroidReminders.Open + key);
        launch.SetFlags(ActivityFlags.ClearTop | ActivityFlags.SingleTop);
        if (key == "voice") launch.PutExtra(VoicePermit, VoiceToken());
        using var tap = PendingIntent.GetActivity(App, 712, launch, PendingIntentFlags.UpdateCurrent | PendingIntentFlags.Immutable);
        views.SetOnClickPendingIntent(view, tap);
    }

    internal static bool Pin()
    {
        if (!OperatingSystem.IsAndroidVersionAtLeast(26)) return false;
        var manager = AppWidgetManager.GetInstance(App);
        using var component = Component;
        return manager?.IsRequestPinAppWidgetSupported == true && manager.RequestPinAppWidget(component, null, null);
    }

    public override void OnReceive(Context? context, Intent? intent)
    {
        // Even if the diary is closed, redraw from the local records on each update.
        var pending = GoAsync();
        _ = Task.Run(() =>
        {
            try { Refresh(IPlatformApplication.Current!.Services.GetRequiredService<DiaryStore>()); }
            finally { pending?.Finish(); }
        });
    }

    internal static void Refresh(DiaryStore store)
    {
        try
        {
            lock (WidgetGate)
            {
                var manager = AppWidgetManager.GetInstance(App);
                using var component = Component;
                if (manager?.GetAppWidgetIds(component) is not { Length: > 0 } ids) return;
                using var views = new RemoteViews(App.PackageName, Resource.Layout.diary_widget);
                Shortcut(views, Resource.Id.diary_frame, "today");
                Shortcut(views, Resource.Id.diary_quick, "quick");
                Shortcut(views, Resource.Id.diary_voice, "voice");

                try { Populate(views, store); }
                catch (Exception ex)
                {
                    // Never leave a stale diary entry displayed on a failed or private update.
                    Android.Util.Log.Warn("QuoVadis", "Widget data unavailable: " + ex.GetType().Name);
                    views.SetTextViewText(Resource.Id.diary_agenda, "Open Quo Vadis to refresh your diary");
                    views.SetTextViewText(Resource.Id.diary_summary, "Quo Vadis");
                }
                manager.UpdateAppWidget(ids, views);
            }
        }
        catch (Exception ex)
        {
            Android.Util.Log.Warn("QuoVadis", "Widget refresh failed: " + ex.GetType().Name);
        }
    }

    private static void Populate(RemoteViews views, DiaryStore store)
    {
        using var document = JsonDocument.Parse(store.GetPreferences());
        var p = document.RootElement;
        string? Option(string key) => p.TryGetProperty(key, out var property) && property.ValueKind == JsonValueKind.String
            ? property.GetString() : null;
        var scheme = p.TryGetProperty("scheme", out var index) && index.TryGetInt32(out var n) && n >= 0 && n < Light.Length ? n : 0;
        var dark = Option("mode") switch
        {
            "Light" => false,
            "Dark" => true,
            _ => (Android.Content.Res.Resources.System?.Configuration?.UiMode & UiMode.NightMask) == UiMode.NightYes
        };
        var accent = WidgetColor.ParseColor(dark ? Dark[scheme] : Light[scheme]);
        views.SetInt(Resource.Id.diary_frame, "setBackgroundResource",
            dark ? Resource.Drawable.diary_widget_dark : Resource.Drawable.diary_widget_light);
        views.SetTextColor(Resource.Id.diary_day, accent);
        views.SetTextColor(Resource.Id.diary_heading, accent);
        views.SetTextColor(Resource.Id.diary_summary, accent);
        views.SetTextColor(Resource.Id.diary_quick, accent);
        views.SetTextColor(Resource.Id.diary_agenda, WidgetColor.ParseColor(dark ? "#FFFBFE" : "#261C28"));

        var style = Option("widget") switch { "Dominant" => "Dominant", "This week" => "This week", _ => "Today" };
        bool weekly = style == "This week";
        bool hide = DiaryProtection.PrivateWidget ||
            (p.TryGetProperty("widgetPrivate", out var privacy) && privacy.ValueKind == JsonValueKind.True);
        var today = DateOnly.FromDateTime(DateTime.Now);
        var start = weekly ? today.AddDays(-(((int)today.DayOfWeek + 6) % 7)) : today;
        var end = weekly ? start.AddDays(6) : today;
        var items = store.ReadRange(start, end)
            .Where(e => !e.Carried && !e.Done && (e.Key.EndsWith("/priority", StringComparison.Ordinal)
                || (e.Key.Length == 16 && e.Key[13] == ':')))
            .OrderBy(e => e.Key, StringComparer.Ordinal).ToList();
        var appointments = items.Count(e => e.Key.Length == 16);
        var marked = items.Count(e => e.Priority || e.Key.EndsWith("/priority", StringComparison.Ordinal));
        var dayKey = today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var away = !hide && !weekly && p.TryGetProperty("breaks", out var vacations) &&
            vacations.ValueKind == JsonValueKind.Array && vacations.EnumerateArray().Any(v =>
                v.ValueKind == JsonValueKind.Array && v.GetArrayLength() == 2 &&
                string.CompareOrdinal(v[0].GetString(), dayKey) <= 0 && string.CompareOrdinal(v[1].GetString(), dayKey) >= 0);

        string date = weekly ? start.ToString("d MMM", CultureInfo.InvariantCulture) + " – " + end.ToString("d MMM", CultureInfo.InvariantCulture)
            : today.ToString("ddd d MMM", CultureInfo.InvariantCulture);
        views.SetTextViewText(Resource.Id.diary_heading, style + (away ? " · Vacation" : ""));
        views.SetTextViewText(Resource.Id.diary_day, date);

        static string Count(int number, string noun) => $"{number} {noun}" + (number == 1 ? "" : "s");
        var summary = style == "Dominant" ? Count(marked, "open item") : $"{marked} Dominant";
        string body;
        if (hide)
        {
            body = style == "Dominant" ? summary : Count(appointments, "appointment");
            if (style == "Dominant") summary = "Details hidden";
        }
        else if (weekly)
        {
            var days = Enumerable.Range(0, 7).Select(start.AddDays);
            body = string.Join("  ", days.Select(d => d == today ? $"[{d.Day}]" : d.Day.ToString(CultureInfo.InvariantCulture))) +
                "\n" + Count(appointments, "appointment");
        }
        else
        {
            var visible = items.Where(e => style == "Dominant"
                ? e.Priority || e.Key.EndsWith("/priority", StringComparison.Ordinal) : e.Key.Length == 16).ToList();
            if (visible.Count == 0) body = style == "Dominant" ? "No open Dominant items" : "No appointments today";
            else
            {
                var lines = visible.Take(3).Select(e =>
                    (e.Key.Length == 16 ? e.Key[11..] + "   " : "○   ") + e.Text.Replace('\n', ' ').Replace('\r', ' '));
                body = string.Join("\n", lines);
                if (visible.Count > 3) summary = $"+{visible.Count - 3} more · " + summary;
            }
        }
        views.SetTextViewText(Resource.Id.diary_agenda, body);
        views.SetTextViewText(Resource.Id.diary_summary, summary);
    }
}
