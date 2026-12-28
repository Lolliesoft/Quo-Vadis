using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

/// <summary>Persists the diary. Each request returns the committed contents or an error.</summary>
public sealed partial class DiaryStore(string databasePath, TimeProvider? clock = null)
{
    private static readonly DateOnly FirstMonday = new(2026, 12, 21);
    private static readonly DateOnly LastMonday = new(2099, 12, 28);
    private readonly string connectionString = new SqliteConnectionStringBuilder
    {
        DataSource = databasePath,
        Pooling = false
    }.ToString();

    // Refer to the SQLite bundle directly so mobile linking keeps its initializer.
    static DiaryStore() => SQLitePCL.Batteries_V2.Init();

    public string Handle(string requestJson, bool restrictPrivate = false)
    {
        try
        {
            var request = JsonSerializer.Deserialize(requestJson, DiaryJson.Default.Request)
                ?? throw new InputError("Missing diary request.");

            var response = Transact(command =>
            {
                var guard = restrictPrivate && request.Op is not ("load" or "recentlyDeleted" or "prefs" or "previewTasks")
                    ? ReadEntries(command).Where(e => e.Detail?.Private == true).ToList() : null;
                var change = ApplyWithRecovery(command, request);
                if (guard != null) VerifyPrivateRows(guard, change.Entries!);
                if (request.Op == "save" && request.Prefs != null)
                {
                    // A new attachment and its owner must either both commit or neither.
                    EnsureWidgetCurrent(command, request.Prefs);
                    WritePrefs(command, request.Prefs);
                }
                var entries = change.Entries!;
                command.CommandText = "SELECT migrated_count FROM diary_info WHERE id = 1";
                string prefs;
                int? migrated;
                using (var info = command.ExecuteReader())
                {
                    if (!info.Read()) throw new InvalidDataException("Diary settings unavailable.");
                    migrated = info.IsDBNull(0) ? null : info.GetInt32(0);
                }
                // Changes already have the current notebook in the WebView.
                // Avoid sending all the photos back on every appointment edit.
                prefs = request.Op is "load" or "refill" ? ReadPrefs(command) : "{}";
                var layout = request.Op == "load" ? CheckLayoutLoad(command, entries, prefs) : null;
                return change with { Prefs = request.Op is "load" or "refill" ? prefs : null, MigratedCount = migrated,
                    MigrationVerified = migrated.HasValue ? true : null, LayoutCheck = layout };
            });
            return JsonSerializer.Serialize(response, DiaryJson.Default.Response);
        }
        catch (JsonException) { return Error("This diary request could not be read."); }
        catch (InputError ex) { return Error(ex.Message); }
        catch (SqliteException ex) when (ex.SqliteErrorCode == 13)
        {
            return Error("Storage is full. Free some space and try again.");
        }
        catch (Exception ex) when (ex is SqliteException or IOException or UnauthorizedAccessException or InvalidDataException)
        {
            return Error("Could not access your diary. Please try again.");
        }
    }

