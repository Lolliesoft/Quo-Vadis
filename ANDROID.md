# Quo Vadis for Android

The Android app packages the paper layout, typefaces and calendar locally in .NET MAUI. `src/QuoVadis` contains the mobile project and `src/Diary.Core` handles the SQLite database. The app uses the [MAUI HybridWebView](https://learn.microsoft.com/en-us/dotnet/maui/user-interface/controls/hybridwebview) messaging adapter included in the .NET 11 runtime. The browser demo has separate sample data.

## Local build

Open `QuoVadis.slnx` in Visual Studio with .NET 11 and the MAUI Android tools. The release build targets ARM64 phones and x86-64 emulators. For command-line builds on Windows, set `ANDROID_HOME` to the SDK containing Android 37, add its `platform-tools` to your path and set `JAVA_HOME` to JDK 21.

```powershell
dotnet build src/QuoVadis/QuoVadis.csproj -f net11.0-android -c Release -p:AndroidSdkDirectory="$env:ANDROID_HOME" -p:JavaSdkDirectory="$env:JAVA_HOME"
./tools/Sign-Android.ps1
```

The signing script creates `artifacts/QuoVadis-2027.apk` and verifies the signature. On its first run it generates a private signing identity under `%LOCALAPPDATA%\Lolliesoft\QuoVadis\Signing`. The password is protected by Windows for the current user. Keep that identity and Windows account available for future updates. Do not share the signing folder or check it into Git. The APK produced directly by the build may use a different development signature. Install the one from **artifacts**.

## Install or update over USB

With the phone connected and authorized for USB debugging, the following installs the signed build on the single physical device. Select **Quo Vadis** in the app drawer to launch.

```powershell
adb -d install -r artifacts/QuoVadis-2027.apk
```

Keep the same package ID and key for updates. If an update reports an incompatible signature, check the signing identity before taking any other action. Removing the existing app or clearing its data can erase the diary. There is no export or sync in this version.

## Local reminders

Version 0.2.3 upgrades the SQLite database in place. Each existing daily or monthly priority becomes the first item in its list. On Android 13 and later, allow notifications when the diary first opens. If you decline, you can still write in the diary and return to **⋮ → Reminders → Notification settings** later. **Send test** checks Android delivery without adding a diary entry.

Android has separate channels for priority alerts and the Monday review. Priority alerts include the entry text, subject to Android’s lock-screen privacy settings. Reviews list only the category names. Tapping an alert opens the entry or weekly page, waiting for any draft to be saved or closed.

The shared reminder rules use local time. Android keeps one pending alarm for the next deadline. The receiver reads the latest diary, posts any due alerts, records delivered slots and schedules the next deadline. The app recalculates after writes, launch, reboot, an app update, clock and time-zone changes. After a manual force-stop, reopen the diary. The calendar uses [Android exact alarms](https://developer.android.com/develop/background-work/services/alarms) for appointment timing. If precise scheduling is unavailable, the settings screen warns about possible delays. Delayed morning reminders expire after two hours and appointment alerts expire 15 minutes after the start.

Deadline alarms use [foreground broadcast priority](https://developer.android.com/reference/android/content/Intent#FLAG_RECEIVER_FOREGROUND) to avoid waiting behind other apps’ background work. The receiver posts notifications without opening the diary.

## Verify

```powershell
dotnet run --project tests/Diary.Core.Tests
node tests/calendar.test.cjs
node tests/reminders-ui.cjs
```

The reminder UI test uses Chrome and playwright-core with a simulated native bridge. Use a test device or emulator for practice entries. Write a timed appointment with Priority enabled, save a weekly item, and check off a second one. Carry unfinished items forward. Confirm the first item appears once in the same category next week and the checked item stays behind. Close and relaunch the app, then revisit the dates. Check Android Back, keyboard visibility, portrait and landscape, and both ends of the 2027 year planner. For alarm delivery checks, see [iteration 2](ITERATIONS.md).

## iPhone target

The solution enables `net11.0-ios` on macOS, or with `-p:IncludeIos=true` for a paired build. The iOS project shares the diary pages and storage. It still needs compilation, signing and testing with a Mac and Xcode.
