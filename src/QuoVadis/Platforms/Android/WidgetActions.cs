using Android.App;
using Android.Content;
using Diary.Core;
using System.Globalization;
using System.Text.Json;

namespace QuoVadis;

[BroadcastReceiver(Name = "com.lolliesoft.quovadis.DominantWidget", Label = "PlanMyWeek · Dominant", Exported = false)]
[IntentFilter(new[] { "android.appwidget.action.APPWIDGET_UPDATE" })]
[MetaData("android.appwidget.provider", Resource = "@xml/diary_widget_info")]
public sealed class DominantWidget : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent) => DiaryWidget.Redraw(GoAsync());
}

[BroadcastReceiver(Name = "com.lolliesoft.quovadis.UpcomingWidget", Label = "PlanMyWeek · Upcoming", Exported = false)]
[IntentFilter(new[] { "android.appwidget.action.APPWIDGET_UPDATE" })]
[MetaData("android.appwidget.provider", Resource = "@xml/diary_widget_info")]
public sealed class UpcomingWidget : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent) => DiaryWidget.Redraw(GoAsync());
}

[BroadcastReceiver(Name = "com.lolliesoft.quovadis.TodoWidget", Label = "PlanMyWeek · To do", Exported = false)]
[IntentFilter(new[] { "android.appwidget.action.APPWIDGET_UPDATE" })]
[MetaData("android.appwidget.provider", Resource = "@xml/diary_widget_info")]
public sealed class TodoWidget : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent) => DiaryWidget.Redraw(GoAsync());
}

// Only private, immutable PendingIntents can reach this receiver. A stale
// widget may never toggle an item back on or write its old body over an edit.
[BroadcastReceiver(Name = "com.lolliesoft.quovadis.CheckTaskReceiver", Exported = false)]
public sealed class CheckTaskReceiver : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent)
    {
        var token = intent?.Action;
        var pending = GoAsync();
        _ = Task.Run(() =>
        {
            try { AndroidReminders.Current.CompleteWidgetTask(token); }
            catch (Exception e) { Android.Util.Log.Warn("PlanMyWeek", "Widget update unavailable: " + e.GetType().Name); }
            finally { pending?.Finish(); }
        });
    }
}

internal sealed partial class AndroidReminders
{
    private static int widgetChange;
    internal static int WidgetChange => Volatile.Read(ref widgetChange);

    internal void CompleteWidgetTask(string? token)
    {
        lock (gate)
        {
            try
            {
                if (token is not { Length: > 11 } || token[10] != '/' || DiaryProtection.Read().Enabled) return;
                using var settings = JsonDocument.Parse(store.GetMobileSettings());
                if (settings.RootElement.TryGetProperty("widgetPrivate", out var p) && p.ValueKind == JsonValueKind.True) return;
                var today = DateOnly.FromDateTime(DateTime.Now);
                var week = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
                var expected = week.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                if (token[..10] != expected || !long.TryParse(token[11..], NumberStyles.None, CultureInfo.InvariantCulture, out _)) return;
                var key = expected + "/note2";
                var id = token[11..];
                if (!store.ReadRange(week, week, skipPrivate: true).Any(e => e.Key == key && e.Id == id && !e.Done && !e.Carried)) return;
                // Resolve an actual entry first. For a repeated occurrence the
                // first action is rejected atomically and the second detaches it.
                foreach (var field in new[] { "id", "seriesId" })
                {
                    var command = $$$"""{"op":"review","start":"{{{expected}}}","selection":[{"key":"{{{key}}}","{{{field}}}":"{{{id}}}","action":"done"}]}""";
                    using var result = JsonDocument.Parse(store.Handle(command));
                    if (!result.RootElement.GetProperty("ok").GetBoolean()) continue;
                    Interlocked.Increment(ref widgetChange);
                    SyncJobs11.Saved();
                    return;
                }
            }
            finally { Refresh(); }
        }
    }
}
