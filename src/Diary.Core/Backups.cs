using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed record Archive(List<Entry> Entries, string Prefs, ReminderSettings Reminders, string[] Delivered);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed record BackupFile(string Format, int Version, Archive Data, string Sha256);

public sealed partial class DiaryStore
{
    private const int MaxBackupBytes = 64 * 1024 * 1024;

    public string GetPreferences() => Transact(ReadPrefs);

    public byte[] ExportBackup() => Transact(command =>
    {
        byte[] bytes = Encode(Capture(command, 6));
        if (bytes.Length > MaxBackupBytes)
            throw new InvalidDataException("This diary is too large for the backup format.");
        return bytes;
    });

    public int InspectBackup(byte[] data) => Decode(data).Entries.Count;

    // The caller previews the count and obtains confirmation before invoking restore.
    // Never open external input as a SQLite database or run SQL from the file.
    public int RestoreBackup(byte[] data)
    {
        var archive = Decode(data);
        return Transact(command =>
        {
            var current = Capture(command, 6);
            if (current.Entries.Count > 0 || current.Prefs != "{}" || current.Delivered.Length > 0 ||
                current.Reminders != new ReminderSettings())
                Snapshot(command, current, "before-restore");

            // A reminder delivered on this phone since export must not play again.
            var delivered = archive.Delivered.Union(current.Delivered, StringComparer.Ordinal)
                .Order(StringComparer.Ordinal).ToArray();
            // A full replacement invalidates pending undo tokens. Keep the phone's
            // 30-day bin local and recheck every restore against the new diary.
            Activity15(command,"Restored full diary",1);
            HistoryTable(command);
            command.CommandText = "DELETE FROM history12; DELETE FROM entries; DELETE FROM delivered; DELETE FROM entry_change;";
            command.ExecuteNonQuery();
            InsertEntries(command, archive.Entries);
            command.Parameters.Clear();
            WritePrefs(command, archive.Prefs);
            WriteSettings(command, archive.Reminders);
            command.Parameters.Clear();
            command.CommandText = "INSERT INTO delivered (slot) VALUES ($slot)";
            var slot = command.Parameters.Add("$slot", SqliteType.Text);
            foreach (var key in delivered)
            {
                slot.Value = key;
                command.ExecuteNonQuery();
            }
            VerifyUpgrade(archive with { Delivered = delivered }, Capture(command, 6));
            return archive.Entries.Count;
        });
    }

    private static void InsertEntries(SqliteCommand parent, IEnumerable<Entry> entries)
    {
        using var command = Mutation(parent);
        command.CommandText = """
            INSERT INTO entries (id,slot,body,priority,done,carried,reminder_since_ms,repeat_rule,skip_json,carried_to,calendar_uid,pinned,ink,highlight,duration,event_kind,span_days,alert_days,detail_json)
            VALUES ($id,$slot,$text,$priority,$done,$carried,$since,$repeat,$skip,$target,$uid,$pin,$ink,$highlight,$duration,$kind,$span,$alert,$detail)
            """;
        foreach (var row in entries)
        {
            command.Parameters.Clear();
            command.Parameters.AddWithValue("$id", long.Parse(row.Id, CultureInfo.InvariantCulture));
            command.Parameters.AddWithValue("$slot", row.Key);
            command.Parameters.AddWithValue("$text", row.Text);
            command.Parameters.AddWithValue("$priority", row.Priority);
            command.Parameters.AddWithValue("$done", row.Done);
            command.Parameters.AddWithValue("$carried", row.Carried);
            command.Parameters.AddWithValue("$since", row.Since);
            command.Parameters.AddWithValue("$repeat", (object?)row.Repeat ?? DBNull.Value);
            command.Parameters.AddWithValue("$skip", row.Skip is null ? DBNull.Value :
                JsonSerializer.Serialize(row.Skip, DiaryJson.Default.StringArray));
            command.Parameters.AddWithValue("$target", (object?)row.CarriedTo ?? DBNull.Value);
            command.Parameters.AddWithValue("$uid", (object?)row.CalendarUid ?? DBNull.Value);
            BindExtras(command, row);
            command.ExecuteNonQuery();
        }
    }

