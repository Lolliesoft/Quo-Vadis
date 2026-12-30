using Android.App;
using Android.Content;
using Android.Provider;
using Diary.Core;
using System.Globalization;
using System.Text;
using System.Text.Json;
using PhoneUri = Android.Net.Uri;
using PhoneIntent = Android.Content.Intent;
using Path = System.IO.Path;

namespace QuoVadis;

// Both pickers delegate to an owner-selected app. Grant access to a single
// output image or selected contact field, with no broad camera/contacts grants.
public partial class MainActivity
{
    private const int CaptureRequest = 8301, PhoneRequest = 8302;
    private TaskCompletionSource<PhoneUri?>? capturePending;
    private PhoneUri? cameraOutput;

    private void CaptureResult(int code, Result result, PhoneIntent? data)
    {
        if (code is not (PhoneRequest or CaptureRequest)) return;
        var chosen = code == PhoneRequest ? data?.Data : cameraOutput;
        capturePending?.TrySetResult(result == Result.Ok && chosen?.Scheme == "content" ? chosen : null);
    }

    internal async Task<PhoneUri?> Capture8Async(PhoneUri? output, bool email = false)
    {
        if (capturePending != null || diaryGate.Covered || !diaryGate.Foreground) throw new InvalidOperationException();
        capturePending = new(TaskCreationOptions.RunContinuationsAsynchronously);
        cameraOutput = output;
        try
        {
            using var request = new PhoneIntent(output == null ? PhoneIntent.ActionPick : MediaStore.ActionImageCapture);
            if (output == null) request.SetType(email ? "vnd.android.cursor.dir/email_v2" : "vnd.android.cursor.dir/phone_v2");
            else
            {
                request.PutExtra(MediaStore.ExtraOutput, output);
                request.ClipData = ClipData.NewRawUri("PlanMyWeek", output);
                request.AddFlags(ActivityFlags.GrantReadUriPermission | ActivityFlags.GrantWriteUriPermission);
            }
            StartActivityForResult(request, output == null ? PhoneRequest : CaptureRequest);
            var selected = await capturePending.Task;
            await WaitForDiaryAsync();
            return selected;
        }
        finally
        {
            capturePending = null;
            cameraOutput = null;
            if (output != null)
                RevokeUriPermission(output, ActivityFlags.GrantReadUriPermission | ActivityFlags.GrantWriteUriPermission);
        }
    }
}

public sealed partial class DiaryPage
{
    private const string ClipCancelled = """{"ok":true,"cancelled":true}""";

    private static string ClipPath(string extension)
    {
        string folder = Path.Combine(FileSystem.CacheDirectory, "clips8");
        Directory.CreateDirectory(folder);
        foreach (var previous in Directory.EnumerateFiles(folder, "pmw-*"))
            if (File.GetLastWriteTimeUtc(previous) < DateTime.UtcNow.AddDays(-1)) File.Delete(previous);
        return Path.Combine(folder, "pmw-" + Guid.NewGuid().ToString("N") + extension);
    }

    private static PhoneUri ClipUri(string path)
    {
        using var file = new Java.IO.File(path);
        return AndroidX.Core.Content.FileProvider.GetUriForFile(Android.App.Application.Context,
            "com.lolliesoft.quovadis.clips", file) ?? throw new IOException("Unable to share this clip.");
    }

    private static string ReadContact(PhoneUri uri, bool email)
    {
        if (uri.Authority != "com.android.contacts") return Failed("Choose one contact in Android Contacts.");
        using var row = Resolver.Query(uri, ["display_name", "data1"], null, null, null);
        if (row?.MoveToFirst() != true) return Failed("Choose a contact with the requested information.");
        string name = row.GetString(0) ?? "", value = row.GetString(1)?.Trim() ?? "";
        if (name.Length > 255 || !(email ? ContactAction13.ValidEmail(value) : ContactAction13.ValidPhone(value)))
            return Failed(email ? "Choose a different email address." : "Choose a different phone number.");
        return "{\"ok\":true,\"name\":\"" + JsonEncodedText.Encode(name) + "\",\"" +
            (email ? "email" : "phone") + "\":\"" + JsonEncodedText.Encode(value) + "\"}";
    }

