using System.ComponentModel;
using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;
using Diary.Core;

namespace PlanMyWeek.Windows;

internal sealed partial class WindowsSyncHost : IRelayHost11
{
    public bool RequiresRemoteMatch => true;
    readonly SamsungRelay11 relay = new(root);
    public Task<string[]> ListRelayAsync(CancellationToken token) => relay.List(token);
    public Task<byte[]?> ReadRelayAsync(string name, CancellationToken token) => relay.Read(name,token);
    public Task WriteRelayAsync(string name, byte[] data, CancellationToken token) => relay.Write(name,data,token);
}

// Personal edition only. The sync engine opts in explicitly and authenticates
// a matching remote snapshot before returning any encrypted files to this host.
internal sealed class SamsungRelay11(string root, Func<CancellationToken,int,string[],Task<byte[]>>? fixture = null)
{
    const string Folder = "/sdcard/Android/data/com.lolliesoft.quovadis/files/planmyweek-relay11";
    static readonly string Adb = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
        "Android","android-sdk","platform-tools","adb.exe");
    static readonly Regex Name = new(@"\APMW10-[0-9A-Fa-f]{32}-[0-9A-Fa-f]{32}-[0-9]{12}\.pmw\z",
        RegexOptions.CultureInvariant);
    const int Limit = ProtectedBackup.MaxBytes;
    string? serial;
    string[] scanned = [];
    internal static bool Valid(string value) => Name.IsMatch(value);
    internal static bool ValidSerial(string value) => Regex.IsMatch(value, @"\A[A-Za-z0-9][A-Za-z0-9_-]{3,64}\z") &&
        !value.StartsWith("emulator-", StringComparison.OrdinalIgnoreCase);

    public async Task<string[]> List(CancellationToken token)
    {
        serial = null;
        scanned = [];
        try
        {
            if (fixture == null && (!Path.IsPathFullyQualified(Adb) || !File.Exists(Adb) ||
                (File.GetAttributes(Adb) & FileAttributes.ReparsePoint) != 0)) return [];
            // -d fails if there is more than one USB device and ignores emulators.
            string current = await Text(token,"-d","get-serialno");
            if (!ValidSerial(current) || await Text(token,"-s",current,"get-state") != "device" ||
                !string.Equals(await Text(token,"-s",current,"shell","getprop","ro.product.manufacturer"),
                    "samsung",StringComparison.OrdinalIgnoreCase))
                return [];
            var list = await Text(token,"-s",current,"shell","ls","-1",Folder);
            var files = list.Split(['\n','\r'],StringSplitOptions.RemoveEmptyEntries)
                .Where(Valid).Distinct(StringComparer.Ordinal).ToArray();
            if (files.Length > 0) serial = current;
            scanned = files;
            return files;
        }
        catch (Exception ex) when (ex is IOException or InvalidDataException or Win32Exception or UnauthorizedAccessException ||
                                      ex is OperationCanceledException && !token.IsCancellationRequested)
        { return []; }
    }

    async Task<string> CheckDevice(string name, CancellationToken token)
    {
        if (!Valid(name)) throw new InvalidDataException();
        var expected = serial;
        if (expected == null || await Text(token,"-d","get-serialno") != expected)
            throw new IOException("Reconnect the same USB device.");
        return expected;
    }

    public async Task<byte[]?> Read(string name, CancellationToken token)
    {
        var device = await CheckDevice(name,token);
        string file = Folder+"/"+name;
        var info = await Text(token,"-s",device,"shell","stat","-c","%s",file);
        if (!int.TryParse(info, out int size) || size is <= 0 or > Limit) throw new InvalidDataException();
        var data = await Run(token, size,"-s",device,"shell","-T","-n","cat",file);
        if (data.Length != size) throw new IOException("Incomplete phone file.");
        return data;
    }

    public async Task Write(string name, byte[] data, CancellationToken token)
    {
        if (data.Length is <= 0 or > Limit) throw new InvalidDataException();
        string device = await CheckDevice(name,token);
        var parts = name.Split('-');
        if (!scanned.Any(candidate => candidate.StartsWith($"PMW10-{parts[1]}-", StringComparison.Ordinal) &&
            candidate.Split('-')[2] != parts[2]))
            throw new IOException("Connect the paired phone first.");
        var temp = Guid.NewGuid().ToString("N")+".partial";
        string local = Path.Combine(root,temp);
        string remote = Folder+"/"+temp;
        bool created = false;
        try
        {
            // A failed USB transfer can leave only a uniquely named .partial,
            // which neither app scans. Never overwrite a completed revision.
            await using (var output = new FileStream(local, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                created = true;
                await output.WriteAsync(data,token);
            }
            await Run(token,65536,"-s",device,"push",local,remote);
            if (await Text(token,"-s",device,"shell","stat","-c","%s",remote) != data.Length.ToString())
                throw new IOException("Incomplete USB transfer.");
            await Run(token,1024,"-s",device,"shell","mv","-n",remote,Folder+"/"+name);
            var verified = await Read(name,token);
            if (verified == null || !data.AsSpan().SequenceEqual(verified))
                throw new IOException("The encrypted phone file could not be verified.");
        }
        finally { if (created) File.Delete(local); }
    }

    async Task<string> Text(CancellationToken token, params string[] args) =>
        Encoding.ASCII.GetString(await Run(token,1024*1024,args)).Trim();

    async Task<byte[]> Run(CancellationToken token, int limit, params string[] args)
    {
        if (fixture != null) return await fixture(token,limit,args);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(TimeSpan.FromSeconds(limit>1024*1024 || args.Contains("push") ? 45 : 10));
        var info = new ProcessStartInfo(Adb)
        {
            WorkingDirectory = Path.GetDirectoryName(Adb)!,
            UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true
        };
        foreach(string name in new[]{"ADB_SERVER_SOCKET","ANDROID_ADB_SERVER_ADDRESS","ANDROID_ADB_SERVER_PORT","ANDROID_SERIAL"})
            info.Environment.Remove(name);
        foreach (var arg in args) info.ArgumentList.Add(arg);
        using var child = Process.Start(info) ?? throw new IOException();
        child.StandardInput.Close();
        var ct = timeout.Token;
        try
        {
            var errors = child.StandardError.BaseStream.CopyToAsync(Stream.Null, ct);
            using var result = new MemoryStream();
            byte[] buffer = new byte[65536];
            int count;
            while ((count = await child.StandardOutput.BaseStream.ReadAsync(buffer,ct)) > 0)
            {
                if (result.Length+count>limit) throw new InvalidDataException();
                result.Write(buffer,0,count);
            }
            await child.WaitForExitAsync(ct);
            await errors;
            if (child.ExitCode != 0) throw new IOException("Samsung USB transfer unavailable.");
            return result.ToArray();
        }
        finally
        {
            if (!child.HasExited)
                try { child.Kill(); } catch (InvalidOperationException) { }
        }
    }
}
