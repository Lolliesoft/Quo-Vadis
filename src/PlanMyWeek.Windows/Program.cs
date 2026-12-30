using System.Diagnostics;
using System.Reflection;
using System.Text.Json;
using Diary.Core;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;
using Windows.Security.Credentials.UI;
using Windows.System;

namespace PlanMyWeek.Windows;

internal static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        bool test = args is ["--self-test"];
        string root = test ? Directory.CreateTempSubdirectory("PMW-selftest-").FullName :
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PlanMyWeek");
        try
        {
            Directory.CreateDirectory(root);
            // Avoid concurrent editors of one database and WebView profile.
            using var file = new FileStream(Path.Combine(root, "session"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            using var window = new PlannerWindow(root, test);
            Application.Run(window);
            return window.ExitCode;
        }
        catch (Exception e)
        {
            if (test) Console.Error.WriteLine(e);
            else MessageBox.Show("Check whether PlanMyWeek is already open and that your local app folder is writable.", "PlanMyWeek");
            return 1;
        }
        finally
        {
            if (test)
            {
                // WebView2 closes its browser child asynchronously.
                for (int i = 0; i < 20; i++)
                {
                    try { Directory.Delete(root, true); break; }
                    catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Thread.Sleep(150); }
                }
            }
        }
    }
}

internal sealed record DesktopSettings(bool Tray = false, bool Notifications = false, bool Journal = false,
    bool RemindersHere = true, bool Capture = false, bool Agenda = false);

internal sealed partial class PlannerWindow : Form
{
    const string Home = "https://planmyweek.invalid/index.html";
    const string StartupKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const string Ok = """{"ok":true}""";
    readonly WebView2 browser = new() { Dock = DockStyle.Fill };
    readonly SemaphoreSlim gate = new(1, 1);
    readonly NotifyIcon tray = new() { Text = "PlanMyWeek" };
    readonly System.Windows.Forms.Timer timer = new() { Interval = 30000 };
    readonly DiaryStore store;
    readonly WindowsSyncHost host;
    readonly SyncEngine10 sync;
    readonly bool test;
    readonly string root;
    readonly string optionsFile;
    readonly CancellationTokenSource lifetime = new();
    DesktopSettings settings;
    bool privateOpen, journalOpen, locked, unlocking, exit;
    string? noticeTarget;
    FormWindowState previous;
    Rectangle normal;
    ScratchWindow? sticky;
    public int ExitCode { get; private set; }

