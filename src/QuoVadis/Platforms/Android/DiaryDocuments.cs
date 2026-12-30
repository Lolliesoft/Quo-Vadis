using Android.App;
using Android.Content;
using Android.Content.PM;
using Android.OS;
using Android.Print;
using Diary.Core;
using Microsoft.Maui.ApplicationModel.DataTransfer;
using System.Security.Cryptography;
using System.Text.Json;
using Uri = Android.Net.Uri;
using PermissionsResult = Android.Content.PM.Permission;
using AndroidView = Android.Webkit.WebView;

namespace QuoVadis;

public partial class MainActivity
{
    private const int DocumentPicker = 3028;
    private const int CalendarPermission = 3029;
    private TaskCompletionSource<Uri?>? pendingDocument;
    private TaskCompletionSource<bool>? calendarAccess;

    internal async Task<Uri?> PickDocumentAsync(bool save, bool calendar, string? name = null, string? mime = null)
    {
        if (pendingDocument != null) throw new InvalidOperationException("A picker is already open.");
        pendingDocument = new(TaskCreationOptions.RunContinuationsAsynchronously);
        try
        {
            using var request = new Intent(save ? Intent.ActionCreateDocument : Intent.ActionOpenDocument);
            request.AddCategory(Intent.CategoryOpenable);
            if (save)
            {
                request.SetType(mime ?? "application/json");
                request.PutExtra(Intent.ExtraTitle, name ?? $"PlanMyWeek-{DateTime.Now:yyyy-MM-dd-HHmmss}.json");
            }
            else if (mime == "font/*") request.SetType("*/*"); // Validators handle inconsistent font MIME types.
            else if (mime is "image/*" or "application/pdf") request.SetType(mime);
            else
            {
                // File managers disagree on the MIME types of JSON and iCalendar.
                // Restrict access to the single file the owner explicitly chooses.
                request.SetType("*/*");
                request.PutExtra(Intent.ExtraMimeTypes, calendar
                    ? new[] { "text/calendar", "text/x-vcalendar", "application/ics", "application/octet-stream", "text/plain" }
                    : new[] { "application/json", "application/octet-stream", "text/plain" });
            }
            StartActivityForResult(request, DocumentPicker);
            var picked = await pendingDocument.Task;
            await WaitForDiaryAsync();
            return picked;
        }
        finally { pendingDocument = null; }
    }

    protected override void OnActivityResult(int requestCode, [Android.Runtime.GeneratedEnum] Result resultCode, Intent? data)
    {
        base.OnActivityResult(requestCode, resultCode, data);
        FinishDriveDialog(requestCode,resultCode,data);
        BackupPickerResult(requestCode, resultCode, data);
        VoiceResult(requestCode, resultCode, data);
        CaptureResult(requestCode, resultCode, data);
        if (requestCode == DocumentPicker)
        {
            var uri = resultCode == Result.Ok && data?.Data?.Scheme == "content" ? data.Data : null;
            pendingDocument?.TrySetResult(uri);
        }
    }

    internal async Task<bool> ReadCalendarAsync()
    {
        if (CheckSelfPermission(Android.Manifest.Permission.ReadCalendar) == PermissionsResult.Granted) return true;
        if (calendarAccess != null) return await calendarAccess.Task;
        calendarAccess = new(TaskCreationOptions.RunContinuationsAsynchronously);
        try
        {
            RequestPermissions([Android.Manifest.Permission.ReadCalendar], CalendarPermission);
            return await calendarAccess.Task;
        }
        finally { calendarAccess = null; }
    }

    protected override void OnDestroy()
    {
        ShutdownDiaryLock();
        driveDialog?.TrySetCanceled();
        driveResume?.TrySetCanceled();
        pendingSpeech?.TrySetResult(null);
        capturePending?.TrySetResult(null);
        pendingBackupFolder?.TrySetResult(null);
        pendingDocument?.TrySetResult(null);
        calendarAccess?.TrySetResult(false);
        base.OnDestroy();
    }
}

public sealed partial class DiaryPage
{
    private const string Success = """{"ok":true}""";
    private static MainActivity Current => Platform.CurrentActivity as MainActivity ?? throw new InvalidOperationException();
    private static ContentResolver Resolver => Android.App.Application.Context.ContentResolver!;
    private static string Failed(string reason) => "{\"ok\":false,\"error\":\"" + JsonEncodedText.Encode(reason) + "\"}";

    private static byte[] ReadFile(Uri uri, int limit)
    {
        using var input = Resolver.OpenInputStream(uri) ?? throw new IOException();
        using var result = new MemoryStream();
        var block = new byte[32 * 1024];
        int n;
        while ((n = input.Read(block)) > 0)
        {
            if (result.Length + n > limit) throw new InvalidDataException();
            result.Write(block, 0, n);
        }
        return result.ToArray();
    }

