using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

/// <summary>Persists the 2027 diary. Each request returns the committed contents or an error.</summary>
public sealed partial class DiaryStore(string databasePath, TimeProvider? clock = null)
{
    private static readonly DateOnly FirstMonday = new(2026, 12, 28);
    private static readonly DateOnly LastMonday = new(2027, 12, 27);
    private readonly string connectionString = new SqliteConnectionStringBuilder
    {
        DataSource = databasePath,
        Pooling = false
    }.ToString();

    // Refer to the SQLite bundle directly so mobile linking keeps its initializer.
    static DiaryStore() => SQLitePCL.Batteries_V2.Init();

    public string Handle(string requestJson)
    {
        try
        {
            var request = JsonSerializer.Deserialize(requestJson, DiaryJson.Default.Request)
                ?? throw new InputError("Missing diary request.");

            var response = Transact(command =>
            {
                command.Parameters.AddWithValue("$now", (clock ?? TimeProvider.System).GetUtcNow().ToUnixTimeMilliseconds());
                Apply(command, request);
                return new Response(true, ReadEntries(command));
            });
            return JsonSerializer.Serialize(response, DiaryJson.Default.Response);
        }
        catch (JsonException) { return Error("This diary request could not be read."); }
        catch (InputError ex) { return Error(ex.Message); }
        catch (SqliteException ex) when (ex.SqliteErrorCode == 13)
        {
            return Error("Storage is full. Free some space and try again.");
        }
        catch (Exception ex) when (ex is SqliteException or IOException or UnauthorizedAccessException)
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
        var result = operation(command);
        transaction.Commit();
        return result;
    }

    private static string Error(string error) =>
        JsonSerializer.Serialize(new Response(false, Error: error), DiaryJson.Default.Response);

    private static List<Entry> ReadEntries(SqliteCommand command)
    {
        command.CommandText = "SELECT id, slot, body, priority, done, carried FROM entries ORDER BY id";
        using var reader = command.ExecuteReader();
        var entries = new List<Entry>();
        while (reader.Read())
            entries.Add(new Entry(reader.GetInt64(0).ToString(CultureInfo.InvariantCulture),
                reader.GetString(1), reader.GetString(2), reader.GetBoolean(3),
                reader.GetBoolean(4), reader.GetBoolean(5)));
        return entries;
    }

    private static void Apply(SqliteCommand command, Request request)
    {
        if (request.Op == "load") return;
        if (request.Op == "carryWeek")
        {
            var monday = ParseDay(request.Monday);
            if (monday.DayOfWeek != DayOfWeek.Monday)
                throw new InputError("Choose a week starting on Monday.");
            Carry(command, monday, all: true);
            return;
        }

        var key = request.Key ?? "";
        var (kind, date) = ParseKey(key);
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
            case "save":
                Save(command, request, kind);
                break;
            case "delete" when request.Id != null:
                command.CommandText = "DELETE FROM entries WHERE slot = $slot AND id = $id";
                command.ExecuteNonQuery();
                break;
            case "carry" when request.Id != null && kind == Slot.Note:
                Carry(command, date, all: false);
                break;
            default:
                throw new InputError("Invalid diary action.");
        }
    }

    private static void Save(SqliteCommand command, Request request, Slot kind)
    {
        string body = request.Text?.Trim() ?? "";
        int limit = kind == Slot.Note ? 240 : 80;
        if (body.Length == 0 || body.Length > limit || body.Contains('\0'))
            throw new InputError($"Enter between 1 and {limit} characters.");

        command.Parameters.AddWithValue("$body", body);
        command.Parameters.AddWithValue("$priority", (object?)(kind == Slot.Priority ? true : request.Priority) ?? DBNull.Value);
        command.Parameters.AddWithValue("$done", (object?)(kind == Slot.Appointment ? false : request.Done) ?? DBNull.Value);
        // Notes and priorities append by default. Only an appointment is addressed by key alone.
        if (request.Id != null || kind == Slot.Appointment)
        {
            command.CommandText = """
                UPDATE entries SET body = $body, priority = coalesce($priority, priority),
                    reminder_since_ms = CASE WHEN slot NOT GLOB '*/note[0-3]'
                        AND ((priority = 0 AND $priority = 1) OR (done = 1 AND $done = 0))
                        THEN $now ELSE reminder_since_ms END,
                    done = coalesce($done, done) WHERE slot = $slot
                """ + (request.Id != null ? " AND id = $id" : "");
            if (command.ExecuteNonQuery() > 0) return;
        }
        command.CommandText = """
            INSERT INTO entries(slot, body, priority, done, reminder_since_ms)
            VALUES ($slot, $body, coalesce($priority, 0), coalesce($done, 0), $now)
            """;
        command.ExecuteNonQuery();
    }

    private static void Carry(SqliteCommand command, DateOnly monday, bool all)
    {
        if (monday >= LastMonday)
            throw new InputError("There is no following week in this diary.");
        // The copy and source mark commit together. Repeating the operation skips the marked row.
        string filter = all ? "slot GLOB $notes" : "slot = $slot AND id = $id";
        if (all) command.Parameters.AddWithValue("$notes", monday.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) + "/note[0-3]");
        command.Parameters.AddWithValue("$next", monday.AddDays(7).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
        command.CommandText = $"""
            INSERT INTO entries(slot, body, priority, reminder_since_ms)
                SELECT $next || substr(slot, 11), body, priority, $now FROM entries
                WHERE {filter} AND done = 0 AND carried = 0 ORDER BY id;
            UPDATE entries SET carried = 1 WHERE {filter} AND done = 0 AND carried = 0;
            """;
        command.ExecuteNonQuery();
    }

    private static DateOnly ParseDay(string? value)
    {
        if (!DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out var date) || date < FirstMonday || date > LastMonday.AddDays(6))
            throw new InputError("Choose a date on the 2027 diary pages.");
        return date;
    }

    private static (Slot Kind, DateOnly Date) ParseKey(string key)
    {
        if (key.Length == 13 && key.EndsWith("/month", StringComparison.Ordinal))
        {
            var month = ParseDay(key[..7] + "-01");
            if (month.Year == 2027) return (Slot.Priority, month);
        }
        if (key.Length > 11 && key[10] == '/')
        {
            var day = ParseDay(key[..10]);
            var slot = key[11..];
            if (slot == "priority") return (Slot.Priority, day);
            if (day.DayOfWeek == DayOfWeek.Monday && slot is "note0" or "note1" or "note2" or "note3")
                return (Slot.Note, day);
            bool sunday = day.DayOfWeek == DayOfWeek.Sunday;
            if (TimeOnly.TryParseExact(slot, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var clock)
                && clock >= new TimeOnly(8, 0) && clock <= new TimeOnly(sunday ? 19 : 21, 0)
                && (clock.Minute == 0 || !sunday && clock.Minute == 30))
                return (Slot.Appointment, day);
        }
        throw new InputError("Choose a valid diary entry.");
    }

    private enum Slot { Priority, Appointment, Note }
    private sealed class InputError(string message) : Exception(message);
}

internal sealed record Request(string? Op, string? Key = null, string? Id = null, string? Text = null,
    bool? Priority = null, bool? Done = null, string? Monday = null);
internal sealed record Entry(string Id, string Key, string Text, bool Priority, bool Done, bool Carried);
internal sealed record Response(bool Ok, List<Entry>? Entries = null, string? Error = null);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(Request))]
[JsonSerializable(typeof(Response))]
internal partial class DiaryJson : JsonSerializerContext;
