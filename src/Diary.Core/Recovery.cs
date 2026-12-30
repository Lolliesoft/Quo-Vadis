using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

internal sealed record DeletedItem(string Id, Entry Entry, long DeletedAt, bool Occurrence,
    int DaysLeft = 0, string? Conflict = null);

// A change contains only affected rows. Reminder deliveries, preferences and
// unrelated entries are never restored from a stale whole-diary snapshot.
internal sealed record EntryChange(List<Entry> Before, List<Entry> After,
    List<DeletedItem> Added, List<DeletedItem> Removed);

public sealed partial class DiaryStore
{
    private const long DayMs = 86_400_000;
    private const long RetentionMs = 30 * DayMs;
    private const long UndoMs = 10 * 60_000;

    private static void CreateRecoveryTables(SqliteCommand command)
    {
        command.CommandText = """
            CREATE TABLE recently_deleted (
                id TEXT PRIMARY KEY NOT NULL,
                deleted_ms INTEGER NOT NULL,
                occurrence INTEGER NOT NULL,
                entry_json TEXT NOT NULL
            );
            CREATE INDEX deletion_time ON recently_deleted(deleted_ms);
            CREATE TABLE entry_change (
                id INTEGER PRIMARY KEY CHECK(id=1),
                token TEXT NOT NULL,
                redo INTEGER NOT NULL,
                expires_ms INTEGER NOT NULL,
                change_json TEXT NOT NULL
            );
            PRAGMA user_version = 4;
            """;
        command.ExecuteNonQuery();
    }

    private static void ExpireRecovery(SqliteCommand command)
    {
        command.CommandText = """
            DELETE FROM recently_deleted WHERE deleted_ms <= $now - $retention;
            DELETE FROM entry_change WHERE expires_ms <= $now;
            """;
        command.Parameters.AddWithValue("$retention", RetentionMs);
        command.ExecuteNonQuery();
        ExpireLists15(command);
    }

    private static Response ApplyWithRecovery(SqliteCommand command, Request request)
    {
        long now = (long)command.Parameters["$now"].Value!;
        if (request.Op == "history12") return Versions12(command,request);
        if (request.Op == "refill") return Refill(command, request);
        if (request.Op is "undo" or "redo") return Replay(command, request, now);
        if (request.Op is "load" or "prefs" or "recentlyDeleted")
        {
            if (request.Op == "prefs") Apply(command, request);
            var entries = ReadEntries(command);
            return new Response(true, entries, Deleted: request.Op == "recentlyDeleted"
                ? DeletedList(command, entries, now) : null);
        }

        var before = ReadEntries(command);
        if (request.Op == "previewTasks")
            return new Response(true, before, TaskPreview: PlanTasks(command, request, before));
        var added = new List<DeletedItem>();
        var removed = new List<DeletedItem>();
        int? changed;
        if (request.Op == "restoreDeleted")
        {
            removed = RestoreDeleted(command, request.Ids, before);
            changed = removed.Count;
        }
        else
        {
            changed = Apply(command, request);
            if (request.Op == "delete")
            {
                bool occurrence = request.SeriesId != null;
                var original = before.Single(e => e.Id == (request.SeriesId ?? request.Id));
                // A cancelled date is a single appointment, never a second template.
                if (occurrence)
                    original = Detached(original, request.Key!, original.Since) with { Id = original.Id };
                added.Add(new DeletedItem(Guid.NewGuid().ToString("N"), original, now, occurrence));
            }
        }

        var after = ReadEntries(command);
        if (request.Op == "calendarChanges")
        {
            var remaining = after.Select(e => e.Id).ToHashSet();
            foreach (var deleted in before.Where(e => !remaining.Contains(e.Id)))
                added.Add(new DeletedItem(Guid.NewGuid().ToString("N"), deleted, now, false));
        }
        var change = new EntryChange(Differences(before, after), Differences(after, before), added, removed);
        CheckArchive(command, change.Before, change.After);
        Remember12(command,change.Before,change.After);
        string? token = null;
        long? expires = null;
        if (change.Before.Count != 0 || change.After.Count != 0)
        {
            UpdateBin(command, added, removed);
            if (request.Op == "delete" && request.SeriesId == null)
                RecordDelete15(command, added.Single());
            (token, expires) = Remember(command, change, now);
        }
        return new Response(true, after, Changed: changed, UndoToken: token, UndoExpiresAt: expires,
            Deleted: request.Op == "restoreDeleted" ? DeletedList(command, after, now) : null);
    }

    private static bool SameEntry(Entry a, Entry b) =>
        a with { Skip = b.Skip, Detail = b.Detail } == b && (a.Skip ?? []).SequenceEqual(b.Skip ?? []) &&
        (a.Detail == b.Detail || JsonSerializer.Serialize(a.Detail, DiaryJson.Default.EntryDetail!) ==
            JsonSerializer.Serialize(b.Detail, DiaryJson.Default.EntryDetail!));