    private async Task<string> DocumentsAsync(string op, JsonElement request)
    {
        try
        {
            if (op == "photo")
            {
                using var file = await MainThread.InvokeOnMainThreadAsync(() => Current.PickDocumentAsync(false,false,mime:"image/*"));
                if (file == null) return """{"ok":true,"cancelled":true}""";
                return await Task.Run(() => ReadPhoto(file));
            }
            if (op == "print")
                return await MainThread.InvokeOnMainThreadAsync(() => PrintDiaryAsync(
                    request.TryGetProperty("size", out var size) && size.GetString() == "A4",
                    request.TryGetProperty("portrait",out var portrait) && portrait.GetBoolean()));

            if (op == "calendarExport")
            {
                int year = request.GetProperty("year").GetInt32();
                var content = await Task.Run(() => store.ExportAppointments(year));
                using var target = await MainThread.InvokeOnMainThreadAsync(() =>
                    Current.PickDocumentAsync(true, false, $"PlanMyWeek-{year}.ics", "text/calendar"));
                if (target == null) return Failed("Export cancelled.");
                try { await Task.Run(() => WriteDocument(target, content)); }
                finally { CryptographicOperations.ZeroMemory(content); }
                return Success;
            }

            if (op == "cloudCopy")
            {
                var key = await BackupPlan.ReadKeyAsync();
                try
                {
                    if (key == null)
                    {
                        var password = await MainThread.InvokeOnMainThreadAsync(() => Current.BackupPromptAsync(setup: true));
                        key = await Task.Run(() => ProtectedBackup.CreateKey(password));
                    }
                    var content = await Task.Run(() =>
                    {
                        var archive = store.ExportBackup();
                        try
                        {
                            store.InspectBackup(archive);
                            return ProtectedBackup.Protect(archive, key);
                        }
                        finally { CryptographicOperations.ZeroMemory(archive); }
                    });
                    var name = $"PlanMyWeek-{DateTime.Now:yyyy-MM-dd-HHmmss}.qvb";
                    if (request.TryGetProperty("share", out var share) && share.GetBoolean())
                    {
                        // Share only ciphertext. The user explicitly picks the receiving app.
                        string dir = System.IO.Path.Combine(FileSystem.CacheDirectory, "encrypted-exports");
                        Directory.CreateDirectory(dir);
                        foreach (var path in Directory.EnumerateFiles(dir, "PlanMyWeek-*.qvb"))
                            if (File.GetLastWriteTimeUtc(path) < DateTime.UtcNow.AddDays(-1)) File.Delete(path);
                        var pathToCopy = System.IO.Path.Combine(dir, name);
                        await File.WriteAllBytesAsync(pathToCopy, content);
                        await MainThread.InvokeOnMainThreadAsync(() => Share.Default.RequestAsync(new ShareFileRequest
                        {
                            Title = "Save encrypted diary to your cloud drive",
                            File = new ShareFile(pathToCopy, "application/octet-stream")
                        }));
                        return Success;
                    }
                    using var target = await MainThread.InvokeOnMainThreadAsync(() =>
                        Current.PickDocumentAsync(true, false, name, "application/octet-stream"));
                    if (target == null) return Failed("Backup cancelled.");
                    await Task.Run(() =>
                    {
                        WriteDocument(target,content);
                        VerifySavedFile(target,content);
                    });
                    await BackupScheduler.RecordExportAsync();
                    return Success;
                }
                finally { if (key != null) CryptographicOperations.ZeroMemory(key); }
            }

            if (op == "calendar")
            {
                var phone = request.GetProperty("source").GetString() == "phone";
                var (start, end) = CalendarSource.Range(request);
                if (phone)
                {
                    bool granted = await MainThread.InvokeOnMainThreadAsync(() => Current.ReadCalendarAsync());
                    if (!granted) return Failed("Allow Calendar access in Android settings or import an .ics file.");
                    return await Task.Run(() => CalendarSource.Phone(Resolver, start, end));
                }
                using var file = await MainThread.InvokeOnMainThreadAsync(() => Current.PickDocumentAsync(false, true));
                if (file == null) return Failed("Calendar import cancelled.");
                return await Task.Run(() => CalendarSource.File(ReadFile(file, 4 * 1024 * 1024), start, end));
            }

            if (op == "backup")
            {
                // Check the archive before asking the provider to create a document.
                var archive = await Task.Run(() =>
                {
                    byte[] data = store.ExportBackup();
                    store.InspectBackup(data);
                    return data;
                });
                using var destination = await MainThread.InvokeOnMainThreadAsync(() => Current.PickDocumentAsync(true, false));
                if (destination == null) return Failed("Backup cancelled.");
                await Task.Run(() =>
                {
                    using var output = Resolver.OpenOutputStream(destination, "wt") ?? throw new IOException();
                    output.Write(archive);
                    output.Flush();
                });
                await Task.Run(() => VerifySavedFile(destination,archive));
                await BackupScheduler.RecordExportAsync();
                return Success;
            }

            using var uri = await MainThread.InvokeOnMainThreadAsync(() => Current.PickDocumentAsync(false, false));
            if (uri == null) return Failed("Restore cancelled.");
            byte[] restore = await Task.Run(() => ReadFile(uri, 64 * 1024 * 1024));
            try { await ReviewBackupAsync(restore); }
            finally { CryptographicOperations.ZeroMemory(restore); }
            return Success;
        }
        catch (System.OperationCanceledException) { return Failed("Cancelled. Your diary is unchanged."); }
        catch (ActivityNotFoundException) { return Failed("Android could not open a document picker."); }
        catch (Exception e)
        {
            Android.Util.Log.Warn("QuoVadis", "Diary tool failed: " + op + " · " + e.GetType().Name);
            return Failed(op switch
            {
                "calendar" => "Couldn’t read this calendar. Check the date range, calendar access or .ics format (maximum 4 MB).",
                "restore" => "Couldn’t restore the file. Compare again with a valid diary JSON backup (maximum 64 MB).",
                "calendarExport" => "Couldn’t save your calendar. Try another location.",
                "cloudCopy" => "Couldn’t save the encrypted backup. Check the password and your storage provider.",
                "backup" => "Couldn’t save your backup. Check storage and try another location.",
                "photo" => "Couldn’t open that image. Try a smaller photo.",
                "print" => "Couldn’t open Android printing. Check the print service and try again.",
                _ => "Long-press your home screen, choose Widgets, then add PlanMyWeek."
            });
        }
    }

