using Microsoft.Data.Sqlite;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    // Only the explicit entry Delete command produces one of these markers.
    // Restores, imported calendar removals, and deletes received from another
    // device can all leave a gap or a bin record, neither of which is proof.
    private static void RecordDelete15(SqliteCommand parent, DeletedItem item)
    {
        using var command = Mutation(parent);
        command.CommandText = """
            CREATE TABLE IF NOT EXISTS sync_delete15(id TEXT PRIMARY KEY NOT NULL);
            DELETE FROM sync_delete15 WHERE id NOT IN (SELECT id FROM recently_deleted);
            INSERT INTO sync_delete15(id) VALUES ($bin);
            """;
        command.Parameters.AddWithValue("$bin", item.Id);
        command.ExecuteNonQuery();
    }

    internal Dictionary<string,Entry> DeletedHere15(long since) => Transact(c =>
    {
        c.CommandText = "SELECT 1 FROM sqlite_master WHERE type='table' AND name='sync_delete15'";
        if (c.ExecuteScalar() == null) return new Dictionary<string,Entry>();
        c.CommandText = """
            SELECT entry_json FROM recently_deleted INNER JOIN sync_delete15 USING(id)
            WHERE occurrence=0 AND deleted_ms >= $since ORDER BY deleted_ms
            """;
        c.Parameters.AddWithValue("$since", since);
        using var reader=c.ExecuteReader();
        var items=new Dictionary<string,Entry>();
        while(reader.Read())
        {
            var row=JsonSerializer.Deserialize(reader.GetString(0),DiaryJson.Default.Entry)
                ?? throw new InvalidDataException();
            items[row.Id]=row;
        }
        return items;
    });

    internal static SyncResult10 MergeVerified15(byte[] current, byte[]? baseline, byte[]? remote,
        SyncScope10 scope, IReadOnlyDictionary<string,string> choices, long highWater, bool fork,
        Dictionary<string,Entry>? explicitDeletes, int threshold)
    {
        var engine=new SyncMerge10(Decode(current),ReadWire10(baseline,true),ReadWire10(remote,false),
            scope,choices,highWater,fork) { ExplicitDeletes15=explicitDeletes, ReviewAt15=threshold };
        return engine.Run(current,baseline,remote);
    }

    private sealed partial class SyncMerge10
    {
        // Unknown groups in Removed travel through older clients unchanged.
        // A marker is tied to the portable ID and the *exact* prior content.
        // It is valid only alongside a real tombstone for that same entry.
        const string IntentGroup = "entries.explicit15";
        internal Dictionary<string,Entry>? ExplicitDeletes15 { get; init; }
        internal int ReviewAt15 { get; init; }
        private readonly HashSet<string> agreedDeletes15 = [];
        private readonly HashSet<string> proven15 = [];

        private void InspectDeletions15()
        {
            if (ExplicitDeletes15 == null || concurrent) return;
            var here=local.Read(Entries);
            var peer=cloud.Read(Entries);
            int count=0;
            foreach(var (id,prior) in before.Read(Entries))
            {
                var a=here.GetValueOrDefault(id);
                var b=peer.GetValueOrDefault(id);
                if ((a==null)==(b==null)) continue;
                count++;
                if (!JsonNode.DeepEquals(a??b,prior) ||
                    before.Read(ClipLinks).ContainsKey(id) || local.Read(ClipLinks).ContainsKey(id) ||
                    cloud.Read(ClipLinks).ContainsKey(id)) continue;
                var old=Row(prior);
                // A single recurring template can represent many appointments.
                // Keep those, imported events and linked items under review.
                if (old.Repeat!=null || old.CalendarUid!=null || old.CarriedTo!=null) continue;
                var proof=id+"."+Token(prior.ToJsonString());
                if (a==null)
                {
                    if (!localIds.TryGetValue(id,out var rowId) ||
                        !ExplicitDeletes15.TryGetValue(rowId,out var deleted) ||
                        deleted.CalendarUid!=null || deleted.Detail?.Clip!=null ||
                        !SameEntry(Portable(deleted) with { Id=id, Since=old.Since },old)) continue;
                    proven15.Add(proof);
                }
                else if (!cloud.Deleted(Entries,id) || !cloud.Deleted(IntentGroup,proof) ||
                    !existing.TryGetValue(id,out var sourceRow) || sourceRow.CalendarUid!=null ||
                    sourceRow.Detail?.Clip!=null) continue;
                agreedDeletes15.Add(id);
            }
            // Count the whole batch before applying any automatic removals.
            if (count>=ReviewAt15) agreedDeletes15.Clear();
        }

        private void CarryDeletions15()
        {
            if (proven15.Count==0 && !cloud.Removed.ContainsKey(IntentGroup)) return;
            var intents=new HashSet<string>(cloud.Removed.GetValueOrDefault(IntentGroup) ?? []);
            intents.UnionWith(proven15);
            intents.RemoveWhere(p=>p.Length!=65 || p[32]!='.' || !result.Deleted(Entries,p[..32]));
            if (intents.Count==0) { result.Removed.Remove(IntentGroup);baseline.Removed.Remove(IntentGroup); }
            else result.Removed[IntentGroup]=baseline.Removed[IntentGroup]=intents;
        }
    }

    // The full archive on disk is the private, verified before-sync snapshot.
    // Reject missing, superseded or stale snapshots. Reminder deliveries and
    // device-specific alarms must survive even when the diary is rolled back.
    internal static string Stamp15(byte[] data)
    {
        var archive=Decode(data);
        return Checksum(archive with { Delivered=[], Reminders=new() });
    }

    internal (byte[] prior, int add, int remove, int edit, bool prefs) UndoPlan15(byte[] current, string stamp)
    {
        string file=databasePath+".before-sync.json";
        if (!File.Exists(file) || new FileInfo(file).Length > MaxBackupBytes)
            throw new InvalidDataException("The recovery copy is unavailable.");
        var bytes=File.ReadAllBytes(file);
        if (Stamp15(bytes)!=stamp) throw new InvalidDataException("The recovery copy has changed.");
        var before=Decode(bytes);
        var after=Decode(current);
        var target=before with { Delivered=after.Delivered, Reminders=after.Reminders };
        int added=before.Entries.Select(e=>e.Id).Except(after.Entries.Select(e=>e.Id)).Count();
        return (Encode(target),added,after.Entries.Count+added-before.Entries.Count,
            Differences(before.Entries,after.Entries).Count-added, before.Prefs!=after.Prefs);
    }

    internal void UndoApplied15(byte[] current, byte[] prior) => ApplySyncRows(current, prior, true);
}

