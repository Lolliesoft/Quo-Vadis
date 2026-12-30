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

[BroadcastReceiver(Name = "com.lolliesoft.quovadis.DiaryWidget", Label = "PlanMyWeek", Enabled = true, Exported = false)]
[IntentFilter(new[] { "android.appwidget.action.APPWIDGET_UPDATE" })]
[MetaData("android.appwidget.provider", Resource = "@xml/diary_widget_info")]
public sealed partial class DiaryWidget : BroadcastReceiver
{
    private static readonly string[] Light = ["#104C69", "#590632", "#590632", "#064C48", "#17345C", "#493267",
        "#294936", "#38553C", "#25272C", "#984D3E", "#880425", "#001EFF"];
    private static readonly string[] Dark = ["#6EDDD7", "#FFB4C1", "#F9CED3", "#95DFC9", "#88C8EF", "#D0B6EE",
        "#BAD5A5", "#FFF5DE", "#D8B471", "#F4BE9F", "#F3E600", "#00FFFF"];
    internal static WidgetColor Accent(int scheme, bool dark) =>
        WidgetColor.ParseColor(dark ? Dark[scheme] : Light[scheme]);
    private static Context App => Android.App.Application.Context;
    private static readonly (Type Receiver, string? Style)[] Providers =
    [
        (typeof(DiaryWidget), null), (typeof(DominantWidget), "Dominant"),
        (typeof(UpcomingWidget), "Upcoming"), (typeof(TodoWidget), "To do"),
        (typeof(WeekWidget), "This week"), (typeof(ShoppingWidget), "Shopping"),
        (typeof(PageWidget), "Notebook"), (typeof(CountdownWidget), "Countdown"),
        (typeof(WeeklyListsWidget), "Weekly lists")
    ];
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
        using var launch = new Intent(App, typeof(DiaryRoute));
        launch.SetAction(AndroidReminders.Open + key);
        launch.SetFlags(ActivityFlags.ClearTop | ActivityFlags.SingleTop);
        if (key == "voice") launch.PutExtra(VoicePermit, VoiceToken());
        using var tap = PendingIntent.GetActivity(App, 712, launch, PendingIntentFlags.UpdateCurrent | PendingIntentFlags.Immutable);
        views.SetOnClickPendingIntent(view, tap);
    }

    internal static bool Pin(string? style = null)
    {
        if (!OperatingSystem.IsAndroidVersionAtLeast(26)) return false;
        var manager = AppWidgetManager.GetInstance(App);
        var receiver = Providers.FirstOrDefault(p => p.Style == style).Receiver ?? typeof(DiaryWidget);
        using var component = new ComponentName(App, Java.Lang.Class.FromType(receiver));
        return manager?.IsRequestPinAppWidgetSupported == true && manager.RequestPinAppWidget(component, null, null);
    }

    public override void OnReceive(Context? context, Intent? intent)
    {
        Redraw(GoAsync());
    }

    internal static void Redraw(PendingResult? pending)
    {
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
                foreach (var (receiver, style) in Providers)
                {
                    using var component = new ComponentName(App, Java.Lang.Class.FromType(receiver));
                    if (manager?.GetAppWidgetIds(component) is not { Length: > 0 } ids) continue;
                    foreach (int id in ids) Update(manager, id, store, style);
                }
            }
        }
        catch (Exception ex)
        {
            Android.Util.Log.Warn("QuoVadis", "Widget refresh failed: " + ex.GetType().Name);
        }
    }

    private static void Update(AppWidgetManager manager, int id, DiaryStore store, string? style)
    {
        using var views = new RemoteViews(App.PackageName, Resource.Layout.diary_widget);
        Shortcut(views, Resource.Id.diary_frame, "today");
        Shortcut(views, Resource.Id.diary_quick, "quick");
        Shortcut(views, Resource.Id.diary_voice, "voice");
        try { Populate(views, store, style, id); }
        catch (Exception ex)
        {
            // Never leave a stale diary entry displayed on a failed or private update.
            Android.Util.Log.Warn("PlanMyWeek", "Widget data unavailable: " + ex.GetType().Name);
            using var empty = new RemoteViews(App.PackageName, Resource.Layout.diary_widget);
            Shortcut(empty, Resource.Id.diary_frame, "today");
            empty.SetTextViewText(Resource.Id.diary_agenda, "Open PlanMyWeek to refresh your diary");
            manager.UpdateAppWidget(id, empty);
            return;
        }
        manager.UpdateAppWidget(id, views);
    }

    private static void Populate(RemoteViews views, DiaryStore store, string? fixedStyle, int widgetId)
    {
        using var document = JsonDocument.Parse(store.GetMobileSettings());
        var p = document.RootElement;
        string? Option(string key) => p.TryGetProperty(key, out var property) && property.ValueKind == JsonValueKind.String
            ? property.GetString() : null;
        var alerts = AlertOptions.Parse(p);
        var scheme = alerts.Scheme;
        var dark = Option("mode") switch
        {
            "Light" => false,
            "Dark" => true,
            _ => (Android.Content.Res.Resources.System?.Configuration?.UiMode & UiMode.NightMask) == UiMode.NightYes
        };
        var appearance = alerts.Mobile;
        if (appearance.Background != "theme") dark = appearance.Background is "navy" or "ink";
        var accent = Accent(scheme, dark);
        views.SetImageViewResource(Resource.Id.diary_logo, Weekfold.Image(scheme));
        views.SetInt(Resource.Id.diary_frame, "setBackgroundResource",
            dark ? Resource.Drawable.diary_widget_dark : Resource.Drawable.diary_widget_light);
        if (appearance.Background != "theme" || appearance.Opacity != 100)
        {
            string rgb = appearance.Background switch
            {
                "paper" => "FFF7E7", "ink" => "241F29", "sage" => "DDEEE3", "navy" => "102E48",
                _ => dark ? "271F29" : "FAFBFC"
            };
            int opacity = (int)Math.Round(appearance.Opacity * 2.55);
            views.SetInt(Resource.Id.diary_frame, "setBackgroundColor", (int)WidgetColor.ParseColor($"#{opacity:X2}{rgb}"));
        }
        if (appearance.Size != 14)
        {
            foreach (var id in new[]{Resource.Id.diary_agenda,Resource.Id.diary_task1,Resource.Id.diary_task2,
                Resource.Id.diary_heading,Resource.Id.diary_days})
                views.SetTextViewTextSize(id, (int)Android.Util.ComplexUnitType.Sp, appearance.Size);
            views.SetTextViewTextSize(Resource.Id.diary_summary,(int)Android.Util.ComplexUnitType.Sp,appearance.Size - 2);
        }
        views.SetTextColor(Resource.Id.diary_day, accent);
        views.SetTextColor(Resource.Id.diary_heading, accent);
        views.SetTextColor(Resource.Id.diary_summary, accent);
        views.SetTextColor(Resource.Id.diary_quick, accent);
        views.SetTextColor(Resource.Id.diary_agenda, WidgetColor.ParseColor(dark ? "#FFFBFE" : "#261C28"));

        var style = fixedStyle ?? (Option("widget") switch
        {
            "Dominant" => "Dominant", "This week" => "This week", "Upcoming" => "Upcoming",
            "Notebook" => "Notebook", "Shopping" => "Shopping", "Countdown" => "Countdown",
            "To do" => "To do", "Weekly lists" => "Weekly lists", _ => "Today"
        });
        bool weekly = style is "This week" or "To do";
        bool hide = DiaryProtection.PrivateWidget ||
            (p.TryGetProperty("widgetPrivate", out var privacy) && privacy.ValueKind == JsonValueKind.True);
        var today = DateOnly.FromDateTime(DateTime.Now);
        views.SetViewVisibility(Resource.Id.weekly_lists14, Android.Views.ViewStates.Gone);
        if (style == "Weekly lists")
        {
            WeeklyListsWidget.Populate(views, store, widgetId, today, accent, hide || DiaryProtection.Read().Enabled, alerts);
            return;
        }
        if (style is "Notebook" or "Shopping")
        {
            ShowPage(views, store, accent, style == "Shopping", hide || DiaryProtection.Read().Enabled);
            return;
        }
        if (style == "Countdown")
        {
            ShowCountdown(views, store, p, today, alerts, hide);
            return;
        }
        var start = weekly ? today.AddDays(-(((int)today.DayOfWeek + 6) % 7)) : today;
        if (style == "This week")
        {
            int pinned = Preferences.Default.Get("widgetWeek" + widgetId, 0);
            if (pinned >= new DateOnly(2026,12,21).DayNumber && pinned <= new DateOnly(2099,12,28).DayNumber)
                start = DateOnly.FromDayNumber(pinned);
        }
        var end = weekly ? start.AddDays(6) : style == "Upcoming" ? today.AddDays(30) : today;
        var items = store.ReadRange(start, end, skipPrivate: true, localAppointments: true)
            .Where(e => !alerts.Archived(e.OriginalKey ?? e.Key) && !e.Carried && !e.Done && (e.Key.EndsWith("/priority", StringComparison.Ordinal)
                || (style == "To do" && e.Key.EndsWith("/note2", StringComparison.Ordinal))
                || (e.Key.Length == 16 && e.Key[13] == ':')))
            .OrderBy(e => e.Key, StringComparer.Ordinal).ToList();
        var appointments = items.Count(e => e.Key.Length == 16 && e.Key[13] == ':');
        var marked = items.Count(e => e.Priority || e.Key.EndsWith("/priority", StringComparison.Ordinal));
        var dayKey = today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var away = !hide && !weekly && p.TryGetProperty("breaks", out var vacations) &&
            vacations.ValueKind == JsonValueKind.Array && vacations.EnumerateArray().Any(v =>
                v.ValueKind == JsonValueKind.Array && v.GetArrayLength() == 2 &&
                string.CompareOrdinal(v[0].GetString(), dayKey) <= 0 && string.CompareOrdinal(v[1].GetString(), dayKey) >= 0);

        string date = weekly ? start.ToString("d MMM", CultureInfo.InvariantCulture) + " – " + end.ToString("d MMM", CultureInfo.InvariantCulture)
            : today.ToString("ddd d MMM", CultureInfo.InvariantCulture);
        views.SetTextViewText(Resource.Id.diary_heading,
            style == "This week" && (today < start || today > end) ? "Week" : (style == "Dominant" ? "Focus" : style) + (away ? " · Vacation" : ""));
        views.SetTextViewText(Resource.Id.diary_day, date);

        static string Count(int number, string noun) => $"{number} {noun}" + (number == 1 ? "" : "s");
        var summary = style == "Dominant" ? Count(marked, "open item") : $"{marked} Focus";
        string body;
        views.SetViewVisibility(Resource.Id.diary_agenda, Android.Views.ViewStates.Visible);
        views.SetViewVisibility(Resource.Id.diary_todos, Android.Views.ViewStates.Gone);
        if (style == "To do")
        {
            var tasks = items.Where(e => e.Key.EndsWith("/note2", StringComparison.Ordinal)).ToList();
            summary = Count(tasks.Count, "open item");
            body = hide ? "Details hidden" : "No open To do items";
            if (!hide && tasks.Count > 0)
            {
                views.SetViewVisibility(Resource.Id.diary_agenda, Android.Views.ViewStates.Gone);
                views.SetViewVisibility(Resource.Id.diary_todos, Android.Views.ViewStates.Visible);
                int[] taskViews = [Resource.Id.diary_task1, Resource.Id.diary_task2];
                bool locked = DiaryProtection.Read().Enabled;
                for (int i = 0; i < taskViews.Length; i++)
                {
                    int row = taskViews[i];
                    views.SetViewVisibility(row, tasks.Count > i ? Android.Views.ViewStates.Visible : Android.Views.ViewStates.Gone);
                    if (tasks.Count <= i) continue;
                    var task = tasks[i];
                    views.SetTextColor(row, accent);
                    views.SetTextViewText(row, (locked ? "›   " : "☐   ") + task.Text.Replace('\n', ' '));
                    if (locked) Shortcut(views, row, task.Key[..11] + "review");
                    else
                    {
                        using var done = new Intent(App, typeof(CheckTaskReceiver));
                        done.SetAction(task.Key[..10] + "/" + task.Id);
                        using var tap = PendingIntent.GetBroadcast(App, 719, done, PendingIntentFlags.Immutable | PendingIntentFlags.UpdateCurrent);
                        views.SetOnClickPendingIntent(row, tap);
                    }
                }
            }
            Shortcut(views, Resource.Id.diary_frame, start.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) + "/review");
        }
        else if (style == "Upcoming")
        {
            var now = DateTime.Now.ToString("yyyy-MM-dd/HH:mm", CultureInfo.InvariantCulture);
            var next = items.Where(e => e.Key.Length == 16 && string.CompareOrdinal(e.Key, now) > 0).ToList();
            summary = "Next 30 days";
            body = hide ? Count(next.Count, "appointment") : next.Count == 0 ? "No upcoming appointments" :
                string.Join("\n", next.Take(3).Select(e => DateTime.ParseExact(e.Key, "yyyy-MM-dd/HH:mm",
                    CultureInfo.InvariantCulture).ToString("ddd d · HH:mm", CultureInfo.InvariantCulture) + "  " + e.Text.Replace('\n', ' ')));
            Shortcut(views, Resource.Id.diary_frame, "upcoming");
        }
        else if (weekly)
        {
            views.SetViewVisibility(Resource.Id.diary_week, Android.Views.ViewStates.Visible);
            views.SetViewVisibility(Resource.Id.diary_agenda, Android.Views.ViewStates.Gone);
            var days = Enumerable.Range(0, 7).Select(start.AddDays);
            views.SetTextViewText(Resource.Id.diary_days, string.Join("  ", days.Select(d =>
                d == today ? $"[{d.Day}]" : d.Day.ToString(CultureInfo.InvariantCulture))));
            views.SetTextColor(Resource.Id.diary_days, accent);
            views.SetTextColor(Resource.Id.diary_prev, accent);
            views.SetTextColor(Resource.Id.diary_next, accent);
            SetWeek(views, Resource.Id.diary_prev, widgetId, start.DayNumber - 7);
            SetWeek(views, Resource.Id.diary_next, widgetId, start.DayNumber + 7);
            SetWeek(views, Resource.Id.diary_day, widgetId, 0);
            Shortcut(views, Resource.Id.diary_frame, start.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) + "/widgetWeek");
            summary = $"{appointments} appt · {marked} Focus";
            body = "";
        }
        else if (hide)
        {
            body = style == "Dominant" ? summary : Count(appointments, "appointment");
            if (style == "Dominant") summary = "Details hidden";
        }
        else
        {
            var visible = items.Where(e => style == "Dominant"
                ? e.Priority || e.Key.EndsWith("/priority", StringComparison.Ordinal) : e.Key.Length == 16).ToList();
            if (visible.Count == 0) body = style == "Dominant" ? "No open Focus items" : "No appointments today";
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
