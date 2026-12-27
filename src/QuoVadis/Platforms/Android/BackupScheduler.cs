using Android.App;
using Android.App.Job;
using Android.Content;
using Diary.Core;
using Microsoft.Extensions.DependencyInjection;
using System.Security.Cryptography;

namespace QuoVadis;

internal static class BackupScheduler
{
    internal static readonly SemaphoreSlim Gate = new(1, 1);
    private static Context AppContext => Android.App.Application.Context;
    internal const string Tick = "com.lolliesoft.quovadis.BACKUP";

    // Both the age check and the writer share one inexact alarm. An age check
    // alone must never advance the backup schedule or create an extra copy.
    internal static void Arm(BackupPlan plan, long? fallback = null)
    {
        long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        if ((plan.Enabled || plan.Health.RemindWithoutSchedule) && plan.Health.Started == 0)
            plan.Health.Started = now;
        BackupAlerts.Update(plan, now);
        plan.Save();
        long next = plan.Health.NextAlarm(plan.Enabled, plan.Weekly, plan.LastSaved, fallback ?? plan.Next, now);
        var alarms = (AlarmManager)AppContext.GetSystemService(Context.AlarmService)!;
        using var intent = new Intent(AppContext, typeof(BackupReceiver));
        intent.SetAction(Tick);
        using var alarm = PendingIntent.GetBroadcast(AppContext, 0, intent,
            PendingIntentFlags.UpdateCurrent | PendingIntentFlags.Immutable)!;
        if (next == 0) alarms.Cancel(alarm);
        else alarms.SetAndAllowWhileIdle(AlarmType.RtcWakeup, next, alarm);
    }

    internal static void Refresh() => _ = Task.Run(() => RefreshAsync(null));

    // Only file saves confirmed by a document provider qualify. Invoking the
    // share sheet cannot tell us whether a receiving app actually saved a file.
    internal static async Task RecordExportAsync()
    {
        await Gate.WaitAsync();
        try
        {
            var plan = BackupPlan.Load();
            plan.Health.Record(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), true);
            Arm(plan);
        }
        catch (Exception ex) { Android.Util.Log.Warn("PlanMyWeek", "Backup timing unavailable: " + ex.GetType().Name); }
        finally { Gate.Release(); }
    }

    internal static async Task RefreshAsync(string? action)
    {
        await Gate.WaitAsync();
        try
        {
            var plan = BackupPlan.Load();
            if (!plan.Enabled)
            {
                if (plan.Health.RemindWithoutSchedule || plan.Health.Alerted.Length != 0) Arm(plan);
                return;
            }
            if (action is Intent.ActionTimeChanged or Intent.ActionTimezoneChanged)
            {
                TimeZoneInfo.ClearCachedData();
                plan.Reschedule();
            }
            if (plan.Next > DateTimeOffset.UtcNow.ToUnixTimeMilliseconds())
            {
                Arm(plan);
                return;
            }

            // The receiver must return quickly even with a slow cloud provider.
            // Queue the file work and leave a fallback alarm if the job is stopped.
            Arm(plan, DateTimeOffset.UtcNow.AddHours(2).ToUnixTimeMilliseconds());
            var jobs = (JobScheduler)AppContext.GetSystemService(Context.JobSchedulerService)!;
            using var component = new ComponentName(AppContext, Java.Lang.Class.FromType(typeof(BackupJob)));
            using var builder = new JobInfo.Builder(4027, component);
            builder.SetOverrideDeadline(10 * 60 * 1000);
            using var job = builder.Build();
            if (jobs.Schedule(job!) == JobScheduler.ResultFailure) throw new InvalidOperationException();
        }
        catch (Exception ex) { Android.Util.Log.Warn("QuoVadis", "Backup scheduling failed: " + ex.GetType().Name); }
        finally { Gate.Release(); }
    }

    internal static async Task RunAsync(CancellationToken token)
    {
        await Gate.WaitAsync(token);
        try
        {
            var plan = BackupPlan.Load();
            if (!plan.Enabled || plan.Next > DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()) return;
            byte[]? key = await BackupPlan.ReadKeyAsync();
            try
            {
                token.ThrowIfCancellationRequested();
                if (key == null) throw new InvalidOperationException();
                var store = IPlatformApplication.Current!.Services.GetRequiredService<DiaryStore>();
                plan.Write(store, key, manual: false);
                plan.Reschedule();
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                plan.Health.Record(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), false);
                plan.Warning = key == null ? "Set a backup password again to resume automatic copies." :
                    "Automatic backup failed. Check the folder and available space. The diary will retry.";
                plan.Next = DateTimeOffset.UtcNow.AddHours(2).ToUnixTimeMilliseconds();
            }
            finally { if (key != null) CryptographicOperations.ZeroMemory(key); }
            Arm(plan);
        }
        finally { Gate.Release(); }
    }
}

[BroadcastReceiver(Enabled = true, Exported = false)]
[IntentFilter(new[] { Intent.ActionBootCompleted, Intent.ActionMyPackageReplaced,
    Intent.ActionTimeChanged, Intent.ActionTimezoneChanged, "android.app.action.APP_BLOCK_STATE_CHANGED",
    "android.app.action.NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED" })]
public sealed class BackupReceiver : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent)
    {
        var pending = GoAsync();
        string? action = intent?.Action;
        _ = Task.Run(async () =>
        {
            try { await BackupScheduler.RefreshAsync(action); }
            finally { pending?.Finish(); }
        });
    }
}

[Service(Permission = "android.permission.BIND_JOB_SERVICE", Exported = true)]
public sealed class BackupJob : JobService
{
    private CancellationTokenSource? running;

    public override bool OnStartJob(JobParameters? parameters)
    {
        var job = running = new CancellationTokenSource();
        _ = Task.Run(async () =>
        {
            bool retry = false;
            try { await BackupScheduler.RunAsync(job.Token); }
            catch (Exception) { retry = true; }
            MainThread.BeginInvokeOnMainThread(() =>
            {
                if (running == job)
                {
                    running = null;
                    JobFinished(parameters!, retry);
                }
                job.Dispose();
            });
        });
        return true;
    }

    public override bool OnStopJob(JobParameters? parameters)
    {
        running?.Cancel();
        running = null;
        return true;
    }
}
