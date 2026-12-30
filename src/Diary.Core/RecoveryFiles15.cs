using Microsoft.Data.Sqlite;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

public sealed partial class DiaryStore
{
    // Only app-created filenames are selectable. The host obtains any external
    // archive from its own picker. No path or backup bytes enter the WebView.
    private static FileInfo[] Files15(SqliteCommand c)
    {
        var db=new FileInfo(c.Connection!.DataSource);
        return db.Directory!.EnumerateFiles(db.Name+".*.json",SearchOption.TopDirectoryOnly)
            .Where(f=>f.LinkTarget==null && (f.Name.StartsWith(db.Name+".before-",StringComparison.Ordinal) ||
                f.Name.StartsWith(db.Name+".point15-",StringComparison.Ordinal)))
            .OrderByDescending(f=>f.LastWriteTimeUtc).Take(40).ToArray();
    }

    private static byte[] ReadFile15(FileInfo file)
    {
        using var input=file.OpenRead();
        if(input.Length is < 1 or > MaxBackupBytes)throw new InvalidDataException();
        var bytes=new byte[input.Length];
        input.ReadExactly(bytes);
        return bytes;
    }

    private static JsonObject Overview15(SqliteCommand c,bool create)
    {
        RecoveryTables15(c);
        if(create)
        {
            // A separate seven-slot rotation never replaces the upgrade,
            // before-sync or before-restore safety copies.
            var known=Files15(c);
            var pick=Enumerable.Range(1,7).Select(i=>"point15-"+i)
                .OrderBy(label=>known.FirstOrDefault(f=>f.FullName==SnapshotPath(c,label))?.LastWriteTimeUtc??DateTime.MinValue)
                .First();
            var data=Capture(c,6);
            Decode(Encode(data));
            Snapshot(c,data,pick);
            Activity15(c,"Saved recovery point",1);
        }
        var copies=new JsonArray();
        bool? verified=null;
        foreach(var file in Files15(c))
        {
            var tag=file.Name[(Path.GetFileName(c.Connection!.DataSource).Length+1)..^5];
            if(verified==null)
            {
                try { Decode(ReadFile15(file)); verified=true; }
                catch(Exception ex) when(ex is IOException or InvalidDataException or UnauthorizedAccessException
                    or JsonException or InputError or ArgumentException or InvalidOperationException){verified=false;}
            }
            copies.Add(new JsonObject {["id"]=tag,["when"]=new DateTimeOffset(file.LastWriteTimeUtc).ToUnixTimeMilliseconds()});
        }
        var events=new JsonArray();
        using var cmd=Mutation(c);
        cmd.CommandText="SELECT changed,action,amount FROM activity15 ORDER BY seq DESC LIMIT 500";
        using var reader=cmd.ExecuteReader();
        while(reader.Read())events.Add(new JsonObject {
            ["when"]=reader.GetInt64(0),["action"]=reader.GetString(1),["amount"]=reader.GetInt32(2)
        });
        return new JsonObject {["ok"]=true,["copies"]=copies,["verified"]=verified,["events"]=events};
    }

    // Compare without treating identical titles in different slots as duplicates.
    // The old and current notes of private entries never cross this boundary.
    private static JsonObject Review15(Archive local,Archive source)
    {
        var here=local.Entries.ToDictionary(e=>e.Id);
        var linked=local.Entries.Where(e=>e.CalendarUid!=null).ToDictionary(e=>e.CalendarUid!);
        var same=local.Entries.ToLookup(e=>(e.Key,e.Text,ContactKey(e.Detail)));
        var found=new HashSet<string>();
        var rows=new JsonArray();
        var archived=PreferencesObject(local.Prefs)["archives"] as JsonObject;
        var count=0;
        foreach (var row in source.Entries)
        {
            here.TryGetValue(row.Id,out var current);
            if(current==null && row.CalendarUid!=null)linked.TryGetValue(row.CalendarUid,out current);
            current??=same[(row.Key,row.Text,ContactKey(row.Detail))].FirstOrDefault();
            var paired=current!=null && found.Add(current.Id);
            bool visible=row.Detail?.Private!=true && current?.Detail?.Private!=true;
            if(!visible){count++;continue;}
            bool equal=paired && SameEntry(row with {Id=current!.Id,Since=current.Since},current);
            bool differentText=paired && row.Text!=current!.Text;
            bool copy=differentText && row.Key==current!.Key && !row.Key.Contains(':') && row.CalendarUid==null &&
                row.Repeat==null && !row.Carried && row.CarriedTo==null && row.Detail?.Clip==null &&
                !same[(row.Key,row.Text,ContactKey(row.Detail))].Any();
            rows.Add(new JsonObject {
                ["id"]=row.Id,["key"]=row.Key,["text"]=row.Text,["done"]=row.Done,["repeat"]=row.Repeat,
                ["status"]=equal?"same":paired?"changed":"missing",
                ["current"]=differentText?current!.Text:null,["currentDay"]=paired && current!.Key!=row.Key?current.Key:null,
                ["completed"]=paired && current!.Done!=row.Done?current.Done:null,
                ["copy"]=copy,["canAdd"]=(!paired||copy)&&!Archived(archived,row.Key),
                ["archived"]=Archived(archived,row.Key)
            });
        }
        foreach(var row in local.Entries.Where(e=>!found.Contains(e.Id)))
        {
            if(row.Detail?.Private==true){count++;continue;}
            rows.Add(new JsonObject {["key"]=row.Key,["text"]=row.Text,["done"]=row.Done,
                ["repeat"]=row.Repeat,["status"]="current"});
        }
        return new JsonObject {["ok"]=true,["rows"]=rows,["hidden"]=count,
            ["sourceRevision"]=Checksum(source),["currentRevision"]=Checksum(local)};
    }

