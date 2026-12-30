using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Data.Sqlite;

namespace Diary.Core;

public sealed partial class SyncEngine10
{
    // Do not run Sync, publish a file, write a receipt, change the baseline
    // or apply choices here. A comparison can also use the offline baseline.
    private async Task<string> CompareDevice14(JsonElement command, Link10 link, byte[]? baseline,
        byte[] key, CancellationToken ct)
    {
        var peerId = Str(command,"peer");
        if (peerId.Length != 0 && (!Hex(peerId) || peerId == link.Id))
            return Error("Choose a different device.");
        int start = command.TryGetProperty("offset",out var page) && page.TryGetInt32(out var n) ? Math.Max(0,n) : 0;
        string Report(byte[] data, string kind, string name, long when)
        {
            var result=store.Compare14(baseline,data,link.Scope,start);
            result["source"]=kind;
            result["name"]=name;
            result["when"]=when;
            return result.ToJsonString();
        }
        if (Flag(command,"saved"))
        {
            if (baseline==null) return Error("There is no saved comparison yet. Complete the first sync on this device.");
            return Report(baseline,"saved","Last sync",link.Last);
        }
        if (link.Direct) await OpenDrive(link,key,false,false,ct);
        var files=Files(cloud?.Names() ?? await host.ListFilesAsync(link.Folder,ct),key);
        var others=files.Where(f=>!f.StartsWith(Prefix(key)+link.Id,StringComparison.Ordinal)).ToArray();
        if (peerId.Length==0 && others.Length>1) return Error("Choose a device in My Devices, then compare again.");
        var name=others.SingleOrDefault(f=>f.StartsWith(Prefix(key)+peerId,StringComparison.Ordinal));
        if (name==null) return Error("No upload from that device is available yet. Sync it first or compare with the last saved copy.");
        var revision=await Read(link,key,name,ct);
        var writer=revision.Header.Peers.Single(p=>p.Id==revision.Header.Writer);
        var prior=Sequence(link.Peers,writer.Id);
        if (writer.Seq<prior) return Error("This file is older than the last sync. Wait for the newest upload.");
        // With direct sync the other device can receive a more recent shared
        // revision without needing to upload anything. Compare against that
        // exact acknowledged state instead of reporting spurious differences.
        if (link.Direct && baseline!=null && writer.Seq==prior
            && link.Peers.Any(p=>!Includes(revision.Header.Peers,p)))
        {
            // Receipts can arrive after the most recent background check.
            // Verify them against this vector, without writing to either diary.
            if (!link.Seen.Contains(writer.Id))
                await cloud!.Acknowledge(link,ct,readOnly:true);
            if (link.Seen.Contains(writer.Id))
                return Report(baseline,"receipt",writer.Name,link.Receipts.GetValueOrDefault(writer.Id,link.Last));
            return Report(revision.Data,"older",writer.Name,writer.When);
        }
        return Report(revision.Data,"upload",writer.Name,writer.When);
    }
}

public sealed partial class DiaryStore
{
    internal JsonObject Compare14(byte[]? baseline, byte[] revision, SyncScope10 scope, int start)
    {
        // The standard transaction also performs housekeeping. A preview
        // should never expire recovery items or keep a lock while comparing.
        var options=new SqliteConnectionStringBuilder(connectionString) { Mode=SqliteOpenMode.ReadOnly };
        var changed=new Dictionary<string,long>();
        Archive source;
        using (var db=new SqliteConnection(options.ToString()))
        {
            db.Open();
            using var transaction=db.BeginTransaction(deferred:true);
            using var command=db.CreateCommand();
            command.Transaction=transaction;
            source=Capture(command,6);
            // Since tracks reminder eligibility, not modification time.
            // Use only recorded changes. Never create a history table on read.
            command.CommandText="SELECT 1 FROM sqlite_master WHERE type='table' AND name='history12'";
            if (command.ExecuteScalar()!=null)
            {
                command.CommandText="SELECT owner,MAX(changed) FROM history12 GROUP BY owner";
                using var reader=command.ExecuteReader();
                while (reader.Read()) changed[reader.GetString(0)]=reader.GetInt64(1);
            }
            transaction.Commit();
        }
        var old=ReadWire10(baseline,true);
        var other=ReferenceEquals(baseline,revision) ? old with { Ids=null } : ReadWire10(revision,false);
        return new SyncMerge10(source,old,other,scope,null,0,false).Compare14(changed,start);
    }

