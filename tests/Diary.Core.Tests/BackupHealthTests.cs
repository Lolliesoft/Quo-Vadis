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
        var manual = new BackupHealth { RemindAfter = 3 }; // upgrade from a disabled schedule
        Check(manual.ActiveDelay(false, false) == 0);
        Check(manual.NextAlarm(false, false, 0, At(1), At(0)) == 0);
        manual.SetDelay(1, At(0), false);
        long due = origin.AddHours(26).ToUnixTimeMilliseconds();
        Check(manual.NextAlarm(false, false, 0, 0, At(0)) == due);
        Check(manual.Alert(false, false, 0, due - 1) == "");
        Check(manual.Alert(false, false, 0, due) == "overdue");
        Check(manual.NextAlarm(false, false, 0, 0, due) == 0); // no repeated wakeup for the same copy
        manual.Record(At(2), true);
        manual.Record(At(3), false);
        Check(manual.LastSuccessful == At(2));
        Check(manual.Alert(false, false, manual.LastSuccessful, At(3)) == "");
        Check(manual.NextAlarm(true, false, manual.LastSuccessful, At(3), At(2)) == At(3));
        Check(manual.NextAlarm(true, false, manual.LastSuccessful, At(5), At(2)) == due + At(2) - At(0));
        Check(manual.Alert(false, false, manual.LastSuccessful, At(4)) == "overdue");
        manual.SetDelay(0, At(4), false);
        Check(manual.Alert(false, false, manual.LastSuccessful, At(4)) == "");
        Check(manual.NextAlarm(false, false, manual.LastSuccessful, 0, At(4)) == 0);
        var scheduled = new BackupHealth { Started = At(0) };
        scheduled.SetDelay(1, At(1), true);
        Check(scheduled.Deadline(true, 0) == due); // changing interval preserves initial start
        Console.WriteLine("Passed manual and scheduled backup timing, first-copy reminders, retries, history and disabled schedules.");
    }
}
