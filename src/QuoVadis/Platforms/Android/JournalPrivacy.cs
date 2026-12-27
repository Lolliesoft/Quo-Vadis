using Android.Views;
using System.Text.Json;

namespace QuoVadis;

public partial class MainActivity
{
    // Device-local policy. A portable diary can never change the phone's lock.
    internal static bool JournalGuard => Preferences.Default.Get("journal_guard_v7",false);
    private static bool PrivateScreen => Preferences.Default.Get("screen_guard_v7",false);
    private bool journalSession;
    internal bool PrivateOpen { get; private set; }

    // Private rows stay hidden on a cold start. Once authenticated, lock the
    // activity immediately on backgrounding, including any open private draft.
    internal async Task<bool> AuthorizePrivateAsync(bool open)
    {
        if (open && !PrivateOpen && (!CanVerify(Authenticators) ||
            !await VerifyAsync(Authenticators, "Unlock private entries") || !diaryGate.Foreground)) return false;
        PrivateOpen = open;
        diaryGate.Authorize(open || protection.Enabled || journalSession);
        ApplyScreenPrivacy();
        return true;
    }
    internal bool JournalLocked => JournalGuard && !journalSession;

    private void ApplyScreenPrivacy()
    {
        bool protect = protection.Enabled || JournalGuard || PrivateScreen || PrivateOpen;
        if (protect) Window!.AddFlags(WindowManagerFlags.Secure);
        else Window!.ClearFlags(WindowManagerFlags.Secure);
        if (OperatingSystem.IsAndroidVersionAtLeast(33))
            SetRecentsScreenshotEnabled(!protect);
    }

    internal async Task<bool> OpenJournalAsync()
    {
        if (!JournalLocked) return true;
        if (!await VerifyAsync(Authenticators, "Unlock the journal") || !diaryGate.Foreground) return false;
        journalSession = true;
        // Journal content can remain in an active editor. Require authentication
        // on return from background until the session ends, even if the general
        // diary lock has a delay. Never discard the editor or its draft.
        diaryGate.Authorize(true);
        return true;
    }

    internal async Task<string> JournalOptionsAsync(JsonElement request)
    {
        if (request.TryGetProperty("journal",out var field))
        {
            bool enable = field.GetBoolean();
            if (enable != JournalGuard)
            {
                if (!CanVerify(Authenticators))
                    return """{"ok":false,"error":"Set a screen lock on Android 11 or later first."}""";
                if (!await VerifyAsync(Authenticators,"Confirm journal protection") || !diaryGate.Foreground)
                    return """{"ok":false,"error":"Journal settings unchanged."}""";
                Preferences.Default.Set("journal_guard_v7",enable);
                journalSession = false;
                diaryGate.Authorize(protection.Enabled || PrivateOpen);
            }
            Preferences.Default.Set("screen_guard_v7",request.GetProperty("screen").GetBoolean());
            ApplyScreenPrivacy();
        }
        static string Bool(bool flag) => flag ? "true" : "false";
        return $$"""{"ok":true,"journal":{{Bool(JournalGuard)}},"locked":{{Bool(JournalLocked)}},"screen":{{Bool(PrivateScreen)}},"available":{{Bool(CanVerify(Authenticators))}} }""";
    }
}

public sealed partial class DiaryPage
{
    // Decode through the system content resolver, downsample before decoding
    // full pixels, then re-encode. The original URI and EXIF metadata stay out
    // of the notebook, widget views and backup.
    private static string ReadPhoto(Android.Net.Uri uri)
    {
        using var options = new Android.Graphics.BitmapFactory.Options { InJustDecodeBounds = true };
        using (var dimensions = Resolver.OpenInputStream(uri) ?? throw new IOException())
            Android.Graphics.BitmapFactory.DecodeStream(dimensions,null,options);
        int max = Math.Max(options.OutWidth, options.OutHeight);
        if (options.OutWidth < 1 || options.OutHeight < 1 || max > 65536)
            return Failed("Choose a smaller JPEG, PNG or WebP image.");
        options.InJustDecodeBounds = false;
        options.InSampleSize = 1;
        while (max / options.InSampleSize > 2560) options.InSampleSize *= 2;
        using var input = Resolver.OpenInputStream(uri) ?? throw new IOException();
        using var photo = Android.Graphics.BitmapFactory.DecodeStream(input,null,options) ?? throw new IOException();
        double scale = Math.Min(1d,1280d / Math.Max(photo.Width,photo.Height));
        using var resized = Android.Graphics.Bitmap.CreateScaledBitmap(photo, Math.Max(1,(int)(photo.Width*scale)),
            Math.Max(1,(int)(photo.Height*scale)),true);
        using var buffer = new MemoryStream();
        if (resized == null || !resized.Compress(Android.Graphics.Bitmap.CompressFormat.Jpeg!,80,buffer))
            return Failed("Could not prepare the photo.");
        return "{\"ok\":true,\"photo\":\"data:image/jpeg;base64,"+Convert.ToBase64String(buffer.ToArray())+"\"}";
    }

    private async Task<string> StorageInfoAsync()
    {
        long size = await Task.Run(() => store.ExportBackup().LongLength);
        using var stats = new Android.OS.StatFs(FileSystem.AppDataDirectory);
        return $$"""{"ok":true,"bytes":{{size}},"available":{{stats.AvailableBytes}} }""";
    }
}
