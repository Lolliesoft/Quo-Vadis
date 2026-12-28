using System.Text.Json;
using Diary.Core;

internal static class Build14Tests
{
    internal static void Run()
    {
        var path = Path.Combine(Path.GetTempPath(), $"pmw14-{Guid.NewGuid():N}.sqlite");
        var old = path + ".before-0.6.5.json";
        var current = path + ".before-0.12.5-build21.json";
        var store = new DiaryStore(path);
        static void Check(bool ok, string reason)
        {
            if (!ok) throw new InvalidOperationException(reason);
        }
        JsonElement Send(object r)
        {
            using var result = JsonDocument.Parse(store.Handle(JsonSerializer.Serialize(r)));
            var data = result.RootElement;
            Check(data.GetProperty("ok").GetBoolean(),data.ToString());
            return data.Clone();
        }
        try
        {
            // Same schema as build 13. An older snapshot predates the latest edits.
            Send(new {op="save",key="2027-12-27/note2",text="Tea",pinned=true});
            var earlier = store.ExportBackup();
            File.WriteAllBytes(old,earlier);
            Send(new {op="save",key="2027-12-27/note3",text="Cross-year note"});
            Send(new {op="save",key="2027-12-31/priority",text="Confirm hours",priority=true});
            Send(new {op="save",key="2027-12-31/priority",text="Book dentist",done=true});
            Send(new {op="save",key="2027-12-31/23:45",duration=15,text="Last train",detail=new {category="Travel",location="Station"}});
            Send(new {op="save",key="2028-01-01/05:00",text="First train",repeat="Weekly",duration=15});
            Send(new {op="prefs",prefs="""{"mode":"Dark","scheme":11,"six":{"name":"Alex","pages":[{"id":"p","text":"keep this"}]},"bookmark":"2027-12-27/0"}"""});
            store.SaveReminderSettings(new(MorningMinutes:485));
            store.MarkDelivered("2027-12-31/priority");
            byte[] initial = store.ExportBackup();
            store = new DiaryStore(path);
            store.GetReminders(DateTimeOffset.UtcNow,TimeZoneInfo.Utc);
            var load = Send(new {op="load"});
            Check(load.GetProperty("entries").GetArrayLength()==6 && load.GetProperty("layoutCheck").GetProperty("count").GetInt32()==6,"Wrong build 13 row count");
            Check(initial.SequenceEqual(File.ReadAllBytes(current)) && initial.SequenceEqual(store.ExportBackup()),"Upgrade affected the diary or the recovery copy");
            Check(earlier.SequenceEqual(File.ReadAllBytes(old)), "Existing recovery copy replaced");
            int n=0;
            foreach (var category in new[]{"Home","School","Social","Fitness","Finance","Creative"})
                Send(new {op="save",key=$"2028-01-02/{10+n++}:15",text="Categorised",duration=15,detail=new {category}});
            byte[] changed=store.ExportBackup();
            Check(store.InspectBackup(changed)==12,"New categories are not portable");
            Check(!Send(new {op="load"}).TryGetProperty("layoutCheck",out _) && initial.SequenceEqual(File.ReadAllBytes(current)),"Reopening overwrote first-run snapshot");
            Console.WriteLine("Passed build 13 to 14, byte-for-byte snapshot verification, 2027–28 rollover and portable categories.");
        }
        finally
        {
            foreach(var file in new[]{path,old,current}) File.Delete(file);
        }
    }
}