    private static List<Entry> Differences(List<Entry> source, List<Entry> other)
    {
        var rows = other.ToDictionary(e => e.Id);
        return source.Where(e => !rows.TryGetValue(e.Id, out var row) || !SameEntry(e, row)).ToList();
    }

    private static (string Token, long Expires) Remember(SqliteCommand parent, EntryChange change, long now)
    {
        string token = Guid.NewGuid().ToString("N");
        long expires = now + UndoMs;
        foreach (var restored in change.Removed)
            expires = Math.Min(expires, restored.DeletedAt + RetentionMs);
        using var command = Mutation(parent);
        command.CommandText = """
            INSERT OR REPLACE INTO entry_change(id,token,redo,expires_ms,change_json)
            VALUES(1,$token,0,$expires,$change)
            """;
        command.Parameters.AddWithValue("$token", token);
        command.Parameters.AddWithValue("$expires", expires);
        command.Parameters.AddWithValue("$change", JsonSerializer.Serialize(change, DiaryJson.Default.EntryChange));
        command.ExecuteNonQuery();
        return (token, expires);
    }

    private static Response Replay(SqliteCommand command, Request request, long now)
    {
        bool redo = request.Op == "redo";
        command.CommandText = "SELECT change_json, expires_ms FROM entry_change WHERE token=$token AND redo=$redo";
        command.Parameters.AddWithValue("$token", request.Token ?? "");
        command.Parameters.AddWithValue("$redo", redo);
        EntryChange change;
        long expires;
        using (var reader = command.ExecuteReader())
        {
            if (!reader.Read()) throw new InputError("This change can no longer be undone or redone.");
            change = JsonSerializer.Deserialize(reader.GetString(0), DiaryJson.Default.EntryChange)
                ?? throw new InvalidDataException("Invalid undo record.");
            expires = reader.GetInt64(1);
        }
        var current = redo ? change.Before : change.After;
        var replacement = redo ? change.After : change.Before;
        CheckArchive(command, current, replacement);
        var rows = ReadEntries(command);
        if (Differences(current, rows).Count > 0)
            throw new InputError("The entry has changed. Reopen the diary.");

        // Remove all affected rows before reinserting so moves and multi-row
        // changes never transiently violate the appointment or import indexes.
        command.CommandText = "DELETE FROM entries WHERE id=$id";
        var id = command.Parameters.Add("$id", SqliteType.Text);
        foreach (var row in current)
        {
            id.Value = row.Id;
            command.ExecuteNonQuery();
        }
        InsertEntries(command, replacement);
        UpdateBin(command, redo ? change.Added : change.Removed, redo ? change.Removed : change.Added);
        string next = Guid.NewGuid().ToString("N");
        command.CommandText = "UPDATE entry_change SET token=$next,redo=1-redo WHERE id=1";
        command.Parameters.AddWithValue("$next", next);
        command.ExecuteNonQuery();
        var after = ReadEntries(command);
        Activity15(command,redo ? "Redid change" : "Undid change",1);
        return new Response(true, after, Deleted: DeletedList(command, after, now),
            UndoToken: redo ? next : null, RedoToken: redo ? null : next, UndoExpiresAt: expires);
    }

    private static void UpdateBin(SqliteCommand parent, List<DeletedItem> added, List<DeletedItem> removed)
    {
        using var command = Mutation(parent);
        command.CommandText = "DELETE FROM recently_deleted WHERE id=$id";
        var id = command.Parameters.Add("$id", SqliteType.Text);
        foreach (var item in removed)
        {
            id.Value = item.Id;
            if (command.ExecuteNonQuery() != 1)
                throw new InputError("This item has already been restored or expired.");
        }
        command.CommandText = """
            INSERT INTO recently_deleted(id,deleted_ms,occurrence,entry_json)
            VALUES($id,$time,$occurrence,$entry)
            """;
        var time = command.Parameters.Add("$time", SqliteType.Integer);
        var occurrence = command.Parameters.Add("$occurrence", SqliteType.Integer);
        var entry = command.Parameters.Add("$entry", SqliteType.Text);
        foreach (var item in added)
        {
            id.Value = item.Id;
            time.Value = item.DeletedAt;
            occurrence.Value = item.Occurrence;
            entry.Value = JsonSerializer.Serialize(item.Entry, DiaryJson.Default.Entry);
            command.ExecuteNonQuery();
        }
    }

