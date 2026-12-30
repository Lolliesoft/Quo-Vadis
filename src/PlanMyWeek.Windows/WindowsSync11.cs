using System.Net.NetworkInformation;
using System.Text.Json;

namespace PlanMyWeek.Windows;

internal sealed partial class PlannerWindow
{
    // The visible diary is driven by the shared planner. While minimized or
    // closed to tray, WebView2 may throttle its timers. The native scheduler
    // covers that gap without taking over a draft or starting an unlock prompt.
    readonly System.Windows.Forms.Timer syncTimer = new() { Interval = 4000 };
    long due = long.MaxValue;
    bool waitingForReload, delivering, hiddenTransfer;
    bool Hidden => !Visible || WindowState == FormWindowState.Minimized;
    bool NeedsUnlock => locked || unlocking || settings.Journal && !journalOpen ||
                        !privateOpen && store.HasPrivateData();
    static bool WasSuccessful(string json) => json.StartsWith("{\"ok\":true", StringComparison.Ordinal);

    void StartSyncScheduler()
    {
        NetworkChange.NetworkAvailabilityChanged += NetworkReturned;
        Resize += SyncResize;
        syncTimer.Tick += BackgroundTick;
        syncTimer.Start();
        ScheduleHiddenSync();
    }

    void StopSyncScheduler()
    {
        NetworkChange.NetworkAvailabilityChanged -= NetworkReturned;
        syncTimer.Dispose();
    }

    void NetworkReturned(object? sender, NetworkAvailabilityEventArgs e)
    {
        if (!e.IsAvailable || IsDisposed || !IsHandleCreated) return;
        try { BeginInvoke(() => ScheduleHiddenSync()); }
        catch (InvalidOperationException) { /* App is closing. */ }
    }

    void SyncResize(object? sender, EventArgs e)
    {
        if (Hidden) ScheduleHiddenSync();
    }

    void ScheduleHiddenSync() => due = Environment.TickCount64 + 3000;
    void LocalCommit() => ScheduleHiddenSync();

    async Task<string> DeviceCommand(JsonElement c)
    {
        bool automatic = Flag(c,"background");
        var action = ActionOf(c);
        if (automatic && action != "sync") return Fail("Use Sync Centre for this action.");
        if (action is ("kit" or "sync" or "export" or "disconnect" or "driveConnect" or "driveJoin"
            or "rotate12" or "versions12" or "preview12" or "restore12" or "pending12" or "compare14" or "rename12"
            or "driveTest" or "drivePreview" or "driveSwitch" or "previewUndo15" or "undo15"
            or "driveStart" or "driveRevert" or "driveCleanup" or "driveStorage" or "relay") && NeedsUnlock)
        {
            if (automatic) return """{"ok":true,"locked":true}""";
            if (locked || !await Verify()) return Fail("Unlock with Windows Hello to continue.");
        }
        string? result = null;
        try
        {
            result = await Task.Run(() => sync.HandleAsync(c, lifetime.Token), lifetime.Token);
            return result;
        }
        finally
        {
            if (action is "driveStart" or "driveJoin" or "driveConnect" or "driveRevert" or "driveSwitch")
                await host.FinishGoogleConsent(result != null && WasSuccessful(result));
        }
    }

    async void BackgroundTick(object? sender, EventArgs e) => await RunBackgroundCheck();

    async Task RunBackgroundCheck()
    {
        if (IsDisposed || lifetime.IsCancellationRequested || hiddenTransfer) return;
        if (!Hidden)
        {
            if (waitingForReload) await DeliverPendingReload();
            return;
        }
        if (locked || Environment.TickCount64 < due || !await gate.WaitAsync(0)) return;
        try
        {
            if (IsDisposed || !Hidden || browser.CoreWebView2 == null) return;
            due = Environment.TickCount64 + 120_000;
            if (NeedsUnlock || !await WebReady() || IsDisposed || !Hidden || locked) return;
            hiddenTransfer = true;
            browser.Enabled = false;
            using var time = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
            time.CancelAfter(TimeSpan.FromSeconds(40));
            var reply = await Task.Run(() => sync.BackgroundAsync(time.Token), time.Token);
            using var info = JsonDocument.Parse(reply);
            waitingForReload |= Flag(info.RootElement,"reload");
            if (!IsDisposed && !locked)
            {
                await NotifySyncActivity(waitingForReload);
                waitingForReload = false;
            }
        }
        catch (Exception ex) when (ex is IOException or InvalidOperationException or OperationCanceledException
            or System.Runtime.InteropServices.COMException or JsonException or Microsoft.Data.Sqlite.SqliteException
            or UnauthorizedAccessException or System.Security.Cryptography.CryptographicException)
        {
            // Keep a pending refresh if an external file or WebView was
            // temporarily unavailable. The next foreground check catches up.
            if (hiddenTransfer) waitingForReload = true;
        }
        finally
        {
            if (hiddenTransfer && !IsDisposed) browser.Enabled = true;
            hiddenTransfer = false;
            gate.Release();
        }
    }

    async Task<bool> WebReady() =>
        await browser.ExecuteScriptAsync("window.Desktop10?.canBackground?.() === true && window.Sync11CanRun?.() === true") == "true";

    async Task NotifySyncActivity(bool reload)
    {
        // JS queues the refresh until the page is visible and idle.
        await browser.ExecuteScriptAsync(reload ? "void window.Sync11Activity?.(true)" : "void window.Sync11Activity?.(false)");
    }

    async Task DeliverPendingReload()
    {
        if (IsDisposed || Hidden || locked || !waitingForReload || delivering || browser.CoreWebView2 == null) return;
        delivering = true;
        try
        {
            if (!await WebReady() || IsDisposed || Hidden || locked) return;
            await NotifySyncActivity(true);
            waitingForReload = false;
        }
        catch (Exception ex) when (ex is InvalidOperationException or System.Runtime.InteropServices.COMException)
        { /* Retry an interrupted refresh without changing the device diary. */ }
        finally { delivering = false; }
    }
}