public sealed partial class SyncEngine10
{
    private string Undo15(JsonElement command, Link10 link, byte[]? baseline, byte[] key, bool commit)
    {
        if(link.Review || link.UndoWhen15==0) return Error("There is no incoming sync available to undo. Check Sync history.");
        var current=store.ExportBackup();
        if(DiaryStore.Stamp15(current)!=link.UndoAfter15)
            return Error("This diary has changed since that sync. Use backup comparison to protect your newer work.");
        var plan=store.UndoPlan15(current,link.UndoBefore15);
        var proof=Hash(current)+Hash(plan.prior)+link.UndoWhen15;
        if(!commit)
            return new JsonObject {["ok"]=true,["proof"]=proof,["when"]=link.UndoWhen15,["added"]=plan.add,
                ["edited"]=plan.edit,["removed"]=plan.remove,["prefs"]=plan.prefs}.ToJsonString();
        if (!Flag(command,"confirm") || Str(command,"proof")!=proof)
            return Error("Review the most recent changes before you undo.");
        // Keep the device paused across a possible interruption. A local undo
        // is never a request to immediately overwrite the other device.
        link.Until=-1;
        Save(link,baseline,key);
        store.UndoApplied15(current,plan.prior);
        link.UndoBefore15=link.UndoAfter15="";
        link.UndoWhen15=0;
        link.Check="";
        Record(link,"Undid the last incoming sync here. Sync paused.");
        Save(link,baseline,key);
        var result=JsonNode.Parse(Status(link,"Changes undone on this device. Review your diary before resuming sync.",true))!;
        result["reload"]=true;
        return result.ToJsonString();
    }
}
