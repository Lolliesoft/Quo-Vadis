using System.Text.Json;
using Diary.Core;
using Google.Apis.Auth.OAuth2;
using Google.Apis.Auth.OAuth2.Flows;
using Google.Apis.Auth.OAuth2.Requests;
using Google.Apis.Auth.OAuth2.Responses;

namespace PlanMyWeek.Windows;

internal sealed partial class WindowsSyncHost
{
    // The SDK should construct a PKCE request and reach the stub below.
    // No network, real sign-in or credentials. An invalid state must abort
    // the flow before any code exchange can take place.
    sealed class SyntheticReceiver(string redirect) : ICodeReceiver
    {
        public string RedirectUri => redirect;
        public bool Invoked;
        public Task<AuthorizationCodeResponseUrl> ReceiveCodeAsync(AuthorizationCodeRequestUrl request, CancellationToken token)
        {
            if (request.State.Length != 64 || request.Scope != DriveScope || request.RedirectUri != redirect)
                throw new InvalidDataException("Unexpected desktop authorization request.");
            Invoked = true;
            return Task.FromResult(new AuthorizationCodeResponseUrl { State = "incorrect" });
        }
    }

    internal async Task TestGoogle(CancellationToken token)
    {
        var client = ReadClient("""{"installed":{"client_id":"1234-fiction.apps.googleusercontent.com","client_secret":"synthetic","token_uri":"https://invalid.example"}}"""u8.ToArray());
        try
        {
            ReadClient("""{"web":{"client_id":"1234-fiction.apps.googleusercontent.com","client_secret":"synthetic"}}"""u8.ToArray());
            throw new InvalidOperationException("Accepted Web app credentials.");
        }
        catch (InvalidDataException) { }
        var local = new LocalServerCodeReceiver("test",LocalServerCodeReceiver.CallbackUriChooserStrategy.ForceLoopbackIp);
        var stub = new SyntheticReceiver(local.RedirectUri);
        try
        {
            await GoogleWebAuthorizationBroker.AuthorizeAsync(
                new GoogleAuthorizationCodeFlow.Initializer { ClientSecrets = client },
                [DriveScope], Account, true, token, new NoDiskCache(), new StateReceiver(stub));
            throw new InvalidDataException("Incorrect sign-in state accepted.");
        }
        catch (OperationCanceledException) when (stub.Invoked && !token.IsCancellationRequested) { }
        if (await AccessTokenAsync(false, token) != null || await RefreshAccessTokenAsync(token) != null)
            throw new InvalidDataException("Unexpected noninteractive sign-in.");
        var value = JsonSerializer.Serialize(new Grant(client.ClientId,client.ClientSecret,"fictional-grant"));
        candidate = JsonSerializer.Deserialize<Grant>(value);
        await FinishGoogleConsent(true);
        candidate = new Grant(client.ClientId,client.ClientSecret,"incorrect-account");
        await FinishGoogleConsent(false);
        if (await ReadSecretAsync(GrantKey) != value ||
            (await File.ReadAllBytesAsync(Secret(GrantKey),token)).AsSpan().IndexOf("fictional-grant"u8) >= 0)
            throw new InvalidDataException("Protected token storage failed.");
        await RevokeAsync(token);
        if (await ReadSecretAsync(GrantKey) != null) throw new InvalidDataException("Local grant retained.");
    }
}

internal sealed partial class PlannerWindow
{
    static void CheckContactDestinations()
    {
        static string? Target(string action, string value)
        {
            var command = JsonSerializer.SerializeToElement(new { action, value, text = "Private reminder" });
            return ContactAction13.Destination(command)?.AbsoluteUri;
        }

        if (Target("dial", "+1 (613) 555-0142") != "tel:+16135550142" ||
            Target("email", "jamie+team@example.com") != "mailto:jamie%2Bteam@example.com" ||
            Target("email", "jamie@example.com?bcc=extra@example.com") != null ||
            Target("email", "a%0D%0Abcc@example.com") != null ||
            Target("email", "a@example.com,b@example.com") != null ||
            Target("dial", "6135550142;1234") != null ||
            Target("dial", "tel:123") != null || Target("call", "123") != null)
            throw new InvalidDataException("Unexpected contact destination.");
    }

