using Diary.Core;
using System.Security.Cryptography;

internal static class ProtectedBackupTests
{
    public static void Run()
    {
        static void Check(bool valid)
        {
            if (!valid) throw new InvalidOperationException("Protected backup test failed.");
        }

        static void Reject(Action action)
        {
            try { action(); }
            catch (Exception e) when (e is CryptographicException or InvalidDataException or ArgumentException)
            {
                return;
            }
            throw new InvalidOperationException("Accepted an invalid backup or password.");
        }

        string path = Path.Combine(Path.GetTempPath(), $"protected-{Guid.NewGuid():N}.db");
        string replacement = path + ".replacement";
        try
        {
            var store = new DiaryStore(path);
            store.Handle("""{"op":"save","key":"2027-11-10/10:30","text":"Dentist"}""");
            store.Handle("""{"op":"save","key":"2027-11-08/note2","text":"Pick up a parcel","done":true}""");
            store.Handle("""{"op":"prefs","prefs":"{\"theme\":\"ocean\"}"}""");
            var original = store.ExportBackup();
            Check(store.InspectBackup(original) == 2);
            const string password = "sample test 🔑 phrase";
            Reject(() => ProtectedBackup.CreateKey("short"));
            var key = ProtectedBackup.CreateKey(password);
            var copy = ProtectedBackup.Protect(original, key);
            Check(!copy.SequenceEqual(ProtectedBackup.Protect(original, key)));
            Check(ProtectedBackup.Open(copy, key).SequenceEqual(original));
            var restored = ProtectedBackup.Open(copy, password);
            var fresh = new DiaryStore(replacement);
            Check(fresh.RestoreBackup(restored) == 2 && fresh.ExportBackup().SequenceEqual(original));
            Check(fresh.GetPreferences() == """{"theme":"ocean"}""");
            Reject(() => ProtectedBackup.Open(copy, "wrong password"));
            Reject(() => ProtectedBackup.Open(copy[..20], key));
            Reject(() => ProtectedBackup.Open(copy[..^1], key));
            foreach (int i in new[] { 0, 5, 21, 40, copy.Length - 1 })
            {
                copy[i] ^= 1;
                Reject(() => ProtectedBackup.Open(copy, key));
                copy[i] ^= 1;
            }
            Check(store.ExportBackup().SequenceEqual(original));
        }
        finally
        {
            File.Delete(path);
            File.Delete(replacement);
        }

        var zone = TimeZoneInfo.FindSystemTimeZoneById("America/Toronto");
        DateTimeOffset at = new(2027, 11, 10, 21, 0, 0, TimeSpan.FromHours(-5));
        Check(BackupSchedule.Next(at, zone, 1260, null) == at.AddDays(1));
        Check(BackupSchedule.Next(at, zone, 1260, DayOfWeek.Sunday) == at.AddDays(4));
        Check(BackupSchedule.Next(at.AddMinutes(-1), zone, 1260, null) == at);
        Reject(() => BackupSchedule.Next(at, zone, 1440, null));
        var spring = new DateTimeOffset(2027, 3, 14, 0, 0, 0, TimeSpan.FromHours(-5));
        Check(BackupSchedule.Next(spring, zone, 150, null) == spring.AddHours(2));
        var autumn = new DateTimeOffset(2027, 11, 7, 0, 0, 0, TimeSpan.FromHours(-4));
        var first = BackupSchedule.Next(autumn, zone, 90, null);
        Check(first == autumn.AddMinutes(90) && BackupSchedule.Next(first, zone, 90, null) == first.AddHours(25));
        Console.WriteLine("Encrypted backup, full recovery, invalid copy and local scheduling checks passed.");
    }
}
