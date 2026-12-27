using Android.Content;
using Android.Content.Res;
using Android.Graphics.Drawables;
using Android.Hardware.Biometrics;
using Android.OS;
using Android.Views;
using Android.Views.InputMethods;
using Android.Widget;
using Diary.Core;
using System.Text.Json;
using System.Text.Json.Serialization;
using NativeColor = Android.Graphics.Color;
using NativeView = Android.Views.View;

namespace QuoVadis;

// A restored diary (including older JSON files) must never disable this
// device's lock or change its privacy rules. No credentials pass through JS.
internal sealed record DiaryProtection(bool Enabled, int Delay, bool Hide, bool Widget)
{
    private static ISharedPreferences File => Android.App.Application.Context
        .GetSharedPreferences("diary_protection", FileCreationMode.Private)!;
    internal static bool HideReminders => File.GetBoolean("enabled", false) && File.GetBoolean("hide", true);
    internal static bool PrivateWidget => File.GetBoolean("enabled", false) && File.GetBoolean("widget", true);

    internal static DiaryProtection Read() => new(File.GetBoolean("enabled", false),
        File.GetInt("delay", 60), File.GetBoolean("hide", true), File.GetBoolean("widget", true));

    internal bool Save()
    {
        using var editor = File.Edit()!;
        editor.PutBoolean("enabled", Enabled);
        editor.PutInt("delay", Delay);
        editor.PutBoolean("hide", Hide);
        editor.PutBoolean("widget", Widget);
        return editor.Commit();
    }
}

internal sealed record LockStatus(bool Ok, bool Enabled, int Delay, bool Hide, bool Widget, bool Available);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(LockStatus))]
internal partial class LockJson : JsonSerializerContext;

public partial class MainActivity
{
    private static readonly int Credential = OperatingSystem.IsAndroidVersionAtLeast(30)
        ? (int)BiometricManagerAuthenticators.DeviceCredential : 0;
    private static readonly int Authenticators = OperatingSystem.IsAndroidVersionAtLeast(30)
        ? (int)BiometricManagerAuthenticators.BiometricStrong | Credential : 0;
    private readonly DiaryGate diaryGate = new();
    private DiaryProtection protection = DiaryProtection.Read();
    private NativeView? shield;
    private TextView? lockStatus;
    private CancellationSignal? authSignal;
    private TaskCompletionSource<bool>? authResult;
    internal event Action? DiaryHidden;

    internal Task WaitForDiaryAsync() => diaryGate.WaitAsync();

    private void InitializeDiaryLock()
    {
        diaryGate.Start(protection.Enabled);
        ApplyScreenPrivacy();
        if (protection.Enabled) ShowDiaryCover();
    }

    private void PauseDiaryLock()
    {
        diaryGate.Pause(SystemClock.ElapsedRealtime());
        if ((journalSession || PrivateOpen) && authResult == null) diaryGate.Lock();
        if (!protection.Enabled && !journalSession && !PrivateOpen) return;
        DiaryHidden?.Invoke();
        ShowDiaryCover();
    }

    private void ResumeDiaryLock()
    {
        diaryGate.Resume(SystemClock.ElapsedRealtime(), protection.Delay);
        if (!diaryGate.Covered) RevealDiary();
        else StyleCover();
    }

    private void ShutdownDiaryLock()
    {
        diaryGate.Destroy();
        authSignal?.Cancel();
        authResult?.TrySetResult(false);
        DiaryHidden?.Invoke();
    }

    private void ShowDiaryCover()
    {
        Window!.AddFlags(WindowManagerFlags.Secure);
        if (shield != null) return;

        // Hide the complete MAUI tree, including accessibility and keyboard
        // focus, without navigating or disposing the page that holds a draft.
        var content = FindViewById(Android.Resource.Id.Content)!;
        (GetSystemService(InputMethodService) as InputMethodManager)?.HideSoftInputFromWindow(
            content.WindowToken, HideSoftInputFlags.None);
        content.Visibility = ViewStates.Invisible;
        var root = (ViewGroup)Window.DecorView;
        shield = LayoutInflater.Inflate(Resource.Layout.diary_lock, root, false)!;
        lockStatus = shield.FindViewById<TextView>(Resource.Id.diary_lock_status)!;
        shield.FindViewById(Resource.Id.diary_unlock)!.Click += (_, _) => UnlockDiary(Authenticators);
        shield.FindViewById(Resource.Id.diary_use_credential)!.Click += (_, _) => UnlockDiary(Credential);
        root.AddView(shield);
        shield.RequestFocus();
        if (diaryGate.Foreground) StyleCover();
    }