    private sealed partial class SyncMerge10
    {
        internal JsonObject Compare14(Dictionary<string,long> history, int start)
        {
            // Project with the same portable IDs and first-sync matching rules
            // as MergeSync10. Comparing the two SQLite row numbers is unsafe.
            ProjectEntries();
            ProjectPrefs();
            var here=local.Read(Entries);
            var there=cloud.Read(Entries);
            var prior=before.Read(Entries);
            var diffs=new JsonArray();
            int onlyHere=0, onlyThere=0, different=0, total=0;
            const int perPage=100;
            static string? Label(Entry? row) => row==null ? null :
                row.Text.Length<=140 ? row.Text : row.Text[..140]+"…";
            static bool Same(JsonNode? a,JsonNode? b) => a==null || b==null ? a==b :
                SameEntry(Row(a) with { Since=Row(b).Since },Row(b));
            foreach (var id in here.Keys.Union(there.Keys).OrderBy(id=>(here.GetValueOrDefault(id)??there[id])["key"]?.ToString(),StringComparer.Ordinal))
            {
                var left=here.GetValueOrDefault(id);
                var right=there.GetValueOrDefault(id);
                if (JsonNode.DeepEquals(left,right)) continue;
                if (left==null) onlyThere++;
                else if (right==null) onlyHere++;
                else different++;
                if (++total<=start || diffs.Count>=perPage) continue;
                var last=prior.GetValueOrDefault(id);
                var a=left==null ? null : Row(left);
                var b=right==null ? null : Row(right);
                bool hidden=a?.Detail?.Private==true || b?.Detail?.Private==true;
                var item=new JsonObject { ["kind"]=a==null?"other":b==null?"here":"different", ["hidden"]=hidden };
                if (!hidden)
                {
                    item["here"]=Label(a);
                    item["other"]=Label(b);
                    item["key"]=a?.Key??b?.Key;
                    if (a!=null && b!=null && a.Key!=b.Key) item["otherKey"]=b.Key;
                    if (a!=null && existing.TryGetValue(id,out var current) && history.TryGetValue(current.Id,out var at))
                        item["changed"]=at;
                    if (a!=null && b!=null && a.Done!=b.Done) item["completed"]=a.Done?"here":"other";
                }
                item["localChange"]=!Same(left,last);
                item["otherChange"]=!Same(right,last);
                if (last!=null && left==null) item["removed"]="here";
                if (cloud.Deleted(Entries,id)) item["removed"]="other";
                diffs.Add(item);
            }
            // Count repeated non-private titles in the same slot, retaining
            // distinct contacts. A hint is never an instruction to delete.
            static int Repeated(Dictionary<string,JsonNode> rows) => rows.Values.Select(Row)
                .Where(r=>r.Detail?.Private!=true).GroupBy(Identity).Sum(g=>g.Count()-1);
            var collections=new JsonArray();
            foreach (var group in local.Groups.Keys.Union(cloud.Groups.Keys).Where(g=>g!=Entries && Enabled(g)))
            {
                var mine=local.Read(group);
                var theirs=cloud.Read(group);
                int count=mine.Keys.Union(theirs.Keys).Count(id=>!JsonNode.DeepEquals(
                    mine.GetValueOrDefault(id),theirs.GetValueOrDefault(id)));
                if (count>0) collections.Add(new JsonObject { ["group"]=group, ["differences"]=count });
            }
            return new JsonObject {
                ["ok"]=true,["localCount"]=here.Count,["otherCount"]=there.Count,["onlyHere"]=onlyHere,
                ["onlyOther"]=onlyThere,["different"]=different,["matching"]=here.Count-onlyHere-different,
                ["hereRepeats"]=Repeated(here),["otherRepeats"]=Repeated(there),
                ["offset"]=start,["total"]=total,["items"]=diffs,["collections"]=collections
            };
        }
    }
}
