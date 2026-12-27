using Microsoft.Data.Sqlite;
using System.Text;
using System.Text.Json;

namespace Diary.Core;

public sealed record WidgetPage(string Id, string Title, string Body, long Updated, bool[] Checks);

public sealed partial class DiaryStore
{
    // Alarms and ordinary widgets should not load anyone's writing or photos.
    private static string CompactSettings(SqliteCommand command)
    {
        // Keep full-size media, selected contacts and private writing out of
        // routine background reads. The portable backup still reads every field.
        command.CommandText = """
            SELECT json_remove(prefs, '$.paper8', '$.planning8', '$.paper7.notes',
                '$.organise9', '$.money9', '$.favourites9', '$.android8.contacts', '$.journal8.reference', '$.journal8.reflections')
            FROM diary_info WHERE id=1
            """;
        return (string)command.ExecuteScalar()!;
    }

    public string GetMobileSettings() => Transact(CompactSettings);

    public WidgetPage? GetWidgetPage(bool shopping) => Transact(command =>
    {
        using var config = JsonDocument.Parse(CompactSettings(command));
        var prefs = config.RootElement;
        if (prefs.TryGetProperty("widgetPrivate", out var hide) && hide.ValueKind == JsonValueKind.True ||
            !prefs.TryGetProperty(shopping ? "widgetShopping" : "widgetNotebook", out var pinned) ||
            pinned.ValueKind != JsonValueKind.String || pinned.GetString() is not {Length: > 0 and <= 90} id)
            return null;
        command.CommandText = "SELECT payload FROM notebook_page WHERE page_id=$pid AND kind=$kind LIMIT 2";
        command.Parameters.AddWithValue("$pid", id);
        command.Parameters.AddWithValue("$kind", shopping ? "list" : "notebook");
        using var rows = command.ExecuteReader();
        if (!rows.Read()) return null;
        using var page = JsonDocument.Parse("[" + rows.GetString(0) + "]");
        if (rows.Read()) return null;
        return WidgetSelection(prefs, shopping, out _, page.RootElement);
    });

    // A preference save from a backgrounded editor must never undo a
    // widget check-off. The UI reloads the latest revision on resume.
    private static void EnsureWidgetCurrent(SqliteCommand command, string? incoming)
    {
        using var persisted = JsonDocument.Parse(CompactSettings(command));
        if (!persisted.RootElement.TryGetProperty("widgetRevision", out var field) ||
            field.ValueKind != JsonValueKind.String || field.GetString() is not {Length:32} revision) return;
        using var proposed = JsonDocument.Parse(incoming ?? "{}");
        if (proposed.RootElement.ValueKind != JsonValueKind.Object ||
            !proposed.RootElement.TryGetProperty("widgetRevision",out var value) ||
            value.ValueKind != JsonValueKind.String || value.GetString()!=revision)
            throw new InputError("Your shopping list changed on the home screen. Reopen the diary before saving.");
    }

    // Allow only an explicitly chosen plain page or shopping list. Never
    // fall back to a recent page, a deleted one or a journal entry.
    public static WidgetPage? WidgetSelection(JsonElement prefs, bool shopping) =>
        WidgetSelection(prefs, shopping, out _);

    private static WidgetPage? WidgetSelection(JsonElement prefs, bool shopping, out JsonElement selected, JsonElement pages = default)
    {
        selected = default;
        static string Read(JsonElement el, string field) =>
            el.TryGetProperty(field, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString()! : "";
        if (prefs.ValueKind != JsonValueKind.Object ||
            prefs.TryGetProperty("widgetPrivate", out var hide) && hide.ValueKind == JsonValueKind.True ||
            pages.ValueKind == JsonValueKind.Undefined && !prefs.TryGetProperty("pages", out pages) ||
            pages.ValueKind != JsonValueKind.Array) return null;
        string id = Read(prefs, shopping ? "widgetShopping" : "widgetNotebook");
        if (id.Length is 0 or > 90 || id.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not '-' and not '_')) return null;
        foreach (var page in pages.EnumerateArray())
        {
            if (page.ValueKind != JsonValueKind.Object || Read(page, "id") != id) continue;
            if (selected.ValueKind != JsonValueKind.Undefined || Read(page, "kind") != (shopping ? "list" : "notebook") ||
                page.TryGetProperty("private", out var privacy) && privacy.ValueKind == JsonValueKind.True ||
                page.TryGetProperty("deleted", out var deleted) && deleted.ValueKind is not (JsonValueKind.Null or JsonValueKind.False)) return null;
            string date = Read(page, "day");
            if (date.Length == 0) date = Read(page, "week");
            if (date.Length >= 4 && prefs.TryGetProperty("archives", out var years) && years.ValueKind == JsonValueKind.Object &&
                years.TryGetProperty(date[..4] == "2026" ? "2027" : date[..4], out _)) return null;
            selected = page;
        }
        if (selected.ValueKind == JsonValueKind.Undefined) return null;
        long stamp = selected.TryGetProperty("updated", out var time) && time.ValueKind == JsonValueKind.Number &&
            time.TryGetInt64(out long when) ? when : 0;
        bool[] checks = shopping && selected.TryGetProperty("checks", out var flags) && flags.ValueKind == JsonValueKind.Array ?
            flags.EnumerateArray().Select(v => v.ValueKind == JsonValueKind.True).ToArray() : [];
        return new WidgetPage(id, Read(selected, "title"), Read(selected, "body"), stamp, checks);
    }

