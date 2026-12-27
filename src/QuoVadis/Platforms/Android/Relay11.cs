using Diary.Core;

namespace QuoVadis;

public sealed partial class DiaryPage
{
    // Optional cable transport. No shared-storage permissions and no access
    // to public Downloads. Only the core can supply authenticated revisions,
    // after the owner has enabled the relay for this linked diary.
    private sealed partial class AndroidSyncHost : IRelayHost11
    {
        private static string RelayRoot()
        {
            using var storage=Android.App.Application.Context.GetExternalFilesDir(null);
            string path=storage?.AbsolutePath ?? throw new IOException();
            return Directory.CreateDirectory(Path.Combine(path,"planmyweek-relay11")).FullName;
        }

        private static bool ValidRevision(string name) =>
            name.Length==88 && name.StartsWith("PMW10-",StringComparison.Ordinal) &&
            name[38]=='-' && name[71]=='-' && name.EndsWith(".pmw",StringComparison.Ordinal) &&
            name[6..38].All(char.IsAsciiHexDigit) && name[39..71].All(char.IsAsciiHexDigit) &&
            name[72..84].All(char.IsAsciiDigit);

        private static string RelayPath(string name)
        {
            if(!ValidRevision(name))throw new InvalidDataException();
            string path=Path.Combine(RelayRoot(),name);
            if(new FileInfo(path).LinkTarget!=null)throw new IOException();
            return path;
        }

        public Task<string[]> ListRelayAsync(CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            return Task.FromResult(Directory.EnumerateFiles(RelayRoot(),"*.pmw")
                .Select(f=>Path.GetFileName(f)!).Where(ValidRevision).ToArray());
        }

        public async Task<byte[]?> ReadRelayAsync(string name,CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            string path=RelayPath(name);
            if(!File.Exists(path))return null;
            await using var stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read,65536,true);
            if(stream.Length is < 1 or > ProtectedBackup.MaxBytes)throw new InvalidDataException();
            byte[] bytes=new byte[stream.Length];
            await stream.ReadExactlyAsync(bytes,token);
            return bytes;
        }

        public async Task WriteRelayAsync(string name,byte[] data,CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            string path=RelayPath(name);
            if(data.Length is < 1 or > ProtectedBackup.MaxBytes)throw new InvalidDataException();
            if(File.Exists(path))
            {
                if((await ReadRelayAsync(name,token))?.SequenceEqual(data)==true)return;
                throw new IOException();
            }
            string temp=path+"."+Guid.NewGuid().ToString("N")+".partial";
            try
            {
                await File.WriteAllBytesAsync(temp,data,token);
                token.ThrowIfCancellationRequested();
                File.Move(temp,path);
            }
            finally { File.Delete(temp); }
        }
    }
}