    // Exercise the actual packaged WebView, transport and SQLite on synthetic
    // data. The test profile cannot enable startup, notifications or the tray.
    async Task SelfTest()
    {
        if (!test) throw new InvalidOperationException();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(45));
        var token = timeout.Token;
        CheckDesktopViews();
        CheckContactDestinations();
        await host.TestGoogle(token);
        await TestAutomaticFolder(token);
        string sample = $"PMW10-{new string('A',32)}-{new string('b',32)}-000000000001.pmw";
        if (!SamsungRelay11.Valid(sample) || SamsungRelay11.Valid(sample + ".partial") ||
            SamsungRelay11.Valid("../" + sample) || SamsungRelay11.Valid(sample + "\n") ||
            SamsungRelay11.ValidSerial("emulator-5554") || SamsungRelay11.ValidSerial("10.0.0.2:5555"))
            throw new InvalidDataException("Incorrect phone transfer validation.");
        using var guard = JsonDocument.Parse("""{"op":"sync10","action":"sync","background":true}""");
        locked = true;
        using var denied = JsonDocument.Parse(await DeviceCommand(guard.RootElement));
        locked = false;
        if (!Flag(denied.RootElement,"locked")) throw new InvalidDataException("Locked background access.");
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
                if(!(await req({op:"notify11",action:"status"})).enabled)throw Error("Reminder preference default");
                await req({op:"notify11",action:"set",enabled:false});
                if((await req({op:"notify11",action:"status"})).enabled)throw Error("Reminder opt out");
                await req({op:"notify11",action:"set",enabled:true});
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
        await Until("window.Sync11CanRun?.() === true");
        await browser.ExecuteScriptAsync("""
            const onActivity=window.Sync11Activity;
            window.Sync11Activity=reload=>{onActivity(reload); window.checkedInTray=true;};
            """);
        Hide();
        due = 0;
        await RunBackgroundCheck();
        if (await browser.ExecuteScriptAsync("window.checkedInTray === true") != "true")
            throw new InvalidDataException("Hidden diary check was not delivered.");
    }

    void CheckDesktopViews()
    {
        if (!test || captureRegistered) throw new InvalidOperationException();
        // No windows or tray icons are shown and no shortcut is registered.
        var entry = new DesktopLine("Fixture appointment", "edit/2027-03-04/10:00");
        var mini = new DesktopCard("mini", "Fixture week", "today", [entry]);
        var note = new DesktopCard("note/fixture", "Notes", "today", Body: "Remember the kiln", Colour: "#ffe69a");
        using var weekPanel = new DesktopPanel(Icon, mini, _ => { });
        using var notePanel = new DesktopPanel(Icon, note, _ => { });
        weekPanel.Populate(mini);
        notePanel.Populate(note);
        if (!weekPanel.TopMost || !notePanel.TopMost || weekPanel.Controls.OfType<ListBox>().Single().Items.Count != 1
             || notePanel.Controls.OfType<TextBox>().Single().Text != note.Body)
            throw new InvalidDataException("Desktop preview did not display the test items.");
        var companion=mini with { Key="companion", WeeklyRows=[new DesktopLine("Call studio","today")] };
        using var floating = new DesktopPanel(Icon, companion, _ => { });
        floating.Populate(companion);
        var tabs=floating.Controls.OfType<TableLayoutPanel>().Single(t=>t.Controls.OfType<RadioButton>().Any());
        tabs.Controls.OfType<RadioButton>().Last().Checked=true;
        if(floating.Controls.OfType<ListBox>().Single().Items[0] is not DesktopLine { Label: "Call studio" })
            throw new InvalidDataException("Weekly companion did not switch to weekly lists.");
        tabs.Controls.OfType<CheckBox>().Single().Checked=false;
        if(floating.TopMost)throw new InvalidDataException("Weekly companion could not be unpinned.");
        using var pinned = new ScratchWindow(Icon, _ => { });
        var sections = new[] { "To do", "Notes", "Phone", "Email" };
        var lists = sections.Select(label => new[] { new { label, target = "today" } }).ToArray();
        for (int tab = 0; tab < sections.Length; ++tab)
        {
            pinned.UpdateList(JsonSerializer.SerializeToElement(new
                { caption = "Week", paper = "#fafafa", ink = "#111111", tab, lists }));
            var rows = pinned.Controls.OfType<ListBox>().Single().Items;
            if (rows.Count != 1 || rows[0]?.ToString() != sections[tab])
                throw new InvalidDataException("Pinned weekly lists opened the wrong section.");
        }
        var original = settings;
        settings = settings with { Tray = true, Agenda = true };
        trayUpcoming = [entry];
        trayFocus = [new DesktopLine("Fixture focus", "today")];
        int Count() => tray.ContextMenuStrip!.Items.OfType<ToolStripMenuItem>().Count(i => i.Text?.StartsWith("Fixture") == true);
        PopulateTray();
        if (Count() != 2) throw new InvalidDataException("Missing agenda entries.");
        locked = true;
        PopulateTray();
        if (Count() != 0) throw new InvalidDataException("Locked tray exposed writing.");
        locked = false;
        settings = original;
        trayUpcoming = trayFocus = [];
    }
}