    private void RevealDiary()
    {
        if (shield == null) return;
        (shield.Parent as ViewGroup)?.RemoveView(shield);
        shield = null;
        lockStatus = null;
        FindViewById(Android.Resource.Id.Content)!.Visibility = ViewStates.Visible;
    }

    private async void StyleCover()
    {
        if (shield is not { } current) return;
        try
        {
            var prefs = await Task.Run(() => IPlatformApplication.Current!.Services
                .GetRequiredService<DiaryStore>().GetMobileSettings());
            if (shield != current) return;
            using var json = JsonDocument.Parse(prefs);
            var settings = json.RootElement;
            string[] covers = ["#18374f", "#79253c", "#96512e", "#264b3a", "#28282d",
                "#583859", "#a81e1b", "#c65979", "#184e6d", "#087d83"];
            int index = settings.TryGetProperty("cover", out var cover) && cover.ValueKind == JsonValueKind.Number &&
                cover.TryGetInt32(out int i) && i >= 0 && i < covers.Length ? i : 5;
            float density = Resources!.DisplayMetrics!.Density;
            var book = new GradientDrawable();
            book.SetColor(NativeColor.ParseColor(covers[index]));
            book.SetCornerRadius(10 * density);
            book.SetStroke((int)Math.Ceiling(density), NativeColor.ParseColor("#88ffdaa4"), 3 * density, 3 * density);
            var year = Math.Clamp(DateTime.Today.Year, 2027, 2099);
            if (settings.TryGetProperty("archives", out var archives) && archives.ValueKind == JsonValueKind.Object)
                while (year < 2099 && archives.TryGetProperty(year.ToString(System.Globalization.CultureInfo.InvariantCulture), out _)) year++;
            var face = current.FindViewById<TextView>(Resource.Id.diary_cover)!;
            face.Background = book;
            face.Text = year.ToString(System.Globalization.CultureInfo.InvariantCulture);
            if (settings.TryGetProperty("six", out var detail) && detail.ValueKind == JsonValueKind.Object)
            {
                string? Read(string key) => detail.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String
                    ? v.GetString() : null;
                var foil = NativeColor.ParseColor(Read("metal") == "Silver" ? "#DFEAF2" : "#FFDAA4");
                face.SetTextColor(foil);
                current.FindViewById<TextView>(Resource.Id.lock_name)!.SetTextColor(foil);
                current.FindViewById<ImageView>(Resource.Id.lock_foil)!.ImageTintList = ColorStateList.ValueOf(foil);
                var ribbon = Read("ribbon") switch
                {
                    "Gold" => "#cda162", "Burgundy" => "#a1284d", "Ocean" => "#05a4a6",
                    "Plum" => "#976ba3", "Forest" => "#33734f", _ => "#00000000"
                };
                current.FindViewById(Resource.Id.lock_ribbon)!.SetBackgroundColor(NativeColor.ParseColor(ribbon));
            }
            string? mode = settings.TryGetProperty("mode", out var value) && value.ValueKind == JsonValueKind.String
                ? value.GetString() : null;
            bool dark = mode == "Dark" || (mode != "Light" &&
                (Resources.Configuration!.UiMode & UiMode.NightMask) == UiMode.NightYes);
            var accent = DiaryWidget.Accent(AlertOptions.Parse(settings).Scheme, dark);
            var ink = NativeColor.ParseColor(dark ? "#FFFBFE" : "#211E24");
            current.SetBackgroundColor(NativeColor.ParseColor(dark ? "#211E24" : "#FAF8FC"));
            current.FindViewById<TextView>(Resource.Id.diary_locked)!.SetTextColor(ink);
            lockStatus!.SetTextColor(ink);
            var unlock = current.FindViewById<TextView>(Resource.Id.diary_unlock)!;
            unlock.SetTextColor(accent);
            unlock.CompoundDrawableTintList = ColorStateList.ValueOf(accent);
            current.FindViewById<TextView>(Resource.Id.diary_use_credential)!.SetTextColor(accent);
        }
        catch (Exception) { /* A style read is optional. The opaque cover remains in place. */ }
    }

