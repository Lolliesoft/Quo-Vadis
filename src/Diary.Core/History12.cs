using Microsoft.Data.Sqlite;
using System.Text.Json;

namespace Diary.Core;

internal sealed record Version12(long When, string Key, string Text, int? Duration, string? Notes, string? Location);

public sealed partial class DiaryStore
{
    // Local only. New edits from either the editor or a received revision
    // keep a short text history. Never copy photos or private data here.
    private static void HistoryTable(SqliteCommand c)
    {
        c.CommandText = """
            CREATE TABLE IF NOT EXISTS history12 (
                seq INTEGER PRIMARY KEY, owner TEXT NOT NULL, changed INTEGER NOT NULL, snapshot TEXT NOT NULL);
            CREATE INDEX IF NOT EXISTS history_owner ON history12(owner,seq);
            """;
        c.ExecuteNonQuery();
    }

    private static void Remember12(SqliteCommand c, List<Entry> before, List<Entry> after)
    {
        EntryActivity15(c,before,after);
        if (before.Count==0) return;
        HistoryTable(c);
        var next=after.ToDictionary(e=>e.Id);
        using var write=c.Connection!.CreateCommand();
        write.Transaction=c.Transaction;
        var id=write.Parameters.Add("$owner",SqliteType.Text);
        write.Parameters.AddWithValue("$time",Now(c));
        var data=write.Parameters.Add("$data",SqliteType.Text);
        data.Value="";
        foreach(var row in before)
        {
            id.Value=row.Id;
            if(!next.TryGetValue(row.Id,out var changed) || changed.Detail?.Private==true || row.Detail?.Private==true)
            {
                write.CommandText="DELETE FROM history12 WHERE owner=$owner";
                write.ExecuteNonQuery();
                continue;
            }
            if (row.Text==changed.Text && row.Key==changed.Key && row.Duration==changed.Duration &&
                row.Detail?.Notes==changed.Detail?.Notes && row.Detail?.Location==changed.Detail?.Location) continue;
            var snapshot=new Version12(Now(c),row.Key,row.Text,row.Duration,row.Detail?.Notes,row.Detail?.Location);
            data.Value=JsonSerializer.Serialize(snapshot,DiaryJson.Default.Version12);
            write.CommandText="""
                INSERT INTO history12(owner,changed,snapshot) VALUES($owner,$time,$data);
                DELETE FROM history12 WHERE owner=$owner AND seq NOT IN
                    (SELECT seq FROM history12 WHERE owner=$owner ORDER BY seq DESC LIMIT 10);
                """;
            write.ExecuteNonQuery();
        }
    }

    private static Response Versions12(SqliteCommand c, Request request)
    {
        var entries=ReadEntries(c);
        var row=entries.SingleOrDefault(e=>e.Id==request.Id && e.Key==request.Key);
        if(row==null || row.Detail?.Private==true)throw new InputError("Select an available non-private entry.");
        HistoryTable(c);
        c.CommandText="SELECT snapshot FROM history12 WHERE owner=$owner ORDER BY seq DESC LIMIT 10";
        c.Parameters.AddWithValue("$owner",row.Id);
        using var reader=c.ExecuteReader();
        List<Version12> versions=[];
        while(reader.Read())versions.Add(JsonSerializer.Deserialize(reader.GetString(0),DiaryJson.Default.Version12)!);
        return new Response(true,entries,Versions:versions);
    }
}
