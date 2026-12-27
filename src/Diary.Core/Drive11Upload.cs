using System.Net.Http.Headers;
using System.Text.Json.Nodes;

namespace Diary.Core;

public sealed partial class Drive11
{
    private const int Chunk=2*1024*1024;
    private const string StartUpload="https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id";

    private static HttpContent Segment(byte[] data,int offset,int count)
    {
        var part=new ByteArrayContent(data,offset,count);
        part.Headers.ContentType=new MediaTypeHeaderValue(Binary);
        part.Headers.ContentLength=count;
        part.Headers.ContentRange=count==0 ? new ContentRangeHeaderValue(data.Length) :
            new ContentRangeHeaderValue(offset,offset+count-1,data.Length);
        return part;
    }

    private async Task Transfer(JsonObject meta,byte[] data,CancellationToken ct)
    {
        for(int start=0;start<2;start++)
        {
            var session=await Send(HttpMethod.Post,StartUpload,ct,()=>Metadata(meta),allowConflict:true,length:data.Length);
            if(session.Status==409) return; // Verify the allocated ID below.
            var address=session.Location;
            if(address==null || !Allowed(address) || address.AbsolutePath!="/upload/drive/v3/files" ||
                string.IsNullOrEmpty(address.Query)) throw new DriveException11("permission");

            bool probe=false;
            int offset=0,failures=0;
            for(int i=0;i<256;i++)
            {
                int count=probe?0:Math.Min(Chunk,data.Length-offset);
                Reply reply;
                try
                {
                    reply=await Send(HttpMethod.Put,address.AbsoluteUri,ct,()=>Segment(data,offset,count),
                        allowConflict:true,session:true,retry:false);
                }
                catch(DriveException11 e) when(e.Code=="missing" && start==0)
                {
                    break; // Session expired. Start again with the same preallocated file ID.
                }
                catch(DriveException11 e) when(e.Retry && failures<3 && e.RetryAfterSeconds<=8)
                {
                    await Delay(failures++,e.RetryAfterSeconds,ct);
                    probe=true;
                    continue;
                }
                if(reply.Status is 200 or 201 or 409) return;
                // Resume from the server's confirmed byte offset, even if it
                // differs from the size we attempted to send.
                int confirmed=0;
                if(reply.Range!=null)
                {
                    if(!reply.Range.StartsWith("bytes=0-",StringComparison.OrdinalIgnoreCase) ||
                        !int.TryParse(reply.Range.AsSpan(8),System.Globalization.NumberStyles.None,
                        System.Globalization.CultureInfo.InvariantCulture,out int last) ||
                        last<0 || last>=data.Length) throw new DriveException11("corrupt");
                    confirmed=last+1;
                }
                if(confirmed<offset || confirmed>offset+(probe?Chunk:count)) throw new DriveException11("corrupt");
                if(confirmed==offset && (!probe || offset==data.Length))
                {
                    if(failures>=3) throw new DriveException11("offline");
                    await Delay(failures++,0,ct);
                }
                if(confirmed>offset) failures=0;
                offset=confirmed;
                probe=offset==data.Length;
            }
        }
        throw new DriveException11("offline");
    }

    public Task WriteAsync(string name,byte[] data,CancellationToken token=default) => Locked(async () =>
    {
        ValidateName(name);
        if(data.Length is 0 or >ProtectedBackup.MaxBytes) throw new DriveException11("limit");
        // Use a fresh listing before publishing. Drive permits duplicate names
        // but app revisions are immutable, with no last-write-wins update.
        var records=await Scan(token,name);
        var digest=Hash(data);
        if(records.TryGetValue(name,out var before))
        {
            if(before.Digest!=digest || before.Size!=data.Length ||
                !(await Read(before,token)).AsSpan().SequenceEqual(data)) throw new DriveException11("conflict");
            if(inventory!=null)inventory[name]=before;
            return true;
        }
        ValidateFolder((await FileInfoAsync(folder,token)).Json(),folder);
        string id=await Allocate(token);
        var metadata=new JsonObject {
            ["id"]=id,["name"]=name,["mimeType"]=Binary,["parents"]=new JsonArray(folder),
            ["appProperties"]=new JsonObject { [Marker]=vault,[Checksum]=digest }
        };
        await Transfer(metadata,data,token);
        var item=ParseItem((await FileInfoAsync(id,token)).Json());
        // CloudSession11 immediately performs a full read-back and compares
        // ciphertext. Here verify the returned ID, size and Drive checksum.
        if(item.Id!=id || item.Name!=name || item.Size!=data.Length || item.Digest!=digest)
            throw new DriveException11("corrupt");
        if(inventory!=null)inventory[name]=item;
        return true;
    },token);

    // Only called for an obsolete artifact authenticated by the diary engine.
    // Never remove a writer's latest revision, never trash a user's unrelated
    // file, and never use permanent deletion or automatic trash emptying.
    public Task<bool> TrashAsync(string name,byte[] expected,CancellationToken token=default) => Locked(async () =>
    {
        ValidateName(name);
        if(!name.StartsWith("PMW11-",StringComparison.Ordinal) || !name.EndsWith(".pmw",StringComparison.Ordinal))
            return false;
        var records=await Scan(token);
        if(!records.TryGetValue(name,out var file))return false;
        if(file.Digest!=Hash(expected) || file.Size!=expected.Length) throw new DriveException11("conflict");
        if(!records.Keys.Any(n=>n.EndsWith(".pmw",StringComparison.Ordinal) && n[..^16]==name[..^16] &&
            string.CompareOrdinal(n[^16..],name[^16..])>0)) return false;
        if(!(await Read(file,token)).AsSpan().SequenceEqual(expected))throw new DriveException11("conflict");
        var meta=await FileInfoAsync(file.Id,token);
        if(ParseItem(meta.Json())!=file || file.Version=="")throw new DriveException11("conflict");
        var result=await Send(HttpMethod.Patch,Api+"files/"+file.Id+"?fields=id,trashed",token,
            ()=>Metadata(new JsonObject {["trashed"]=true}),match:meta.ETag,retry:false);
        var saved=result.Json();
        if(Field(saved,"id")!=file.Id || !True(saved,"trashed"))throw new DriveException11("conflict");
        records.Remove(name);
        return true;
    },token);
}
