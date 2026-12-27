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

Keep the same package ID and signing key for every update. If Android reports an incompatible signature, stop and check the signing identity. **Uninstalling the app or clearing its storage can erase your entries and private snapshots.**

Version 0.3.3 keeps the same SQLite tables and entry keys as 0.3.2. On first load it compares the entries and preferences returned to the screen with a second read in the same transaction. It saves a verified recovery copy inside the app, leaves earlier copies intact and records only counts in the Android log. If the file cannot be saved, the diary remains available and the copy is retried on the next load. Keep an independent backup outside the app as well.

In portrait, Sunday appears only on **Fri–Sun**. Both tabs share the same weekly entries and scroll positions. Swipe vertically inside **To do** or **Notes** to scroll just that list. The **+** button adds an item, the checkbox marks it done and the text opens the editor. Tap the list title to see all items. Tap **Weekly lists** to collapse or expand the area. Rotation preserves the position of the shared schedule. Landscape and PDF keep the original Sunday strip.

## Back up or restore

Open **☰ → Backup & restore → Save backup** and choose a private location in Android's file picker. The JSON file includes all diary years, entries, repeats, carried items, imported events, reminder settings, vacations and appearance preferences. Anyone with access to the file can read it. There is no automatic cloud sync.

**Restore from backup** checks the file and shows its entry count before asking for confirmation. **Restore replaces the whole diary and its settings.** Save a separate backup of your current diary first if you want to keep both versions. The app takes a private snapshot before replacing data in a transaction and recalculates future reminders. The backup size limit is 16 MiB.

## Using the diary

- Tap **Today** to open the week and page containing the highlighted date. The diary starts on Monday, 21 December 2026. Scroll the schedule vertically from 5 AM to midnight. Every day, including Sunday, has half-hour starts from 5 AM through 11:30 PM.
- Scrolling stops with midnight at the bottom. On a late start the diary fills the screen with the preceding hours. If you scroll to the end and then rotate the phone or collapse the weekly lists, midnight stays in view.
- Tap a time to add an appointment. Change its date or time to reschedule, or choose a daily, weekly, monthly or yearly repeat. Tap a **Dominant** box to keep several items on the same day.
- Open **Year** for the Anno-Planning spread. Use **☰ → Diary years** to revisit another year. Search the diary to find an entry across years.
- Open **☰ → Weekly sections** or tap the sliders next to **Weekly lists**. Phone and Email start hidden in portrait unless the week has saved visibility settings. Turning a list back on reveals its saved items. Portrait choices are stored separately and leave the landscape and print layout intact. A Monday review temporarily reveals filled hidden lists for that week.
- In **☰ → Themes & writing**, choose System, Light or Dark, a colour scheme, a cover and a typed or handwritten font. **☰ → About** shows the installed version, build and studio credit.

## Diary tools

Open **☰ → Diary tools** to use the following features.

### Carry forward

Enable **Carry forward** and choose which unfinished Dominant, Phone, Email, To do and Notes items to include. Review the selection for the displayed week and confirm the move. Dominant items can go to the same weekday next week or to Monday. The originals stay marked in the old week. Completed and already carried items stay behind. Enabling the option never moves items automatically.

### Holidays & vacation

Portrait uses teal holiday labels and an orange Today marker. Choose the holiday colour while holding the phone in the orientation you want to customize. Landscape and print share the original holiday colour setting. The daily Dominant boxes show Canadian and US observances and seasonal dates. Mark a personal vacation by choosing the first and last dates. Removing the range keeps diary entries intact.

### Calendar import

1. Select **Phone calendar** for a read-only Android calendar request, or select an `.ics` file through the system picker (UTF-8, up to 4 MiB).
2. Choose a date range of up to 12 months and review the event list. All-day events become Dominant items. Timed events keep their local start time. The review flags duplicates, occupied slots, times outside the half-hour grid and titles outside the 1–80 character limit.
3. Check the events you want and tap **Import**. Each occurrence becomes a separate diary entry. Subsequent edits stay in the diary. The source calendar is unchanged.

The preview accepts up to 2,000 events. Split large calendars into shorter date ranges. The file reader handles floating times, UTC, recognized time zones and common daily, weekly, monthly and yearly recurrences. Check the preview for skipped events, especially with complex recurrence rules.

### Export to PDF

Choose **This week** or **Anno-Planning**, then Letter or A4. Turn off **Include personal entries** for blank writing space. The output uses the visible weekly sections and light paper. Tap **Print or save PDF**, select **Save as PDF** in Android's print dialog, check landscape orientation and choose where to save. Use a JSON backup for a restorable diary.

### Android widgets

Choose **Today**, **This week** or **Dominant**. Turn on privacy to show counts and hide entry text. These settings apply to all copies of the Quo Vadis widget. Add the widget from the app on supported launchers, or long-press a blank part of the home screen and select **Widgets → Quo Vadis**. Tap the widget to return to today. The diary refreshes widgets after changes and requests a 30-minute refresh interval from Android. Android can delay background updates.

## Local reminders

On Android 13 and later, allow notifications when the diary first opens. If you decline, you can still write in the diary and return to **☰ → Reminders → Notification settings** later. **Send test** checks Android delivery without adding a diary entry.

Android has separate channels for Dominant alerts and the Monday review. Dominant alerts include the entry text, subject to Android’s lock-screen privacy settings. Reviews list only the category names. Tapping an alert opens the entry or weekly page, waiting for any draft to be saved or closed.

The shared reminder rules use local time. Android keeps one pending alarm for the next deadline. The receiver reads the latest diary, posts any due alerts, records delivered slots and schedules the next deadline. The app recalculates after writes, launch, reboot, an app update, clock and time-zone changes. After a manual force-stop, reopen the diary. The calendar uses [Android exact alarms](https://developer.android.com/develop/background-work/services/alarms) for appointment timing. If precise scheduling is unavailable, the settings screen warns about possible delays. Delayed morning reminders expire after two hours and appointment alerts expire 15 minutes after the start.

Deadline alarms use [foreground broadcast priority](https://developer.android.com/reference/android/content/Intent#FLAG_RECEIVER_FOREGROUND) to avoid waiting behind other apps’ background work. The receiver posts notifications without opening the diary.

## Verify

```powershell
dotnet run --project tests/Diary.Core.Tests
dotnet run --project tests/Calendar.Tests
node tests/calendar.test.cjs
node tests/reminders-ui.cjs
node tests/iteration3-ui.cjs
node tests/portrait-ui.cjs
node tests/midnight-ui.cjs
```

The calendar parser tests run without Android. The reminder UI test uses Chrome and playwright-core with a simulated native bridge. Use a test device or emulator for practice entries and restore checks.

1. Upgrade a populated 0.2.3 diary in place. Check existing items under Dominant and verify a saved appointment, weekly list and reminder settings after relaunch.
2. Check 5 AM and 11:30 PM on Sunday. Move an appointment, repeat it, then review unfinished items. Confirm selected items appear once next week and completed items stay behind.
3. Import a small calendar twice and check the duplicate warnings. Save a PDF and a JSON backup. On the test device, restore the backup and compare entries and preferences.
4. Check widget privacy, tap-through, Android Back, keyboard visibility, both orientations and both halves of Anno-Planning. For alarm delivery checks, see [iteration 2](ITERATIONS.md).

## iPhone target

The solution enables `net11.0-ios` on macOS, or with `-p:IncludeIos=true` for a paired build. The iOS project shares the diary pages and storage. It still needs compilation, signing and testing with a Mac and Xcode.
