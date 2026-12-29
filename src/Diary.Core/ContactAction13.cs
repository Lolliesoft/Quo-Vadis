using System.Net.Mail;
using System.Text.Json;

namespace Diary.Core;

// The native bridge accepts one destination. Never pass an arbitrary URL,
// headers or the private text of the reminder to the receiving app.
public static class ContactAction13
{
    public static bool ValidPhone(string? value) =>
        value is { Length: > 0 and <= 40 } && value.Any(char.IsAsciiDigit) &&
        value.AsSpan(value[0] == '+' ? 1 : 0).IndexOfAnyExcept("0123456789 ()-.") < 0;

    public static bool ValidEmail(string? value) =>
        value is { Length: > 0 and <= 254 } &&
        !value.Any(c => char.IsControl(c) || char.IsWhiteSpace(c) || "?#%&,;:/\\\"<>".Contains(c)) &&
        MailAddress.TryCreate(value, out var address) && address.Address == value;

    public static Uri? Destination(JsonElement command)
    {
        if (!command.TryGetProperty("action", out var action) || action.ValueKind != JsonValueKind.String ||
            !command.TryGetProperty("value", out var target) || target.ValueKind != JsonValueKind.String)
            return null;

        string value = target.GetString()!;
        if (action.ValueEquals("dial") && ValidPhone(value))
            return new Uri("tel:" + new string(value.Where(c => c == '+' || char.IsAsciiDigit(c)).ToArray()));

        if (!action.ValueEquals("email") || !ValidEmail(value)) return null;
        int at = value.IndexOf('@');
        string recipient = Uri.EscapeDataString(value[..at]) + value[at..];
        return Uri.TryCreate("mailto:" + recipient, UriKind.Absolute, out var draft) ? draft : null;
    }
}
