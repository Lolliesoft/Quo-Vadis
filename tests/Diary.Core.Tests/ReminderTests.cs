using System.Text.Json;
using Diary.Core;
using Microsoft.Data.Sqlite;

internal static class ReminderTests
{
    private sealed class Clock(DateTimeOffset time) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = time;
        public override DateTimeOffset GetUtcNow() => Now.ToUniversalTime();
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    public static void Run()
    {
        foreach (var version in new[] { 0, 1 })
        {
            var path = Path.Combine(Path.GetTempPath(), $"alerts-{Guid.NewGuid():N}.sqlite");
            try { Verify(path, version); }
            finally
            {
                File.Delete(path);
                File.Delete(path + ".before-v3.json");
                File.Delete(path + ".before-0.6.5.json");
                File.Delete(path + ".before-v6.json");
            }
        }
    }

    private static void Verify(string path, int version)
    {
        // Upgrade directly from either previous schema, including the old unique index.
        using (var db = new SqliteConnection($"Data Source={path};Pooling=False"))
        {
            db.Open();
            using var command = db.CreateCommand();
            command.CommandText = """
                CREATE TABLE entries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, slot TEXT NOT NULL, body TEXT NOT NULL,
                    priority INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0,
                    carried INTEGER NOT NULL DEFAULT 0
                );
                CREATE UNIQUE INDEX one_per_slot ON entries(slot) WHERE slot NOT GLOB '*/note[0-3]';
                INSERT INTO entries (id, slot, body, priority) VALUES (42, '2027-02/month', 'Holiday', 1);
                """;
            command.ExecuteNonQuery();
            if (version == 1)
            {
                command.CommandText = """
                    ALTER TABLE entries ADD COLUMN reminder_since_ms INTEGER NOT NULL DEFAULT 0;
                    CREATE TABLE reminder_settings (id INTEGER PRIMARY KEY CHECK (id = 1), priorities INTEGER NOT NULL,
                        monday INTEGER NOT NULL, morning_minutes INTEGER NOT NULL, lead_minutes INTEGER NOT NULL);
                    INSERT INTO reminder_settings VALUES (1,1,0,540,10);
                    CREATE TABLE delivered (slot TEXT PRIMARY KEY NOT NULL);
                    INSERT INTO delivered VALUES ('2027-01-25/review');
                    PRAGMA user_version = 1;
                    """;
                command.ExecuteNonQuery();
            }
        }

        var east = TimeZoneInfo.FindSystemTimeZoneById("America/Toronto");
        var offset = TimeSpan.FromHours(-5);
        var morning = new DateTimeOffset(2027, 2, 1, 8, 0, 0, offset); // Monday, first of the month
        var clock = new Clock(morning.AddDays(-7));
        var store = new DiaryStore(path, clock);
        List<Reminder> Plan() => store.GetReminders(clock.Now, east);
        JsonElement[] Send(object request)
        {
            var response = store.Handle(JsonSerializer.Serialize(request));
            using var doc = JsonDocument.Parse(response);
            Check(doc.RootElement.GetProperty("ok").GetBoolean(), response);
            return doc.RootElement.GetProperty("entries").EnumerateArray().Select(row => row.Clone()).ToArray();
        }
        string Save(string key, string text, bool? priority = null)
        {
            var rows = Send(new { op = "save", key, text, priority });
            return rows.Last(r => r.GetProperty("key").GetString() == key).GetProperty("id").GetString()!;
        }

        const string review = "2027-02-01/review";
        const string timed = "2027-02-01/10:30";
        const string daily = "2027-02-01/priority";
        const string month = "2027-02/month";
        if (version == 1)
        {
            Check(store.GetReminderSettings() == new ReminderSettings(true, false, 540, 10), "Upgrade lost settings");
            Check(!store.MarkDelivered("2027-01-25/review"), "Upgrade lost delivered history");
            store.SaveReminderSettings(new());
        }
        Check(Plan().Single() == new Reminder(month, morning, "February Focus", "Holiday"), "Migration lost priority");
        Check(Send(new { op = "load" }).Single().GetProperty("id").GetString() == "42", "Migration changed an ID");
        Check(store.GetReminderSettings() == new ReminderSettings(true, true, 480, 15), "Unexpected defaults");
        var pass = Save(daily, "Boarding pass");
        var hotel = Save(month, "Hotel");
        var bags = Save(daily, "Bags");
        var ride = Save(daily, "Taxi");
        store = new DiaryStore(path, clock);
        Check(Plan().Single(r => r.Key == month) == new Reminder(month, morning, "February Focus · 2", "Holiday\nHotel"),
            "Monthly items missing or split into duplicate alerts");
        Check(Plan().Single(r => r.Key == daily) == new Reminder(daily, morning, "Daily Focus · 3", "Boarding pass\nBags\nTaxi"),
            "Daily items missing, reordered or split into duplicate alerts");
        Send(new { op = "save", key = month, id = hotel, text = "Hotel", done = true });
        Send(new { op = "save", key = daily, id = bags, text = "Luggage", done = true });
        Send(new { op = "delete", key = daily, id = ride });
        Send(new { op = "save", key = daily, id = pass, text = "Boarding pass", done = true });
        Check(Plan().Single().Body == "Holiday", "Completed or deleted priorities caused an alert");
        Send(new { op = "save", key = daily, id = pass, text = "Check in", done = false });
        Check(Plan().Single(r => r.Key == daily).Body == "Check in", "Reopened item missing from reminder");
        Console.WriteLine($"Passed schema {version} upgrade and grouped daily and monthly priorities.");
        Save(timed, "Train", true);
        Save("2027-02-01/12:00", "Lunch");
        for (int i = 3; i >= 0; i--) Save($"2027-02-01/note{i}", "Private details");
        Save("2027-02-01/note0", "Another call");
        var reminders = Plan();
        Check(reminders.Count == 4 && reminders.Take(3).All(r => r.When == morning), "Wrong morning reminder count");
        Check(reminders.Last().Key == timed && reminders.Last().When == morning.AddMinutes(135), "Lead or ordering");
        Check(reminders.Single(r => r.Key == review).Body == "To do, Notes, Phone, Email", "Monday category grouping");
        var custom = new ReminderSettings(false, true, 555, 30);
        store.SaveReminderSettings(custom);
        store = new DiaryStore(path, clock);
        Check(store.GetReminderSettings() == custom && Plan().Single().When == morning.AddMinutes(75), "Monday only");
        store.SaveReminderSettings(custom with { Priorities = true, Monday = false });
        Check(Plan().Count == 3 && Plan().Last().When == morning.AddHours(2), "Priorities only");
        store.SaveReminderSettings(new(false, false));
        Check(Plan().Count == 0, "Turning both channels off did not clear reminders");
        foreach (var invalid in new[] { new ReminderSettings(MorningMinutes: -1),
            new ReminderSettings(MorningMinutes: 1440), new ReminderSettings(LeadMinutes: 31) })
        {
            try { store.SaveReminderSettings(invalid); throw new InvalidOperationException("Allowed invalid time"); }
            catch (ArgumentOutOfRangeException) { }
        }
        Check(Plan().Count == 0, "Invalid settings changed the plan");
        store.SaveReminderSettings(new());
        Check(store.GetReminders(clock.Now, TimeZoneInfo.Utc).First().When == morning.AddHours(-5), "Timezone change");
        Console.WriteLine("Passed diary upgrade, Monday grouping, priority types, timing settings and independent switches.");

        clock.Now = morning.AddMinutes(10);
        Save(daily, "Too late");
        Check(Plan().Single(r => r.Key == daily).Body == "Check in", "Late item appeared in delayed notification");
        Check(Plan().Count == 4, "Android delay lost a reminder");
        Check(store.MarkDelivered(review) && store.MarkDelivered(month), "Initial delivery");
        store = new DiaryStore(path, clock);
        Save("2027-02-01/note1", "Late addition");
        Send(new { op = "save", key = month, id = "42", text = "Edited priority" });
        Save(month, "New priority after delivery");
        Check(!store.MarkDelivered(review) && Plan().Count == 2, "Reopening or editing sent a second notification");
        clock.Now = morning.AddHours(-1);
        Check(Plan().Count == 2, "Clock rollback replayed a reminder");
        clock.Now = morning.AddMinutes(20);
        Save("2027-02-01/08:00", "Past", true);
        Save("2027-02-01/08:30", "Soon", true);
        Check(Plan().Single(r => r.Body == "Soon").When == clock.Now && Plan().Count == 3, "Inside lead time");
        Save(timed, "Ordinary", false);
        Check(!Plan().Any(r => r.Key == timed), "Unmark failed");
        var id = Save(timed, "Revised", true);
        Check(Plan().Last().Body == "Revised", "Priority changed but body stale");
        Send(new { op = "delete", key = timed, id });
        Check(!Plan().Any(r => r.Key == timed), "Delete failed");
        clock.Now = morning.AddHours(3);
        Check(Plan().Count == 0, "Stale alerts survived past grace period");
        clock.Now = morning.AddDays(7).AddMinutes(5);
        Save("2027-02-08/priority", "After deadline");
        Save("2027-02-08/note2", "After review");
        Check(Plan().Count == 0, "New entries triggered a retroactive morning alert");
        Send(new { op = "carryWeek", monday = "2027-02-08" });
        Check(Plan().Single().Key == "2027-02-15/review", "Carry did not schedule next Monday");
        Console.WriteLine("Passed delay, deduplication, edits, unmark, delete, late creation, carry and clock changes.");

        Save("2027-03-14/priority", "Spring");
        Save("2027-11-07/priority", "Autumn");
        store.SaveReminderSettings(new(Monday: false, MorningMinutes: 150));
        Check(Plan().First().When.EqualsExact(new DateTimeOffset(2027, 3, 14, 3, 0, 0, TimeSpan.FromHours(-4))),
            "Spring gap should advance to the first valid minute");
        store.SaveReminderSettings(new(Monday: false, MorningMinutes: 90));
        Check(Plan().Last().When.EqualsExact(new DateTimeOffset(2027, 11, 7, 1, 30, 0, TimeSpan.FromHours(-4))),
            "Repeated hour should use the first occurrence");
        Console.WriteLine("Passed local daylight saving gap and repeated hour.");
    }
}
