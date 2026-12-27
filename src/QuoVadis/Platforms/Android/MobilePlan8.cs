using System.Globalization;
using System.Text.Json;

namespace QuoVadis;

internal sealed class MobilePlan8
{
    internal record Habit(string Id,int Minutes,HashSet<int> Days,int Target,DateOnly First, DateOnly Last,
        HashSet<DateOnly> Checked,bool Pause);
    internal record Due(string Tag,string Key,DateOnly Day,DateTimeOffset When,bool Preview);
    internal string Shortcut { get; private set; } = "off";
    internal string Background { get; private set; } = "theme";
    internal int Opacity { get; private set; } = 100;
    internal int Size { get; private set; } = 14;
    internal int Tomorrow { get; private set; } = -1;
    internal List<Habit> Habits { get; } = [];
    private readonly List<(DateOnly From,DateOnly To)> breaks = [];
    private static DateOnly? Day(JsonElement d) =>
        d.ValueKind == JsonValueKind.String && DateOnly.TryParseExact(d.GetString(), "yyyy-MM-dd",
            CultureInfo.InvariantCulture, DateTimeStyles.None, out var day) ? day : null;

    internal static MobilePlan8 Read(JsonElement p)
    {
        static int Int(JsonElement o,string name,int min,int max,int fallback) =>
            o.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out int n) &&
            n >= min && n <= max ? n : fallback;
        static string Str(JsonElement o,string name) =>
            o.TryGetProperty(name,out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : "";
        static bool Flag(JsonElement o,string name) =>
            o.TryGetProperty(name,out var v) && v.ValueKind == JsonValueKind.True;
        var result = new MobilePlan8();
        if (p.TryGetProperty("android8",out var a) && a.ValueKind == JsonValueKind.Object)
        {
            string mode = Str(a,"shortcut"), colour = Str(a,"background");
            if (mode is "quick" or "todo" or "dominant") result.Shortcut = mode;
            if (colour is "paper" or "ink" or "sage" or "navy") result.Background = colour;
            result.Opacity = Int(a,"opacity",0,100,100);
            result.Size = Int(a,"size",11,20,14);
            if (Flag(a,"preview")) result.Tomorrow = Int(a,"previewAt",0,1439,1200);
        }
        if (p.TryGetProperty("breaks",out var vacations) && vacations.ValueKind == JsonValueKind.Array)
            foreach (var pair in vacations.EnumerateArray())
                if (pair.ValueKind == JsonValueKind.Array && pair.GetArrayLength() == 2 &&
                    Day(pair[0]) is { } from && Day(pair[1]) is { } to) result.breaks.Add((from,to));
        if (!p.TryGetProperty("journal8",out var journal) || journal.ValueKind != JsonValueKind.Object ||
            !journal.TryGetProperty("habits",out var habits) || habits.ValueKind != JsonValueKind.Array) return result;
        foreach (var row in habits.EnumerateArray())
        {
            if (row.ValueKind != JsonValueKind.Object || Flag(row,"archived") ||
                !row.TryGetProperty("days",out var days) || days.ValueKind != JsonValueKind.Array) continue;
            var id = Str(row,"id");
            int minutes = Int(row,"reminder",0,1439,-1);
            if (minutes < 0 || id.Length is 0 or > 96 || result.Habits.Any(h => h.Id == id)) continue;
            var weekdays = new HashSet<int>();
            foreach (var d in days.EnumerateArray())
                if (d.ValueKind == JsonValueKind.Number && d.TryGetInt32(out int n) && n is >=1 and <=7) weekdays.Add(n);
            if (weekdays.Count == 0) continue;
            var done = new HashSet<DateOnly>();
            if (row.TryGetProperty("checks",out var checks) && checks.ValueKind == JsonValueKind.Array)
                foreach (var d in checks.EnumerateArray()) if (Day(d) is { } when) done.Add(when);
            var first = row.TryGetProperty("starts",out var start) ? Day(start) : null;
            var last = row.TryGetProperty("through",out var stop) ? Day(stop) : null;
            result.Habits.Add(new Habit(id,minutes,weekdays,Int(row,"target",1,7,weekdays.Count),
                first ?? new DateOnly(2026,12,21),last ?? new DateOnly(2099,12,31),done,Flag(row,"pause")));
        }
        return result;
    }

    internal IEnumerable<Due> Next(DateTimeOffset now, TimeZoneInfo zone, Func<string,int> already)
    {
        if (Tomorrow >= 0)
        {
            const string tag = "tomorrow8";
            var (d,t) = NoticePlan.Daily(now,zone,Tomorrow,already(tag));
            yield return new Due(tag,tag,d,t,true);
        }
        foreach (var h in Habits)
        {
            string tag = "habit8." + h.Id;
            var (day,due) = NoticePlan.Daily(now,zone,h.Minutes,already(tag));
            if (day < h.First) day = h.First;
            while(day <= h.Last)
            {
                int iso = ((int)day.DayOfWeek+6)%7 + 1;
                var monday = day.AddDays(1-iso);
                if (h.Days.Contains(iso) && !h.Checked.Contains(day) &&
                    (!h.Pause || !breaks.Any(v => day >= v.From && day <= v.To)) &&
                    Enumerable.Range(0,7).Count(i => h.Days.Contains(i+1) && h.Checked.Contains(monday.AddDays(i))) < h.Target)
                {
                    due = NoticePlan.Local(day,h.Minutes,zone);
                    yield return new Due(tag,"habits/"+day.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture),day,due,false);
                    break;
                }
                day = day.AddDays(1);
            }
        }
    }
}
