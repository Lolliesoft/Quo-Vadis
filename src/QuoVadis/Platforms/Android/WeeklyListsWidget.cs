using Android.App;
using Android.Content;
using Android.Widget;
using Diary.Core;
using System.Globalization;
using ViewState = Android.Views.ViewStates;

namespace QuoVadis;

[BroadcastReceiver(Name = "com.lolliesoft.quovadis.WeeklyListsWidget", Label = "PlanMyWeek · Weekly lists", Exported = false)]
[IntentFilter(new[] { "android.appwidget.action.APPWIDGET_UPDATE" })]
[MetaData("android.appwidget.provider", Resource = "@xml/weekly_lists14_info")]
public sealed class WeeklyListsWidget : BroadcastReceiver
{
    static string Setting(int widget) => "weekly14_" + widget;
    public override void OnReceive(Context? context, Intent? intent)
    {
        if (intent?.Action is string action && action.StartsWith("expand14/", StringComparison.Ordinal))
        {
            var parts = action.Split('/');
            if (parts.Length != 3 || !int.TryParse(parts[1], out var widget) || widget <= 0 ||
                !int.TryParse(parts[2], out var list) || list is < 0 or > 3) return;
            var k = Setting(widget);
            Preferences.Default.Set(k, Preferences.Default.Get(k, 2) == list ? -1 : list);
        }
        else if (intent?.Action == "android.appwidget.action.APPWIDGET_DELETED")
        {
            Preferences.Default.Remove(Setting(intent.GetIntExtra("appWidgetId", 0)));
            return;
        }
        DiaryWidget.Redraw(GoAsync());
    }

    internal static void Populate(RemoteViews views, DiaryStore store, int widget, DateOnly today,
        Android.Graphics.Color ink, bool hidden, AlertOptions alerts)
    {
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        string day = monday.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var selected = Preferences.Default.Get(Setting(widget), 2);
        string[] names = ["Phone", "Email", "To do", "Notes"];
        int[] buttons = [Resource.Id.list14_phone,Resource.Id.list14_email,Resource.Id.list14_tasks,Resource.Id.list14_notes];
        var items = store.ReadRange(monday,monday,skipPrivate:true)
            .Where(r => !r.Done && !r.Carried && !alerts.Archived(r.OriginalKey ?? r.Key))
            .ToLookup(r => r.Key);
        views.SetViewVisibility(Resource.Id.weekly_lists14, ViewState.Visible);
        views.SetViewVisibility(Resource.Id.diary_week,ViewState.Gone);
        views.SetViewVisibility(Resource.Id.diary_todos,ViewState.Gone);
        views.SetViewVisibility(Resource.Id.diary_agenda, ViewState.Visible);
        views.SetTextViewText(Resource.Id.diary_day, monday.ToString("d MMM",CultureInfo.InvariantCulture) +
            " – " + monday.AddDays(6).ToString("d MMM",CultureInfo.InvariantCulture));
        views.SetTextViewText(Resource.Id.diary_heading, "Weekly lists");
        string text = "Choose a list to expand";
        string summary = "Open diary";
        var app = Android.App.Application.Context;
        for (int i=0;i<buttons.Length;i++)
        {
            var list = items[day+"/note"+i].ToArray();
            int id = buttons[i];
            var caption = names[i]+" "+list.Length;
            views.SetTextViewText(id, caption);
            views.SetContentDescription(id, (selected==i?"Collapse ":"Expand ")+caption);
            views.SetTextColor(id, ink);
            views.SetInt(id,"setBackgroundColor",selected==i ? (ink.ToArgb() & 0xffffff) | 0x26000000 : 0);
            using var action = new Intent(app, typeof(WeeklyListsWidget));
            action.SetAction($"expand14/{widget}/{i}");
            using var tap = PendingIntent.GetBroadcast(app,widget,action,PendingIntentFlags.Immutable | PendingIntentFlags.UpdateCurrent);
            views.SetOnClickPendingIntent(id,tap);
            if (selected!=i) continue;
            summary = names[i]+(list.Length>3 && !hidden ? " · +"+(list.Length-3)+" more" : "");
            text = hidden ? "Open PlanMyWeek to see details" : list.Length==0 ? "No open items" :
                string.Join("\n",list.Take(3).Select(r=>"•  "+r.Text.Replace('\n',' ').Replace('\r',' ')));
        }
        views.SetTextViewText(Resource.Id.diary_agenda,text);
        views.SetTextViewText(Resource.Id.diary_summary,summary);
    }
}
