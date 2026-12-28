using Android.App;
using Android.Content;
using AndroidX.Core.App;
using System.Globalization;
using System.Text;
using System.Text.Json;

namespace QuoVadis;

internal sealed partial class AndroidReminders
{
    private const string LockShortcut = "quick-entry8";
    private void UpdateShortcut()
    {
        string mode = options.Mobile.Shortcut;
        if (mode == "off" || Blocked(LockShortcut) || !Notifications.AreNotificationsEnabled())
        {
            Notifications.Cancel(LockShortcut,4);
            return;
        }
        if (OperatingSystem.IsAndroidVersionAtLeast(26))
        {
            using var channel = new NotificationChannel(LockShortcut, "Quick entry", NotificationImportance.Low);
            channel.SetShowBadge(false);
            channel.SetSound(null,null);
            channel.EnableVibration(false);
            Notifications.CreateNotificationChannel(channel);
        }
        using var intent = new Intent(Context,typeof(DiaryRoute));
        intent.SetAction(Open + mode);
        intent.SetFlags(ActivityFlags.ClearTop | ActivityFlags.SingleTop);
        using var tap = PendingIntent.GetActivity(Context, 841, intent, Flags);
        using var builder = new NotificationCompat.Builder(Context, LockShortcut);
        builder.SetSmallIcon(Resource.Drawable.ic_diary);
        builder.SetContentTitle("PlanMyWeek");
        builder.SetContentText(mode switch { "dominant" => "Add Focus item", "todo" => "Add a To do", _ => "Quick add" });
        builder.SetContentIntent(tap);
        builder.SetSilent(true);
        builder.SetOngoing(true);
        builder.SetOnlyAlertOnce(true);
        builder.SetShowWhen(false);
        builder.SetVisibility(NotificationCompat.VisibilityPublic);
        builder.SetPriority(NotificationCompat.PriorityLow);
        using var notice = builder.Build();
        Notifications.Notify(LockShortcut,4,notice);
    }

    private static string DayKey(DateOnly day) => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private int LastDay(string tag) => AlertState.GetInt("day8." + tag, -1);

    private DateTimeOffset? ExtraReminders(DateTimeOffset now)
    {
        var plan = options.Mobile;
        var pending = plan.Next(now,TimeZoneInfo.Local,LastDay).ToList();
        if (pending.Count == 0) return null;
        bool fired = false;
        foreach (var group in pending.Where(e=>e.When <= now).GroupBy(e=>e.Key))
        {
            var e = group.First();
            if (!options.Archived(DayKey(e.Day)) && !(e.Preview && options.Daily.Muted("evening",e.Day)))
                Show(e.Key,e.Preview ? "Tomorrow’s page" : "Habit reminder",
                    e.Preview ? "Look ahead at tomorrow’s plans." : "Check in on today’s habits.", Priority);
            // A generic notification covers simultaneous habits. Persist no habit text.
            using var edit = AlertState.Edit()!;
            foreach (var item in group) edit.PutInt("day8." + item.Tag,item.Day.DayNumber);
            edit.Commit();
            fired = true;
        }
        return (fired ? plan.Next(now,TimeZoneInfo.Local,LastDay) : pending)
            .Select(e => (DateTimeOffset?)e.When).Where(t => t > now).Min();
    }

    internal string CancelDelay(string key)
    {
        lock (gate)
        {
            if (!NoticePlan.IsDominant(key)) return """{"ok":false,"error":"Choose a snoozed reminder."}""";
            using var edit = AlertState.Edit()!;
            edit.Remove(Wait+key);
            if (!edit.Commit()) return """{"ok":false,"error":"Could not cancel this snooze."}""";
            Refresh();
            return """{"ok":true}""";
        }
    }

