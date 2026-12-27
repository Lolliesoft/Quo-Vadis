using Android.Content;
using Android.Provider;

namespace QuoVadis;

internal sealed partial class CalendarSource
{
    // Android expands recurring calendar events into real occurrences for the requested period.
    // All-day dates use UTC midnight, whereas timed events belong on the phone's local day.
    internal static string Phone(ContentResolver resolver, DateOnly first, DateOnly last)
    {
        var source = new CalendarSource(first, last);
        // A hidden or removed calendar is never interpreted as deletion of its
        // events. Only visible calendars offered by Android can be reviewed.
        if (CalendarContract.Calendars.ContentUri is { } uri)
        {
            using var calendars = resolver.Query(uri, ["_id","calendar_displayName"], "visible=1", null, null);
            while (calendars?.MoveToNext() == true)
            {
                string id = calendars.GetLong(0).ToString(Invariant);
                source.calendars[id] = calendars.GetString(1) ?? "Calendar " + id;
            }
        }
        static long AsUtc(DateOnly day) => new DateTimeOffset(day.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero).ToUnixTimeMilliseconds();
        using var cursor = CalendarContract.Instances.Query(resolver,
            ["event_id", "begin", "title", "allDay", "eventStatus", "calendar_id", "rrule", "rdate", "end", "eventLocation"], AsUtc(first.AddDays(-1)), AsUtc(last.AddDays(2)))
            ?? throw new IOException();
        while (cursor.MoveToNext())
        {
            if (!cursor.IsNull(4) && cursor.GetInt(4) == 2) continue; // Cancelled.
            bool allDay = cursor.GetInt(3) != 0;
            var milliseconds = cursor.GetLong(1);
            var instant = DateTimeOffset.FromUnixTimeMilliseconds(milliseconds);
            long span = cursor.IsNull(8) ? 0 : cursor.GetLong(8) - milliseconds;
            int? duration = !allDay && span is > 0 and <= 68400000 && span % 900000 == 0 &&
                instant.LocalDateTime.TimeOfDay.TotalMinutes + span / 60000 <= 1440 ? (int)(span / 60000) : null;
            var location = (cursor.GetString(9) ?? "").Replace('\0', ' ').Trim();
            source.Add(allDay ? instant.UtcDateTime : instant.LocalDateTime, allDay,
                cursor.GetString(2) ?? "", FormattableString.Invariant($"android:{cursor.GetLong(0)}:{milliseconds}"),
                cursor.GetLong(5).ToString(Invariant), !cursor.IsNull(6) || !cursor.IsNull(7), duration, location.Length <= 240 ? location : null);
        }
        return source.Result();
    }
}
