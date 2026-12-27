using System.Text;
using System.Text.Json;
using Diary.Core;

internal static class RefillTests
{
    internal static void Run()
    {
        var dir = Directory.CreateTempSubdirectory();
        try
        {
            void Check(bool ok, string message)
            {
                if (!ok) throw new Exception(message);
            }
            JsonElement Call(DiaryStore store, object request, bool success = true)
            {
                var response = store.Handle(JsonSerializer.Serialize(request));
                using var result = JsonDocument.Parse(response);
                Check(result.RootElement.GetProperty("ok").GetBoolean() == success, response);
                return result.RootElement.Clone();
            }
            // A real editor preferences document, including a pen stroke, must survive
            // restart, portable backup and restoration without a UI round trip.
            const string pages = """
                {"bookmark":"2027-11-08/0","six":{"stock":"Cream","metal":"Silver","weight":"Medium"},"pages":[{"id":"j","kind":"journal","day":"2027-11-08","body":"Saved ✓","link":"1","strokes":[[1,2,[1,2,300,400]]]},{"id":"s","kind":"scratch","week":"2027-11-08","body":"Carry"},{"id":"t","kind":"template","body":"Milk","checks":[true]}]}
                """;
            var notebook = new DiaryStore(Path.Combine(dir.FullName, "book.db"));
            Call(notebook,new {op="save",key="2027-11-08/06:15",text="Appointment",detail=new {countdown=true}});
            Call(notebook,new {op="prefs",prefs=pages});
            var reopened = new DiaryStore(Path.Combine(dir.FullName, "book.db"));
            var restored = new DiaryStore(Path.Combine(dir.FullName, "book-copy.db"));
            var diaryCopy = reopened.ExportBackup();
            Check(restored.RestoreBackup(diaryCopy)==1 && restored.GetPreferences()==pages &&
                restored.ExportBackup().SequenceEqual(diaryCopy),"Notebook restoration lost writing, a link or a pen stroke.");
            var phone = new DiaryStore(Path.Combine(dir.FullName, "test.db"));
            var other = new DiaryStore(Path.Combine(dir.FullName, "saved.db"));
            var common = new { op="save", key="2027-01-04/09:15", text="Meeting", duration=45,
                detail=new { notes="Escaped, notes; 🍇\nSecond line " + new string('é',100),location="Room 1",category="Work" } };
            Call(phone,common);
            Call(phone,new {op="save",key="2027-12-27/note2",text="Carry this"});
            Call(phone,new {op="save",key="2027-12-30/priority",text="Birthday",eventKind="Birthday",repeat="Yearly"});
            Call(phone,new {op="prefs",prefs="""{"cover":8,"pages":[{"id":"A","title":"Current"}]}"""});
            other.RestoreBackup(phone.ExportBackup());
            Call(other,new {op="save",key=common.key,id="1",text="Earlier version"});
            Call(other,new {op="save",key="2027-01-04/10:15",text="Missing from phone"});
            Call(other,new {op="prefs",prefs="""{"cover":3,"pages":[{"id":"A","title":"Earlier"},{"id":"B","title":"Missing"}]}"""});
            var bytes = other.ExportBackup();
            var plan = phone.CompareBackup(bytes);
            Check(plan is {NewEntries:1,Matching:2,NewPages:1,Conflicts:1,PageConflicts:1}, "Inaccurate comparison");
            var before = phone.ExportBackup();
            Check(phone.MergeBackup(bytes,plan)==2, "Merge lost data");
            Check(File.ReadAllBytes(Path.Combine(dir.FullName,"test.db.before-merge.json")).SequenceEqual(before), "Missing safety copy");
            Check(phone.GetPreferences().Contains("Current") && !phone.GetPreferences().Contains("Earlier"), "Local page replaced");
            var merged = phone.ExportBackup();
            Check(phone.MergeBackup(bytes,phone.CompareBackup(bytes))==0 && merged.SequenceEqual(phone.ExportBackup()), "Merge duplicated data");
            try { phone.MergeBackup(bytes,plan); throw new Exception("Stale preview accepted"); }
            catch (InvalidDataException) {}
            var ics = Encoding.UTF8.GetString(phone.ExportAppointments(2027));
            Check(ics.Contains("DTSTART:20270104T091500\r\nDTEND:20270104T100000") && ics.Contains("SUMMARY:Meeting") &&
                ics.Contains("Escaped\\, notes\\; 🍇\\nSecond") && !ics.Contains("Birthday") &&
                ics.Split("\r\n").All(x=>Encoding.UTF8.GetByteCount(x)<=75), "Invalid calendar file");
            var refill = new {op="refill",year=2027,cover=4,ids=new[]{"2"}};
            Call(phone,new {op="refill",year=2027,cover=1,ids=new[]{"3"}},false);
            Check(merged.SequenceEqual(phone.ExportBackup()),"Rejected refill changed diary");
            Check(Call(phone,refill).GetProperty("changed").GetInt32()==1, "Selected item not copied");
            Check(Call(phone,refill).GetProperty("changed").GetInt32()==0, "Repeat refill duplicated entry");
            Check(phone.ReadRange(new(2028,1,3),new(2028,1,3)).Single().Key=="2028-01-03/note2","Wrong destination");
            Check(phone.ReadRange(new(2028,12,30),new(2028,12,30)).Single().IsEvent, "Lost birthday");
            var after=phone.ExportBackup();
            Call(phone,new {op="delete",key=common.key,id="1"},false);
            Call(phone,new {op="save",key="2027-02-16/priority",text="Should not change archive"},false);
            Check(after.SequenceEqual(phone.ExportBackup()),"Archived year changed");
            other.RestoreBackup(after);
            Check(after.SequenceEqual(other.ExportBackup()),"Lost archived data on restore");
            Console.WriteLine("Passed backup merge, conflict review, recovery snapshot, ICS, refill and archive tests.");
        }
        finally { dir.Delete(true); }
    }
}