    internal string Centre()
    {
        lock (gate)
        {
            options = AlertOptions.Read(store);
            var now = DateTimeOffset.UtcNow;
            var zone = TimeZoneInfo.Local;
            var state = AlertState;
            var rows = new List<(string Section,string Key,long At,string Title,string Body)>();
            var waiting = new HashSet<string>();
            void Add(string section, string key, DateTimeOffset when, string title, string body="")
            {
                var date = DateOnly.FromDateTime(when.LocalDateTime);
                if (options.Archived(key) || options.Archived(DayKey(date)) ||
                    options.Daily.Muted(DailyPlan.Topic(key),date)) return;
                if (options.Hidden) { title = "Diary reminder"; body = ""; }
                rows.Add((section,key,when.ToUnixTimeMilliseconds(),title,body.Length>400 ? body[..400]+"…" : body));
            }
            foreach (var name in state.All?.Keys.Where(k=>k.StartsWith(Wait,StringComparison.Ordinal)) ?? [])
            {
                string key = name[Wait.Length..];
                string[] parts = (state.GetString(name,"") ?? "").Split('|');
                if (parts.Length!=2 || !long.TryParse(parts[0],CultureInfo.InvariantCulture,out long at)) continue;
                var ids=parts[1].Split(',').ToHashSet(StringComparer.Ordinal);
                var items = OpenItems(key).Where(e=>ids.Contains(e.Id)).ToList();
                if (items.Count==0) continue;
                var due = DateTimeOffset.FromUnixTimeMilliseconds(at);
                waiting.Add(key);
                Add(due >= now?"snoozed":"missed",key,due,"Snoozed reminder",string.Join(" · ",items.Select(i=>i.Text)));
            }

            // Querying the delivery ledger is read-only. Only outstanding,
            // undelivered items appear as missed, never completed or muted ones.
            var cutoff = now.AddDays(-7);
            foreach (var r in store.GetReminders(cutoff,zone).Concat(store.GetReminders(now,zone))
                .DistinctBy(r=>r.Key).Where(r=>r.When >= cutoff && r.When <= now.AddDays(30) && r.Body.Length > 0 && !waiting.Contains(r.Key)))
                Add(r.When >= now?"upcoming":"missed",r.Key,r.When,r.Title,r.Body);
            foreach (var (topic,minutes) in options.Daily.Times)
            {
                var (day,due) = NoticePlan.Daily(now,zone,minutes,state.GetInt("daily."+topic,-1));
                Add(due>=now?"upcoming":"missed",DayKey(day)+"/"+topic,due,
                    topic switch { "journal"=>"Daily journal","briefing"=>"Morning briefing",_=>"Evening review" });
            }
            if (NoticePlan.Review(now,zone,options.Daily.Review,state.GetInt(Reviewed,-1)) is { } week)
                Add(week.When>=now?"upcoming":"missed",DayKey(week.Monday)+"/weeklyReview",week.When,"Weekly review");
            foreach (var e in options.Mobile.Next(now,zone,LastDay).Where(e=>e.When<=now.AddDays(30)).DistinctBy(e=>(e.Key,e.When)))
                if (!e.Preview || !options.Daily.Muted("evening",e.Day))
                    Add(e.When>=now?"upcoming":"missed",e.Key,e.When,e.Preview?"Tomorrow’s page":"Habit check-in");
            using var stream = new MemoryStream();
            using(var json = new Utf8JsonWriter(stream))
            {
                json.WriteStartObject();
                json.WriteBoolean("ok",true);
                json.WriteBoolean("allowed",Notifications.AreNotificationsEnabled());
                json.WriteBoolean("shortcutBlocked",Blocked(LockShortcut));
                json.WriteStartArray("rows");
                foreach(var r in rows.GroupBy(r=>r.Section)
                    .SelectMany(g => g.OrderBy(r => r.Section=="missed"?-r.At:r.At).Take(150)))
                {
                    json.WriteStartObject();
                    json.WriteString("section",r.Section);
                    json.WriteString("key",r.Key);
                    json.WriteNumber("at",r.At);
                    json.WriteString("title",r.Title);
                    json.WriteString("body",r.Body);
                    json.WriteEndObject();
                }
                json.WriteEndArray();
                json.WriteEndObject();
            }
            return Encoding.UTF8.GetString(stream.ToArray());
        }
    }
}
