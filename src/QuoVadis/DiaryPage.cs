using System.Globalization;
using System.Reflection;
using System.Text.Json;
using Diary.Core;

namespace QuoVadis;

public sealed partial class DiaryPage : ContentPage
{
    private readonly HybridWebView paper = new();
    private readonly DiaryStore store;
    private readonly SemaphoreSlim transactions = new(1, 1);

    public DiaryPage(DiaryStore store)
    {
        this.store = store;
        BackgroundColor = Color.FromArgb("#FFFEFA");
        SafeAreaEdges = SafeAreaEdges.All;
        paper.RawMessageReceived += OnRequest;
        Content = paper;
    }

    // Only the packaged diary can initiate a transaction. Never evaluate user text as code.
    private async void OnRequest(object? sender, HybridWebViewRawMessageReceivedEventArgs e)
    {
        var message = e.Message;
        if (string.IsNullOrEmpty(message) || message.Length > 54525952) return;
        var split = message.IndexOf(':');
        if (split < 1 || !int.TryParse(message.AsSpan(0, split), NumberStyles.None,
            CultureInfo.InvariantCulture, out int id)) return;

        bool forecast = Forecast13.IsRequest(message.AsSpan(split + 1));
        if (!forecast) await transactions.WaitAsync();
        try
        {
            string response;
#if ANDROID
            bool loaded = false;
#endif
            try
            {
#if ANDROID
                (response, loaded) = await AndroidRequestAsync(message[(split + 1)..]);
#else
                response = await Task.Run(() => store.Handle(message[(split + 1)..]));
#endif
            }
            catch (Exception)
            {
                // Storage failures must leave the editor and its draft intact.
                response = """{"ok":false,"error":"Unable to open your diary. Please try again."}""";
            }
            // RawMessageReceived can run on a worker. Both the response and the Android
            // permission and navigation callbacks must execute on the WebView's thread.
            var callback = $"window.DiaryNative?.receive({id},{response})";
#if ANDROID
            if (loaded)
            {
                var year = typeof(DiaryPage).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
                    .FirstOrDefault(a => a.Key == "BuildYear")?.Value;
                var app = AppInfo.Current;
                bool guarded = await MainThread.InvokeOnMainThreadAsync(() => Current.JournalLocked);
                callback = $"window.DiaryJournalLocked={(guarded ? "true" : "false")};window.DiaryBuild={{year:'{year}',version:'{app.VersionString}',build:'{app.BuildString}',themedTasks:true}};" + callback;
                using var result = JsonDocument.Parse(response);
                var data = result.RootElement;
                if (data.TryGetProperty("layoutCheck", out var check))
                {
                    // The historical migratedCount can predate later edits. Only
                    // log counts for the newly verified copy and its UI response.
                    int before = check.GetProperty("count").GetInt32();
                    int loadedCount = data.GetProperty("entries").GetArrayLength();
                    if (check.GetProperty("snapshotSaved").GetBoolean() && before == loadedCount)
                        global::Android.Util.Log.Info("DiaryUpgrade",
                            $"Verified layout {app.VersionString} snapshot rows={before} loaded={loadedCount}");
                    else
                        global::Android.Util.Log.Warn("DiaryUpgrade", $"Layout {app.VersionString} safety copy unavailable.");
                }
            }
#endif
            await MainThread.InvokeOnMainThreadAsync(async () =>
            {
#if ANDROID
                var activity = Window?.Handler?.PlatformView as MainActivity ?? Platform.CurrentActivity as MainActivity;
                if (loaded && activity?.DiaryPosition is { } view)
                    callback = $"window.DiaryPosition=\"{JsonEncodedText.Encode(view)}\";" + callback;
#endif
                await paper.EvaluateJavaScriptAsync(callback);
#if ANDROID
                if (loaded)
                {
                    IsDiaryReady = true;
                    activity?.DiaryOpened();
                }
#endif
            });
        }
        catch (Exception) when (paper.Handler is null || Window is null)
        {
            // The view closed before the response. Its replacement will read the committed data.
        }
        finally
        {
            if (!forecast) transactions.Release();
        }
    }

    public async Task<bool> HandleBackAsync()
    {
        if (paper.Handler is null) return false;
        var result = await paper.EvaluateJavaScriptAsync("window.diaryBack?.() === true");
        return result?.Trim('"') == "true";
    }
}
