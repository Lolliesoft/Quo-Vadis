using Diary.Core;
using Microsoft.Extensions.DependencyInjection;
using AndroidSettings = Microsoft.Maui.Controls.PlatformConfiguration.AndroidSpecific;

namespace QuoVadis;

public static class MauiProgram
{
    public static MauiApp CreateMauiApp()
    {
        var builder = MauiApp.CreateBuilder().UseMauiApp<App>();
        builder.Services.AddSingleton(_ =>
        {
            var path = Path.Combine(FileSystem.Current.AppDataDirectory, "diary.db3");
#if ANDROID
            DiaryPage.PrepareWelcome(path);
#endif
            return new DiaryStore(path);
        });
#if ANDROID
        builder.Services.AddSingleton<AndroidReminders>();
#endif
        return builder.Build();
    }
}

public sealed class App : Application
{
    private readonly DiaryStore store;

    public App(DiaryStore store)
    {
        UserAppTheme = AppTheme.Light;
        // The MAUI default is Pan even when the Android activity declares AdjustResize.
        AndroidSettings.Application.SetWindowSoftInputModeAdjust(this, AndroidSettings.WindowSoftInputModeAdjust.Resize);
        this.store = store;
    }

    protected override Window CreateWindow(IActivationState? activationState) =>
        new(new DiaryPage(store));
}
