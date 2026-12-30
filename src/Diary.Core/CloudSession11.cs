using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Diary.Core;

// Narrow transport boundary for running the actual migration/merge against an
// isolated provider in regression tests. No UI or database access in this layer.
public interface ICloudDrive11
{
    DriveAccount11? Account {get;}
    Task<string> OpenAsync(string vault,string? accountId,bool create,CancellationToken token=default,string? expectedFolderId=null);
    Task<DriveItem11[]> InventoryAsync(CancellationToken token=default);
    Task<byte[]?> ReadAsync(string name,CancellationToken token=default);
    Task WriteAsync(string name,byte[] data,CancellationToken token=default);
    Task<bool> TrashAsync(string name,byte[] expected,CancellationToken token=default);
}

public sealed partial class Drive11 : ICloudDrive11;

public sealed partial class SyncEngine10
{
    // The signed-in Drive store is a separate space from the original exchange.
    // The encrypted link still contains its legacy folder handle and SQLite ID map.
    private sealed class CloudSession11(ICloudDrive11 drive, string root, byte[] key)
    {
        private readonly string vault=Convert.ToHexString(key,0,16);
        private string Cache => Path.Combine(root,"cloud11",vault);
        private static string CloudName(string name)=>"PMW11-"+name[6..];
        private static string LegacyName(string name)=>"PMW10-"+name[6..];
        private string MediaName(string id)=>"PMW11-"+vault+"-"+id+".media";
        private string Fingerprint(ReadOnlySpan<byte> bytes)=>Convert.ToHexString(HMACSHA256.HashData(key.AsSpan(16),bytes));
        private Dictionary<string,DriveItem11> index=new(StringComparer.Ordinal);
        public long Uploaded {get;private set;}
        public long Downloaded {get;private set;}

