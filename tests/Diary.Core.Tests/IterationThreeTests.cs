using System.Text.Json;
using Diary.Core;
using Microsoft.Data.Sqlite;

internal static class IterationThreeTests
{
    private sealed class FixedClock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(2026, 12, 21, 6, 0, 0, TimeSpan.Zero);
    }

    private static void Check(bool yes, string failure)
    {
        if (!yes) throw new InvalidOperationException(failure);
    }

    public static void Run()
    {
        string file = Path.Combine(Path.GetTempPath(), $"upgrade-{Guid.NewGuid():N}.sqlite");
        string other = file + ".second";
        try
        {
            using (var db = new SqliteConnection($"Data Source={file};Pooling=False"))
            {
                db.Open();
                using var cmd = db.CreateCommand();
                cmd.CommandText = """
                    CREATE TABLE entries(id INTEGER PRIMARY KEY AUTOINCREMENT,slot TEXT NOT NULL,body TEXT NOT NULL,
                        priority INTEGER NOT NULL DEFAULT 0,done INTEGER NOT NULL DEFAULT 0,carried INTEGER NOT NULL DEFAULT 0,
                        reminder_since_ms INTEGER NOT NULL DEFAULT 0);
                    CREATE UNIQUE INDEX one_per_appointment ON entries(slot) WHERE slot GLOB '*/??:??';
                    CREATE TABLE reminder_settings(id INTEGER PRIMARY KEY,priorities INTEGER,monday INTEGER,morning_minutes INTEGER,lead_minutes INTEGER);
                    CREATE TABLE delivered(slot TEXT PRIMARY KEY NOT NULL);
                    INSERT INTO entries VALUES
                      (1,'2027-01/month','Holiday',1,0,0,0),
                      (3,'2027-01-05/10:30','Dentist',1,0,0,16790),
                      (5,'2027-01-05/priority','First',1,1,0,910),
                      (8,'2027-01-05/priority','Other',1,0,0,912),
                      (9,'2027-01-04/note0','Jo',0,0,1,0),
                      (10,'2027-01-04/note2','Lunch',0,1,0,0),
                      (11,'2027-01-04/note3','Café ☕ ''&''',0,0,0,0);
                    INSERT INTO reminder_settings VALUES (1,1,1,501,30);
                    INSERT INTO delivered VALUES ('2027-01-04/review');
                    PRAGMA user_version=2;
                    """;
                cmd.ExecuteNonQuery();
            }
            var clock = new FixedClock();
            var store = new DiaryStore(file,clock);
            JsonElement Send(object request, bool success=true)
            {
                var response = store.Handle(JsonSerializer.Serialize(request));
                using var doc = JsonDocument.Parse(response);
                Check(doc.RootElement.GetProperty("ok").GetBoolean() == success, $"Unexpected result {response}");
                return doc.RootElement.Clone();
            }
            JsonElement[] Rows() => [.. Send(new {op="load"}).GetProperty("entries").EnumerateArray()];
            string Id(string slot) => Rows().Last(r=>r.GetProperty("key").GetString()==slot).GetProperty("id").GetString()!;
            var migrated = Send(new {op="load"});
            var saved = File.ReadAllBytes(file+".before-v3.json");
            Check(migrated.GetProperty("migrationVerified").GetBoolean() &&
                migrated.GetProperty("migratedCount").GetInt32()==7, "No upgrade verification.");
            Check(File.ReadAllBytes(file+".before-v6.json").SequenceEqual(saved), "Version 2 changed entries before list consolidation.");
            var phoneNote=Rows().Single(r=>r.GetProperty("id").GetString()=="9");
            Check(phoneNote.GetProperty("key").GetString()=="2027-01-04/note3" &&
                phoneNote.GetProperty("text").GetString()=="Jo" && phoneNote.GetProperty("carried").GetBoolean(),
                "Phone item was not preserved in Notes.");
            Check(store.InspectBackup(saved)==7 && Id("2027-01-05/priority")=="8", "Legacy IDs lost.");
            Check(store.GetReminderSettings()==new ReminderSettings(true,true,501,30)
                && !store.MarkDelivered("2027-01-04/review"), "Legacy reminder state lost.");
            Console.WriteLine("Passed exact version 2 upgrade with private recovery copy and stable IDs.");

            string prefs="""{"mode":"Light","icons":[1,2,0,0],"hidden":["2027-01-11"],"vacation":["2027-07-04"]}""";
            Send(new {op="prefs",prefs});
            Send(new {op="prefs",prefs="[]"},false);
            Check(store.GetPreferences()==prefs && Send(new {op="load"}).GetProperty("prefs").GetString()==prefs, "Preferences lost.");
            Send(new {op="save",key="2026-12-21/priority",text="First week"});
            Send(new {op="save",key="2028-01-03/priority",text="Another year"});
            Send(new {op="save",key="2099-12/month",text="Final month"});
            var batch = new {op="carryBatch",monday="2027-01-04",ids=new[]{"1","3","5","8","9","10","11","11"},toMonday=true};
            Check(Send(batch).GetProperty("changed").GetInt32()==2,"Carry skipped valid items or duplicated.");
            Check(Send(batch).GetProperty("changed").GetInt32()==0,"Carry retries must be idempotent.");
            Check(Id("2027-01-11/priority")!= "8" && Id("2027-01-11/note3")!= "11","Copies missing.");
            Send(new {op="carry",key="2027-01-11/priority",id=Id("2027-01-11/priority"),dest="2027-01-12"});
            Check(!store.GetReminders(clock.GetUtcNow(),TimeZoneInfo.Utc).Any(r=>r.Key=="2027-01-05/priority"),
                "Carried or finished items should not fire.");
            const string next="2027-12-31/priority";
            Send(new {op="save",key=next,text="New year"});
            var newYear = new {op="carryBatch",monday="2027-12-27",ids=new[]{Id(next)}};
            Check(Send(newYear).GetProperty("changed").GetInt32()==1 && Id("2028-01-07/priority")!=Id(next),"Weekday across year.");
            Console.WriteLine("Passed preferences, selected carry, duplicate retry, custom date and year crossing.");

            const string first="2027-01-05/10:30";
            const string second="2027-01-12/10:30";
            const string third="2027-01-19/10:30";
            Send(new {op="save",key=first,id="3",text="Team",priority=true,repeat="Weekly"});
            var day=new DateOnly(2027,1,12);
            Check(store.ReadRange(day,day).Single(d=>d.Key==second).Text=="Team", "Widget occurrence missing.");
            Check(store.GetReminders(new DateTimeOffset(2027,1,11,6,0,0,TimeSpan.Zero),TimeZoneInfo.Utc).Any(r=>r.Key==second),
                "Repeating reminder missing.");
            Send(new {op="save",key="2027-01-12/12:30",text="Busy"});
            Send(new {op="save",key=second,seriesId="3",dest="2027-01-12/12:30",text="Overlap"},false);
            Check(store.ReadRange(day,day).Any(d=>d.Key==second),"Failed move changed series.");
            Send(new {op="save",key=second,seriesId="3",dest="2027-01-12/11:00",text="Moved"});
            Send(new {op="delete",key=third,seriesId="3"});
            var days=store.ReadRange(day, day.AddDays(14));
            Check(!days.Any(d=>d.Key==second||d.Key==third) && days.Any(d=>d.Text=="Moved") &&
                days.Single(d=>d.Key=="2027-01-26/10:30").Text=="Team","Series exception ignored.");
            Send(new {op="save",key=first,id="3",dest="2027-01-05/11:30",text="Later"});
            Check(Id("2027-01-05/11:30")=="3","Appointment move changed ID.");
            Send(new {op="save",key="2028-02-29/12:00",text="Leap",repeat="Yearly"});
            Check(store.ReadRange(new DateOnly(2032,2,28),new DateOnly(2032,3,1)).Count(r=>r.Text=="Leap")==1, "Leap years.");
            Console.WriteLine("Passed recurring appointment edits, move conflicts, reminders, leap day and widget expansion.");

            Send(new {op="save",key="2027-01-03/05:00",text="Flight",priority=true});
            Send(new {op="save",key="2027-01-02/23:30",text="Last train",priority=true,repeat="Daily"});
            Send(new {op="save",key="2027-01-03/09:30",text="Sunday walk"});
            var sunday = new DateOnly(2027,1,3);
            var weekend = store.ReadRange(sunday,sunday);
            Check(weekend.Any(r=>r.Key=="2027-01-03/05:00") && weekend.Any(r=>r.Key=="2027-01-03/09:30")
                && weekend.Any(r=>r.Key=="2027-01-03/23:30"),"Sunday must include early, half-hour and late times.");
            var sundayPlan=store.GetReminders(new DateTimeOffset(2027,1,3,0,0,0,TimeSpan.Zero),TimeZoneInfo.Utc);
            Check(sundayPlan.Any(r=>r.Body=="Flight" && r.When.Hour==4 && r.When.Minute==30)
                && sundayPlan.Any(r=>r.Key=="2027-01-03/23:30" && r.When.Hour==23 && r.When.Minute==0)
                && !sundayPlan.Any(r=>r.Key=="2027-01-02/23:30"),"Early/late reminder rollover.");
            var extended = new {op="import",items=new[]{
                new {key="2027-01-10/05:00",uid="sun-early",text="Dawn"},
                new {key="2027-01-10/23:00",uid="sun-late",text="Night"},
                new {key="2027-01-10/23:30",uid="sun-repeat",text="Already booked"}
            }};
            Check(Send(extended).GetProperty("changed").GetInt32()==2,"Calendar import at extended hours.");
            Console.WriteLine("Passed 05:00-23:30 storage, imports, Sunday half-hours and overnight reminder rollover.");

            var incoming=new {op="import",items=new[]{
                new {key="2027-01-12/12:30",calendarUid="busy",text="Other"},
                new {key="2027-01-12/14:30",calendarUid="free",text="Cold tea"},
                new {key="2027-01-26/11:30",calendarUid="virtual",text="Reserved"},
                new {key="2027-01-12/priority",calendarUid="anniv",text="Anniversary"}
            }};
            Check(Send(incoming).GetProperty("changed").GetInt32()==2 && Send(incoming).GetProperty("changed").GetInt32()==0,
                "Calendar import duplicated or overwrote.");
            CheckPortraitUpgrade(file, clock);
            var copy=store.ExportBackup();
            var clean = new DiaryStore(other,clock);
            Check(clean.InspectBackup(copy)==Rows().Length && clean.RestoreBackup(copy)==Rows().Length, "Restore count mismatch.");
            Check(clean.ExportBackup().SequenceEqual(copy),"Clean restore changed saved data.");
            Check(clean.GetReminders(clock.GetUtcNow(),TimeZoneInfo.Utc).SequenceEqual(store.GetReminders(clock.GetUtcNow(),TimeZoneInfo.Utc)),
                "Restored schedule changed.");
            var damaged = copy.ToArray();
            damaged[damaged.Length/2] ^= 1;
            try { clean.RestoreBackup(damaged); throw new InvalidOperationException("Accepted corrupted file."); }
            catch(InvalidDataException) { }
            Check(clean.ExportBackup().SequenceEqual(copy),"Rejected restore affected the diary.");
            clean.RestoreBackup(saved);
            Check(File.ReadAllBytes(other+".before-restore.json").SequenceEqual(copy) && clean.ExportBackup().SequenceEqual(saved),
                "Restore safety copy or replacement mismatch.");
            Console.WriteLine("Passed import conflict checks, clean restore, exact backup round-trip and corruption rollback.");
        }
        finally
        {
            foreach(var path in new[]{file,other})
                foreach (var suffix in new[]{"",".before-v3.json",".before-v6.json",".before-restore.json",".before-0.12.5-build21.json"})
                    File.Delete(path+suffix);
        }
    }

    private static void CheckPortraitUpgrade(string source, TimeProvider clock)
    {
        // Simulate 0.3.3 with entries added since the old seven-row migration.
        // The fixture closes every connection before copying the database.
        string file = source + ".portrait";
        string first = file + ".before-0.3.2.json";
        string previous = file + ".before-0.3.3.json";
        string backup = file + ".before-0.12.5-build21.json";
        File.Copy(source, file);
        try
        {
            // An actual version 3 installation predates carry-trail metadata.
            using (var fixture = new SqliteConnection($"Data Source={file};Pooling=False"))
            {
                fixture.Open();
                using var clear = fixture.CreateCommand();
                clear.CommandText = "UPDATE entries SET detail_json = NULL";
                clear.ExecuteNonQuery();
            }
            var store = new DiaryStore(file, clock);
            byte[] oldest = store.ExportBackup();
            File.WriteAllBytes(first, oldest);
            using var late = JsonDocument.Parse(store.Handle(
                """{"op":"save","key":"2027-01-03/23:00","text":"Last appointment"}"""));
            Check(late.RootElement.GetProperty("ok").GetBoolean(), "Could not prepare a late Sunday appointment.");
            byte[] earlier = store.ExportBackup();
            File.WriteAllBytes(previous, earlier);
            // A note and preferences can change between updates with no change in row count.
            const string prefs = """{"mode":"Dark","portraitWeeks":{"2027-01-04":12},"portraitHolidayTint":1}""";
            using var edit = JsonDocument.Parse(store.Handle(
                """{"op":"save","key":"2027-01-04/note3","id":"11","text":"Revised note"}"""));
            using var settings = JsonDocument.Parse(store.Handle(JsonSerializer.Serialize(new { op = "prefs", prefs })));
            Check(edit.RootElement.GetProperty("ok").GetBoolean() && settings.RootElement.GetProperty("ok").GetBoolean(),
                "Could not prepare 0.3.3 edits.");
            store.MarkDelivered("2027-01-10/05:00");
            byte[] original = store.ExportBackup();
            using (var db = new SqliteConnection($"Data Source={file};Pooling=False"))
            {
                db.Open();
                using var command = db.CreateCommand();
                command.CommandText = "ALTER TABLE entries DROP COLUMN detail_json; ALTER TABLE entries DROP COLUMN pinned; ALTER TABLE entries DROP COLUMN ink; ALTER TABLE entries DROP COLUMN highlight; ALTER TABLE entries DROP COLUMN duration; ALTER TABLE entries DROP COLUMN event_kind; ALTER TABLE entries DROP COLUMN span_days; ALTER TABLE entries DROP COLUMN alert_days; DROP TABLE entry_change; DROP TABLE recently_deleted; PRAGMA user_version = 3;";
                command.ExecuteNonQuery();
            }
            store.GetReminders(clock.GetUtcNow(), TimeZoneInfo.Utc);
            Check(!File.Exists(backup), "A background refresh consumed the layout check.");
            Check(File.ReadAllBytes(file + ".before-v4.json").SequenceEqual(original) &&
                store.ExportBackup().SequenceEqual(original), "Recovery migration modified the diary.");
            int count = store.InspectBackup(original);
            const string load = """{"op":"load"}""";
            // A blocked destination must leave the existing diary available.
            Directory.CreateDirectory(backup);
            using (var blocked = JsonDocument.Parse(store.Handle(load)))
            {
                var data = blocked.RootElement;
                Check(data.GetProperty("ok").GetBoolean() && data.GetProperty("entries").GetArrayLength()==count &&
                    !data.GetProperty("layoutCheck").GetProperty("snapshotSaved").GetBoolean(),
                    "A failed safety copy blocked access or falsely reported success.");
            }
            Directory.Delete(backup);
            using var response = JsonDocument.Parse(store.Handle(load));
            var root = response.RootElement;
            var check = root.GetProperty("layoutCheck");
            Check(root.GetProperty("prefs").GetString()==prefs && root.GetProperty("entries").EnumerateArray()
                .Single(row=>row.GetProperty("id").GetString()=="11").GetProperty("text").GetString()=="Revised note",
                "The layout update missed changes made after the previous backup.");
            Check(count > 7 && root.GetProperty("migratedCount").GetInt32()==7 &&
                check.GetProperty("snapshotSaved").GetBoolean() && check.GetProperty("count").GetInt32()==count &&
                root.GetProperty("entries").GetArrayLength()==count, "Layout check used a stale migration count.");
            Check(original.SequenceEqual(File.ReadAllBytes(backup)) && original.SequenceEqual(store.ExportBackup()),
                "The layout update changed the diary or recovery copy.");
            using var update = JsonDocument.Parse(store.Handle("""{"op":"save","key":"2027-01-03/priority","text":"Sunday plans"}"""));
            using var reopen = JsonDocument.Parse(new DiaryStore(file,clock).Handle(load));
            Check(update.RootElement.GetProperty("ok").GetBoolean() &&
                reopen.RootElement.GetProperty("entries").GetArrayLength()==count+1 &&
                !reopen.RootElement.TryGetProperty("layoutCheck", out _) && original.SequenceEqual(File.ReadAllBytes(backup)),
                "A later launch replaced the original snapshot or lost a new entry.");
            Check(oldest.SequenceEqual(File.ReadAllBytes(first)) && earlier.SequenceEqual(File.ReadAllBytes(previous)),
                "A previous release's recovery copy changed.");
            Console.WriteLine("Passed 0.3.3 to 0.6.6 snapshots, recent edits, alarm-first launch, retry and reopen.");
        }
        finally
        {
            if (Directory.Exists(backup)) Directory.Delete(backup);
            File.Delete(first);
            File.Delete(previous);
            File.Delete(backup);
            File.Delete(file + ".before-v4.json");
            File.Delete(file + ".before-v5.json");
            File.Delete(file + ".before-v6.json");
            File.Delete(file);
        }
    }
}
