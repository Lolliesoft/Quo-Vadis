using Microsoft.Data.Sqlite;
using System.Text;
using System.Text.Json;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    // Keep the portable representation byte-for-byte, including a legacy file's
    // whitespace and escape sequences. The database holds one row per notebook
    // page. Offsets point to JSON nulls in the small preferences document.
    private static void UpgradeWriting(SqliteCommand command, bool existing)
    {
        var original = Capture(command, 6);
        if (existing) Snapshot(command, original, "before-v7");
        command.CommandText = """
            CREATE TABLE IF NOT EXISTS notebook_page (
              ordinal INTEGER PRIMARY KEY,
              at_char INTEGER NOT NULL,
              page_id TEXT,
              kind TEXT,
              payload TEXT NOT NULL
            );
            PRAGMA user_version = 7;
            """;
        command.ExecuteNonQuery();
        StorePages(command, original.Prefs);
        VerifyUpgrade(original, Capture(command, 7));
    }

    private static string JoinPages(SqliteCommand parent, string settings)
    {
        using var query = parent.Connection!.CreateCommand();
        query.Transaction = parent.Transaction;
        query.CommandText = "SELECT 1 FROM sqlite_master WHERE type='table' AND name='notebook_page'";
        if (query.ExecuteScalar() == null) return settings; // earlier schema, during upgrade
        query.CommandText = "SELECT at_char,payload FROM notebook_page ORDER BY ordinal";
        using var rows = query.ExecuteReader();
        StringBuilder? result = null;
        int pos = 0;
        while (rows.Read())
        {
            int at = rows.GetInt32(0);
            if (at < pos || at > settings.Length - 4 || !settings.AsSpan(at,4).SequenceEqual("null"))
                throw new InvalidDataException("Notebook index mismatch.");
            result ??= new StringBuilder();
            result.Append(settings, pos, at - pos).Append(rows.GetString(1));
            pos = at + 4;
        }
        return result == null ? settings : result.Append(settings, pos, settings.Length - pos).ToString();
    }

    private static void StorePages(SqliteCommand parent, string settings)
    {
        using var writer = parent.Connection!.CreateCommand();
        writer.Transaction = parent.Transaction;
        using var doc = JsonDocument.Parse(settings);
        int count = 0;
        if (doc.RootElement.TryGetProperty("pages",out var pages) &&
            pages.ValueKind == JsonValueKind.Array && pages.GetArrayLength() > 0)
        {
            // Locate the top-level array even if a string or nested object also
            // contains the word "pages". Keep page payloads opaque to older builds.
            var bytes = Encoding.UTF8.GetBytes(settings);
            var reader = new Utf8JsonReader(bytes);
            int at = -1;
            while (reader.Read())
            {
                if (reader.CurrentDepth != 1 || reader.TokenType != JsonTokenType.PropertyName) continue;
                bool match = reader.ValueTextEquals("pages");
                reader.Read();
                if (match) at = (int)reader.TokenStartIndex;
                reader.Skip();
            }
            if (at < 0) throw new InvalidDataException("Missing notebook.");
            int start = Encoding.UTF8.GetCharCount(bytes,0,at) + 1;
            var compact = new StringBuilder();
            writer.CommandText = """
                INSERT INTO notebook_page(ordinal,at_char,page_id,kind,payload)
                VALUES($n,$at,$id,$kind,$json)
                ON CONFLICT(ordinal) DO UPDATE SET at_char=excluded.at_char,
                  page_id=excluded.page_id, kind=excluded.kind, payload=excluded.payload
                WHERE notebook_page.at_char<>excluded.at_char OR notebook_page.payload<>excluded.payload
                """;
            var number = writer.Parameters.Add("$n",SqliteType.Integer);
            var offset = writer.Parameters.Add("$at",SqliteType.Integer);
            var id = writer.Parameters.Add("$id",SqliteType.Text);
            var kind = writer.Parameters.Add("$kind",SqliteType.Text);
            var payload = writer.Parameters.Add("$json",SqliteType.Text);
            int pos = 0;
            foreach (var page in pages.EnumerateArray())
            {
                var raw = page.GetRawText();
                while (start < settings.Length && (settings[start] == ',' || char.IsWhiteSpace(settings[start]))) start++;
                if (!settings.AsSpan(start).StartsWith(raw, StringComparison.Ordinal))
                    throw new InvalidDataException("Notebook page mismatch.");
                compact.Append(settings, pos, start-pos);
                number.Value = count++;
                offset.Value = compact.Length;
                id.Value = Field(page,"id");
                kind.Value = Field(page,"kind");
                payload.Value = raw;
                writer.ExecuteNonQuery();
                compact.Append("null");
                pos = start += raw.Length;
            }
            settings = compact.Append(settings,pos,settings.Length-pos).ToString();
        }
        writer.Parameters.Clear();
        writer.CommandText = "DELETE FROM notebook_page WHERE ordinal >= $count; UPDATE diary_info SET prefs=$prefs WHERE id=1";
        writer.Parameters.AddWithValue("$count",count);
        writer.Parameters.AddWithValue("$prefs",settings);
        writer.ExecuteNonQuery();

        static object Field(JsonElement page, string name) =>
            page.ValueKind == JsonValueKind.Object && page.TryGetProperty(name, out var field) &&
            field.ValueKind == JsonValueKind.String ? field.GetString()! : DBNull.Value;
    }
}