    // Resolve the current page again under the write lock. A stale tap,
    // changed selection or repeated delivery must never change another row.
    public bool CompleteShoppingItem(string id, long updated, int index) => Transact(command =>
    {
        var prefs = ReadPrefs(command);
        using var parsed = JsonDocument.Parse(prefs);
        var page = WidgetSelection(parsed.RootElement, true, out var original);
        if (page == null || page.Id != id || page.Updated != updated || index < 0 || updated >= long.MaxValue - 1) return false;
        var rows = page.Body.Split('\n');
        if (index >= rows.Length || string.IsNullOrWhiteSpace(rows[index]) || page.Checks.ElementAtOrDefault(index)) return false;
        var raw = original.GetRawText();
        int pos = prefs.IndexOf(raw, StringComparison.Ordinal);
        if (pos < 0 || prefs.LastIndexOf(raw, StringComparison.Ordinal) != pos) return false;
        using var stream = new MemoryStream();
        using (var writer = new Utf8JsonWriter(stream))
        {
            writer.WriteStartObject();
            foreach (var p in original.EnumerateObject())
            {
                if (p.Name is "checks" or "updated") continue;
                writer.WritePropertyName(p.Name);
                writer.WriteRawValue(p.Value.GetRawText(), skipInputValidation: true);
            }
            writer.WriteNumber("updated", Math.Max(updated + 1, (clock ?? TimeProvider.System).GetUtcNow().ToUnixTimeMilliseconds()));
            writer.WriteStartArray("checks");
            for (int i = 0; i < Math.Max(page.Checks.Length, rows.Length); ++i)
                writer.WriteBooleanValue(i == index || page.Checks.ElementAtOrDefault(i));
            writer.WriteEndArray();
            writer.WriteEndObject();
        }
        string replacement = Encoding.UTF8.GetString(stream.ToArray());
        string merged = prefs[..pos] + replacement + prefs[(pos + raw.Length)..];
        using var revised = JsonDocument.Parse(merged);
        var fields = revised.RootElement.EnumerateObject().Where(pair => pair.Name != "widgetRevision")
            .Select(pair => pair.ToString());
        WritePrefs(command, "{" + string.Join(",", fields) + ",\"widgetRevision\":\"" + Guid.NewGuid().ToString("N") + "\"}");
        return true;
    });

    public (DateOnly Date, string Name)? NextCountdown(DateOnly today, string? id, ISet<int> archived) =>
        Transact<(DateOnly Date, string Name)?>(command =>
    {
        var entries = ReadEntries(command);
        var occupied = entries.Where(e => e.Key.Contains(':')).Select(e => e.Key).ToHashSet();
        (DateOnly Date, string Name)? best = null;
        foreach (var entry in entries)
        {
            if (entry.Detail?.Private == true || !string.IsNullOrEmpty(id) && entry.Id != id || !(entry.Detail?.Countdown ?? (entry.EventKind != null)) ||
                entry.Key.EndsWith("/month", StringComparison.Ordinal) || entry.Key.Contains("/note", StringComparison.Ordinal)) continue;
            var date = ParseDay(entry.Key[..10]);
            bool Active(DateOnly d) => !archived.Contains(Math.Max(2027, d.Year));
            if (date >= today && !entry.Done && !entry.Carried && Active(date))
            {
                if (best == null || date < best.Value.Date) best = (date, entry.Text);
                continue;
            }
            if (entry.Repeat == null) continue;
            var suffix = entry.Key[10..];
            var stop = entry.Detail?.Until is string until ? ParseDay(until) : LastMonday.AddDays(6);
            for (var d = date < today ? today : date.AddDays(1); d <= stop && (best == null || d < best.Value.Date); d = d.AddDays(1))
            {
                if (!Active(d) || !Occurs(entry, d, suffix) || suffix.Contains(':') && occupied.Contains(Day(d) + suffix)) continue;
                best = (d, entry.Text);
                break;
            }
        }
        return best;
    });
}