    private static List<DeletedItem> ReadBin(SqliteCommand command)
    {
        command.CommandText = """
            SELECT id, deleted_ms, occurrence, entry_json FROM recently_deleted
            ORDER BY deleted_ms DESC, rowid DESC
            """;
        using var reader = command.ExecuteReader();
        var result = new List<DeletedItem>();
        while (reader.Read())
        {
            var entry = JsonSerializer.Deserialize(reader.GetString(3), DiaryJson.Default.Entry)
                ?? throw new InvalidDataException("Invalid deleted entry.");
            result.Add(new DeletedItem(reader.GetString(0), entry, reader.GetInt64(1), reader.GetBoolean(2)));
        }
        return result;
    }

    private static List<DeletedItem> DeletedList(SqliteCommand command, List<Entry> rows, long now) =>
        ReadBin(command).Select(item => item with
        {
            DaysLeft = (int)Math.Clamp((item.DeletedAt + RetentionMs - now + DayMs - 1) / DayMs, 1, 30),
            Conflict = Conflict(item, rows)
        }).ToList();

    private static string? Conflict(DeletedItem item, List<Entry> rows)
    {
        var row = item.Entry;
        if (!item.Occurrence && rows.Any(e => e.Id == row.Id))
            return "This entry is already in the diary or was replaced by a backup.";
        if (row.CalendarUid != null && rows.Any(e => e.CalendarUid == row.CalendarUid))
            return "This calendar event has already been imported.";
        var (kind, day) = ParseKey(row.Key);
        if (kind != Slot.Appointment) return null;
        var suffix = row.Key[10..];
        if (Booked(rows, row, day))
            return "This time is already booked. Move the other appointment first.";
        if (row.Repeat != null && rows.Any(e => e.Repeat != null &&
            e.Key.EndsWith(suffix, StringComparison.Ordinal) && SeriesOverlap(row, e, suffix)))
            return "This series overlaps another repeating appointment. Move the other series first.";
        return null;
    }

    // Restoring an older template at the same time could silently hide a newer
    // series on later dates. Check the less frequent rule up to the final page.
    private static bool SeriesOverlap(Entry a, Entry b, string suffix)
    {
        static int Interval(string? rule) => rule switch
        {
            "Yearly" => 365, "Monthly" => 28, "Weekly" => 7, _ => 1
        };
        if (Interval(a.Repeat) < Interval(b.Repeat)) (a, b) = (b, a);
        var first = ParseDay(a.Key[..10]);
        var other = ParseDay(b.Key[..10]);
        for (int i = 1; ; i++)
        {
            var date = a.Repeat switch
            {
                "Yearly" => first.AddYears(i),
                "Monthly" => first.AddMonths(i),
                "Weekly" => first.AddDays(i * 7),
                _ => first.AddDays(i)
            };
            if (date > LastMonday.AddDays(6)) return false;
            // Occurs also rejects clipped dates such as February 28 for a leap-day event.
            if (date > other && Occurs(a, date, suffix) && Occurs(b, date, suffix)) return true;
        }
    }

    private static List<DeletedItem> RestoreDeleted(SqliteCommand command, string[]? ids, List<Entry> original)
    {
        if (ids is not { Length: > 0 }) throw new InputError("Select an entry to restore.");
        var selected = ids.ToHashSet();
        // Put templates back first so a selected exception can rejoin its series.
        var items = ReadBin(command).Where(e => selected.Contains(e.Id)).OrderBy(e => e.Occurrence).ToList();
        if (items.Count != selected.Count) throw new InputError("An entry has already been restored or expired.");
        var rows = new List<Entry>(original);
        foreach (var item in items)
        {
            // Recheck here under the same write lock, including earlier selections.
            if (Conflict(item, rows) is string conflict) throw new InputError(conflict);
            var row = item.Entry;
            if (!item.Occurrence)
            {
                InsertEntries(command, [row]);
                rows.Add(row);
                continue;
            }
            string date = row.Key[..10];
            int index = rows.FindIndex(e => e.Id == row.Id && e.Text == row.Text && e.Priority == row.Priority &&
                e.Skip?.Contains(date) == true && Occurs(e with { Skip = null }, ParseDay(date), row.Key[10..]));
            if (index >= 0)
            {
                var series = rows[index];
                var skip = series.Skip!.Where(d => d != date).ToArray();
                rows[index] = series with { Skip = skip.Length == 0 ? null : skip };
                using var update = Mutation(command);
                update.CommandText = "UPDATE entries SET skip_json=$skip WHERE id=$id";
                update.Parameters.AddWithValue("$id", series.Id);
                update.Parameters.AddWithValue("$skip", skip.Length == 0 ? DBNull.Value :
                    JsonSerializer.Serialize(skip, DiaryJson.Default.StringArray));
                update.ExecuteNonQuery();
            }
            else
            {
                // Its parent was removed or edited. Recreate just this date.
                WriteEntry(command, row with { Id = "", Since = Now(command) });
                rows.Add(row with { Id = "" });
            }
        }
        return items;
    }
}
