using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Diary.Core;

internal static class Writing16Tests
{
    internal static void Run()
    {
        static void Check(bool pass, string what)
        {
            if (!pass) throw new InvalidOperationException("Writing 16 · " + what);
        }
        static JsonObject Send(DiaryStore store,object request)
        {
            var result = JsonNode.Parse(store.Handle(JsonSerializer.Serialize(request)))!.AsObject();
            Check(result["ok"]!.GetValue<bool>(), result["error"]?.ToString() ?? "store");
            return result;
        }
        static JsonObject Prefs(DiaryStore store) => JsonNode.Parse(Send(store,new{op="load"})["prefs"]!.ToString())!.AsObject();
        var root=Directory.CreateTempSubdirectory("pmw-writing-");
        try
        {
            var a=new DiaryStore(Path.Combine(root.FullName,"one.db"));
            var b=new DiaryStore(Path.Combine(root.FullName,"two.db"));
            const string id="0123456789abcdef0123456789abcdef";
            const string data="PersonalSampleOnly";
            var prefs=JsonSerializer.Serialize(new {
                personalFonts=new[]{new{id,name="My script",data}},
                writing16=new{active=id,stars=new[]{id}},ink=4,pen=2
            });
            Send(a,new{op="save",key="2027-01-05/priority",text="Review",done=false});
            Send(a,new{op="prefs",prefs});
            var saved=a.ExportBackup();
            foreach(var scope in new[]{new SyncScope10(),new SyncScope10(true,true,true,true)})
            {
                var plain=Encoding.UTF8.GetString(DiaryStore.MergeSync10(saved,null,null,scope).Remote);
                Check(!plain.Contains(data)&&!plain.Contains("My script")&&!plain.Contains(id),"default privacy");
            }
            var enabled=new SyncScope10(Fonts:true);
            var shared=DiaryStore.MergeSync10(saved,null,null,enabled);
            var prior=b.ExportBackup();
            var received=DiaryStore.MergeSync10(prior,null,shared.Remote,enabled);
            Check(received.Conflicts.Length==0,"initial sharing");
            b.ApplySync10(prior,received.Local);
            var actual=Prefs(b);
            Check(actual["personalFonts"]?[0]?["data"]?.ToString()==data &&
                  actual["writing16"]?["active"]?.ToString()==id && actual["writing16"]?["stars"]?[0]?.ToString()==id,"round trip");
            Check(actual["ink"]==null,"independent appearance");
            var from=b.ExportBackup();
            var local=DiaryStore.MergeSync10(from,received.Baseline,shared.Remote,new());
            b.ApplySync10(from,local.Local);
            Check(Prefs(b)["personalFonts"]?[0]?["data"]?.ToString()==data,"disabling sharing keeps local fonts");
            Check(Send(b,new{op="load"})["entries"]?.AsArray().Count==1,"original entry retained");
            Check(WritingFiles16.Open(new byte[50],true)==WritingFiles16.Invalid,"bad font refused");
            Check(WritingFiles16.Open("OTTO01234567"u8.ToArray(),true).Contains("base64"),"OpenType header");
            Check(WritingFiles16.Open("RIFF0123WEBP"u8.ToArray(),false).Contains("image/webp"),"image header");
            Check(WritingFiles16.Open("RIFF0123WEBP"u8.ToArray(),true)==WritingFiles16.Invalid,"image as font");
            using var cmd=JsonDocument.Parse("""{"base64":"JVBERi0xLjQ="}""");
            Check(WritingFiles16.Worksheet(cmd.RootElement).AsSpan().StartsWith("%PDF-"u8),"worksheet");
            Console.WriteLine("Passed private font defaults, independent opt-in sync, file types, worksheet and diary retention.");
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            root.Delete(true);
        }
    }
}
