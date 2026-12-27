using System.Globalization;
using System.Text.Json;
using Android.Content;
using Diary.Core;

namespace QuoVadis;

internal sealed partial class AndroidReminders
{
    private const string Reviewed = "lastReview";
    private const string Wait = "wait.";
    private static ISharedPreferences AlertState =>
        Context.GetSharedPreferences("diary_alerts", FileCreationMode.Private)!;

    internal static void Dismiss(string key)
    {
        if (NoticePlan.IsDominant(key)) Notifications.Cancel(key, 1);
    }

    // Delivery markers are kept on this device. There is deliberately no
    // journal read here, even for a reminder sent while the diary is open.
    private DateTimeOffset? DailyReminders(DateTimeOffset now)
    {
        var plan = options.Daily;
        if (plan.Times.Count == 0) return null;
        var settings = store.GetReminderSettings();
        var state = AlertState;
        DateTimeOffset? next = null;
        foreach (var (topic, minutes) in plan.Times)
        {
            var tag = "daily." + topic;
            var (day, due) = NoticePlan.Daily(now, TimeZoneInfo.Local, minutes, state.GetInt(tag, -1));
            if (due <= now)
            {
                string key = day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) + "/" + topic;
                if (!options.Archived(key) && !plan.Muted(topic, day))
                {
                    string title = "Daily journal", body = "Take a moment to write about today.";
                    if (topic != "journal")
                    {
                        bool morning = topic == "briefing";
                        title = morning ? "Morning briefing" : "Evening review";
                        var monday = day.AddDays(-(((int)day.DayOfWeek + 6) % 7));
                        var items = store.ReadRange(monday, day, skipPrivate: true).Where(i => !i.Carried && !i.Done && !i.IsEvent).ToList();
                        int dominant = items.Count(i => i.Key == key[..11] + "priority");
                        int appointments = items.Count(i => i.Key.StartsWith(key[..11], StringComparison.Ordinal)
                            && i.Key.Length == 16 && i.Key[13] == ':');
                        int todo = items.Count(i => i.Key.EndsWith("/note2", StringComparison.Ordinal));
                        body = (morning ? $"Today · {appointments} appointment{(appointments == 1 ? "" : "s")}\n" : "") +
                            $"{dominant} open Dominant{(dominant == 1 ? "" : "s")} · {todo} weekly To do";
                    }
                    Show(key, title, body, "daily", plan.Coincides(topic, day, settings.Monday && !Blocked(Monday), settings.MorningMinutes));
                }
                using var edit = state.Edit()!;
                edit.PutInt(tag, day.DayNumber);
                edit.Commit();
                due = NoticePlan.Daily(now, TimeZoneInfo.Local, minutes, day.DayNumber).When;
            }
            if (next == null || due < next) next = due;
        }
        return next;
    }

    private List<DiaryItem> OpenItems(string key)
    {
        if (NoticePlan.Date(key) is not { } day) return [];
        if (NoticePlan.AlertSlot(key) is { } alert)
            return store.ReadRange(day, day, skipPrivate: true).Where(e => e.Key == alert.Key && e.Id == alert.Id && !e.Done && !e.Carried).ToList();
        return store.ReadRange(day, day, skipPrivate: true)
            .Where(e => e.Key == key && e.Priority && !e.Carried && !e.Done && !e.IsEvent).ToList();
    }

    internal bool Postpone(string key, int minutes)
    {
        lock (gate)
        {
            var settings = store.GetReminderSettings();
            if (!settings.Priorities || !Notifications.AreNotificationsEnabled() || Blocked(Priority)) return false;
            var due = NoticePlan.Delay(DateTimeOffset.UtcNow, TimeZoneInfo.Local, minutes, settings.MorningMinutes);
            if (due == null) return false;
            var items = OpenItems(key);
            if (items.Count == 0) return false;
            // Keep only a deadline and the IDs. The original text and date
            // remain untouched, even when Tomorrow crosses a week boundary.
            string value = due.Value.ToUnixTimeMilliseconds().ToString(CultureInfo.InvariantCulture) +
                "|" + string.Join(",", items.Select(e => e.Id));
            using var edit = AlertState.Edit()!;
            edit.PutString(Wait + key, value);
            if (!edit.Commit()) return false;
            Dismiss(key);
            Refresh();
            return true;
        }
    }

    private DateTimeOffset? ReviewAndSnoozes(DateTimeOffset now, bool blocked)
    {
        var state = AlertState;
        DateTimeOffset? next = null;
        if (!Blocked(Review))
        {
            using var prefs = JsonDocument.Parse(store.GetMobileSettings());
            string? option = prefs.RootElement.TryGetProperty("reviewTime", out var field) &&
                field.ValueKind == JsonValueKind.String ? field.GetString() : null;
            var review = NoticePlan.Review(now, TimeZoneInfo.Local, option, state.GetInt(Reviewed, -1));
            if (review is { } cycle && cycle.When <= now)
            {
                var monday = cycle.Monday;
                int count = store.ReadRange(monday, monday.AddDays(6), skipPrivate: true).Count(item =>
                    !item.Carried && !item.Done && !item.IsEvent && (item.Key.EndsWith("/priority", StringComparison.Ordinal) ||
                        item.Key.Contains("/note", StringComparison.Ordinal)));
                if (count > 0 && !options.Archives.Contains(Math.Max(2027, monday.Year)) &&
                    !options.Daily.Muted("weekly", DateOnly.FromDateTime(cycle.When.LocalDateTime)))
                {
                    string key = monday.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) + "/weeklyReview";
                    Show(key, "Weekly review", count == 1 ? "1 unfinished item" : $"{count} unfinished items", Review);
                }
                using var edit = state.Edit()!;
                edit.PutInt(Reviewed, monday.DayNumber);
                edit.Commit();
                review = NoticePlan.Review(now, TimeZoneInfo.Local, option, monday.DayNumber);
            }
            next = review?.When;
        }

        var waiting = state.All?.Keys.Where(k => k.StartsWith(Wait, StringComparison.Ordinal)).ToArray() ?? [];
        if (waiting.Length == 0) return next;
        bool enabled = store.GetReminderSettings().Priorities;
        using var changes = state.Edit()!;
        bool dirty = false;
        foreach (var name in waiting)
        {
            string key = name[Wait.Length..];
            string[] parts = (state.GetString(name, "") ?? "").Split('|');
            if (enabled && !options.Archived(key) && parts.Length == 2 && long.TryParse(parts[0], CultureInfo.InvariantCulture, out long at))
            {
                var due = DateTimeOffset.FromUnixTimeMilliseconds(at);
                var ids = parts[1].Split(',').ToHashSet(StringComparer.Ordinal);
                var items = OpenItems(key).Where(e => ids.Contains(e.Id)).ToList();
                if (items.Count > 0 && due > now)
                {
                    if (!blocked && (next == null || next > due)) next = due;
                    continue;
                }
                if (!blocked && items.Count > 0 && due.AddHours(4) >= now &&
                    !options.Daily.Muted(DailyPlan.Topic(key), DateOnly.FromDateTime(due.LocalDateTime)))
                    Show(key, DailyPlan.Topic(key) == "appointment" ? "Appointment · Reminder" : "Dominant · Reminder",
                        string.Join("\n", items.Select(i => i.Text)), Priority);
            }
            changes.Remove(name);
            dirty = true;
        }
        if (dirty) changes.Commit();
        return next;
    }
}
