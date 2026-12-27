using System.Text.Json;
using Diary.Core;

namespace PlanMyWeek.Windows;

internal sealed partial class PlannerWindow
{
    // Exercise the actual packaged WebView, transport and SQLite on synthetic
    // data. The test profile cannot enable startup, notifications or the tray.
    async Task SelfTest()
    {
        if (!test) throw new InvalidOperationException();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(45));
        var token = timeout.Token;
        var dir = Directory.CreateDirectory(Path.Combine(root, "fixture")).FullName;
        string folder = await host.GrantAsync(dir);
        await host.WriteFileAsync(folder, "example.pmw", [1, 2, 3], token);
        try
        {
            await host.WriteFileAsync(folder, "example.pmw", [4], token);
            throw new InvalidDataException("Sync collision overwrote a revision.");
        }
        catch (IOException) { }
        try
        {
            await host.ReadFileAsync(folder, @"..\bad.pmw", token);
            throw new InvalidOperationException("Invalid filename accepted.");
        }
        catch (InvalidDataException) { }
        if ((await host.ReadFileAsync(folder, "example.pmw", token)) is not [1, 2, 3] ||
            (await host.ListFilesAsync(folder, token)) is not ["example.pmw"])
            throw new InvalidDataException("Desktop file round trip failed.");

        async Task Until(string js)
        {
            while (!token.IsCancellationRequested)
            {
                await Task.Delay(120, token);
                string result = await browser.ExecuteScriptAsync(js);
                if (result == "true") return;
                if (result == "false" || result == "null") continue;
                throw new InvalidOperationException(result);
            }
            throw new TimeoutException(js);
        }
        await Until("!!document.querySelector('#desk10') && !!document.querySelector('.hour-slot') && document.querySelector('#overlay').hidden");
        await browser.ExecuteScriptAsync("""
            (async()=>{
                const req = async command => {
                    const result=await DiaryNative.request(command);
                    if(!result?.ok)throw Error("Bridge failure "+command.op);
                    return result;
                };
                const r=await req({op:"desktop10", action:"status"});
                if(r.startup||r.tray||r.notifications)throw Error("Test profile is not isolated");
                await req({op:"sync10",action:"status"});
                await req({op:"save", key:"2027-03-04/10:00", text:"Windows fixture"});
                const data=await req({op:"load"});
                if(data.entries.length!==1||data.entries[0].text!=="Windows fixture")throw Error("Wrong row");
                await req({op:"copy",id:data.entries[0].id,key:data.entries[0].key,dest:"2027-03-11/10:00"});
                await req({op:"sync10",action:"create",provider:"OneDrive",name:"Isolated Windows",exchange:true});
                const kit=await req({op:"sync10",action:"kit"});
                if(!kit.code||!kit.qr)throw Error("Missing recovery kit");
                await req({op:"sync10",action:"sync"});
                window.nativeTest=true;
            })().catch(e=>window.nativeTest=String(e));
            """);
        await Until("window.nativeTest??false");
        if ((await host.ListFilesAsync("exchange",token)).Length != 1)
            throw new InvalidDataException("Encrypted sync revision was not written.");
        var check = new DiaryStore(Path.Combine(root, "diary.db"));
        using var reloaded = JsonDocument.Parse(check.Handle("""{"op":"load"}"""));
        if (reloaded.RootElement.GetProperty("entries").GetArrayLength() != 2)
            throw new InvalidDataException("Desktop saved entries not found.");
    }
}
