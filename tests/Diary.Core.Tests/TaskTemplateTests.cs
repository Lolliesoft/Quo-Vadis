using Diary.Core;
using System.Text.Json;

internal static class TaskTemplateTests
{
    internal static void Run()
    {
        var dir = Directory.CreateTempSubdirectory("diary-tasks-");
        try
        {
            var store = new DiaryStore(Path.Combine(dir.FullName,"templates.db3"));
            static void Check(bool ok, string error)
            {
                if (!ok) throw new InvalidOperationException(error);
            }
            JsonElement Call(object command, bool ok = true)
            {
                var response = store.Handle(JsonSerializer.Serialize(command));
                using var result = JsonDocument.Parse(response);
                Check(result.RootElement.GetProperty("ok").GetBoolean() == ok, response);
                return result.RootElement.Clone();
            }
            const string prefs = """{"taskTemplates":[{"name":"Before work","slot":"priority","repeat":"Daily","tasks":["Pack lunch","Water plants"]}],"pen":3}""";
            Call(new {op="prefs",prefs});
            const string daily="2027-12-29/priority", monday="2027-12-27/note2";
            Call(new {op="save",key="2027-12-31/priority",text="Pack lunch",done=true});
            Call(new {op="save",key="2027-12-27/note0",text="Garage"});
            var original=store.ExportBackup();
            var preview=Call(new {op="previewTasks",key=daily,repeat="Daily",
                tasks=new[]{"pack   LUNCH","Water plants"," water plants "}}).GetProperty("taskPreview");
            Check(preview.GetArrayLength()==2 && preview[0].GetProperty("conflict").GetString()=="2027-12-31" &&
                !preview[1].TryGetProperty("conflict",out _),"Incorrect overlap preview");
            Check(original.SequenceEqual(store.ExportBackup()),"Preview wrote entries");
            var dailyTasks=new {op="applyTasks",key=daily,repeat="Daily",detail=new{until="2028-01-02"},
                tasks=new[]{"Water plants"," water  PLANTS ","Go for a walk"}};
            var applied=Call(dailyTasks);
            Check(applied.GetProperty("changed").GetInt32()==2,"Duplicate daily tasks added");
            Check(store.ReadRange(new(2027,12,29),new(2028,1,5)).Count==11,"Daily tasks crossed end date");
            var delivered=store.ExportBackup();
            Call(dailyTasks,false);
            Call(new {op="applyTasks",key="2028-01-01/priority",repeat="Weekly",tasks=new[]{"New task","water plants"}},false);
            Check(delivered.SequenceEqual(store.ExportBackup()),"Stale apply partially wrote tasks");
            var undo=Call(new {op="undo",token=applied.GetProperty("undoToken").GetString()});
            Check(original.SequenceEqual(store.ExportBackup()),"Template undo lost an existing task");
            Call(new {op="redo",token=undo.GetProperty("redoToken").GetString()});
            Check(delivered.SequenceEqual(store.ExportBackup()),"Template redo lost a task");
            Call(new {op="applyTasks",key=monday,repeat="Weekly",tasks=new[]{"Errand"}});
            Check(store.ReadRange(new(2028,1,3),new(2028,1,16)).Count==2,"Weekly repeats missing");
            Call(new {op="applyTasks",key="2027-12-27/note3",repeat="Weekly",tasks=new[]{"Garage"}},false);
            Call(new {op="applyTasks",key=monday,repeat="Daily",tasks=new[]{"Errand"}},false);
            Call(new {op="applyTasks",key="2027-12-27/note1",tasks=new[]{"Bad slot"}},false);
            Call(new {op="applyTasks",key="2027-12-27/08:00",tasks=new[]{"Bad slot"}},false);
            Call(new {op="applyTasks",key=daily,tasks=new[]{"Good",new string('x',81)}},false);
            Call(new {op="applyTasks",key=daily,tasks=new[]{"Bad rule"},repeat="Yearly"},false);
            Call(new {op="applyTasks",key=daily,tasks=new[]{"Bad range"},repeat="Daily",detail=new{until="2027-12-28"}},false);
            var copy=new DiaryStore(Path.Combine(dir.FullName,"restored.db3"));
            copy.RestoreBackup(store.ExportBackup());
            Check(copy.GetPreferences()==prefs && store.ExportBackup().SequenceEqual(copy.ExportBackup()),"Template backup mismatch");
            Call(new {op="prefs",prefs="""{"archives":{"2028":4}}"""});
            var archived=store.ExportBackup();
            Call(new {op="previewTasks",key=daily,repeat="Daily",tasks=new[]{"Crosses archive"}},false);
            Call(new {op="applyTasks",key="2028-01-03/note2",repeat="Never",tasks=new[]{"Locked"}},false);
            Check(archived.SequenceEqual(store.ExportBackup()),"Archived diary changed");
            Call(new {op="applyTasks",key=daily,repeat="Daily",detail=new{until="2027-12-31"},tasks=new[]{"Year-end"}});
            Console.WriteLine("Passed daily and weekly task templates, conflicts, preview, archive, undo and backup checks.");
        }
        finally { dir.Delete(true); }
    }
}
