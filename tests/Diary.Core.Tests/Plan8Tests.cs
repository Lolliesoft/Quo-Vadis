using Diary.Core;
using System.Text.Json;

internal static class Plan8Tests
{
    internal static void Run()
    {
        var folder=Path.Combine(Path.GetTempPath(),"pmw8-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        var store=new DiaryStore(Path.Combine(folder,"test.sqlite"));
        static void Check(bool ok,string reason)
        {
            if (!ok) throw new InvalidOperationException(reason);
        }
        JsonElement Send(object request, bool ok=true)
        {
            using var json=JsonDocument.Parse(store.Handle(JsonSerializer.Serialize(request)));
            Check(json.RootElement.GetProperty("ok").GetBoolean()==ok,json.RootElement.ToString());
            return json.RootElement.Clone();
        }
        static JsonElement Find(JsonElement response,string key)=>response.GetProperty("entries").EnumerateArray().Single(e=>e.GetProperty("key").GetString()==key);
        static string Id(JsonElement e)=>e.GetProperty("id").GetString()!;
        try
        {
            string key="2027-12-27/note2", dest="2028-01-03/note2";
            var task=Find(Send(new{op="save",key,text="Stock paper",detail=new {project="x",deadline="2027-12-31",steps=new[]{new{text="Colour",done=false}},@private=true,clip="1",stamp="Star"}}),key);
            string id=Id(task);
            var step=Find(Send(new {op="organise8",key,id,detail=new{steps=new[]{new{text="Colour",done=true}}}}),key).GetProperty("detail");
            Check(step.GetProperty("steps")[0].GetProperty("done").GetBoolean() && step.GetProperty("private").GetBoolean() &&
                step.GetProperty("deadline").GetString()=="2027-12-31","Subtask or privacy lost");
            Send(new {op="organise8",key,id,detail=new{deadline="bad-date"}},false);
            var within=Send(new {op="tomorrow8",start="2027-12-29",dest="2027-12-30",selection=new[]{new{id,key}}});
            Check(Find(within,key).GetProperty("detail").GetProperty("deadline").GetString()=="2027-12-30" &&
                within.GetProperty("entries").GetArrayLength()==1,"Midweek list duplicate");
            var daily="2028-01-02/priority";
            var row=Find(Send(new {op="save",key=daily,text="Visit"}),daily);
            var before=store.ExportBackup();
            var carried=Send(new {op="tomorrow8",start="2028-01-02",dest="2028-01-03",selection=new[]{new{id,key},new{id=Id(row),key=daily}}});
            Check(Find(carried,dest).GetProperty("detail").GetProperty("project").GetString()=="x" &&
                Find(carried,"2028-01-03/priority").GetProperty("text").GetString()=="Visit","Week boundary");
            Send(new{op="undo",token=carried.GetProperty("undoToken").GetString()});
            Check(before.SequenceEqual(store.ExportBackup()),"Tomorrow undo");
            string apt="2028-01-04/10:00",next="2028-01-11/10:00";
            var visit=Find(Send(new {op="save",key=apt,text="Therapy",duration=60,detail=new{project="x",@private=true,clip="abc",notes="Receipt"}}),apt);
            Send(new {op="save",key="2028-01-11/09:30",text="Test",duration=45});
            Send(new {op="organise8",key=apt,id=Id(visit),dest=next},false);
            var later="2028-01-11/10:15";
            var move=Find(Send(new {op="organise8",key=apt,id=Id(visit),dest=later}),later);
            Check(Id(move)==Id(visit)&&move.GetProperty("detail").GetProperty("clip").GetString()=="abc","Cross-week move");
            string dup="2028-01-12/10:15";
            var copied=Find(Send(new {op="copyDates",key=later,id=Id(move),tasks=new[]{"2028-01-12"}}),dup);
            Check(!copied.GetProperty("detail").TryGetProperty("clip",out _) && copied.GetProperty("detail").GetProperty("private").GetBoolean(),"Clip copy or privacy");
            string template="2028-02-07/note2", instance="2028-02-14/note2";
            string repeatId=Id(Find(Send(new {op="save",key=template,text="Weekly kit",repeat="Weekly",
                detail=new {deadline="2028-02-09",steps=new[]{new{text="Pack",done=true}}}}),template));
            var laterTask=Find(Send(new{op="organise8",key=instance,seriesId=repeatId,detail=new{project="x"}}),instance).GetProperty("detail");
            Check(laterTask.GetProperty("deadline").GetString()=="2028-02-16" &&
                !laterTask.GetProperty("steps")[0].GetProperty("done").GetBoolean(),"Recurring deadline or subtask");
            string seriesKey="2028-03-06/08:15";
            var recurring=Find(Send(new{op="save",key=seriesKey,text="Lesson",duration=45,repeat="Weekly",detail=new{notes="Lesson text"}}),seriesKey);
            var shift=Send(new{op="organise8",key="2028-03-13/08:15",seriesId=Id(recurring),dest="2028-03-20/10:00"});
            Check(Find(shift,seriesKey).GetProperty("skip")[0].GetString()=="2028-03-13" &&
                Find(shift,"2028-03-20/10:00").GetProperty("detail").GetProperty("notes").GetString()=="Lesson text","Single occurrence move");
            var backup=store.ExportBackup();
            store.RestoreBackup(backup);
            Check(backup.SequenceEqual(store.ExportBackup()),"Project backup");
            Console.WriteLine("Passed planning 8 deadlines, subtasks, privacy, tomorrow, multi-week move, conflicts, undo and backup.");
        }
        finally
        {
            foreach (var file in Directory.EnumerateFiles(folder)) File.Delete(file);
            Directory.Delete(folder);
        }
    }
}
