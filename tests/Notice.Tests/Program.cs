using QuoVadis;

static void Check(bool condition, string message)
{
    if (!condition) throw new InvalidOperationException(message);
}
var utc = TimeZoneInfo.Utc;
var sunday = new DateTimeOffset(2027, 11, 14, 18, 0, 0, TimeSpan.Zero);
var monday = new DateOnly(2027, 11, 8);
Check(NoticePlan.Review(sunday, utc, "off", -1) == null, "Disabled review");
Check(NoticePlan.Review(sunday, utc, "sun18", -1) == (monday, sunday), "Sunday review");
Check(NoticePlan.Review(sunday, utc, "sun20", -1) == (monday, sunday.AddHours(2)), "Later review");
Check(NoticePlan.Review(sunday, utc, "sun18", monday.DayNumber) ==
    (monday.AddDays(7), sunday.AddDays(7)), "Deliver at most once");
Check(NoticePlan.Review(sunday.AddHours(5), utc, "sun18", -1) ==
    (monday.AddDays(7), sunday.AddDays(7)), "Stale review");
Check(NoticePlan.Review(sunday, utc, "mon07", -1) ==
    (monday, sunday.AddHours(13)), "Monday closes the preceding week");
Check(NoticePlan.Review(sunday.AddHours(14), utc, "mon07", -1) ==
    (monday, sunday.AddHours(13)), "Delayed Monday delivery");
Check(NoticePlan.Review(sunday.AddHours(14), utc, "mon07", monday.DayNumber) ==
    (monday.AddDays(7), sunday.AddHours(13).AddDays(7)), "Monday delivery once");
Check(NoticePlan.Delay(sunday, utc, 15, 480) == sunday.AddMinutes(15), "15 minute delay");
Check(NoticePlan.Delay(sunday, utc, -1, 480) == sunday.AddHours(14), "Tomorrow morning");
Check(NoticePlan.Delay(sunday, utc, 1440, 480) == null, "Reject unknown delay");
var east = TimeZoneInfo.FindSystemTimeZoneById("America/Toronto");
var dst = new DateTimeOffset(2027, 3, 13, 12, 0, 0, TimeSpan.FromHours(-5));
Check(NoticePlan.Delay(dst, east, -1, 150) ==
    new DateTimeOffset(2027, 3, 14, 3, 0, 0, TimeSpan.FromHours(-4)), "Skip missing hour");
Check(NoticePlan.Date("2027-11/month") == new DateOnly(2027, 11, 1), "Monthly item");
Check(NoticePlan.Date("2027-11-08/priority") == monday, "Daily items");
Check(NoticePlan.Date("2027-11-08/23:30") == monday, "Existing half-hour appointment");
Check(NoticePlan.Date("2027-11-08/23:45") == monday, "Last quarter-hour appointment");
Check(NoticePlan.Date("2027-11-08/alert239-0515-30") == monday, "Custom reminder date");
Check(NoticePlan.AlertSlot("2027-11-08/alert239-0515-30") == ("2027-11-08/05:15", "239"), "Correct custom reminder target");
Check(!NoticePlan.IsDominant("2027-11-08/alert239-2415-30"), "No next-day clock");
Check(!NoticePlan.IsDominant("2027-11-08/alert239-0517-30"), "Reject non-quarter alert");
Check(!NoticePlan.IsDominant("2027-11-08/alert239-0515-10081"), "Reject malformed alert lead");
Check(NoticePlan.IsQuiet(1320, 1320, 420), "Quiet at the start of an overnight window");
Check(NoticePlan.IsQuiet(0, 1320, 420), "Still quiet at midnight");
Check(!NoticePlan.IsQuiet(420, 1320, 420), "Normal sound at the end of a quiet window");
Check(!NoticePlan.IsQuiet(540, 1320, 420), "Normal morning reminder");
Check(NoticePlan.IsQuiet(730, 720, 780), "Daytime quiet period");
Check(!NoticePlan.IsQuiet(720, 720, 720), "Equal times leave sound alone");
Check(NoticePlan.OpenDominant("2027-11-08/priority", false, false, false), "Open Dominant badge");
Check(!NoticePlan.OpenDominant("2027-11-08/priority", true, false, false), "Completed item excluded");
Check(!NoticePlan.OpenDominant("2027-11-08/priority", false, true, false), "Carried item excluded");
Check(!NoticePlan.OpenDominant("2027-11-08/priority", false, false, true), "Event excluded");
foreach (var other in new[] { "2027-11/month", "2027-11-08/15:30", "2027-11-08/note2", "2027-11-08/note3" })
    Check(!NoticePlan.OpenDominant(other, false, false, false), "Excluded from the daily badge: " + other);
foreach (var key in new[] { "test", "2027-11-08/event5", "2027-11-08/note0", "2027-11-08/review",
    "2027-11-08/24:00", "2027-11-08/04:30", "2027-11-08/12:01", "2027-02-29/priority" })
    Check(!NoticePlan.IsDominant(key), "Not eligible for a reminder action: " + key);
Console.WriteLine("Passed weekly review, local-time snoozes, DST, quiet windows, Dominant badge and reminder action targets.");