    private static JsonObject RestoreOne15(SqliteCommand c,JsonElement request,Archive local,Archive source)
    {
        if(Arg15(request,"sourceRevision")!=Checksum(source) || Arg15(request,"currentRevision")!=Checksum(local))
            throw new InputError("The file or diary changed. Compare the backup again.");
        var id=Arg15(request,"id");
        var offer=Review15(local,source)["rows"]!.AsArray().OfType<JsonObject>()
            .FirstOrDefault(r=>r["id"]?.ToString()==id);
        if(offer?["canAdd"]?.GetValue<bool>()!=true)
            throw new InputError("This entry cannot be added without replacing existing information.");
        var row=source.Entries.Single(e=>e.Id==id);
        bool copy=offer["copy"]!.GetValue<bool>();
        if (copy)
        {
            c.CommandText="SELECT seq FROM sqlite_sequence WHERE name='entries'";
            long next=checked(((long?)c.ExecuteScalar()??0)+1);
            row=row with {Id=next.ToString(CultureInfo.InvariantCulture),Since=Now(c)};
        }
        var previous=PreferencesObject(source.Prefs);
        if(row.Detail?.Clip is string clip && previous["paper8"]?["clips"]?[clip] is not JsonObject)
            throw new InputError("This backup does not include the linked file. No change was made.");
        // Reuse the proven selective-merge checks for repeats, overlaps, imports
        // and attachments. Exclude all notebook pages and unrelated settings.
        previous.Remove("pages");
        var one=source with {Entries=[row],Prefs=previous.ToJsonString()};
        var plan=Compare(local,one);
        if(plan.Entries.Count!=1)
            throw new InputError("A booking, duplicate or archive prevents this restore. Your diary is unchanged.");
        var combined=local with {Entries=local.Entries.Append(row)
            .OrderBy(r=>long.Parse(r.Id,CultureInfo.InvariantCulture)).ToList(),Prefs=plan.Preferences};
        Decode(Encode(combined));
        Snapshot(c,local,"before-entry15");
        InsertEntries(c,[row]);
        if(local.Prefs!=combined.Prefs)WritePrefs(c,combined.Prefs);
        // Keep unrelated deleted items. Remove only an exact match just restored.
        var recovered=ReadBin(c).Where(d=>!d.Occurrence && SameEntry(d.Entry,row)).ToList();
        if(recovered.Count>0)UpdateBin(c,[],recovered);
        c.CommandText="DELETE FROM entry_change";
        c.ExecuteNonQuery();
        VerifyUpgrade(combined,Capture(c,6));
        Activity15(c,copy?"Restored as a copy":"Restored from backup",1);
        return new JsonObject {["ok"]=true,["changed"]=true};
    }

    public string Recovery15(JsonElement command,byte[]? selectedFile=null)
    {
        try
        {
            var action=Arg15(command,"action");
            var result=Transact(c=>
            {
                if(action is "overview" or "point")return Overview15(c,action=="point");
                if(action=="bin")return Bin15(c);
                if(action is "discard" or "recover")return EditBin15(c,command,action=="recover");
                if(action is not ("compare" or "restore"))throw new InputError("Choose a recovery action.");
                var id=Arg15(command,"source");
                var data=selectedFile??ReadFile15(Files15(c).FirstOrDefault(f=>f.FullName==SnapshotPath(c,id))
                    ??throw new InputError("Select an available recovery point."));
                var source=Decode(data);
                var local=Capture(c,6);
                return action=="compare"?Review15(local,source):RestoreOne15(c,command,local,source);
            });
            return result.ToJsonString();
        }
        catch(InputError e){return Error(e.Message);}
        catch(Exception e) when (e is InvalidDataException or IOException or UnauthorizedAccessException or
            SqliteException or JsonException or ArgumentException or InvalidOperationException or OverflowException or FormatException)
        {
            return Error("Unable to verify this recovery request. Check the file and available storage.");
        }
    }
}
