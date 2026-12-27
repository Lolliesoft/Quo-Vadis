using System.Text.Json;
using Diary.Core;

internal static class WidgetPageTests
{
    internal static void Run()
    {
        var path = Path.Combine(Path.GetTempPath(), $"pmw-shopping-{Guid.NewGuid():N}.sqlite");
        var store = new DiaryStore(path);
        static void Check(bool condition, string reason)
        {
            if (!condition) throw new InvalidOperationException(reason);
        }
        void Send(object request)
        {
            using var doc = JsonDocument.Parse(store.Handle(JsonSerializer.Serialize(request)));
            Check(doc.RootElement.GetProperty("ok").GetBoolean(), "Sample diary write " + doc.RootElement);
        }
        const string prefs = """
        {"untouched":42,"widgetShopping":"Q","widgetNotebook":"n","pages":[
          {"id":"Q","kind":"list","title":"Recipes","body":"Flour\n\nEggs\nSugar","updated":123,"checks":[true,false,false]},
          {"id":"n","kind":"notebook","title":"Notes","body":"Keep me"},
          {"id":"j","kind":"journal","body":"private"}]}
        """;
        try
        {
            Send(new {op="prefs", prefs});
            Check(!store.CompleteShoppingItem("wrong",123,2) && !store.CompleteShoppingItem("Q",122,2) &&
                  !store.CompleteShoppingItem("Q",123,1) && !store.CompleteShoppingItem("Q",123,0),
                "Reject stale widget, checked and empty item");
            Check(store.GetPreferences() == prefs, "Rejected tap left entire notebook unchanged");
            Check(store.CompleteShoppingItem("Q",123,2), "Fresh widget checks shopping item");
            Check(!store.CompleteShoppingItem("Q",123,3), "Stale tap cannot write to new revision");
            using var saved = JsonDocument.Parse(store.GetPreferences());
            Check(DiaryStore.WidgetSelection(saved.RootElement,true)?.Checks.SequenceEqual([true,false,true,false]) == true,
                "First item remains checked");
            Check(DiaryStore.WidgetSelection(saved.RootElement,false)?.Body == "Keep me", "Notebook remains intact");
            Check(saved.RootElement.GetProperty("untouched").GetInt32() == 42, "Other preferences retained");
            Check(!store.GetMobileSettings().Contains("Keep me") && !store.GetMobileSettings().Contains("private"),
                "Background scheduler skips page bodies");
            Check(store.GetWidgetPage(false)?.Body == "Keep me" &&
                store.GetWidgetPage(true)?.Checks[2] == true, "Read just the selected page");
            using var stale = JsonDocument.Parse(store.Handle(JsonSerializer.Serialize(new { op="prefs",prefs })));
            Check(!stale.RootElement.GetProperty("ok").GetBoolean(), "A stale UI save cannot undo the check-off");
            Send(new {op="prefs",prefs=store.GetPreferences()});
            string revision=saved.RootElement.GetProperty("widgetRevision").GetString()!;
            foreach (var blocked in new[]{prefs.Replace("\"kind\":\"list\"", "\"kind\":\"journal\""),
                                         prefs.Replace("\"id\":\"Q\"", "\"id\":\"Q\",\"deleted\":123"),
                                         prefs.Replace("\"untouched\":42","\"widgetPrivate\":true"),
                                         prefs.Replace("\"id\":\"Q\"", "\"id\":\"Q\",\"week\":\"2027-04-01\"")
                                              .Replace("\"untouched\":42","\"archives\":{\"2027\":123}")})
            {
                Send(new {op="prefs",prefs=blocked.Insert(1,"\"widgetRevision\":\""+revision+"\",")});
                Check(!store.CompleteShoppingItem("Q",123,2), "Block journal, trash, hidden and archive actions");
                using var masked = JsonDocument.Parse(store.GetPreferences());
                Check(DiaryStore.WidgetSelection(masked.RootElement,true) == null, "No private page preview");
                Check(store.GetWidgetPage(true) == null, "Blocked page excluded from the background read");
            }
            Send(new {op="prefs",prefs=saved.RootElement.GetRawText()});
            Send(new {op="save",key="2027-12-24/priority",text="Eve", eventKind="Birthday", repeat="Yearly",span=1,alertDays=1});
            Send(new {op="save",key="2027-12-25/10:15",text="Brunch",detail=new { countdown=true }});
            Check(store.NextCountdown(new DateOnly(2027,12,25),null,new HashSet<int>()) == (new DateOnly(2027,12,25),"Brunch"),
                "Appointment wins over later repeat");
            Check(store.NextCountdown(new DateOnly(2027,12,25),null,new HashSet<int>{2027}) == (new DateOnly(2028,12,24),"Eve"),
                "Archive hidden and recurring birthday included");
            Check(store.NextCountdown(new DateOnly(2027,12,25),"missing",new HashSet<int>()) == null,
                "Removed selection never reveals a different event");
            Console.WriteLine("Passed widget checklist writes, stale tap safeguards, page privacy and countdowns.");
        }
        finally
        {
            foreach (var file in Directory.EnumerateFiles(Path.GetDirectoryName(path)!,Path.GetFileName(path)+"*"))
                File.Delete(file);
        }
    }
}
