using System.Text.Json;
using Diary.Core;
using Windows.ApplicationModel.Contacts;
using Windows.Media.SpeechRecognition;
using Windows.System;

namespace PlanMyWeek.Windows;

internal sealed partial class PlannerWindow
{
    bool Available14 => !test && !locked && !IsDisposed && Visible && WindowState != FormWindowState.Minimized;
    const string Cancel14 = """{"ok":true,"cancelled":true}""";

    // Let Windows present its own picker. Return only one type of field from
    // the selected person, never the user's address book or any other fields.
    async Task<string> PickContact14(bool email)
    {
        if (!Available14 || !(ActiveForm == this || ContainsFocus)) return Cancel14;
        try
        {
            var picker = new ContactPicker();
            WinRT.Interop.InitializeWithWindow.Initialize(picker, Handle);
            picker.DesiredFieldsWithContactFieldType.Add(email ? ContactFieldType.Email : ContactFieldType.PhoneNumber);
            var contact = await picker.PickContactAsync();
            if (contact == null || !Available14) return Cancel14;
            var choices = (email
                ? contact.Emails.Select(e => e.Address.Trim()).Where(ContactAction13.ValidEmail)
                : contact.Phones.Select(p => p.Number.Trim()).Where(ContactAction13.ValidPhone))
                .Distinct().Take(30).ToArray();
            if (choices.Length == 0)
                return Fail(email ? "Choose a contact with an email address." : "Choose a contact with a phone number.");
            var name = contact.DisplayName ?? "";
            return email
                ? JsonSerializer.Serialize(new { ok = true, name, email = choices[0], choices })
                : JsonSerializer.Serialize(new { ok = true, name, phone = choices[0], choices });
        }
        catch (Exception)
        {
            return Fail("Windows Contacts is unavailable. Type the address or number in the field.");
        }
    }

    async Task<string> AppointmentTool14(JsonElement c, string tool)
    {
        if (!Available14 || !(ActiveForm == this || ContainsFocus)) return Cancel14;
        if (tool == "map")
        {
            if (!c.TryGetProperty("value", out var field) || field.GetString()?.Trim() is not { Length: > 0 and <= 300 } address ||
                address.Any(char.IsControl)) return Fail("Choose a location or type a street address.");
            // Only the destination, never the diary title or notes, leaves the app.
            var uri = new Uri("https://www.google.com/maps/dir/?api=1&destination=" + Uri.EscapeDataString(address));
            return await Launcher.LaunchUriAsync(uri) ? Ok : Fail("Choose a default web browser to open directions.");
        }
        const string fallback = "Windows speech recognition is unavailable. Select the entry and press Windows + H for voice typing.";
        try
        {
            using var recognizer = new SpeechRecognizer();
            recognizer.UIOptions.AudiblePrompt = "Dictate your entry";
            recognizer.UIOptions.ShowConfirmation = true;
            var ready = await recognizer.CompileConstraintsAsync();
            if (ready.Status != SpeechRecognitionResultStatus.Success || !Available14) return Fail(fallback);
            var result = await recognizer.RecognizeWithUIAsync();
            if (!Available14 || result.Status == SpeechRecognitionResultStatus.UserCanceled) return Cancel14;
            if (result.Status != SpeechRecognitionResultStatus.Success) return Fail(fallback);
            return JsonSerializer.Serialize(new { ok = true, text = result.Text.Trim() });
        }
        catch (Exception) { return Fail(fallback); }
    }
}