    internal PlannerWindow(string folder, bool selfTest)
    {
        root = folder;
        test = selfTest;
        optionsFile = Path.Combine(root, "windows.json");
        settings = File.Exists(optionsFile) ? JsonSerializer.Deserialize<DesktopSettings>(File.ReadAllBytes(optionsFile))! : new();
        store = new(Path.Combine(root, "diary.db"));
        host = new WindowsSyncHost(this, root);
        sync = new SyncEngine10(store, root, host);
        Text = "PlanMyWeek";
        Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!);
        MinimumSize = new Size(700, 530);
        Size = new Size(1340, 865);
        StartPosition = FormStartPosition.CenterScreen;
        if (test) { ShowInTaskbar = false; Opacity = 0; ExitCode = 2; }
        Controls.Add(browser);
        tray.Icon = Icon;
        tray.ContextMenuStrip = new ContextMenuStrip();
        tray.ContextMenuStrip.Opening += (_, e) => { PopulateTray(); e.Cancel = false; };
        tray.DoubleClick += (_, _) => RestoreWindow();
        tray.BalloonTipClicked += (_, _) =>
        {
            if (noticeTarget is { } target) Navigate(target);
            else RestoreWindow();
        };
        timer.Tick += Tick;
        Shown += StartBrowser;
        FormClosing += ClosingWindow;
        Activated += async (_, _) => { await UnlockSession(); await DeliverPendingReload(); };
        Resize += (_, _) => { if (WindowState == FormWindowState.Minimized) LockSession(); };
        if (!test) SystemEvents.SessionSwitch += SessionSwitch;
    }

    async void StartBrowser(object? sender, EventArgs args)
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(userDataFolder: Path.Combine(root, "WebView2"));
            await browser.EnsureCoreWebView2Async(env);
            var web = browser.CoreWebView2;
            web.Settings.AreDevToolsEnabled = false;
            web.Settings.AreHostObjectsAllowed = false;
            web.Settings.AreBrowserAcceleratorKeysEnabled = false;
            web.Settings.IsPasswordAutosaveEnabled = false;
            web.Settings.IsGeneralAutofillEnabled = false;
            web.Settings.IsSwipeNavigationEnabled = false;
            web.Settings.AreDefaultContextMenusEnabled = false;
            web.SetVirtualHostNameToFolderMapping("planmyweek.invalid", Path.Combine(AppContext.BaseDirectory, "wwwroot"),
                CoreWebView2HostResourceAccessKind.Deny);
            web.NewWindowRequested += (_, e) => e.Handled = true;
            web.NavigationStarting += (_, e) => e.Cancel = e.Uri != Home;
            web.FrameNavigationStarting += (_, e) => e.Cancel = true;
            web.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
            web.DownloadStarting += (_, e) => e.Cancel = true;
            web.WebMessageReceived += Request;
            var assembly = typeof(PlannerWindow).Assembly;
            var v = assembly.GetName().Version!;
            var year = assembly.GetCustomAttributes<AssemblyMetadataAttribute>().First(x => x.Key == "BuildYear").Value;
            var info = new { year, version = v.ToString(3), build = FileVersionInfo.GetVersionInfo(assembly.Location).FilePrivatePart.ToString() };
            await web.AddScriptToExecuteOnDocumentCreatedAsync("window.DiaryBuild=" + JsonSerializer.Serialize(info) +
                ";window.DiaryJournalLocked=" + JsonSerializer.Serialize(settings.Journal) + ";");
            web.Navigate(Home);
            if (test)
            {
                await SelfTest();
                ExitCode = 0;
                Close();
            }
            else
            {
                tray.Visible = settings.Tray;
                timer.Start();
                StartSyncScheduler();
            }
        }
        catch (Exception ex)
        {
            ExitCode = 1;
            if (test) Console.Error.WriteLine(ex);
            else MessageBox.Show(this, "Couldn’t open the diary. Check Microsoft Edge WebView2 Runtime and try again.", Text);
            exit = true;
            Close();
        }
    }

    async void Request(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (e.Source != Home) return;
        string raw = e.TryGetWebMessageAsString();
        int colon = raw.IndexOf(':');
        if (colon < 1 || !int.TryParse(raw.AsSpan(0, colon), out int id) || id <= 0) return;
        bool forecast = Forecast13.IsRequest(raw.AsSpan(colon + 1));
        if (!forecast) await gate.WaitAsync();
        try
        {
            if (IsDisposed) return;
            string reply;
            try
            {
                if (raw.Length > 54_525_952) throw new InvalidDataException();
                string command = raw[(colon + 1)..];
                using var doc = JsonDocument.Parse(command);
                reply = await Dispatch(doc.RootElement, command);
            }
            catch (OperationCanceledException) { reply = Fail("Cancelled. Your diary is unchanged."); }
            catch (Exception ex)
            {
                if (test) Console.Error.WriteLine(ex);
                reply = Fail("Could not complete the request. Check the selected file and try again.");
            }
            if (!IsDisposed) browser.CoreWebView2.PostWebMessageAsJson($$"""{"id":{{id}},"response":{{reply}}}""");
        }
        finally { if (!forecast) gate.Release(); }
    }

    static string Fail(string error) => JsonSerializer.Serialize(new { ok = false, error });
    static string ActionOf(JsonElement cmd) => cmd.TryGetProperty("action", out var a) ? a.GetString() ?? "" : "";
    static bool Flag(JsonElement cmd, string field) => cmd.TryGetProperty(field, out var v) && v.ValueKind == JsonValueKind.True;

    async Task<string> Dispatch(JsonElement c, string raw)
    {
        string? op = c.GetProperty("op").GetString();
        const string denied = "Unlock with Windows Hello to continue.";
        switch (op)
        {
            case "recovery15": return await RecoveryRequest15(c);
            case "contact13": return await OpenContact(c);
            case "android8" when ActionOf(c) is "contact" or "contactEmail":
                return await PickContact14(ActionOf(c) == "contactEmail");
            case "androidTool" when c.TryGetProperty("tool", out var tool14) && tool14.GetString() is "voice" or "map":
                return await AppointmentTool14(c, tool14.GetString()!);
            case "sync10": return await DeviceCommand(c);
            case "weather16": return await WeatherRequest16(c);
            case "writing16": return await WritingRequest16(c);
            case "weather13": return await Forecast13.FetchAsync(c);
            case "notify11":
                if (ActionOf(c) == "set")
                    Persist(settings with { RemindersHere = Flag(c,"enabled") });
                return JsonSerializer.Serialize(new { ok = true, enabled = settings.RemindersHere,
                    notifications = settings.Notifications });
            case "desktop10":
                return DesktopCommand(c);
            case "refreshRecents": case "haptic": return Ok;
            case "private8":
                if (Flag(c, "open") && !await Verify()) return Fail(denied);
                privateOpen = Flag(c, "open");
                return Ok;
            case "journalAccess":
                if (settings.Journal && !journalOpen && !await Verify()) return Fail(denied);
                journalOpen = true;
                return Ok;
            case "privacySettings":
                if (c.TryGetProperty("journal", out _))
                {
                    if (!await Verify()) return Fail(denied);
                    Persist(settings with { Journal = Flag(c, "journal") });
                    journalOpen = false;
                }
                return JsonSerializer.Serialize(new { ok = true, available = await HelloAvailable(),
                    journal = settings.Journal, locked = settings.Journal && !journalOpen, screen = false });
            case "storageInfo":
                return JsonSerializer.Serialize(new { ok = true, bytes = store.ExportBackup().Length,
                    available = new DriveInfo(Path.GetPathRoot(root)!).AvailableFreeSpace });
            case "reminders": case "setReminders":
                if (op == "setReminders") store.SaveReminderSettings(new ReminderSettings(
                    Flag(c, "priorities"), Flag(c, "monday"), c.GetProperty("morningMinutes").GetInt32(), c.GetProperty("leadMinutes").GetInt32()));
                var r = store.GetReminderSettings();
                return JsonSerializer.Serialize(new { ok = true, priorities = r.Priorities, monday = r.Monday, exact = true,
                    allowed = settings.Notifications && settings.RemindersHere, morningMinutes = r.MorningMinutes, leadMinutes = r.LeadMinutes });
            case "testReminder":
                if (!settings.RemindersHere) return Fail("Turn on reminders for this PC in Sync Centre.");
                if (!settings.Notifications) return Fail("Turn on Windows notifications in Desktop settings.");
                Notify("Test reminder");
                return Ok;
            case "autoBackup" when ActionOf(c) == "status": return """{"ok":true,"enabled":false,"history":[]}""";
            case "backup": case "restore": case "calendarExport":
                if ((settings.Journal || store.HasPrivateData()) && !await Verify()) return Fail(denied);
                var restored = await Document(op, c);
                if (op == "restore" && WasSuccessful(restored)) LocalCommit();
                return restored;
            case "photo": case "android8" when ActionOf(c) is "file" or "open": return await Document(op, c);
            case "androidTool": case "android8": case "autoBackup": case "cloudCopy": case "calendar":
            case "pinWidget": case "lockSettings": case "setLock": case "lockNow":
                return Fail("This tool is available on Android. Use Desktop settings for Windows features.");
            default:
                var response = await Task.Run(() => store.Handle(raw, restrictPrivate: !privateOpen));
                if (op is not ("load" or "history12" or "recentlyDeleted" or "previewTasks") && WasSuccessful(response)) LocalCommit();
                return response;
        }
    }

    async Task<string> OpenContact(JsonElement command)
    {
        bool Ready() => !test && !locked && !IsDisposed && Visible && WindowState != FormWindowState.Minimized &&
            (ActiveForm == this || ContainsFocus);
        const string inactive = "Return to your unlocked diary and tap again.";
        if (!Ready()) return Fail(inactive);
        var destination = ContactAction13.Destination(command);
        if (destination == null) return Fail("Check the phone number or email address and try again.");
        string unavailable = destination.Scheme == "tel"
            ? "Choose a calling app for TEL in Windows Default apps."
            : "Choose an email app for MAILTO in Windows Default apps.";
        try
        {
            if (await Launcher.QueryUriSupportAsync(destination, LaunchQuerySupportType.Uri) != LaunchQuerySupportStatus.Available)
                return Fail(unavailable);
            if (!Ready()) return Fail(inactive);
            return await Launcher.LaunchUriAsync(destination) ? Ok : Fail(unavailable);
        }
        catch (Exception ex) when (ex is System.Runtime.InteropServices.COMException or UnauthorizedAccessException or InvalidOperationException)
        {
            return Fail(unavailable);
        }
    }

    bool Startup => !test && Registry.GetValue(@"HKEY_CURRENT_USER\" + StartupKey, "PlanMyWeek", null) is string;

    string DesktopCommand(JsonElement c)
    {
        switch (ActionOf(c))
        {
            case "panels12":
                return UpdateDesktopPanels(c);
            case "upcoming":
                var now = DateTimeOffset.Now;
                var upcoming = store.GetReminders(now, TimeZoneInfo.Local).Where(r => r.When > now)
                    .OrderBy(r => r.When).Take(3).Select(r => r.When.ToUnixTimeMilliseconds()).ToArray();
                return JsonSerializer.Serialize(new { ok = true, upcoming });
            case "save":
                if (test) return Fail("Disabled during self-test.");
                bool startup = Flag(c, "startup");
                bool capture = Flag(c, "capture");
                if (capture && !EnableCapture()) return Fail("Ctrl+Alt+N is in use. Free the shortcut or turn off Quick capture.");
                try
                {
                    if (startup != Startup)
                    {
                        using var key = Registry.CurrentUser.CreateSubKey(StartupKey);
                        if (startup) key.SetValue("PlanMyWeek", "\"" + Environment.ProcessPath + "\"");
                        else key.DeleteValue("PlanMyWeek", false);
                    }
                    Persist(settings with { Tray = Flag(c, "tray"), Notifications = Flag(c, "notifications"),
                        Agenda = Flag(c,"agenda"), Capture = capture });
                }
                finally { if (!settings.Capture) DisableCapture(); }
                if (!settings.Agenda || !settings.Tray) trayUpcoming = trayFocus = [];
                tray.Visible = settings.Tray;
                break;
            case "fullscreen":
                if (FormBorderStyle != FormBorderStyle.None)
                {
                    previous = WindowState;
                    WindowState = FormWindowState.Normal;
                    normal = Bounds;
                    FormBorderStyle = FormBorderStyle.None;
                    WindowState = FormWindowState.Maximized;
                }
                else
                {
                    WindowState = FormWindowState.Normal;
                    FormBorderStyle = FormBorderStyle.Sizable;
                    Bounds = normal;
                    WindowState = previous;
                }
                break;
            case "sticky": case "update":
                if (!test && (ActionOf(c) == "sticky" || sticky is { IsDisposed: false }))
                {
                    if (sticky == null || sticky.IsDisposed) sticky = new ScratchWindow(Icon, Navigate);
                    sticky.UpdateList(c);
                    if (!locked && !sticky.Visible) sticky.Show();
                }
                break;
        }
        return JsonSerializer.Serialize(new { ok = true, tray = settings.Tray, notifications = settings.Notifications, remindersHere = settings.RemindersHere,
            agenda = settings.Agenda, capture = settings.Capture, registered = captureRegistered,
            startup = Startup, sticky = sticky is { IsDisposed: false }, fullscreen = FormBorderStyle == FormBorderStyle.None });
    }

    void Persist(DesktopSettings value)
    {
        File.WriteAllBytes(optionsFile + ".pending", JsonSerializer.SerializeToUtf8Bytes(value));
        File.Move(optionsFile + ".pending", optionsFile, true);
        settings = value;
    }

    async void Tick(object? sender, EventArgs e)
    {
        if (!settings.Notifications || !settings.RemindersHere || !await gate.WaitAsync(0)) return;
        try
        {
            tray.Visible = settings.Tray;
            var now = DateTimeOffset.Now;
            var due = await Task.Run(() => store.GetReminders(now, TimeZoneInfo.Local));
            if (IsDisposed) return;
            var alerts = due.Where(r => r.When <= now && store.MarkDelivered(r.Key)).ToArray();
            if (alerts.Length == 1 && alerts[0].Key.EndsWith("/planner13", StringComparison.Ordinal))
                Notify("Plan next week", alerts[0].Key);
            else if (alerts.Length > 0) Notify(alerts.Length == 1 ? "You have a diary reminder." : $"You have {alerts.Length} diary reminders.");
        }
        catch (Exception ex) when (ex is IOException or InvalidDataException or Microsoft.Data.Sqlite.SqliteException)
        { /* Retry transient storage failures on the next tick. */ }
        finally { gate.Release(); }
    }

    void Notify(string message, string? target = null)
    {
        noticeTarget = target;
        if (test) return;
        tray.Visible = true;
        tray.ShowBalloonTip(9000, Text, message, ToolTipIcon.Info);
    }

    void RestoreWindow()
    {
        if (!Visible) Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
        _ = UnlockSession();
    }

    async void Navigate(string target)
    {
        RestoreWindow();
        await UnlockSession();
        if (!IsDisposed && !locked && browser.CoreWebView2 != null)
            browser.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { action = "show", target }));
    }

    async Task<bool> HelloAvailable() => !test && OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000) &&
        await UserConsentVerifier.CheckAvailabilityAsync() == UserConsentVerifierAvailability.Available;
    async Task<bool> Verify()
    {
        try
        {
            return OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000) && await HelloAvailable() &&
                await UserConsentVerifierInterop.RequestVerificationForWindowAsync(Handle, "Open protected PlanMyWeek writing")
                    == UserConsentVerificationResult.Verified;
        }
        catch (System.Runtime.InteropServices.COMException) { return false; }
    }

    void SessionSwitch(object sender, SessionSwitchEventArgs e)
    {
        if (e.Reason == SessionSwitchReason.SessionLock && IsHandleCreated) BeginInvoke(LockSession);
    }

    void LockSession()
    {
        if (!privateOpen && !(settings.Journal && journalOpen)) return;
        locked = true;
        browser.Visible = false;
        sticky?.Hide();
        foreach (var panel in panels.Values) panel.Hide();
    }

    async Task UnlockSession()
    {
        if (!locked || unlocking) return;
        unlocking = true;
        try
        {
            if (!await Verify()) { WindowState = FormWindowState.Minimized; return; }
            locked = false;
            browser.Visible = true;
            if (sticky is { IsDisposed: false }) sticky.Show();
            foreach (var panel in panels.Values) panel.Show();
        }
        finally { unlocking = false; }
    }

    void ClosingWindow(object? sender, FormClosingEventArgs e)
    {
        if (!test && !exit && settings.Tray && e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            LockSession();
            Hide();
            ScheduleHiddenSync();
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            if (!test) SystemEvents.SessionSwitch -= SessionSwitch;
            StopSyncScheduler();
            timer.Dispose();
            lifetime.Cancel();
            DisableCapture();
            foreach (var panel in panels.Values.ToArray()) panel.Dispose();
            panels.Clear();
            sticky?.Dispose();
            tray.ContextMenuStrip?.Dispose();
            tray.Dispose();
        }
        base.Dispose(disposing);
    }
}
