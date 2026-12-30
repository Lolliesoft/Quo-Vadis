using Microsoft.Data.Sqlite;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    // Local recovery data never goes into settings, sync, exported files or a
    // widget. The activity log records counts only, even for unlocked entries.
    private static void RecoveryTables15(SqliteCommand parent)
    {
        using var cmd=Mutation(parent);
        cmd.CommandText="""
            CREATE TABLE IF NOT EXISTS activity15 (
                seq INTEGER PRIMARY KEY, changed INTEGER NOT NULL, action TEXT NOT NULL, amount INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS list_bin15 (
                token TEXT PRIMARY KEY, removed INTEGER NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL);
            """;
        cmd.ExecuteNonQuery();
    }

    private static void Activity15(SqliteCommand parent, string action, int amount)
    {
        if (amount<1) return;
        RecoveryTables15(parent);
        using var cmd=Mutation(parent);
        cmd.CommandText="""
            INSERT INTO activity15 (changed,action,amount) VALUES ($at,$label,$count);
            DELETE FROM activity15 WHERE seq <= (SELECT MAX(seq)-500 FROM activity15);
            """;
        cmd.Parameters.AddWithValue("$at", Now(parent));
        cmd.Parameters.AddWithValue("$label",action);
        cmd.Parameters.AddWithValue("$count",amount);
        cmd.ExecuteNonQuery();
    }

    private static void EntryActivity15(SqliteCommand c, List<Entry> before, List<Entry> after)
    {
        if (before.Count+after.Count==0) return;
        var old=before.ToDictionary(x=>x.Id);
        int added=0, completed=0, reopened=0, moved=0, edited=0;
        foreach (var row in after)
        {
            if (!old.Remove(row.Id,out var previous)) added++;
            else if (row.Key!=previous.Key) moved++;
            else if (!previous.Done && row.Done) completed++;
            else if (previous.Done && !row.Done) reopened++;
            else edited++;
        }
        Activity15(c,"Added",added);
        Activity15(c,"Edited",edited);
        Activity15(c,"Moved",moved);
        Activity15(c,"Completed",completed);
        Activity15(c,"Reopened",reopened);
        Activity15(c,"Removed",old.Count);
    }

    private static void ExpireLists15(SqliteCommand parent)
    {
        using var c=Mutation(parent);
        c.CommandText="SELECT 1 FROM sqlite_master WHERE type='table' AND name='list_bin15'";
        if (c.ExecuteScalar()==null) return;
        c.CommandText="DELETE FROM list_bin15 WHERE removed <= $cutoff";
        c.Parameters.AddWithValue("$cutoff",Now(parent)-RetentionMs);
        c.ExecuteNonQuery();
    }

    private static JsonArray Items15(JsonObject prefs,string kind)
    {
        var (group,items)=kind switch {
            "inbox"=>("organise9","inbox"),"list"=>("organise14","customItems"),
            _=>throw new InputError("Choose a checklist or Inbox item.")
        };
        prefs[group]??=new JsonObject();
        prefs[group]![items]??=new JsonArray();
        return prefs[group]![items]!.AsArray();
    }

    private static void Keep15(SqliteCommand parent,string kind,JsonObject item)
    {
        RecoveryTables15(parent);
        using var c=Mutation(parent);
        c.CommandText="INSERT INTO list_bin15 VALUES($token,$when,$kind,$data)";
        c.Parameters.AddWithValue("$token",Guid.NewGuid().ToString("N"));
        c.Parameters.AddWithValue("$when",Now(parent));
        c.Parameters.AddWithValue("$kind",kind);
        c.Parameters.AddWithValue("$data",item.ToJsonString());
        c.ExecuteNonQuery();
    }

    private static void RecoverSyncedLists15(SqliteCommand c,string oldPrefs,string newPrefs)
    {
        if (!oldPrefs.Contains("\"customItems\"") && !oldPrefs.Contains("\"inbox\"")) return;
        var old=PreferencesObject(oldPrefs);
        var next=PreferencesObject(newPrefs);
        foreach(var kind in new[]{"list","inbox"})
        {
            var surviving=Items15(next,kind).OfType<JsonObject>().Select(o=>o["id"]?.ToString()).ToHashSet();
            int count=0;
            foreach(var item in Items15(old,kind).OfType<JsonObject>())
            {
                if(item["id"]==null || item["text"]==null || surviving.Contains(item["id"]?.ToString()))continue;
                Keep15(c,kind,item);
                count++;
            }
            Activity15(c,kind=="inbox"?"Inbox items removed during sync":"Checklist items removed during sync",count);
        }
    }

    private static JsonObject Bin15(SqliteCommand c)
    {
        RecoveryTables15(c);
        var items=new JsonArray();
        var prefs=PreferencesObject(CompactSettings(c));
        var names=(prefs["organise14"]?["sections"] as JsonArray)?.OfType<JsonObject>().ToArray()??[];
        using var cmd=Mutation(c);
        cmd.CommandText="SELECT token,removed,kind,payload FROM list_bin15 ORDER BY removed DESC,rowid DESC";
        using var reader=cmd.ExecuteReader();
        while (reader.Read())
        {
            var row=JsonNode.Parse(reader.GetString(3))!.AsObject();
            var section=names.FirstOrDefault(x=>x["id"]?.ToString()==row["section"]?.ToString());
            items.Add(new JsonObject {
                ["token"]=reader.GetString(0),["kind"]=reader.GetString(2),["when"]=reader.GetInt64(1),
                ["days"]=Math.Clamp((reader.GetInt64(1)+RetentionMs-Now(c)+DayMs-1)/DayMs,1,30),
                ["text"]=row["text"]?.ToString(),["week"]=row["week"]?.ToString(),
                ["name"]=section?["name"]?.ToString()
            });
        }
        return new JsonObject {["ok"]=true,["removed"]=items};
    }

    private static string Arg15(JsonElement request,string key)=>
        request.TryGetProperty(key,out var v) && v.ValueKind==JsonValueKind.String?v.GetString()??"":"";

    private static JsonObject EditBin15(SqliteCommand c, JsonElement request,bool restore)
    {
        var prefs=PreferencesObject(ReadPrefs(c));
        string kind;
        if(restore)
        {
            RecoveryTables15(c);
            using var cmd=Mutation(c);
            cmd.CommandText="SELECT kind,payload FROM list_bin15 WHERE token=$token";
            cmd.Parameters.AddWithValue("$token",Arg15(request,"token"));
            JsonObject row;
            using (var reader=cmd.ExecuteReader())
            {
                if(!reader.Read())throw new InputError("This item has already been restored or expired.");
                kind=reader.GetString(0);
                row=JsonNode.Parse(reader.GetString(1))!.AsObject();
            }
            var items=Items15(prefs,kind);
            if (items.OfType<JsonObject>().Any(x=>x["id"]?.ToString()==row["id"]?.ToString()))
                throw new InputError("This item already exists. Your current version was kept.");
            if (kind=="list")
            {
                if(Archived(prefs["archives"] as JsonObject,row["week"]?.ToString()??""))
                    throw new InputError("Reopen the archived year before restoring this item.");
                if (prefs["organise14"]?["sections"] is not JsonArray sections ||
                    !sections.OfType<JsonObject>().Any(s=>s["id"]?.ToString()==row["section"]?.ToString()))
                    throw new InputError("The original checklist is missing. Reopen its section first.");
            }
            if(kind=="inbox")items.Insert(0,row);else items.Add(row);
            cmd.CommandText="DELETE FROM list_bin15 WHERE token=$token";
            if(cmd.ExecuteNonQuery()!=1)throw new InputError("Review the latest items again.");
        }
        else
        {
            kind=Arg15(request,"kind");
            var items=Items15(prefs,kind);
            var id=Arg15(request,"id");
            var found=items.OfType<JsonObject>().Where(i=>i["id"]?.ToString()==id).ToList();
            if(id.Length==0 || found.Count!=1 || found[0]["text"]?.ToString()!=Arg15(request,"text") ||
                (kind=="list" && (found[0]["week"]?.ToString()!=Arg15(request,"week") ||
                    found[0]["section"]?.ToString()!=Arg15(request,"section"))))
                throw new InputError("The item changed. Reopen the current list to review it.");
            if(kind=="list" && Archived(prefs["archives"] as JsonObject,Arg15(request,"week")))
                throw new InputError("Reopen the archived year before deleting this item.");
            Keep15(c,kind,found[0]);
            items.Remove(found[0]);
        }
        WritePrefs(c,prefs.ToJsonString());
        Activity15(c,(kind=="inbox"?"Inbox item ":"Checklist item ")+(restore?"restored":"removed"),1);
        return new JsonObject { ["ok"]=true,["changed"]=true };
    }
}