    // The alarm receiver may be the first caller after an update. Migrate atomically
    // on every entry point, preserving the original diary and its row IDs.
    private T Transact<T>(Func<SqliteCommand, T> operation)
    {
        using var db = new SqliteConnection(connectionString);
        db.Open();
        using var transaction = db.BeginTransaction();
        using var command = db.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "PRAGMA user_version";
        long version = (long)command.ExecuteScalar()!;
        if (version > 7) throw new InvalidDataException("This diary needs a newer app.");
        var before = version < 3 ? BeforeUpgrade(command, version) : null;
        if (version == 0)
        {
            command.CommandText = """
                CREATE TABLE IF NOT EXISTS entries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    slot TEXT NOT NULL,
                    body TEXT NOT NULL,
                    priority INTEGER NOT NULL DEFAULT 0,
                    done INTEGER NOT NULL DEFAULT 0,
                    carried INTEGER NOT NULL DEFAULT 0
                );
                ALTER TABLE entries ADD COLUMN reminder_since_ms INTEGER NOT NULL DEFAULT 0;
                CREATE TABLE reminder_settings (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    priorities INTEGER NOT NULL,
                    monday INTEGER NOT NULL,
                    morning_minutes INTEGER NOT NULL,
                    lead_minutes INTEGER NOT NULL
                );
                CREATE TABLE delivered (slot TEXT PRIMARY KEY NOT NULL);
                """;
            command.ExecuteNonQuery();
        }
        if (version < 2)
        {
            // Keep all existing priorities as the first item in their respective lists.
            command.CommandText = """
                DROP INDEX IF EXISTS one_per_slot;
                CREATE UNIQUE INDEX one_per_appointment ON entries(slot) WHERE slot GLOB '*/??:??';
                PRAGMA user_version = 2;
                """;
            command.ExecuteNonQuery();
        }
        if (version < 3)
        {
            command.CommandText = """
                ALTER TABLE entries ADD COLUMN repeat_rule TEXT;
                ALTER TABLE entries ADD COLUMN skip_json TEXT;
                ALTER TABLE entries ADD COLUMN carried_to TEXT;
                ALTER TABLE entries ADD COLUMN calendar_uid TEXT;
                CREATE UNIQUE INDEX one_import_per_uid ON entries(calendar_uid) WHERE calendar_uid IS NOT NULL;
                CREATE TABLE diary_info (
                    id INTEGER PRIMARY KEY CHECK(id=1),
                    prefs TEXT NOT NULL,
                    migrated_count INTEGER
                );
                INSERT INTO diary_info (id, prefs, migrated_count) VALUES (1, '{}', $count);
                PRAGMA user_version = 3;
                """;
            command.Parameters.AddWithValue("$count", (object?)before?.Entries.Count ?? DBNull.Value);
            command.ExecuteNonQuery();
            if (before != null) VerifyUpgrade(before, Capture(command, 3));
        }
        if (version < 4)
        {
            var original = version == 3 ? Capture(command, 3) : null;
            if (original != null) Snapshot(command, original, "before-v4");
            CreateRecoveryTables(command);
            if (original != null) VerifyUpgrade(original, Capture(command, 4));
        }
        if (version < 5)
        {
            // Snapshot under the write lock even if a scheduled alarm beats the first UI load.
            var original = Capture(command, 4);
            if (version >= 3) Snapshot(command, original, "before-v5");
            command.CommandText = """
                ALTER TABLE entries ADD COLUMN pinned INTEGER;
                ALTER TABLE entries ADD COLUMN ink INTEGER;
                ALTER TABLE entries ADD COLUMN highlight INTEGER;
                ALTER TABLE entries ADD COLUMN duration INTEGER;
                ALTER TABLE entries ADD COLUMN event_kind TEXT;
                ALTER TABLE entries ADD COLUMN span_days INTEGER;
                ALTER TABLE entries ADD COLUMN alert_days INTEGER;
                PRAGMA user_version = 5;
                """;
            command.ExecuteNonQuery();
            VerifyUpgrade(original, Capture(command, 5));
        }
        if (version < 6)
        {
            // Runs before every entry point, including scheduled work and widget reads.
            // Leave all old rows, alarm history, recovery data and earlier snapshots intact.
            var original = Capture(command, 5);
            if (version >= 3 || before != null) Snapshot(command, original, "before-v6");
            command.CommandText = """
                ALTER TABLE entries ADD COLUMN detail_json TEXT;
                PRAGMA user_version = 6;
                """;
            command.ExecuteNonQuery();
            VerifyUpgrade(original, Capture(command, 6));
            // Fold the two retired weekly destinations into Notes. Only the slot
            // changes. Verify every field, even when a week already has Notes.
            if (original.Entries.Any(e => e.Key.EndsWith("/note0", StringComparison.Ordinal)
                                        || e.Key.EndsWith("/note1", StringComparison.Ordinal)))
            {
                command.CommandText = """
                    UPDATE entries SET slot = substr(slot,1,10) || '/note3'
                    WHERE slot GLOB '*/note[01]';
                    """;
                command.ExecuteNonQuery();
                var projected = original.Entries.Select(e =>
                    e.Key.EndsWith("/note0", StringComparison.Ordinal) || e.Key.EndsWith("/note1", StringComparison.Ordinal)
                        ? e with { Key = e.Key[..10] + "/note3" } : e).ToList();
                VerifyUpgrade(original with { Entries = projected }, Capture(command, 6));
            }
        }
        if (version < 7) UpgradeWriting(command, version >= 3 || before != null);
        command.Parameters.AddWithValue("$now", (clock ?? TimeProvider.System).GetUtcNow().ToUnixTimeMilliseconds());
        ExpireRecovery(command);
        var result = operation(command);
        transaction.Commit();
        return result;
    }

    private static string Error(string error) =>
        JsonSerializer.Serialize(new Response(false, Error: error), DiaryJson.Default.Response);

