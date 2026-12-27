using System.Text.Json;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    private static void VerifyPrivateRows(List<Entry> before, List<Entry> after)
    {
        var current = after.Where(e => e.Detail?.Private == true).ToDictionary(e => e.Id);
        if (before.Count != current.Count || before.Any(e => !current.TryGetValue(e.Id, out var row) || !SameEntry(e,row)))
            throw new InputError("Unlock private entries before making this change.");
    }

    public bool HasPrivateData() => Transact(command => HasPrivateData(Capture(command, 7)));
    public static bool ContainsPrivateData(byte[] data) => HasPrivateData(Decode(data));

    private static bool HasPrivateData(Archive data)
    {
        if (data.Entries.Any(e => e.Detail?.Private == true)) return true;
        using var prefs = JsonDocument.Parse(data.Prefs);
        return prefs.RootElement.TryGetProperty("pages", out var pages) && pages.ValueKind == JsonValueKind.Array &&
            pages.EnumerateArray().Any(p => p.ValueKind == JsonValueKind.Object &&
                p.TryGetProperty("private", out var flag) && flag.ValueKind == JsonValueKind.True);
    }
}
