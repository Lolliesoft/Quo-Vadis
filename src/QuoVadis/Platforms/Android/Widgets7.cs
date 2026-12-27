using System.Globalization;
using System.Text.Json;
using Android.App;
using Android.Content;
using Android.Widget;
using Diary.Core;
using State = Android.Views.ViewStates;

namespace QuoVadis;

[BroadcastReceiver(Name = "com.lolliesoft.quovadis.WeekWidget", Label = "PlanMyWeek · This week", Exported = false)]
[IntentFilter(new[] { "android.appwidget.action.APPWIDGET_UPDATE" })]
[MetaData("android.appwidget.provider", Resource = "@xml/diary_widget_info")]
public sealed class WeekWidget : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent) => DiaryWidget.Redraw(GoAsync());
}

[BroadcastReceiver(Name = "com.lolliesoft.quovadis.ShoppingWidget", Label = "PlanMyWeek · Shopping", Exported = false)]
[IntentFilter(new[] { "android.appwidget.action.APPWIDGET_UPDATE" })]
[MetaData("android.appwidget.provider", Resource = "@xml/diary_widget_info")]
public sealed class ShoppingWidget : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent) => DiaryWidget.Redraw(GoAsync());
}

[BroadcastReceiver(Name = "com.lolliesoft.quovadis.PageWidget", Label = "PlanMyWeek · Notebook", Exported = false)]
[IntentFilter(new[] { "android.appwidget.action.APPWIDGET_UPDATE" })]
[MetaData("android.appwidget.provider", Resource = "@xml/diary_widget_info")]
public sealed class PageWidget : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent) => DiaryWidget.Redraw(GoAsync());
}

[BroadcastReceiver(Name = "com.lolliesoft.quovadis.CountdownWidget", Label = "PlanMyWeek · Countdown", Exported = false)]
[IntentFilter(new[] { "android.appwidget.action.APPWIDGET_UPDATE" })]
[MetaData("android.appwidget.provider", Resource = "@xml/diary_widget_info")]
public sealed class CountdownWidget : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent) => DiaryWidget.Redraw(GoAsync());
}

public sealed partial class DiaryWidget
{
    private static void SendWidgetTap(RemoteViews views, int view, string token)
    {
        using var intent = new Intent(App, typeof(PlannerWidgetTap));
        intent.SetAction(token);
        using var tap = PendingIntent.GetBroadcast(App, 721, intent, PendingIntentFlags.Immutable | PendingIntentFlags.UpdateCurrent);
        views.SetOnClickPendingIntent(view, tap);
    }

    private static void SetWeek(RemoteViews views, int view, int widgetId, int day)
    {
        bool valid = day == 0 || day >= new DateOnly(2026,12,21).DayNumber && day <= new DateOnly(2099,12,28).DayNumber;
        if (!valid) views.SetViewVisibility(view, State.Invisible);
        else SendWidgetTap(views, view, FormattableString.Invariant($"week/{widgetId}/{day}"));
    }

    private static string Clip(string text, int limit) => text.Length > limit ? text[..limit] + "…" : text;

    private static void ShowPage(RemoteViews views, DiaryStore store, Android.Graphics.Color accent, bool shopping, bool hide)
    {
        Shortcut(views, Resource.Id.diary_frame, shopping ? "widgetShopping" : "widgetNotebook");
        var page = hide ? null : store.GetWidgetPage(shopping);
        string label = shopping ? "Shopping" : "Notebook";
        views.SetTextViewText(Resource.Id.diary_heading, string.IsNullOrWhiteSpace(page?.Title) ? label : Clip(page.Title, 50));
        views.SetTextViewText(Resource.Id.diary_day, "");
        string summary = label;
        string body = hide ? "Open the diary to view details" : "Choose a page in Home screen & alerts";
        if (page != null && !shopping) body = string.IsNullOrWhiteSpace(page.Body) ? "Open page" : Clip(page.Body, 180);
        if (page != null && shopping)
        {
            var open = page.Body.Split('\n').Select((text,index) => (text,index))
                .Where(x => !string.IsNullOrWhiteSpace(x.text) && !page.Checks.ElementAtOrDefault(x.index)).ToList();
            summary = $"{open.Count} left";
            body = "All done";
            if (open.Count != 0)
            {
                views.SetViewVisibility(Resource.Id.diary_agenda, State.Gone);
                views.SetViewVisibility(Resource.Id.diary_todos, State.Visible);
                int[] ids = [Resource.Id.diary_task1, Resource.Id.diary_task2];
                for (int i = 0; i < ids.Length; ++i)
                {
                    int row = ids[i];
                    if (i >= open.Count) { views.SetViewVisibility(row, State.Gone); continue; }
                    var (text, index) = open[i];
                    views.SetTextColor(row, accent);
                    views.SetTextViewText(row, "☐   " + Clip(text.Trim(), 90));
                    SendWidgetTap(views, row, FormattableString.Invariant($"check/{page.Id}/{page.Updated}/{index}"));
                }
            }
        }
        views.SetTextViewText(Resource.Id.diary_agenda, body);
        views.SetTextViewText(Resource.Id.diary_summary, summary);
    }

