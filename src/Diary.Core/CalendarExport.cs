using System.Globalization;
using System.Text;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    // A self-contained calendar year. Materialize visible occurrences so that moved
    // appointments and excluded dates survive export without any cross-year leakage.
    public byte[] ExportAppointments(int year)
    {
        if (year is < 2026 or > 2099) throw new ArgumentOutOfRangeException(nameof(year));
        var rows = Transact(command => ReadEntries(command).Where(x => x.Key.Contains(':')).ToArray());
        var start = new DateOnly(year, 1, 1);
        var end = start.AddYears(1);
        var occupied = rows.Select(e => e.Key).ToHashSet();
        var output = new StringBuilder();
        var timestamp = (clock ?? TimeProvider.System).GetUtcNow().ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        void Line(string text)
        {
            int bytes = 0;
            foreach (var c in text.EnumerateRunes())
            {
                if (bytes + c.Utf8SequenceLength > 75)
                {
                    output.Append("\r\n ");
                    bytes = 1;
                }
                output.Append(c.ToString());
                bytes += c.Utf8SequenceLength;
            }
            output.Append("\r\n");
            if (output.Length > 24 * 1024 * 1024)
                throw new InvalidDataException("Calendar export exceeds the supported size.");
        }
        static string Escape(string text) => text.Replace("\\","\\\\").Replace(",","\\,").Replace(";","\\;")
            .ReplaceLineEndings("\\n");
        static string Stamp(DateTime date) => date.ToString("yyyyMMdd'T'HHmmss", CultureInfo.InvariantCulture);
        Line("BEGIN:VCALENDAR");
        Line("VERSION:2.0");
        Line("PRODID:-//Chunky Corduroy Studios Inc.//PlanMyWeek//EN");
        Line("CALSCALE:GREGORIAN");
        foreach (var item in rows)
        {
            var original = ParseDay(item.Key[..10]);
            if (original >= end) continue;
            for (var date = original > start ? original : start; date < end; date = date.AddDays(1))
            {
                if (date != original)
                {
                    if (item.Repeat == null) break;
                    if (!Occurs(item, date, item.Key[10..]) || !occupied.Add(Day(date) + item.Key[10..])) continue;
                }
                var begin = date.ToDateTime(TimeOnly.MinValue).AddMinutes(Minutes(item.Key));
                Line("BEGIN:VEVENT");
                Line("UID:" + item.Id + "-" + Day(date) + "@planmyweek.local");
                Line("DTSTAMP:" + timestamp);
                // Use actual UTC instants for a fixed city. Unzoned entries
                // remain floating wall times as in earlier diary exports.
                var suffix = "";
                if (item.Detail?.TimeZone != null)
                {
                    begin = LocalTime(date,TimeOnly.FromDateTime(begin),AppointmentZone(item,TimeZoneInfo.Local)).UtcDateTime;
                    suffix = "Z";
                }
                Line("DTSTART:" + Stamp(begin) + suffix);
                Line("DTEND:" + Stamp(begin.AddMinutes(item.Duration ?? 30)) + suffix);
                Line("SUMMARY:" + Escape(item.Text));
                if (!string.IsNullOrWhiteSpace(item.Detail?.Location)) Line("LOCATION:" + Escape(item.Detail.Location));
                if (!string.IsNullOrWhiteSpace(item.Detail?.Notes)) Line("DESCRIPTION:" + Escape(item.Detail.Notes));
                if (!string.IsNullOrWhiteSpace(item.Detail?.Category)) Line("CATEGORIES:" + Escape(item.Detail.Category));
                Line("END:VEVENT");
            }
        }
        Line("END:VCALENDAR");
        return Encoding.UTF8.GetBytes(output.ToString());
    }
}
