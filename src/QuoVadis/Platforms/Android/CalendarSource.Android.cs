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
        static long AsUtc(DateOnly day) => new DateTimeOffset(day.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero).ToUnixTimeMilliseconds();
        using var cursor = CalendarContract.Instances.Query(resolver,
            ["event_id", "begin", "title", "allDay", "eventStatus"], AsUtc(first.AddDays(-1)), AsUtc(last.AddDays(2)))
            ?? throw new IOException();
        while (cursor.MoveToNext())
        {
            if (!cursor.IsNull(4) && cursor.GetInt(4) == 2) continue; // Cancelled.
            bool allDay = cursor.GetInt(3) != 0;
            var milliseconds = cursor.GetLong(1);
            var instant = DateTimeOffset.FromUnixTimeMilliseconds(milliseconds);
            source.Add(allDay ? instant.UtcDateTime : instant.LocalDateTime, allDay,
                cursor.GetString(2) ?? "", FormattableString.Invariant($"android:{cursor.GetLong(0)}:{milliseconds}"));
        }
        return source.Result();
    }
}