    private static Archive? BeforeUpgrade(SqliteCommand command, long version)
    {
        command.CommandText = "SELECT 1 FROM sqlite_master WHERE type='table' AND name='entries'";
        if (command.ExecuteScalar() == null)
        {
            if (version != 0) throw new InvalidDataException("No entries table found.");
            return null;
        }
        var original = Capture(command, version);
        Snapshot(command, original, "before-v3");
        return original;
    }

    // The recovery tables are additive. Verify the original diary independently
    // on first UI load, even when an alarm or widget opened the database first.
    private const string LayoutLabel = "before-0.16.3";
    private static string SnapshotPath(SqliteCommand command, string label) =>
        command.Connection!.DataSource + "." + label + ".json";

    private static LayoutCheck? CheckLayoutLoad(SqliteCommand command, List<Entry> entries, string prefs)
    {
        if (File.Exists(SnapshotPath(command, LayoutLabel))) return null;
        var original = Capture(command, 6);
        // Compare the exact rows and preferences returned to the UI against a
        // second read under the same lock, including all IDs, flags and exceptions.
        VerifyUpgrade(original, original with { Entries = entries, Prefs = prefs });
        try
        {
            Snapshot(command, original, LayoutLabel, overwrite: false);
            return new LayoutCheck(original.Entries.Count, true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Opening a diary is read-only. A full disk must not lock the user
            // out of their existing entries. Retry the private copy on next load.
            return new LayoutCheck(original.Entries.Count, false);
        }
    }

    // Snapshot before changing any table. Caller holds a write transaction so alarms,
    // widgets and editors see either the original database or the fully verified one.
    private static void Snapshot(SqliteCommand command, Archive data, string label, bool overwrite = true)
    {
        string target = SnapshotPath(command, label);
        string temp = target + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            var encoded = Encode(data);
            using (var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                file.Write(encoded);
                file.Flush(flushToDisk: true);
            }
            var saved = File.ReadAllBytes(temp);
            if (!saved.AsSpan().SequenceEqual(encoded))
                throw new IOException("Unable to verify the diary safety copy.");
            File.Move(temp, target, overwrite);
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
    }

    private static Archive Capture(SqliteCommand command, long version)
    {
        var entries = ReadEntries(command, version);
        var prefs = version >= 3 ? ReadPrefs(command) : "{}";
        var settings = version == 0 ? new ReminderSettings() : ReadSettings(command);
        var delivered = new List<string>();
        if (version != 0)
        {
            command.CommandText = "SELECT slot FROM delivered ORDER BY slot";
            using var reader = command.ExecuteReader();
            while (reader.Read()) delivered.Add(reader.GetString(0));
        }
        return new Archive(entries, prefs, settings, [.. delivered]);
    }

    private static void VerifyUpgrade(Archive expected, Archive actual)
    {
        var a = JsonSerializer.SerializeToUtf8Bytes(expected, DiaryJson.Default.Archive);
        var b = JsonSerializer.SerializeToUtf8Bytes(actual, DiaryJson.Default.Archive);
        if (!a.AsSpan().SequenceEqual(b))
            throw new InvalidDataException("Diary verification failed. No changes were committed.");
    }

    private static string ReadPrefs(SqliteCommand command)
    {
        command.CommandText = "SELECT prefs FROM diary_info WHERE id=1";
        return JoinPages(command, (string)command.ExecuteScalar()!);
    }

    private static void WritePrefs(SqliteCommand command, string? prefs)
    {
        CheckPrefs(prefs);
        StorePages(command, prefs!);
    }

    private static void CheckPrefs(string? prefs)
    {
        if (prefs is not { Length: > 0 and <= 25165824 })
            throw new InputError("Check the diary preferences.");
        using var json = JsonDocument.Parse(prefs, new JsonDocumentOptions { MaxDepth = 16 });
        if (json.RootElement.ValueKind != JsonValueKind.Object)
            throw new InputError("Check the diary preferences.");
    }

    private static string Checksum(Archive data) => Convert.ToHexString(SHA256.HashData(
        JsonSerializer.SerializeToUtf8Bytes(data, DiaryJson.Default.Archive)));

    // The checksum detects incomplete/corrupt copies. This is a portable plain-text
    // archive, so the user should choose a private location for the exported file.
    private static byte[] Encode(Archive data) => JsonSerializer.SerializeToUtf8Bytes(
        new BackupFile("QuoVadis.Diary", 1, data, Checksum(data)), DiaryJson.Default.BackupFile);

    private static Archive Decode(byte[] bytes)
    {
        if (bytes is not { Length: > 0 and <= MaxBackupBytes })
            throw new InvalidDataException("Choose a diary backup up to 64 MB.");
        try
        {
            var file = JsonSerializer.Deserialize(bytes, DiaryJson.Default.BackupFile);
            if (file is not { Format: "QuoVadis.Diary", Version: 1,
                    Data: { Entries: not null, Delivered: not null, Reminders: not null } } ||
                file.Sha256 != Checksum(file.Data))
                throw new InvalidDataException("Invalid, unsupported or incomplete diary backup.");

            var data = file.Data;
            CheckPrefs(data.Prefs);
            CheckSettings(data.Reminders);
            var appointments = new HashSet<string>(StringComparer.Ordinal);
            var imports = new HashSet<string>(StringComparer.Ordinal);
            long previous = 0;
            foreach (var row in data.Entries)
            {
                if (row is null || row.Key is null ||
                    !long.TryParse(row.Id, NumberStyles.None, CultureInfo.InvariantCulture, out long id) ||
                    id <= previous || id == long.MaxValue || id.ToString(CultureInfo.InvariantCulture) != row.Id ||
                    row.Since is < 0 or > 253402300799999)
                    throw new InvalidDataException("Invalid diary entry.");
                previous = id;
                var (kind, start) = ParseKey(row.Key);
                CheckBody(row.Text, kind);
                ValidateEntry(row, kind, start);
                if (kind == Slot.Appointment && (!appointments.Add(row.Key) || row.Carried) ||
                    kind == Slot.Priority && !row.Priority ||
                    row.Repeat != null && Rule(row.Repeat) == null ||
                    row.CalendarUid != null && (!ValidUid(row.CalendarUid) || !imports.Add(row.CalendarUid)))
                    throw new InvalidDataException("Invalid or duplicate diary entry.");
                if (row.Skip != null)
                {
                    if (row.Repeat == null || row.Skip.Length != row.Skip.Distinct().Count())
                        throw new InvalidDataException("Invalid repeating appointment.");
                    foreach (var exception in row.Skip) ParseDay(exception);
                }
                if (row.CarriedTo != null)
                {
                    var target = ParseDay(row.CarriedTo);
                    if (!row.Carried || row.Key.EndsWith("/month", StringComparison.Ordinal) || target <= start ||
                        kind == Slot.Note && target.DayOfWeek != DayOfWeek.Monday)
                        throw new InvalidDataException("Invalid carried item.");
                }
            }
            var history = new HashSet<string>();
            foreach (var key in data.Delivered)
            {
                if (key is null || !history.Add(key)) throw new InvalidDataException("Invalid reminder history.");
                if (key.EndsWith("/review", StringComparison.Ordinal)) ParseDay(key[..^7]);
                else if (ValidDetailReminder(key)) ParseDay(key[..10]);
                else if (key.Length > 16 && key.AsSpan(10).StartsWith("/event") && long.TryParse(key[16..], out _))
                    ParseDay(key[..10]);
                else ParseKey(key);
            }
            return data;
        }
        catch (Exception ex) when (ex is JsonException or InputError or ArgumentException or OverflowException)
        {
            throw new InvalidDataException("The backup is damaged or contains invalid diary data.", ex);
        }
    }
}
