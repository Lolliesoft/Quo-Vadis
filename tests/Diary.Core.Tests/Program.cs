using Diary.Core;
using System.Text.Json;

if(args.Contains("--sync12"))
{
    OneDrive12Tests.Run().GetAwaiter().GetResult();
    Automatic11Tests.Run();
    return;
}

Writing16Tests.Run();
Weather16Tests.Run();
Focus16Tests.Run();
Diary15Tests.Run();
Schedule15Tests.Run();
Recovery15Tests.Run();
Sync15Tests.Run();
SyncCompare14Tests.Run();
Appointment14Tests.Run();
Organise14Tests.Run();
ContactDataTests.Run();
Iteration13Tests.Run();
Iteration12Tests.Run();
if(args.Contains("--day12"))return;

// Send the same messages as the mobile UI. A fresh store per call exercises reopening.
var path = Path.Combine(Path.GetTempPath(), $"diary-{Guid.NewGuid():N}.sqlite");

static void Check(bool condition, string message)
{
    if (!condition) throw new InvalidOperationException(message);
}

JsonElement[] Send(object request, bool expectSuccess = true)
{
    string json = request as string ?? JsonSerializer.Serialize(request);
    var result = new DiaryStore(path).Handle(json);
    using var document = JsonDocument.Parse(result);
    var root = document.RootElement;
    Check(root.GetProperty("ok").GetBoolean() == expectSuccess, $"Request {json} returned {result}");
    if (expectSuccess)
        return root.GetProperty("entries").EnumerateArray().Select(e => e.Clone()).ToArray();
    Check(!string.IsNullOrWhiteSpace(root.GetProperty("error").GetString()), "Expected an error message");
    return [];
}

JsonElement[] Load() => Send(new { op = "load" });
static string Id(JsonElement entry) => entry.GetProperty("id").GetString()!;
static string Key(JsonElement entry) => entry.GetProperty("key").GetString()!;
static string Body(JsonElement entry) => entry.GetProperty("text").GetString()!;
static bool Flag(JsonElement entry, string name) => entry.GetProperty(name).GetBoolean();

