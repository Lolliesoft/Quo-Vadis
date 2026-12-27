using System.Globalization;
using System.Text;
using System.Text.Json;
using QuoVadis;

static void Verify(bool ok, string description)
{
    if (!ok) throw new Exception(description);
}

static JsonElement Parse(string data, DateOnly from, DateOnly through)
{
    using var parsed = JsonDocument.Parse(CalendarSource.File(Encoding.UTF8.GetBytes(data), from, through));
    return parsed.RootElement.Clone();
}

static string LocalKey(DateTime utc) =>
    utc.ToLocalTime().ToString("yyyy-MM-dd/HH:mm", CultureInfo.InvariantCulture);

const string data = """
BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:one
DTSTART;VALUE=DATE:20261221
SUMMARY:Early day
END:VEVENT
BEGIN:VEVENT
UID:two
DTSTART;TZID=America/New_York:20261222T103000
SUMMARY:Aunt\, Susan
  and Paul
BEGIN:VALARM
SUMMARY:ignored
END:VALARM
END:VEVENT
BEGIN:VEVENT
UID:three
DTSTART:20261223T150000Z
SUMMARY:utc
END:VEVENT
BEGIN:VEVENT
UID:series
DTSTART:20261224T153000
RRULE:FREQ=WEEKLY;COUNT=5;BYDAY=TH,SA
EXDATE:20261226T153000
SUMMARY:weekly
END:VEVENT
BEGIN:VEVENT
UID:series
RECURRENCE-ID:20261231T153000
DTSTART:20261231T163000
SUMMARY:one moved
END:VEVENT
BEGIN:VEVENT
UID:series
RECURRENCE-ID:20270102T153000
STATUS:CANCELLED
END:VEVENT
BEGIN:VEVENT
UID:month
DTSTART:20200131T153000
RRULE:FREQ=MONTHLY
SUMMARY:monthly
END:VEVENT
BEGIN:VEVENT
UID:day
DTSTART:20261225T130000
RRULE:FREQ=DAILY;UNTIL=20261227
SUMMARY:daily
END:VEVENT
BEGIN:VEVENT
UID:year
DTSTART;VALUE=DATE:20001225
RRULE:FREQ=YEARLY
SUMMARY:yearly
END:VEVENT
BEGIN:VEVENT
UID:skip
DTSTART:bad
SUMMARY:invalid date
END:VEVENT
BEGIN:VEVENT
UID:cancelled
DTSTART:20261225T120000Z
SUMMARY:gone
STATUS:CANCELLED
END:VEVENT
END:VCALENDAR
""";
var result = Parse(data, new(2026, 12, 21), new(2027, 1, 3));
var rows = result.GetProperty("events").EnumerateArray().ToArray();
string? Key(string title) => rows.Single(row => row.GetProperty("text").GetString() == title).GetProperty("key").GetString();
Verify(rows.Length == 10, "Expected 10 events after exclusions and cancellations");
Verify(rows.Count(row => row.GetProperty("text").GetString() == "daily") == 3, "Inclusive daily UNTIL");
Verify(Key("weekly") == "2026-12-24/15:30", "Weekly BYDAY, exclusions and detached instances");
Verify(Key("one moved") == "2026-12-31/16:30", "Detached instance uses its new start");
Verify(Key("monthly") == "2026-12-31/15:30", "Monthly recurrence on day 31");
Verify(Key("Aunt, Susan and Paul") == LocalKey(new(2026, 12, 22, 15, 30, 0, DateTimeKind.Utc)),
    "Unfolding, unescaping, nested alarm and New York to device timezone conversion");
Verify(Key("utc") == LocalKey(new(2026, 12, 23, 15, 0, 0, DateTimeKind.Utc)), "UTC to device timezone conversion");
Verify(rows.Count(row => row.GetProperty("allDay").GetBoolean()) == 2, "All-day events");
Verify(Key("Early day") == "2026-12-21/priority" && Key("yearly") == "2026-12-25/priority",
    "All-day events keep their date and map to Dominant");
Verify(result.GetProperty("skipped").GetInt32() == 1, "Invalid date reported");

// The import review must see exact times, even when a pre-05:00 or off-grid event cannot be selected.
var starts = new[] { "20261226T233000", "20261227T000000", "20261227T043000", "20261227T050000",
    "20261227T121500", "20261227T233000", "20261228T000000", "20261227T050000" };
var entries = starts.Select(start => $"BEGIN:VEVENT\nUID:{start}\nDTSTART:{start}\nSUMMARY:Visit\nEND:VEVENT");
var sunday = new DateOnly(2026, 12, 27);
var boundary = Parse("BEGIN:VCALENDAR\n" + string.Join('\n', entries) + "\nEND:VCALENDAR", sunday, sunday);
var keys = boundary.GetProperty("events").EnumerateArray().Select(row => row.GetProperty("key").GetString());
Verify(keys.SequenceEqual(new[] { "2026-12-27/00:00", "2026-12-27/04:30", "2026-12-27/05:00",
    "2026-12-27/12:15", "2026-12-27/23:30" }), "Sunday, exact times, duplicate IDs and inclusive date boundaries");

Console.WriteLine("Calendar parser checks passed.");
