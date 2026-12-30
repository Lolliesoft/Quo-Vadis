using System.Text.Json;

namespace Diary.Core;

// These operations never read the diary. Only picker-supplied bytes cross the bridge.
public static class WritingFiles16
{
    public const int MaxFont = 4 * 1024 * 1024;
    public const int MaxImage = 12 * 1024 * 1024;
    public const string Cancelled = """{"ok":true,"cancelled":true}""";
    public const string Saved = """{"ok":true,"saved":true}""";
    public const string Invalid = """{"ok":false,"error":"Choose a TTF or OTF up to 4 MB, or a JPG, PNG or WebP worksheet up to 12 MB."}""";

    public static string Open(byte[] bytes, bool font)
    {
        ReadOnlySpan<byte> input = bytes;
        if (input.Length < 12 || input.Length > (font ? MaxFont : MaxImage)) return Invalid;
        if (font)
        {
            if (!input.StartsWith("OTTO"u8) && !input.StartsWith("\0\u0001\0\0"u8)) return Invalid;
            return "{\"ok\":true,\"base64\":\"" + Convert.ToBase64String(bytes) + "\"}";
        }
        string? type = input[0] == 255 && input[1] == 216 && input[2] == 255 ? "jpeg" :
            input[0] == 137 && input[1..].StartsWith("PNG\r\n\u001a\n"u8) ? "png" :
            input.StartsWith("RIFF"u8) && input[8..].StartsWith("WEBP"u8) ? "webp" : null;
        if (type is null) return Invalid;
        return "{\"ok\":true,\"image\":\"data:image/" + type + ";base64," + Convert.ToBase64String(bytes) + "\"}";
    }

    public static byte[] Worksheet(JsonElement command)
    {
        if (!command.TryGetProperty("base64", out var field) || field.ValueKind != JsonValueKind.String ||
            field.GetString()!.Length > 8 * 1024 * 1024 || !field.TryGetBytesFromBase64(out var bytes) ||
            !bytes.AsSpan().StartsWith("%PDF-"u8)) throw new InvalidDataException();
        return bytes;
    }
}
