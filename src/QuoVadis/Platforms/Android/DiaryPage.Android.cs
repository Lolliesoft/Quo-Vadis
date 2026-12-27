using System.Text.Json;
using System.Text.Json.Serialization;
using Diary.Core;

namespace QuoVadis;

internal sealed record ReminderStatus(bool Ok, bool Priorities, bool Monday, int MorningMinutes,
    int LeadMinutes, bool Allowed, bool Exact, bool PriorityBlocked, bool MondayBlocked);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(ReminderStatus))]
internal partial class ReminderJson : JsonSerializerContext;

public sealed partial class DiaryPage
{
    internal bool IsDiaryReady { get; private set; }

    private async Task<(string Response, bool Loaded)> AndroidRequestAsync(string json)
    {
        await MainThread.InvokeOnMainThreadAsync(() => Current.WaitForDiaryAsync());
        using var document = JsonDocument.Parse(json);
        var command = document.RootElement;
        string? op = command.GetProperty("op").GetString();
        const string ok = """{"ok":true}""";
        var service = AndroidReminders.Current;
        switch (op)
        {
            case "androidTool":
                return (await MainThread.InvokeOnMainThreadAsync(() => Current.AndroidToolAsync(command)), false);
            case "lockSettings":
            case "setLock":
            case "lockNow":
                return (await MainThread.InvokeOnMainThreadAsync(() => Current.LockRequestAsync(command)), false);
            case "autoBackup":
                return (await AutoBackupAsync(command), false);
            case "calendarExport":
            case "cloudCopy":
            case "backup":
            case "restore":
            case "print":
            case "calendar":
                return (await DocumentsAsync(op, command), false);
            case "pinWidget":
                var style = command.TryGetProperty("style", out var field) ? field.GetString() : null;
                return (await MainThread.InvokeOnMainThreadAsync(() => DiaryWidget.Pin(style)) ? ok :
                    """{"ok":false,"error":"Long-press your home screen, choose Widgets, then add PlanMyWeek."}""", false);
            case "reminders":
            case "setReminders":
                try
                {
                    var settings = op == "reminders" ? null : new ReminderSettings(
                        command.GetProperty("priorities").GetBoolean(),
                        command.GetProperty("monday").GetBoolean(),
                        command.GetProperty("morningMinutes").GetInt32(),
                        command.GetProperty("leadMinutes").GetInt32());
                    var status = await Task.Run(() => service.Status(settings));
                    return (JsonSerializer.Serialize(status, ReminderJson.Default.ReminderStatus), false);
                }
                catch (Exception)
                {
                    return ("""{"ok":false,"error":"Couldn’t access reminder settings. Check the time and try again."}""", false);
                }
            case "notifications":
            case "alarms":
                await MainThread.InvokeOnMainThreadAsync(() => AndroidReminders.OpenSettings(op == "alarms"));
                return (ok, false);
            case "testReminder":
                return (service.Test() ? ok :
                    """{"ok":false,"error":"Allow diary notifications in Android settings first."}""", false);
            default:
                string response = await Task.Run(() => service.DiaryRequest(json));
                if (op != "load") return (response, false);
                using (var result = JsonDocument.Parse(response))
                    return (response, result.RootElement.GetProperty("ok").GetBoolean());
        }
    }

    internal async Task ResumeDiaryAsync(string? key)
    {
        if (!IsDiaryReady || paper.Handler is null) return;
        var callback = $"window.diaryResume?.({AndroidReminders.WidgetChange})";
        if (key != null)
            callback += $";window.openReminder?.(\"{JsonEncodedText.Encode(key)}\")";
        await MainThread.InvokeOnMainThreadAsync(() => paper.EvaluateJavaScriptAsync(callback));
    }
}
