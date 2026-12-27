using Android.App;
using Android.Content;
using AndroidX.Core.App;

namespace QuoVadis;

internal static class BackupAlerts
{
    private const string Channel = "diary.backups";
    private const int Id = 5527;
    private static Context App => Android.App.Application.Context;
    private static NotificationManager Manager => (NotificationManager)App.GetSystemService(Context.NotificationService)!;

    internal static bool Allowed()
    {
        try
        {
            if (!Manager.AreNotificationsEnabled()) return false;
            if (!OperatingSystem.IsAndroidVersionAtLeast(26)) return true;
            using var channel = new NotificationChannel(Channel, "Backup health", NotificationImportance.Default)
                { Description = "Failed scheduled backups and overdue backup reminders" };
            Manager.CreateNotificationChannel(channel);
            return Manager.GetNotificationChannel(Channel)?.Importance != NotificationImportance.None;
        }
        catch (Exception) { return false; }
    }

    internal static void Update(BackupPlan plan, long now)
    {
        try
        {
            string kind = plan.Health.Alert(plan.Enabled, plan.Weekly, plan.LastSaved, now);
            if (kind == plan.Health.Alerted) return;
            if (kind.Length == 0)
            {
                Manager.Cancel(Id);
                plan.Health.Alerted = "";
            }
            else if (Allowed())
            {
                // Open through the same fingerprint gate as other diary alerts.
                // Never put backup details or document URIs in a pending intent.
                using var intent = new Intent(App, typeof(DiaryRoute));
                intent.SetAction(AndroidReminders.Open + "backupHealth");
                intent.SetFlags(ActivityFlags.SingleTop | ActivityFlags.ClearTop);
                using var tap = PendingIntent.GetActivity(App, Id, intent,
                    PendingIntentFlags.Immutable | PendingIntentFlags.UpdateCurrent);
                using var builder = new NotificationCompat.Builder(App, Channel);
                builder.SetSmallIcon(Resource.Drawable.ic_diary);
                builder.SetContentTitle(DiaryProtection.HideReminders ? "PlanMyWeek" :
                    kind == "overdue" ? plan.LastSaved == 0 ? "Time for your first backup" : "Your backup is overdue"
                    : "Backup interrupted");
                builder.SetContentText(DiaryProtection.HideReminders ? "Diary reminder" :
                    "Open Backup health to check your diary and try again.");
                builder.SetVisibility(NotificationCompat.VisibilityPrivate);
                builder.SetContentIntent(tap);
                builder.SetAutoCancel(true);
                builder.SetOnlyAlertOnce(true);
                using var notification = builder.Build();
                Manager.Notify(Id, notification);
                plan.Health.Alerted = kind;
            }
        }
        catch (Exception ex)
        {
            // Never mark an otherwise good backup as failed due to an alert.
            Android.Util.Log.Warn("QuoVadis", "Backup notification unavailable: " + ex.GetType().Name);
        }
    }
}
