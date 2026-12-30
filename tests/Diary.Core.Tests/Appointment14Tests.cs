using Diary.Core;
using System.Text.Json;
using System.Text.Json.Nodes;

internal static class Appointment14Tests
{
    internal static void Run()
    {
        var root = Directory.CreateTempSubdirectory("pmw-appointment14-");
        try
        {
            static void Check(bool ok)
            {
                if (!ok) throw new InvalidDataException("Appointment details or deadline reminder check failed.");
            }
            var db = new DiaryStore(Path.Combine(root.FullName,"test.db"));
            JsonObject Send(object request, bool success = true)
            {
                var answer = JsonNode.Parse(db.Handle(JsonSerializer.Serialize(request)))!.AsObject();
                Check(answer["ok"]!.GetValue<bool>() == success);
                return answer;
            }
            const string key = "2027-11-10/10:00";
            Send(new { op="save", key, text="Museum", duration=60, detail=new {
                bufferBefore=20, bufferAfter=15, completionNote="Reserve next date", steps=new[]{new {text="Bring passes",done=true}}
            } });
            var preserved = Send(new {op="save",key,id="1",text="Museum",detail=new {tags=new[]{"Trip"}}})["entries"]![0]!["detail"]!;
            Check(preserved["bufferBefore"]!.GetValue<int>()==20 && preserved["bufferAfter"]!.GetValue<int>()==15 &&
                  preserved["completionNote"]!.GetValue<string>()=="Reserve next date" && preserved["steps"]![0]!["done"]!.GetValue<bool>());
            var original = db.ExportBackup();
            var roundTrip = new DiaryStore(Path.Combine(root.FullName,"check.db"));
            Check(roundTrip.RestoreBackup(original)==1 && roundTrip.ExportBackup().SequenceEqual(original));
            Send(new {op="save",key,id="1",text="Bad",detail=new {bufferAfter=721}},false);
            Send(new {op="save",key,id="1",text="Bad",detail=new {bufferBefore=-5}},false);
            Send(new {op="save",key,id="1",text="Bad",detail=new {completionNote=new string('x',4001)}},false);
            Check(db.ExportBackup().SequenceEqual(original));
            var cleared = Send(new {op="save",key,id="1",text="Museum",detail=new {
                bufferBefore=0,bufferAfter=0,completionNote=""
            }})["entries"]![0]!["detail"]!;
            Check(cleared["bufferBefore"]==null && cleared["bufferAfter"]==null && cleared["completionNote"]==null);

            const string task = "2027-11-08/note2", deadline = "2099-01-07";
            Send(new {op="save",key=task,text="Return passes", detail=new {deadline,dueReminder=true}});
            Send(new {op="convert",key=task,id="2",text="Return passes",dest="2027-11-08/note3",detail=new {tags=new[]{"Trip"}}});
            Send(new {op="save",key=task,text="Check receipt", detail=new {deadline,dueReminder=true,@private=true}});
            db.SaveReminderSettings(new ReminderSettings(true,false,540));
            var morning = new DateTimeOffset(2099,1,7,9,0,0,TimeSpan.Zero);
            var alert = db.GetReminders(morning,TimeZoneInfo.Utc).Single();
            Check(alert.When==morning && alert.Key==deadline+"/due142" && alert.Body=="Return passes");
            Check(db.MarkDelivered(alert.Key) && db.GetReminders(morning,TimeZoneInfo.Utc).Count==0);
            var backup = db.ExportBackup();
            var copy = new DiaryStore(Path.Combine(root.FullName,"restore.db"));
            Check(copy.RestoreBackup(backup)==3 && copy.ExportBackup().SequenceEqual(backup));
            Console.WriteLine("Passed travel and completion fields, reminder privacy, deduplication and restore.");
        }
        finally {root.Delete(true);}
    }
}
