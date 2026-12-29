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
Check(NoticePlan.Delay(sunday, utc, 37, 480) == sunday.AddMinutes(37), "Custom snooze");
Check(NoticePlan.Delay(sunday, utc, 0, 480) == null, "Zero delay rejected");
Check(NoticePlan.Daily(sunday, utc, 1080, -1).When == sunday, "Daily reminder now");
Check(NoticePlan.Daily(sunday, utc, 1080, monday.AddDays(6).DayNumber).When == sunday.AddDays(1),
    "No duplicate daily reminder");
Check(NoticePlan.Daily(sunday.AddHours(3), utc, 1080, -1).When == sunday.AddDays(1), "Stale reminder skipped");
using var defaults = System.Text.Json.JsonDocument.Parse("{}");
Check(DailyPlan.Read(defaults.RootElement).Times.Count == 0, "No new reminders on upgrade");
using var schedule = System.Text.Json.JsonDocument.Parse("""
    {"alerts7":{"briefing":true,"briefingAt":450,"evening":true,"eveningAt":1080,
        "journal":true,"journalAt":1080,"sounds":{"journal":"silent","monday":"unknown"},
        "mute":["appointment","briefing"]},"breaks":[["2027-11-08","2027-11-14"]]}
    """);
var plan = DailyPlan.Read(schedule.RootElement);
Check(plan.Times.Count==3 && plan.Times["briefing"]==450,"Custom daily times");
Check(plan.Coincides("journal", monday, false, 450) && !plan.Coincides("evening", monday, false, 450),
    "Only one audible notification at coincident times");
Check(plan.Coincides("briefing", monday.AddDays(7), true, 450), "Monday coordination");
Check(plan.Muted("appointment",monday) && plan.Muted("appointment",monday.AddDays(6)) &&
    !plan.Muted("appointment",monday.AddDays(7)) && !plan.Muted("dominant",monday), "Vacation selection and resumption");
Check(plan.Sound("journal","system") == "silent" && plan.Sound("monday","system") == "system", "Sound overrides validated");
Check(DailyPlan.Topic("2027-11-08/alert239-0515-30")=="appointment" && DailyPlan.Topic("2027-11-08/10:30")=="appointment"
    && DailyPlan.Topic("2027-11-08/event72")=="event" && DailyPlan.Topic("2027-11-08/review")=="monday"
    && DailyPlan.Topic("2027-11-08/weeklyReview")=="weekly" && DailyPlan.Topic("2027-11-08/journal")=="journal",
    "Distinct notification profiles");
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
Check(NoticePlan.AlertSlot("2027-11-08/alert239-1610-30") == ("2027-11-08/16:10","239"), "Minute-specific reminder target");
Check(NoticePlan.Date("2027-11-08/12:01") == monday, "Minute-specific appointment");
Check(!NoticePlan.IsDominant("2027-11-08/alert239-0560-30"), "Reject malformed minute");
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
    "2027-11-08/24:00", "2027-11-08/04:30", "2027-11-08/12:60", "2027-02-29/priority" })
    Check(!NoticePlan.IsDominant(key), "Not eligible for a reminder action: " + key);
Console.WriteLine("Passed weekly review, local-time snoozes, DST, quiet windows, Dominant badge and reminder action targets.");
using var mobileDoc = System.Text.Json.JsonDocument.Parse("""
  {"android8":{"shortcut":"todo","background":"sage","opacity":35,"size":16,"preview":true,"previewAt":1200},
   "breaks":[["2027-11-08","2027-11-11"]],
   "journal8":{"habits":[
      {"id":"paused","reminder":480,"days":[1,2,3,4,5],"pause":true},
      {"id":"target","reminder":780,"days":[1,2,3,4,5],"target":1,"checks":["2027-11-08"]},
      {"id":"weekly","reminder":600,"starts":"2027-11-14","days":[7]},
      {"id":"today","reminder":420,"days":[1,3,5],"target":3,"checks":["2027-11-08"]},
      {"id":"expired","reminder":900,"through":"2027-10-15","days":[1,2,3]},
      {"id":"off","reminder":null,"days":[1,2,3]}]}}
  """);
var mobile = MobilePlan8.Read(mobileDoc.RootElement);
Check(mobile.Shortcut=="todo" && mobile.Size==16 && mobile.Opacity==35 && mobile.Background=="sage",
    "Widget appearance and quick capture");
var start8=new DateTimeOffset(2027,11,8,5,0,0,TimeSpan.Zero);
var jobs=mobile.Next(start8,utc,_=>-1).ToDictionary(j=>j.Tag);
Check(jobs.Count==5 && jobs["tomorrow8"].When==start8.AddHours(15),"Enabled jobs and preview time");
Check(jobs["habit8.paused"].Day==monday.AddDays(4),"Pause on vacation and resume on a selected day");
Check(jobs["habit8.target"].Day==monday.AddDays(7),"Skip remaining days when weekly target met");
Check(jobs["habit8.weekly"].Key=="habits/2027-11-14","Start date and Sunday mapping");
Check(jobs["habit8.today"].Day==monday.AddDays(2),"Skip checked day");
Check(!MobilePlan8.Read(defaults.RootElement).Next(start8,utc,_=>-1).Any(),"No opt-in after upgrade");
Check(mobile.Next(start8,utc,_=>monday.DayNumber).All(j=>j.Day>monday),"No duplicate jobs on restart");
Console.WriteLine("Passed habit delivery, vacation pauses, weekly targets, time selection and lock shortcut preferences.");