    private static List<Entry> ReadEntries(SqliteCommand command, long version = 6)
    {
        command.CommandText = "SELECT id, slot, body, priority, done, carried, " +
            (version == 0 ? "0" : "reminder_since_ms") +
            (version < 3 ? "" : ", repeat_rule, skip_json, carried_to, calendar_uid") +
            (version < 5 ? "" : ", pinned, ink, highlight, duration, event_kind, span_days, alert_days") +
            (version < 6 ? "" : ", detail_json") +
            " FROM entries ORDER BY id";
        using var reader = command.ExecuteReader();
        var entries = new List<Entry>();
        while (reader.Read())
            entries.Add(new Entry(reader.GetInt64(0).ToString(CultureInfo.InvariantCulture),
                reader.GetString(1), reader.GetString(2), reader.GetBoolean(3),
                reader.GetBoolean(4), reader.GetBoolean(5), reader.GetInt64(6),
                version < 3 || reader.IsDBNull(7) ? null : reader.GetString(7),
                version < 3 || reader.IsDBNull(8) ? null : JsonSerializer.Deserialize(reader.GetString(8), DiaryJson.Default.StringArray),
                version < 3 || reader.IsDBNull(9) ? null : reader.GetString(9),
                version < 3 || reader.IsDBNull(10) ? null : reader.GetString(10),
                version < 5 || reader.IsDBNull(11) ? null : reader.GetBoolean(11),
                Number(12), Number(13), Number(14),
                version < 5 || reader.IsDBNull(15) ? null : reader.GetString(15),
                Number(16), Number(17),
                version < 6 || reader.IsDBNull(18) ? null :
                    JsonSerializer.Deserialize(reader.GetString(18), DiaryJson.Default.EntryDetail)));
        int? Number(int index) => version < 5 || reader.IsDBNull(index) ? null : reader.GetInt32(index);
        return entries;
    }

    private static int? Apply(SqliteCommand command, Request request)
    {
        if (request.Op == "load") return null;
        if (request.Op == "prefs")
        {
            EnsureWidgetCurrent(command, request.Prefs);
            WritePrefs(command, request.Prefs);
            return null;
        }
        if (request.Op is "copyDates" or "calendarChanges" or "freeBooking") return PlanBatch(command,request);
        if (request.Op is "organise8" or "tomorrow8") return Organise8(command,request);
        if (request.Op == "applyTasks") return ApplyTasks(command, request);
        if (request.Op == "weekPlan13") return Weekly13(command, request);
        if (request.Op is "routine" or "review") return Batch(command, request);
        if (request.Op == "carryBatch" && request.Selection != null)
            return Batch(command, request with { Op = "review" });
        if (request.Op == "pin") return Pin(command, request);
        if (request.Op == "reorder") return Reorder(command, request);
        if (request.Op is "convert" or "duplicate") return Transfer(command, request);
        if (request.Op == "copy") return Copy(command, request);
        if (request.Op == "import") return Import(command, request.Items);
        if (request.Op is "carryWeek" or "carryBatch")
        {
            var monday = ParseDay(request.Monday);
            if (monday.DayOfWeek != DayOfWeek.Monday)
                throw new InputError("Choose a week starting on Monday.");
            return CarryMany(command, request, monday);
        }

        var key = request.Key ?? "";
        var (kind, date) = ParseKey(key);
        if (request.SeriesId != null)
            return ChangeOccurrence(command, request, kind);
        if (request.Op == "save") return SaveEntry(command, request, kind);
        if (request.Dest != null && request.Op != "carry")
            throw new InputError("Choose a valid diary action.");
        command.Parameters.AddWithValue("$slot", key);
        if (request.Id != null)
        {
            command.Parameters.AddWithValue("$id", request.Id);
            command.CommandText = "SELECT 1 FROM entries WHERE slot = $slot AND CAST(id AS TEXT) = $id";
            if (command.ExecuteScalar() is null)
                throw new InputError("This entry is no longer here. Please reopen the page.");
        }

        switch (request.Op)
        {
            case "delete" when request.Id != null:
                command.CommandText = "DELETE FROM entries WHERE slot = $slot AND id = $id";
                command.ExecuteNonQuery();
                break;
            case "carry" when request.Id != null && (kind == Slot.Note || key.EndsWith("/priority", StringComparison.Ordinal)):
                var target = request.Dest != null ? ParseDay(request.Dest) : date.AddDays(7);
                if (target <= date || kind == Slot.Note && target.DayOfWeek != DayOfWeek.Monday)
                    throw new InputError("Choose a later day or the following Monday for a weekly item.");
                return CarryOne(command, key, request.Id, target);
            default:
                throw new InputError("Invalid diary action.");
        }
        return null;
    }

