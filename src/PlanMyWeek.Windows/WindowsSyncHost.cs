using System.Net.NetworkInformation;
using System.Security.Cryptography;
using System.Text;
using Diary.Core;

namespace PlanMyWeek.Windows;

// A folder selected in the provider's desktop client. Only files published
// by the sync engine are addressable. Neither paths nor secrets go to JS.
internal sealed partial class WindowsSyncHost(Form owner, string root) : ISyncHost10, IExchange10
{
    public string DeviceName => Environment.MachineName;
    public bool IsOnline => NetworkInterface.GetIsNetworkAvailable();
    public bool IsWifi => NetworkInterface.GetAllNetworkInterfaces().Any(n =>
        n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType is
            NetworkInterfaceType.Wireless80211 or NetworkInterfaceType.Ethernet or NetworkInterfaceType.GigabitEthernet);

    static string Key(string name) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(name)));
    string Secret(string name) => Path.Combine(root, Key(name) + ".dpapi");

    public async Task<string?> ReadSecretAsync(string name)
    {
        string path = Secret(name);
        if (!File.Exists(path)) return null;
        var bytes = ProtectedData.Unprotect(await File.ReadAllBytesAsync(path), Encoding.UTF8.GetBytes(name), DataProtectionScope.CurrentUser);
        try { return Encoding.UTF8.GetString(bytes); }
        finally { CryptographicOperations.ZeroMemory(bytes); }
    }

    public async Task WriteSecretAsync(string name, string? value)
    {
        string path = Secret(name);
        if (value is null) { File.Delete(path); return; }
        var bytes = Encoding.UTF8.GetBytes(value);
        string temp = path + "." + Guid.NewGuid().ToString("N");
        try
        {
            var data = ProtectedData.Protect(bytes, Encoding.UTF8.GetBytes(name), DataProtectionScope.CurrentUser);
            await File.WriteAllBytesAsync(temp, data);
            File.Move(temp, path, true);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(bytes);
            File.Delete(temp);
        }
    }

    public async Task<string?> ChooseFolderAsync(string provider)
    {
        string? path = await owner.InvokeAsync(() =>
        {
            using var dialog = new FolderBrowserDialog
            {
                Description = $"Select your PlanMyWeek folder in {provider}",
                UseDescriptionForTitle = true,
                ShowNewFolderButton = true
            };
            return dialog.ShowDialog(owner) == DialogResult.OK ? dialog.SelectedPath : null;
        });
        return path == null ? null : await GrantAsync(path);
    }

    internal async Task<string> GrantAsync(string folder)
    {
        var id = "folder:" + Key(folder);
        await WriteSecretAsync(id, folder);
        return id;
    }

    async Task<string> ResolveAsync(string folder, string? name = null)
    {
        string? path = folder == "exchange" ? Directory.CreateDirectory(Path.Combine(root, "exchange")).FullName :
            folder.StartsWith("folder:", StringComparison.Ordinal) ? await ReadSecretAsync(folder) : null;
        if (path == null || !Directory.Exists(path))
            throw new DirectoryNotFoundException("Reconnect the synced folder.");
        if (name == null) return path;
        if (!Valid(name)) throw new InvalidDataException("Invalid sync filename.");
        string file = Path.Combine(path, name);
        if (new FileInfo(file).LinkTarget != null) throw new InvalidDataException("Invalid sync link.");
        return file;
    }

    static bool Valid(string name) => name.Length is > 4 and <= 200 &&
        name.EndsWith(".pmw", StringComparison.OrdinalIgnoreCase) &&
        name.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.');

    public async Task<byte[]?> ReadFileAsync(string folder, string name, CancellationToken token)
    {
        string file = await ResolveAsync(folder, name);
        if (!File.Exists(file)) return null;
        await using var input = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read, 65536, true);
        if (input.Length > 96L * 1024 * 1024) throw new InvalidDataException("Sync file too large.");
        byte[] data = new byte[input.Length];
        await input.ReadExactlyAsync(data, token);
        return data;
    }

    public async Task WriteFileAsync(string folder, string name, byte[] data, CancellationToken token)
    {
        string file = await ResolveAsync(folder, name);
        string temp = Path.Combine(Path.GetDirectoryName(file)!, Guid.NewGuid().ToString("N") + ".partial");
        try
        {
            await File.WriteAllBytesAsync(temp, data, token);
            token.ThrowIfCancellationRequested();
            File.Move(temp, file);
        }
        finally { File.Delete(temp); }
    }

    public async Task<string[]> ListFilesAsync(string folder, CancellationToken token)
    {
        string path = await ResolveAsync(folder);
        return await Task.Run(() => Directory.EnumerateFiles(path, "*.pmw")
            .Select(file => Path.GetFileName(file)!).Where(Valid).ToArray(), token);
    }

    public async Task<byte[]?> OpenAsync(CancellationToken token)
    {
        string? path = await owner.InvokeAsync(() =>
        {
            using var picker = new OpenFileDialog { Filter = "Encrypted PlanMyWeek diary|*.pmw" };
            return picker.ShowDialog(owner) == DialogResult.OK ? picker.FileName : null;
        }, token);
        if (path == null) return null;
        await using var stream = File.OpenRead(path);
        if (stream.Length > ProtectedBackup.MaxBytes) throw new InvalidDataException();
        byte[] data = new byte[stream.Length];
        await stream.ReadExactlyAsync(data, token);
        return data;
    }

    public async Task SaveAsync(string name, byte[] data, CancellationToken token)
    {
        string? path = await owner.InvokeAsync(() =>
        {
            using var picker = new SaveFileDialog { FileName = name, Filter = "Encrypted PlanMyWeek diary|*.pmw" };
            return picker.ShowDialog(owner) == DialogResult.OK ? picker.FileName : null;
        }, token);
        if (path == null) throw new OperationCanceledException();
        await using var stream = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        await stream.WriteAsync(data, token);
    }
}
