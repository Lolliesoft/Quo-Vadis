using System.Text;
using System.Text.Json;
using Diary.Core;

namespace PlanMyWeek.Windows;

// Only called inside --self-test. All files live under the temporary test
// root. Neither fixture can display a picker, run adb or use a live account.
internal sealed partial class PlannerWindow
{
    sealed class LocalFixture(WindowsSyncHost disk, string target) : ISyncHost10
    {
        public string DeviceName => "Test PC";
        public bool IsOnline { get; set; } = true;
        public bool IsWifi => true;
        public Task<string?> ReadSecretAsync(string name) => disk.ReadSecretAsync(name);
        public Task WriteSecretAsync(string name, string? value) => disk.WriteSecretAsync(name,value);
        public Task<string?> ChooseFolderAsync(string provider) => Task.FromResult<string?>(target);
        public Task<byte[]?> ReadFileAsync(string folder, string name, CancellationToken token) => disk.ReadFileAsync(folder,name,token);
        public Task WriteFileAsync(string folder, string name, byte[] data, CancellationToken token) => disk.WriteFileAsync(folder,name,data,token);
        public Task<string[]> ListFilesAsync(string folder,CancellationToken token) => disk.ListFilesAsync(folder,token);
    }

    async Task TestAutomaticFolder(CancellationToken token)
    {
        if (!test) throw new InvalidOperationException();
        var dir = Directory.CreateDirectory(Path.Combine(root,"desk")).FullName;
        var folder = Directory.CreateDirectory(Path.Combine(root,"offline-drive")).FullName;
        var disk = new WindowsSyncHost(this,dir);
        var target = await disk.GrantAsync(folder);
        var local = new LocalFixture(disk,target);
        string db = Path.Combine(dir,"diary.db");
        var diary = new DiaryStore(db);
        var engine = new SyncEngine10(diary,dir,local);
        async Task Command(string raw)
        {
            using var command = JsonDocument.Parse(raw);
            if (!WasSuccessful(await engine.HandleAsync(command.RootElement,token)))
                throw new InvalidDataException("Automatic folder fixture failed.");
        }
        async Task Poll(int expected)
        {
            var response = await engine.BackgroundAsync(token);
            if (!WasSuccessful(response) || (await disk.ListFilesAsync(target,token)).Length != expected)
                throw new InvalidDataException("Unexpected folder revision count.");
        }
        await Command("""{"action":"create","provider":"Google Drive","name":"Fictional desktop"}""");
        await Command("""{"action":"settings","auto":true}""");
        if (!WasSuccessful(diary.Handle("""{"op":"save","key":"2027-01-04/08:00","text":"Test desk"}""")))
            throw new InvalidDataException("Could not save synthetic entry.");
        await Poll(1);
        local.IsOnline = false;
        if (!WasSuccessful(diary.Handle("""{"op":"save","key":"2027-01-05/10:00","text":"Test offline"}""")))
            throw new InvalidDataException("Could not save offline entry.");
        await Poll(1);
        await Command("""{"action":"pause","until":"manual"}""");
        local.IsOnline = true;
        await Poll(1);
        await Command("""{"action":"pause","until":"resume"}""");
        engine = new SyncEngine10(new DiaryStore(db),dir,local);
        await Poll(2);
        await Poll(2);
        var file = (await disk.ListFilesAsync(target,token)).First();
        var data = await disk.ReadFileAsync(target,file,token) ?? throw new InvalidDataException();
        await TestPhoneTransport(file,data,token);
    }

    async Task TestPhoneTransport(string desktop,byte[] encrypted,CancellationToken token)
    {
        if (!test) throw new InvalidOperationException();
        string remote = desktop.Replace(desktop.Split('-')[2],new string('D',32));
        const string folder = "/sdcard/Android/data/com.lolliesoft.quovadis/files/planmyweek-relay11";
        string serial = "TestPhone11";
        Dictionary<string,byte[]> staged = new() { [folder+"/"+remote] = [1, 2, 3] };
        Task<byte[]> Fake(CancellationToken ct,int limit,string[] args)
        {
            ct.ThrowIfCancellationRequested();
            Task<byte[]> Say(string s) => Task.FromResult(Encoding.ASCII.GetBytes(s + "\n"));
            if (args is ["-d","get-serialno"]) return Say(serial);
            if (args is not ["-s","TestPhone11",..]) throw new InvalidDataException();
            switch (args[2..])
            {
                case ["get-state"]: return Say("device");
                case ["shell","getprop","ro.product.manufacturer"]: return Say("Samsung");
                case ["shell","ls","-1",folder]: return Say(remote + "\nother.txt\n../bad.pmw");
                case ["shell","stat","-c","%s",var file]: return Say(staged[file].Length.ToString());
                case ["shell","-T","-n","cat",var source]: return Task.FromResult(staged[source]);
                case ["push",var local,var temp]:
                    staged.Add(temp,File.ReadAllBytes(local));
                    return Say("done");
                case ["shell","mv","-n",var pending,var final]:
                    staged.Add(final,staged[pending]);
                    staged.Remove(pending);
                    return Say("done");
                default: throw new InvalidDataException("Unexpected USB command.");
            }
        }
        var relay = new SamsungRelay11(root,Fake);
        if (!(await relay.List(token)).SequenceEqual([remote]) || await relay.Read(remote,token) is not [1,2,3])
            throw new InvalidDataException("Simulated phone read failed.");
        await relay.Write(desktop,encrypted,token);
        if (!encrypted.AsSpan().SequenceEqual(staged[folder+"/"+desktop])) throw new InvalidDataException();
        serial = "OtherPhone";
        try
        {
            await relay.Read(remote,token);
            throw new InvalidDataException("Unexpected device accepted.");
        }
        catch (IOException) { }
    }
}