    private static DateOnly ParseDay(string? value)
    {
        if (!DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out var date) || date < FirstMonday || date > LastMonday.AddDays(6))
            throw new InputError("Choose a date on the diary pages.");
        return date;
    }

    private static (Slot Kind, DateOnly Date) ParseKey(string key)
    {
        if (key.Length == 13 && key.EndsWith("/month", StringComparison.Ordinal))
        {
            var month = ParseDay(key[..7] + "-01");
            if (month.Year is >= 2027 and <= 2099) return (Slot.Priority, month);
        }
        if (key.Length > 11 && key[10] == '/')
        {
            var day = ParseDay(key[..10]);
            var slot = key[11..];
            if (slot == "priority") return (Slot.Priority, day);
            if (day.DayOfWeek == DayOfWeek.Monday && slot is "note0" or "note1" or "note2" or "note3")
                return (Slot.Note, day);
            if (TimeOnly.TryParseExact(slot, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var clock)
                && clock.Hour >= 5 && clock.Minute % 15 == 0)
                return (Slot.Appointment, day);
        }
        throw new InputError("Choose a valid diary entry.");
    }

    private enum Slot { Priority, Appointment, Note }
    private sealed class InputError(string message) : Exception(message);
}

internal sealed record Request(string? Op, string? Key = null, string? Id = null, string? Text = null,
    bool? Priority = null, bool? Done = null, string? Monday = null, string? Prefs = null,
    string? Dest = null, string? Repeat = null, string? SeriesId = null, string[]? Ids = null,
    bool ToMonday = false, ImportItem[]? Items = null, string? Token = null,
    bool? Pinned = null, int? Ink = null, int? Highlight = null, int? Duration = null,
    string? EventKind = null, int? Span = null, int? AlertDays = null, string? Start = null,
    Selection[]? Selection = null, bool CreateOnly = false, EntryDetail? Detail = null, bool AllowOverlap = false,
    int? Year = null, int? Cover = null, string[]? Tasks = null, int PrepMinutes = 0, int TravelMinutes = 0, bool Confirmed = false);
internal sealed record Selection(string Key, string? Id = null, string? SeriesId = null, string? Action = null, string? Expected = null);
internal sealed record ImportItem(string Key, string Text, string? CalendarUid = null, bool Priority = false,
    string? Repeat = null, string? Uid = null, string? CalendarId = null, string? Action = null,
    string? ExistingId = null, string? PreviousUid = null, int? Duration = null, string? Location = null);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed record Entry(string Id, string Key, string Text, bool Priority, bool Done, bool Carried, long Since,
    string? Repeat = null, string[]? Skip = null, string? CarriedTo = null, string? CalendarUid = null,
    bool? Pinned = null, int? Ink = null, int? Highlight = null, int? Duration = null,
    string? EventKind = null, int? Span = null, int? AlertDays = null, EntryDetail? Detail = null);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed record EntryDetail(string? Notes = null, string? Location = null, string? Category = null,
    int[]? Alerts = null, string? Until = null, string? Waiting = null, string? Follow = null,
    int? Order = null, string[]? Trail = null, bool? Countdown = null, int? OriginYear = null,
    string? CalendarKey = null, string? CalendarText = null, string? CalendarId = null,
    string? Project = null, string? Deadline = null, TaskStep8[]? Steps = null,
    bool? Private = null, string? Clip = null, string? Stamp = null,
    string[]? Tags = null, string? WaitingFor = null, int? CalendarDuration = null, string? CalendarLocation = null,
    string? TimeZone = null, int? TravelMinutes = null);
internal sealed record LayoutCheck(int Count, bool SnapshotSaved);
internal sealed record Response(bool Ok, List<Entry>? Entries = null, string? Error = null, string? Prefs = null,
    int? Changed = null, int? MigratedCount = null, bool? MigrationVerified = null, LayoutCheck? LayoutCheck = null,
    List<DeletedItem>? Deleted = null, string? UndoToken = null, string? RedoToken = null,
    long? UndoExpiresAt = null, List<PlannedTask>? TaskPreview = null, List<Version12>? Versions = null);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(Request))]
[JsonSerializable(typeof(Response))]
[JsonSerializable(typeof(string[]))]
[JsonSerializable(typeof(Archive))]
[JsonSerializable(typeof(BackupFile))]
[JsonSerializable(typeof(Entry))]
[JsonSerializable(typeof(EntryDetail))]
[JsonSerializable(typeof(EntryChange))]
internal partial class DiaryJson : JsonSerializerContext;
