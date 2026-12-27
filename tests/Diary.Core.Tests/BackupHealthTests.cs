using QuoVadis;

internal static class BackupHealthTests
{
    internal static void Run()
    {
        static void Check(bool ok)
        {
            if (!ok) throw new InvalidOperationException("Backup health policy did not match the schedule.");
        }

        var origin = new DateTimeOffset(2027, 6, 4, 16, 0, 0, TimeSpan.Zero);
        long At(int days) => origin.AddDays(days).ToUnixTimeMilliseconds();
        var health = new BackupHealth { Started = At(0) };
        Check(health.Delay(false) == 3 && health.Delay(true) == 7);
        Check(health.Alert(true, true, 0, At(7)) == "");
        Check(health.Alert(true, false, 0, At(4)) == "overdue");
        Check(health.Alert(false, false, 0, At(4)) == "");
        health.Record(At(4), true);
        health.Record(At(5), false);
        Check(health.Alert(true, false, At(4), At(5)) == "failed");
        health.NotifyFailure = false;
        Check(health.Alert(true, false, At(4), At(5)) == "");
        health.RemindAfter = 1;
        Check(health.Alert(true, false, At(4), At(6)) == "overdue");
        health.RemindAfter = 0;
        Check(health.Alert(true, false, At(4), At(6)) == "");
        health.Record(At(5), true);
        health.NotifyFailure = true;
        Check(health.Attempts.Count == 2 && health.Alert(true, false, At(5), At(5)) == "");
        for (int i = 6; i <= 15; i++) health.Record(At(i), true);
        Check(health.Attempts.Count == 7 && health.Attempts[^1].When == At(9));
        Console.WriteLine("Passed backup alert timing, retries, history and disabled schedules.");
    }
}