    private static void VerifySavedFile(Uri file, byte[] expected)
    {
        using var copy = Resolver.OpenInputStream(file) ?? throw new IOException();
        if (!SHA256.HashData(copy).AsSpan().SequenceEqual(SHA256.HashData(expected)))
            throw new IOException("Backup readback did not match.");
    }

    private static void WriteDocument(Uri target, byte[] bytes)
    {
        using var output = Resolver.OpenOutputStream(target, "w") ?? throw new IOException();
        output.Write(bytes);
        output.Flush();
    }

    private async Task<string> PrintDiaryAsync(bool a4, bool portrait)
    {
        if (paper.Handler?.PlatformView is not AndroidView web ||
            Current.GetSystemService(Context.PrintService) is not PrintManager manager)
            return Failed("Printing is unavailable. Please reopen your diary and try again.");

        var title = $"PlanMyWeek {DateTime.Now:yyyy-MM-dd}";
        using var inner = web.CreatePrintDocumentAdapter(title);
        using var adapter = new DiaryPrintAdapter(inner!);
        using var builder = new PrintAttributes.Builder();
        var media = (a4 ? PrintAttributes.MediaSize.IsoA4 : PrintAttributes.MediaSize.NaLetter)!;
        builder.SetMediaSize(portrait ? media.AsPortrait() : media.AsLandscape());
        builder.SetMinMargins(PrintAttributes.Margins.NoMargins!);
        builder.SetColorMode(PrintColorMode.Color);
        using var settings = builder.Build();
        using var job = manager.Print(title, adapter, settings);
        if (job == null) return Failed("Android could not start the print dialog.");
        await adapter.Finished.Task;
        return job.IsCancelled ? Failed("Print cancelled.") : job.IsFailed ? Failed("Android couldn’t print this page.") : Success;
    }
}

// The WebView owns its print layout until Android finishes reading the document.
// Waiting for OnFinish also keeps the Java printing peer alive while the user picks a destination.
internal sealed class DiaryPrintAdapter(PrintDocumentAdapter inner) : PrintDocumentAdapter
{
    internal TaskCompletionSource<bool> Finished { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    public override void OnStart() => inner.OnStart();
    public override void OnLayout(PrintAttributes? oldAttributes, PrintAttributes? newAttributes, CancellationSignal? cancellationSignal,
        LayoutResultCallback? callback, Bundle? extras) => inner.OnLayout(oldAttributes, newAttributes!, cancellationSignal!, callback!, extras);
    public override void OnWrite(PageRange[]? pages, ParcelFileDescriptor? destination, CancellationSignal? cancellationSignal,
        WriteResultCallback? callback) => inner.OnWrite(pages!, destination!, cancellationSignal!, callback!);
    public override void OnFinish()
    {
        try { inner.OnFinish(); }
        finally { Finished.TrySetResult(true); }
    }
}
