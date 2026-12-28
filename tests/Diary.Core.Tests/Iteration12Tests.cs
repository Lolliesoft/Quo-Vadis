using Diary.Core;
using System.Text.Json;

internal static class Iteration12Tests
{
    public static void Run()
    {
        var root=Directory.CreateTempSubdirectory("pmw-day12-");
        try
        {
            string file=Path.Combine(root.FullName,"diary.db");
            var db=new DiaryStore(file);
            JsonElement Send(object c)
            {
                using var doc=JsonDocument.Parse(db.Handle(JsonSerializer.Serialize(c)));
                if(!doc.RootElement.GetProperty("ok").GetBoolean())throw new Exception(doc.RootElement.GetProperty("error").GetString());
                return doc.RootElement.Clone();
            }
            static void Check(bool value,string name)
            {
                if(!value)throw new Exception("Iteration 12 failed: "+name);
            }
            const string appointment="2027-01-05/14:30",note="2027-01-04/note3";
            var entry=Send(new{op="save",key=appointment,text="Dentist",duration=60,priority=true,detail=new{alerts=new[]{1440}},createOnly=true});
            string? id=entry.GetProperty("entries")[0].GetProperty("id").GetString();
            Send(new{op="save",key=appointment,text="New appointment",id,duration=60,priority=true});
            var prior=Send(new{op="history12",key=appointment,id}).GetProperty("versions");
            Check(prior.GetArrayLength()==1&&prior[0].GetProperty("text").GetString()=="Dentist","retrieve older appointment");
            var notes=Send(new{op="save",key=note,text="First note"});
            var noteId=notes.GetProperty("entries")[1].GetProperty("id").GetString();
            for(int i=0;i<12;i++) Send(new{op="save",key=note,id=noteId,text="Version "+i});
            prior=Send(new{op="history12",key=note,id=noteId}).GetProperty("versions");
            Check(prior.GetArrayLength()==10&&prior[0].GetProperty("text").GetString()=="Version 10","keep ten newest note revisions");
            Send(new{op="save",key="2027-01-05/priority",text="Visit",priority=true});
            Send(new{op="save",key="2027-01-04/note2",text="Buy milk"});
            Send(new{op="prefs",prefs="""{"alerts9":{"briefing":true,"briefAt":455}}"""});
            var instant=new DateTimeOffset(2027,1,5,7,35,0,TimeSpan.Zero);
            var brief=db.GetReminders(instant,TimeZoneInfo.Utc).Single(r=>r.Key=="2027-01-05/brief12");
            Check(brief.When==instant&&brief.Body.StartsWith("1 appointment · 1 Focus · 1 weekly"),"briefing time and count");
            Check(db.MarkDelivered(brief.Key)&&!db.GetReminders(instant,TimeZoneInfo.Utc).Any(r=>r.Key==brief.Key),"deliver once");
            var backup=db.ExportBackup();
            Check(db.InspectBackup(backup)==4,"backup with briefing and reminders");
            Send(new{op="prefs",prefs="{}"});
            Check(!db.GetReminders(instant,TimeZoneInfo.Utc).Any(r=>r.Key.EndsWith("/brief12")),"disabled briefing");
            db.RestoreBackup(backup);
            Check(Send(new{op="history12",key=note,id=noteId}).GetProperty("versions").GetArrayLength()==0,"replacement isolates history");
            Console.WriteLine("Passed entry history, briefing time, delivery, opt-out and recovery isolation.");
        }
        finally {root.Delete(true);}
    }
}
