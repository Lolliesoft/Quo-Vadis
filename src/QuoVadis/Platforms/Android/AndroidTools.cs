using System.Text.Json;
using System.Text.RegularExpressions;
using Android.App;
using Android.Content;
using Android.Speech;
using PhoneIntent = Android.Content.Intent;
using PhoneUri = Android.Net.Uri;

namespace QuoVadis;

public partial class MainActivity
{
    private const int SpeechPicker = 5136;
    private TaskCompletionSource<string?>? pendingSpeech;
    private string? sharedText;

    private void VoiceResult(int code, Result result, PhoneIntent? data)
    {
        if (code != SpeechPicker) return;
        string? phrase = null;
        if (result == Result.Ok)
        {
            try { phrase = data?.GetStringArrayListExtra(RecognizerIntent.ExtraResults)?.FirstOrDefault(); }
            catch (Exception) { /* Ignore malformed third-party recognition results. */ }
        }
        pendingSpeech?.TrySetResult(phrase);
    }

    private static string TextReply(string? text)
    {
        if (text?.Length > 8192)
            return """{"ok":false,"error":"That text is too long. Select a shorter passage to share."}""";
        return "{\"ok\":true,\"text\":\"" + JsonEncodedText.Encode(text?.Trim() ?? "") + "\"}";
    }

    internal async Task<string> AndroidToolAsync(JsonElement command)
    {
        const string ok = """{"ok":true}""";
        const string invalid = """{"ok":false,"error":"Check the selection and try again."}""";
        if (diaryGate.Covered || !diaryGate.Foreground) return invalid;
        string? tool = command.GetProperty("tool").GetString();
        string value = command.TryGetProperty("value", out var targetValue) ? targetValue.GetString()?.Trim() ?? "" : "";
        if (value.Length > 8192 || value.Contains('\0')) return invalid;
        try
        {
            switch (tool)
            {
                case "shared":
                    var text = sharedText;
                    sharedText = null;
                    return TextReply(text);
                case "voice":
                    if (pendingSpeech != null) return invalid;
                    pendingSpeech = new(TaskCreationOptions.RunContinuationsAsynchronously);
                    try
                    {
                        // The selected recognizer owns audio capture. The diary
                        // requests text only and never requests RECORD_AUDIO.
                        using var speech = new PhoneIntent(RecognizerIntent.ActionRecognizeSpeech);
                        speech.PutExtra(RecognizerIntent.ExtraLanguageModel, RecognizerIntent.LanguageModelFreeForm);
                        speech.PutExtra(RecognizerIntent.ExtraPrompt, "Dictate a diary entry");
                        speech.PutExtra(RecognizerIntent.ExtraPreferOffline, true);
                        StartActivityForResult(speech, SpeechPicker);
                        var phrase = await pendingSpeech.Task;
                        await WaitForDiaryAsync();
                        return TextReply(phrase);
                    }
                    finally { pendingSpeech = null; }
                case "share" when value.Length > 0:
                    using (var send = new PhoneIntent(PhoneIntent.ActionSend))
                    {
                        send.SetType("text/plain");
                        send.PutExtra(PhoneIntent.ExtraText, value);
                        StartActivity(PhoneIntent.CreateChooser(send, "Share diary entry"));
                        return ok;
                    }
                case "phone" when Regex.IsMatch(value, @"^\+?[0-9]{7,15}$"):
                    StartActivity(new PhoneIntent(PhoneIntent.ActionDial, PhoneUri.FromParts("tel", value, null)));
                    return ok;
                case "email" when Regex.IsMatch(value, @"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$"):
                    StartActivity(new PhoneIntent(PhoneIntent.ActionSendto, PhoneUri.FromParts("mailto", value, null)));
                    return ok;
                case "map" when value.Length is > 0 and <= 240:
                    StartActivity(new PhoneIntent(PhoneIntent.ActionView, PhoneUri.Parse("geo:0,0?q=" + PhoneUri.Encode(value))));
                    return ok;
                case "delay":
                    int minutes = command.GetProperty("minutes").GetInt32();
                    return await Task.Run(() => AndroidReminders.Current.Postpone(value, minutes)) ? ok :
                        """{"ok":false,"error":"This reminder is no longer active. Check its entry and notification settings."}""";
                case "dismissReminder":
                    AndroidReminders.Dismiss(value);
                    return ok;
                default: return invalid;
            }
        }
        catch (ActivityNotFoundException)
        {
            return tool == "voice"
                ? """{"ok":false,"error":"No speech service found. Use the keyboard microphone or type instead."}"""
                : """{"ok":false,"error":"No app is available for that action on this phone."}""";
        }
        catch (Exception)
        {
            return """{"ok":false,"error":"Android could not complete that action. Your diary is unchanged."}""";
        }
    }
}