    private bool CanVerify(int methods) => OperatingSystem.IsAndroidVersionAtLeast(30) &&
        GetSystemService(BiometricService) is BiometricManager manager && (int)manager.CanAuthenticate(methods) == 0;

    private async void UnlockDiary(int methods)
    {
        if (!diaryGate.Foreground || authResult != null || !diaryGate.Covered) return;
        if (await VerifyAsync(methods, "Open your diary") && diaryGate.Foreground)
        {
            diaryGate.Authorize(true);
            RevealDiary();
            ResumeDiary();
        }
        else if (lockStatus != null)
        {
            lockStatus.Text = CanVerify(Credential)
                ? "Diary still locked. Try again or use your phone screen lock."
                : "Set a screen lock in Android settings, then return to unlock your diary.";
        }
    }

    private async Task<bool> VerifyAsync(int methods, string reason)
    {
        if (!OperatingSystem.IsAndroidVersionAtLeast(30) || !diaryGate.Foreground ||
            authResult != null || !CanVerify(methods)) return false;
        using var cancellation = new CancellationSignal();
        authSignal = cancellation;
        authResult = new(TaskCreationOptions.RunContinuationsAsynchronously);
        try
        {
            using var builder = new BiometricPrompt.Builder(this);
            builder.SetTitle("PlanMyWeek");
            builder.SetSubtitle(reason);
            builder.SetAllowedAuthenticators(methods);
            using var prompt = builder.Build()!;
            prompt.Authenticate(cancellation, MainExecutor!, new AuthCallback(authResult));
            return await authResult.Task;
        }
        catch (Exception) { return false; }
        finally
        {
            authSignal = null;
            authResult = null;
        }
    }

    private sealed class AuthCallback(TaskCompletionSource<bool> result) : BiometricPrompt.AuthenticationCallback
    {
        public override void OnAuthenticationSucceeded(BiometricPrompt.AuthenticationResult? value) =>
            result.TrySetResult(value != null);
        public override void OnAuthenticationError(BiometricErrorCode errorCode, Java.Lang.ICharSequence? errString) =>
            result.TrySetResult(false);
    }

    internal async Task<string> LockRequestAsync(JsonElement command)
    {
        const string unavailable = """{"ok":false,"error":"Use Android 11 or newer with a PIN, pattern or password set in Android settings."}""";
        const string cancelled = """{"ok":false,"error":"Confirmation cancelled. Diary lock settings are unchanged."}""";
        if (diaryGate.Covered || !diaryGate.Foreground) return cancelled;
        switch (command.GetProperty("op").GetString())
        {
            case "lockNow":
                if (!protection.Enabled) return """{"ok":false,"error":"Turn on diary lock first."}""";
                diaryGate.Lock();
                ShowDiaryCover();
                return """{"ok":true}""";
            case "setLock":
                var next = new DiaryProtection(command.GetProperty("enabled").GetBoolean(),
                    command.GetProperty("delay").GetInt32(), command.GetProperty("hide").GetBoolean(),
                    command.GetProperty("widget").GetBoolean());
                if (next.Delay is not (0 or 60 or 300 or 900)) return cancelled;
                if (next.Enabled != protection.Enabled || (protection.Enabled &&
                    (next.Delay > protection.Delay || protection.Hide && !next.Hide || protection.Widget && !next.Widget)))
                {
                    if (!CanVerify(Authenticators)) return unavailable;
                    if (!await VerifyAsync(Authenticators, "Confirm diary lock settings") || !diaryGate.Foreground)
                        return cancelled;
                }
                if (!next.Save())
                {
                    protection.Save();
                    return """{"ok":false,"error":"Could not save diary lock settings. Check free space."}""";
                }
                protection = next;
                diaryGate.Authorize(next.Enabled || journalSession || PrivateOpen);
                RevealDiary();
                ApplyScreenPrivacy();
                await Task.Run(() => AndroidReminders.Current.RefreshPrivacy());
                break;
        }
        return JsonSerializer.Serialize(new LockStatus(true, protection.Enabled, protection.Delay, protection.Hide,
            protection.Widget, CanVerify(Authenticators)), LockJson.Default.LockStatus);
    }
}