        public async Task Open(Link10 link,bool create,CancellationToken ct)
        {
            link.DriveFolder=await drive.OpenAsync(vault,link.Account,create,ct,link.DriveFolder);
            link.Account=drive.Account!.Id;
            await List(ct);
        }
        public async Task<string[]> List(CancellationToken ct)
        {
            index=(await drive.InventoryAsync(ct)).ToDictionary(x=>x.Name,StringComparer.Ordinal);
            return Names();
        }
        public string[] Names()=>index.Keys.Where(n=>n.StartsWith("PMW11-"+vault+"-",StringComparison.Ordinal)&&n.EndsWith(".pmw",StringComparison.Ordinal)).Select(LegacyName).ToArray();
        // Reuse a verified comparison only when *every* revision and media
        // checksum still matches. Receipts are processed independently.
        public string InventoryStamp()
        {
            var entries=index.Values.Where(x=>!x.Name.EndsWith(".receipt",StringComparison.Ordinal)).ToArray();
            if(entries.Length==0||entries.Any(x=>x.Digest.Length!=64))return "";
            return Hash(Encoding.ASCII.GetBytes(string.Join("\n",entries.OrderBy(x=>x.Name,StringComparer.Ordinal)
                .Select(x=>x.Name+"="+x.Digest))));
        }
        public bool CacheIntact()
        {
            // Missing local files are optional. A damaged cached file needs
            // the regular verification pass so it can be fetched again.
            foreach(var entry in index.Values.Where(x=>x.Name.EndsWith(".media",StringComparison.Ordinal)))
            {
                var file=Location(entry.Name);
                if(!File.Exists(file))continue;
                using var stream=File.OpenRead(file);
                if(stream.Length!=entry.Size || Convert.ToHexString(SHA256.HashData(stream))!=entry.Digest)return false;
            }
            return true;
        }
        private string Location(string name)=>Path.Combine(Cache,Hash(Encoding.UTF8.GetBytes(name))+".bin");
        private void CacheBytes(string name,byte[] data)
        {
            // A cache miss costs a download, never another copy in Drive.
            try
            {
                Directory.CreateDirectory(Cache);
                string file=Location(name);
                File.WriteAllBytes(file+".tmp",data);
                File.Move(file+".tmp",file,true);
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
        private async Task<byte[]> Fetch(string name,CancellationToken ct,bool fresh=false)
        {
            ct.ThrowIfCancellationRequested();
            if(!fresh && index.TryGetValue(name,out var metadata))
            {
                var file=Location(name);
                if(File.Exists(file)&&new FileInfo(file).Length==metadata.Size && metadata.Size<=Limit)
                {
                    var local=await File.ReadAllBytesAsync(file,ct);
                    if(Hash(local)==metadata.Digest)return local;
                }
            }
            var bytes=await drive.ReadAsync(name,ct)??throw new DriveException11("missing");
            if(bytes.Length>Limit)throw new InvalidDataException();
            if(!fresh) Downloaded+=bytes.Length;
            CacheBytes(name,bytes);
            return bytes;
        }
        private async Task Put(string name,byte[] bytes,CancellationToken ct)
        {
            await drive.WriteAsync(name,bytes,ct);
            var verified=await Fetch(name,ct,true);
            if(!verified.AsSpan().SequenceEqual(bytes))throw new DriveException11("corrupt");
            Uploaded+=bytes.Length;
            index[name]=new(name,bytes.Length,Now,Hash(bytes));
        }

        // Preserve exact JSON bytes (including whitespace and escapes). Only
        // split real image/PDF data strings. The digest is keyed per diary, so
        // other accounts cannot test whether two diaries share the same photo.
        private static List<(int Start,int Length)> MediaRanges(byte[] wire)
        {
            var reader=new Utf8JsonReader(wire);
            var result=new List<(int,int)>();
            while(reader.Read())
            {
                if(reader.TokenType!=JsonTokenType.String)continue;
                var raw=reader.ValueSpan;
                if(!raw.StartsWith("data:image/"u8)&&!raw.StartsWith("data:application/pdf"u8))continue;
                if(raw.IndexOf(";base64,"u8)<0)continue;
                result.Add((checked((int)reader.TokenStartIndex),checked((int)(reader.BytesConsumed-reader.TokenStartIndex))));
                if(result.Count>8192)throw new InvalidDataException();
            }
            return result;
        }
        private static void Part(Stream stream,ReadOnlySpan<byte> bytes,bool reference=false)
        {
            if(bytes.IsEmpty)return;
            Span<byte> prefix=stackalloc byte[4];
            BinaryPrimitives.WriteInt32LittleEndian(prefix,reference?-1:bytes.Length);
            stream.Write(prefix);
            stream.Write(bytes);
        }
        private async Task<byte[]> Media(string id,CancellationToken ct)
        {
            var (_,data)=Unpack(4,await Fetch(MediaName(id),ct),key);
            if(Fingerprint(data)!=id)throw new DriveException11("corrupt");
            return data;
        }
        public async Task<byte[]> Read(string name,CancellationToken ct)
        {
            var revision=await Fetch(CloudName(name),ct);
            var (header,parts)=Unpack(3,revision,key);
            using var full=new MemoryStream();
            int offset=0,refs=0;
            while(offset<parts.Length)
            {
                if(parts.Length-offset<4)throw new InvalidDataException();
                int n=BinaryPrimitives.ReadInt32LittleEndian(parts.AsSpan(offset,4));
                offset+=4;
                if(n==-1 && parts.Length-offset>=32 && ++refs<=8192)
                {
                    var bytes=await Media(Convert.ToHexString(parts,offset,32),ct);
                    if(full.Length+bytes.Length>Limit)throw new InvalidDataException();
                    full.Write(bytes);
                    offset+=32;
                }
                else if(n>0 && n<=parts.Length-offset && full.Length+n<=Limit)
                {
                    full.Write(parts,offset,n);
                    offset+=n;
                }
                else throw new InvalidDataException();
            }
            var data=full.ToArray();
            var r=JsonSerializer.Deserialize(header,LinkJson10.Default.Revision10)??throw new InvalidDataException();
            if(FileName(key,r.Peers.Single(p=>p.Id==r.Writer))!=name)throw new InvalidDataException();
            return Pack(1,header,data,key);
        }
        public async Task Publish(string name,byte[] bytes,CancellationToken ct)
        {
            var (header,data)=Unpack(1,bytes,key);
            if(index.ContainsKey(CloudName(name)))
            {
                var old=Unpack(1,await Read(name,ct),key);
                if(!old.Header.AsSpan().SequenceEqual(header)||!old.Data.AsSpan().SequenceEqual(data))
                    throw new DriveException11("conflict");
                return;
            }
            int pos=0;
            using var parts=new MemoryStream();
            foreach(var (at,len) in MediaRanges(data))
            {
                Part(parts,data.AsSpan(pos,at-pos));
                var id=Fingerprint(data.AsSpan(at,len));
                var file=MediaName(id);
                if(!index.ContainsKey(file))
                    await Put(file,Pack(4,"{}"u8.ToArray(),data[at..(at+len)],key),ct);
                else await Media(id,ct); // authenticate an existing blob before referencing it
                Part(parts,Convert.FromHexString(id),true);
                pos=at+len;
            }
            Part(parts,data.AsSpan(pos));
            await Put(CloudName(name),Pack(3,header,parts.ToArray(),key),ct);
        }
        public async Task Acknowledge(Link10 link,CancellationToken ct,bool readOnly=false)
        {
            // A receipt is written only after this peer has committed this
            // exact vector of revisions. No polling heartbeat or diary text.
            var vector=string.Join(",",link.Peers.OrderBy(p=>p.Id,StringComparer.Ordinal).Select(p=>p.Id+"="+p.Seq.ToString(System.Globalization.CultureInfo.InvariantCulture)));
            var seen=new List<string>();
            foreach(var peer in link.Peers)
            {
                byte[] body=Encoding.UTF8.GetBytes(peer.Id+"/"+vector);
                string name="PMW11-"+vault+"-"+peer.Id+"-"+Fingerprint(body)+".receipt";
                if(!index.ContainsKey(name))
                {
                    if(readOnly || peer.Id!=link.Id)continue;
                    await Put(name,Pack(5,"{}"u8.ToArray(),body,key),ct);
                }
                var data=Unpack(5,await Fetch(name,ct),key);
                if(!data.Data.AsSpan().SequenceEqual(body))throw new InvalidDataException();
                if(index.TryGetValue(name,out var receipt) && receipt.Modified>0)
                    link.Receipts[peer.Id]=receipt.Modified;
                seen.Add(peer.Id);
            }
            link.Seen=seen.ToArray();
        }
        public (string Name,long When,long Size)[] Versions12() => index.Values
            .Where(x=>x.Name.StartsWith("PMW11-"+vault+"-",StringComparison.Ordinal) && x.Name.EndsWith(".pmw",StringComparison.Ordinal))
            .OrderByDescending(x=>x.Modified).Select(x=>(LegacyName(x.Name),x.Modified,x.Size)).ToArray();
        public async Task<string> Storage(bool cleanup,CancellationToken ct)
        {
            var old=index.Values.Where(x=>x.Name.EndsWith(".pmw",StringComparison.Ordinal)&&x.Name.StartsWith("PMW11-"+vault+"-",StringComparison.Ordinal))
                .GroupBy(x=>x.Name[..^17]).SelectMany(g=>g.OrderByDescending(x=>x.Name,StringComparer.Ordinal).Skip(4))
                .Where(x=>x.Modified>0&&x.Modified<Now-30L*86400000).ToArray();
            int moved=0;
            if(cleanup)
            {
                // Never trash media, unrecognised files, legacy data or current
                // heads. Authenticate each old record and check its byte identity.
                foreach(var r in old.Take(50))
                {
                    string name=LegacyName(r.Name);
                    if(!Files([name],key).Contains(name))continue;
                    _=OpenRevision(await Read(name,ct),key);
                    if(await drive.TrashAsync(r.Name,await Fetch(r.Name,ct),ct))
                    {
                        index.Remove(r.Name);
                        moved++;
                    }
                }
            }
            return new JsonObject{
                ["ok"]=true,["used"]=index.Values.Sum(x=>x.Size),
                ["media"]=index.Values.Where(x=>x.Name.EndsWith(".media",StringComparison.Ordinal)).Sum(x=>x.Size),
                ["quota"]=drive.Account!.Limit,["usage"]=drive.Account.Usage,["count"]=index.Count,
                ["old"]=old.Length-moved,["moved"]=moved
            }.ToJsonString();
        }
    }
}