    private static string ReadPdf(PhoneUri uri)
    {
        string name = "Document.pdf";
        using (var metadata = Resolver.Query(uri, ["_display_name"], null, null, null))
            if (metadata?.MoveToFirst() == true && metadata.GetString(0) is {Length: > 0 and <= 160} title) name = title;
        var bytes = ReadFile(uri, 4 * 1024 * 1024);
        if (!bytes.AsSpan().StartsWith("%PDF-"u8)) return Failed("Choose a PDF document.");
        return "{\"ok\":true,\"name\":\"" + JsonEncodedText.Encode(name) +
            "\",\"data\":\"data:application/pdf;base64," + Convert.ToBase64String(bytes) + "\"}";
    }

    private static void OpenClip(string filename, bool invite)
    {
        using var uri = ClipUri(filename);
        using var intent = new PhoneIntent(invite ? PhoneIntent.ActionSend : PhoneIntent.ActionView);
        if (invite)
        {
            intent.SetType("text/calendar");
            intent.PutExtra(PhoneIntent.ExtraStream, uri);
        }
        else intent.SetDataAndType(uri, "application/pdf");
        intent.ClipData = ClipData.NewRawUri("PlanMyWeek", uri);
        intent.AddFlags(ActivityFlags.GrantReadUriPermission);
        Current.StartActivity(PhoneIntent.CreateChooser(intent, invite ? "Share calendar invitation" : "Open PDF"));
    }

    private async Task<string> AndroidTools8Async(JsonElement request)
    {
        var action = request.GetProperty("action").GetString();
        try
        {
            switch (action)
            {
                case "contact":
                case "contactEmail":
                    bool email = action == "contactEmail";
                    using (var uri = await MainThread.InvokeOnMainThreadAsync(() => Current.Capture8Async(null, email)))
                        return uri == null ? ClipCancelled : await Task.Run(() => ReadContact(uri, email));
                case "camera":
                case "scan":
                    var capture = ClipPath(".jpg");
                    try
                    {
                        using var output = ClipUri(capture);
                        var uri = await MainThread.InvokeOnMainThreadAsync(() => Current.Capture8Async(output));
                        if (uri == null) return ClipCancelled;
                        return await Task.Run(() => ReadPhoto(uri));
                    }
                    finally { if (File.Exists(capture)) File.Delete(capture); }
                case "file":
                    using (var uri = await MainThread.InvokeOnMainThreadAsync(() => Current.PickDocumentAsync(false,false,mime:"application/pdf")))
                        return uri == null ? ClipCancelled : await Task.Run(() => ReadPdf(uri));
                case "open":
                    const string prefix = "data:application/pdf;base64,";
                    var pdf = request.GetProperty("data").GetString() ?? "";
                    if (pdf.Length > 5600000 || !pdf.StartsWith(prefix, StringComparison.Ordinal)) return Failed("Check the PDF attachment.");
                    var bytes = Convert.FromBase64String(pdf[prefix.Length..]);
                    if (!bytes.AsSpan().StartsWith("%PDF-"u8)) return Failed("Check the PDF attachment.");
                    var file = ClipPath(".pdf");
                    await File.WriteAllBytesAsync(file, bytes);
                    await MainThread.InvokeOnMainThreadAsync(() => OpenClip(file, false));
                    return Success;
                case "invite":
                    string id = request.GetProperty("id").GetString() ?? "", slot = request.GetProperty("key").GetString() ?? "";
                    string? calendar = await Task.Run(() => store.Invitation(id, slot));
                    if (calendar == null) return Failed("That appointment changed. Open it again.");
                    var invite = ClipPath(".ics");
                    await File.WriteAllTextAsync(invite, calendar, new UTF8Encoding(false));
                    await MainThread.InvokeOnMainThreadAsync(() => OpenClip(invite, true));
                    return Success;
                case "centre":
                    return await Task.Run(() => AndroidReminders.Current.Centre());
                case "cancel":
                    return await Task.Run(() => AndroidReminders.Current.CancelDelay(request.GetProperty("key").GetString() ?? ""));
                default:
                    return Failed("Unknown diary action.");
            }
        }
        catch (Exception ex)
        {
            Android.Util.Log.Warn("PlanMyWeek", "Android tool failed: " + ex.GetType().Name);
            return Failed(action switch
            {
                "camera" or "scan" => "Couldn’t use the camera. Take a photo in Camera, then choose it from Photos.",
                "file" => "Select a readable PDF up to 4 MB.",
                "contact" => "Choose a number in Android Contacts.",
                "contactEmail" => "Choose an email address in Android Contacts or type it in the diary.",
                "invite" => "Couldn’t share this appointment. Check that a calendar or email app is available.",
                _ => "Android could not complete that action. Try again."
            });
        }
    }
}