    private static void ShowCountdown(RemoteViews views, DiaryStore store, JsonElement p, DateOnly today, AlertOptions options, bool hide)
    {
        Shortcut(views, Resource.Id.diary_frame, "widgetCount");
        string? id = p.TryGetProperty("widgetCount", out var pin) && pin.ValueKind == JsonValueKind.String ? pin.GetString() : null;
        var item = hide ? null : store.NextCountdown(today, id, options.Archives);
        if (!hide && string.IsNullOrEmpty(id) && p.TryGetProperty("breaks", out var dates) && dates.ValueKind == JsonValueKind.Array)
            foreach (var v in dates.EnumerateArray())
                if (v.ValueKind == JsonValueKind.Array && v.GetArrayLength() >= 2 &&
                    v[0].ValueKind == JsonValueKind.String && v[1].ValueKind == JsonValueKind.String &&
                    DateOnly.TryParseExact(v[0].GetString(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start) &&
                    DateOnly.TryParseExact(v[1].GetString(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var end) &&
                    end >= today && !options.Archived(v[0].GetString()!) && (item == null || start < item.Value.Date))
                    item = (start, "Vacation");
        string summary = "Countdown";
        if (item is { } e) summary = (e.Date.DayNumber - today.DayNumber) switch
        {
            < 0 => "Underway", 0 => "Today", 1 => "Tomorrow", int n => $"{n} days"
        };
        views.SetTextViewText(Resource.Id.diary_heading, summary);
        views.SetTextViewText(Resource.Id.diary_day, item?.Date.ToString("d MMM yyyy", CultureInfo.InvariantCulture) ?? "");
        views.SetTextViewText(Resource.Id.diary_agenda, hide ? "Details hidden" : item?.Name ?? "Choose an upcoming event in the diary");
        views.SetTextViewText(Resource.Id.diary_summary, "Countdowns");
    }
}

[BroadcastReceiver(Name = "com.lolliesoft.quovadis.PlannerWidgetTap", Exported = false)]
public sealed class PlannerWidgetTap : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent)
    {
        string[] token = (intent?.Action ?? "").Split('/');
        var pending = GoAsync();
        _ = Task.Run(() =>
        {
            try
            {
                if (token is ["check", var id, var stamp, var row] && long.TryParse(stamp, out long updated)
                    && int.TryParse(row, out int index))
                    AndroidReminders.Current.CompleteShopping(id, updated, index);
                else if (token is ["week", var wid, var number] && int.TryParse(wid, out int widgetId)
                    && int.TryParse(number, out int day) && (day == 0 ||
                        day >= new DateOnly(2026,12,21).DayNumber && day <= new DateOnly(2099,12,28).DayNumber))
                {
                    Preferences.Default.Set("widgetWeek" + widgetId, day);
                    DiaryWidget.Refresh(IPlatformApplication.Current!.Services.GetRequiredService<DiaryStore>());
                }
            }
            catch (Exception e) { Android.Util.Log.Warn("PlanMyWeek", "Widget action unavailable: " + e.GetType().Name); }
            finally { pending?.Finish(); }
        });
    }
}

internal sealed partial class AndroidReminders
{
    internal void CompleteShopping(string id, long stamp, int row)
    {
        lock (gate)
        {
            try
            {
                if (!DiaryProtection.Read().Enabled && store.CompleteShoppingItem(id, stamp, row))
                {
                    Interlocked.Increment(ref widgetChange);
                    SyncJobs11.Saved();
                }
            }
            finally { DiaryWidget.Refresh(store); }
        }
    }
}

[Service(Name = "com.lolliesoft.quovadis.PlannerQuickTile", Exported = true, Label = "PlanMyWeek",
    Icon = "@drawable/ic_diary", Permission = "android.permission.BIND_QUICK_SETTINGS_TILE")]
[IntentFilter(new[] { "android.service.quicksettings.action.QS_TILE" })]
public sealed class PlannerQuickTile : Android.Service.QuickSettings.TileService
{
    public override void OnClick()
    {
        base.OnClick();
        if (IsLocked) UnlockAndRun(new Java.Lang.Runnable(Open));
        else Open();
    }

    private void Open()
    {
        using var intent = new Intent(this, typeof(DiaryRoute));
        intent.SetAction(AndroidReminders.Open + "quick");
        intent.AddFlags(ActivityFlags.NewTask);
        if (OperatingSystem.IsAndroidVersionAtLeast(34))
        {
            using var pending = PendingIntent.GetActivity(this, 722, intent, PendingIntentFlags.Immutable | PendingIntentFlags.UpdateCurrent);
            if (pending != null) StartActivityAndCollapse(pending);
        }
        else
        {
#pragma warning disable CS0618, CA1422
            StartActivityAndCollapse(intent);
#pragma warning restore CS0618, CA1422
        }
    }
}