try
{
    Check(Load().Length == 0, "A fresh diary should be blank");
    const string timed = "2027-11-10/10:30";
    const string sample = "Alex's café ☕ & <lunch>";
    var first = Send(new { op = "save", key = timed, text = sample, priority = true }).Single();
    Check(Body(Load().Single()) == sample && Flag(first, "priority"), "Timed priority did not survive reopening");
    var edited = Send(new { op = "save", key = timed, text = "Tea" }).Single();
    Check(Id(first) == Id(edited) && Body(edited) == "Tea" && Flag(edited, "priority"), "Expected in-place update");
    Check(!Flag(Send(new { op = "save", key = timed, id = Id(first), text = "Tea", priority = false }).Single(), "priority"), "Priority flag stuck");
    Send(new { op = "save", key = "2027-11/month", text = "Travel" });
    Send(new { op = "save", key = "2027-11-14/priority", text = "Family" });
    Check(Load().Count(e => Flag(e, "priority")) == 2, "Missing daily or monthly priority");
    Send(new { op = "save", key = "2027-11-14/19:00", text = "Sunday dinner" });
    Send(new { op = "save", key = "2026-12-28/08:00", text = "First slot" });
    Send(new { op = "save", key = "2028-01-02/19:00", text = "Last slot" });
    Console.WriteLine("Passed persistence, timed slots, priorities and diary boundaries.");

    const string notes = "2026-12-28/note0";
    const string next = "2027-01-04/note0";
    var call = Send(new { op = "save", key = notes, text = "Call Jo", priority = true }).Last();
    var done = Send(new { op = "save", key = notes, text = "Call Sam" }).Last();
    Send(new { op = "save", key = notes, id = Id(done), text = Body(done), done = true });
    Send(new { op = "save", key = next, text = "Existing plans" });
    for (int i = 1; i < 4; i++)
        Send(new { op = "save", key = $"2026-12-28/note{i}", text = "Two\nlines" });
    var carry = new { op = "carry", key = notes, id = Id(call) };
    Send(carry);
    Send(carry);
    Send(new { op = "carry", key = notes, id = Id(done) });
    var carryWeek = new { op = "carryWeek", monday = "2026-12-28" };
    Send(carryWeek);
    Send(carryWeek);
    var entries = Load();
    var target = entries.Where(e => Key(e).StartsWith("2027-01-04/note")).ToArray();
    Check(target.Length == 5 && Body(target[0]) == "Existing plans" && Body(target[1]) == "Call Jo", "Duplicate or overwritten item");
    Check(Id(target[1]) != Id(call) && Flag(target[1], "priority"), "Expected distinct copy with priority");
    Check(entries.Count(e => Flag(e, "carried")) == 4 && entries.Count(e => Flag(e, "done")) == 1, "Unexpected source flags");
    for (int i = 1; i < 4; i++)
        Check(Key(target[i+1]) == $"2027-01-04/note{i}" && Body(target[i+1]) == "Two\nlines", "Wrong destination");
    Send(new { op = "save", key = notes, id = Id(call), text = "Old copy" });
    Send(carryWeek);
    Check(Load().Length == entries.Length && Body(Load().Single(e => Id(e) == Id(target[1]))) == "Call Jo", "Editing original changed the copy");
    Send(new { op = "carry", key = next, id = Id(target[1]) });
    Check(Key(Load().Last()) == "2027-01-11/note0", "Could not carry forward a second week");
    Console.WriteLine("Passed individual and bulk carry, completion, retry, ordering and year change.");

    foreach (var key in new[] { "2027-11/month", "2027-11-14/priority" })
    {
        var original = Load().Single(e => Key(e) == key);
        var second = Send(new { op = "save", key, text = new string('a', 80), priority = false }).Last();
        var id = Id(second);
        Check(id != Id(original) && Flag(second, "priority"), "Priority was overwritten or unmarked");
        Send(new { op = "save", key, id, text = "Return books", done = true });
        Send(new { op = "save", key, id, text = "Return library books" });
        var list = Load().Where(e => Key(e) == key).ToArray();
        Check(list.Length == 2 && list[0].GetRawText() == original.GetRawText() && Flag(list[1], "done")
            && Body(list[1]) == "Return library books", "List edit lost another priority or its status");
        Send(new { op = "save", key, text = new string('a', 81) }, false);
        Send(new { op = "carry", key, id = Id(original), dest = "2027-11-01" }, false);
        Send(new { op = "delete", key, id });
        Send(new { op = "save", key, id, text = "Stale item" }, false);
        Check(Load().Single(e => Key(e) == key).GetRawText() == original.GetRawText(), "Wrong priority deleted");
    }
    Console.WriteLine("Passed priority item editing, completion, length, stale-ID and delete checks.");

    var before = Load();
    foreach (var key in new[] { "2026-12/month", "2027-13/month", "2027-02-29/priority", "2027-11-09/note0",
        "2027-11-08/note4", "2027-11-10/24:00", "2027-11-10/08:60", "2027-11-14/04:30", "2100-01-04/priority" })
        Send(new { op = "save", key, text = "Bad date or slot" }, false);
    Send(new { op = "save", key = timed, text = "  " }, false);
    Send(new { op = "save", key = timed, text = new string('x', 81) }, false);
    Send(new { op = "save", key = notes, text = new string('x', 241) }, false);
    Send(new { op = "carryWeek", monday = "2099-12-28" }, false);
    Send(new { op = "carryWeek", monday = "2027-01-01" }, false);
    Send(new { op = "delete", key = notes, id = Id(first) }, false);
    Send("broken json", false);
    Check(JsonSerializer.Serialize(Load()) == JsonSerializer.Serialize(before), "Invalid mutation changed data");
    Send(new { op = "delete", key = timed, id = Id(first) });
    Send(new { op = "save", key = timed, id = Id(first), text = "Stale update" }, false);
    Check(!Load().Any(e => Key(e) == timed), "Entry still present after deletion");
    Console.WriteLine("Passed input validation, stale identifiers and deletion.");
}
finally
{
    File.Delete(path);
    File.Delete(path + ".before-0.16.3.json");
}

ReminderTests.Run();
IterationThreeTests.Run();
RecoveryTests.Run();
ProtectedBackupTests.Run();
LockTests.Run();
BackupHealthTests.Run();
FiveTests.Run();
SixTests.Run();
RefillTests.Run();
TaskTemplateTests.Run();
Build14Tests.Run();
Build15Tests.Run();
Plan7Tests.Run();
Plan8Tests.Run();
Build16Tests.Run();
Plan9Tests.Run();
SyncMerge10Tests.Run();
SyncEngine10Tests.Run();
Drive11Tests.Run();
OneDrive12Tests.Run().GetAwaiter().GetResult();
Automatic11Tests.Run();
WidgetPageTests.Run();
