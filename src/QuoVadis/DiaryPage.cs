using System.Globalization;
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
        if (string.IsNullOrEmpty(message) || message.Length > 8192) return;
        var split = message.IndexOf(':');
        if (split < 1 || !int.TryParse(message.AsSpan(0, split), NumberStyles.None,
            CultureInfo.InvariantCulture, out int id)) return;

        await transactions.WaitAsync();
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
            await MainThread.InvokeOnMainThreadAsync(async () =>
            {
                await paper.EvaluateJavaScriptAsync(callback);
#if ANDROID
                if (loaded)
                {
                    IsDiaryReady = true;
                    if (Platform.CurrentActivity is MainActivity activity) activity.DiaryOpened();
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
            transactions.Release();
        }
    }

    public async Task<bool> HandleBackAsync()
    {
        if (paper.Handler is null) return false;
        var result = await paper.EvaluateJavaScriptAsync("window.diaryBack?.() === true");
        return result?.Trim('"') == "true";
    }
}
