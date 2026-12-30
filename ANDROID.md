# PlanMyWeek for Android

The Android app packages the paper layout, typefaces and calendar locally in .NET MAUI. `src/QuoVadis` contains the mobile project and `src/Diary.Core` handles the SQLite database. The app uses the [MAUI HybridWebView](https://learn.microsoft.com/en-us/dotnet/maui/user-interface/controls/hybridwebview) messaging adapter included in the .NET 11 runtime. The browser demo has separate sample data.

## Personal edition 0.16.3 · Build 28

Choose **Personalise → Weather strip** to search for a city or use approximate location once. Weather alerts refresh while the diary is open. In **Themes & writing → Writing → My fonts & handwriting**, import a TTF or OTF, create a handwriting font or save favourites. Font sharing is optional in **Sync preferences** on both devices. Choose **Show in Focus** on a booking or weekly item to link the original to a day. Open **Unfinished Focus** to review outstanding work.

Update your existing personal installation in place. See [Iteration 16](ITERATION-16.md) for the worksheet, permissions and sync details.

## Personal edition 0.15.4 · Build 27

Hold **Today** in the portrait footer for **My Day** or tap it to return to the current week. Open the diary menu for **Plan my time**, **People & follow-ups** and **Activity & recovery**. Upgrade the existing personal app in place. The separate preview uses a different application ID. See [Iteration 15](ITERATION-15.md) for sync and recovery details.

## Personal edition 0.14.5 · Build 26

Upgrade with the existing signing identity and preserve app storage. Open the updated diary before adding **PlanMyWeek · Weekly lists** from the home screen's Widgets picker. The four built-in sections expand individually. Contact selection and voice entry use system apps. See [Iteration 14](ITERATION-14.md) for the new controls.

## Local build

Open `QuoVadis.slnx` in Visual Studio with .NET 11 and the MAUI Android tools. The release build targets ARM64 phones and x86-64 emulators. For command-line builds on Windows, set `ANDROID_HOME` to the SDK containing Android 37, add its `platform-tools` to your path and set `JAVA_HOME` to JDK 21.

```powershell
dotnet build src/QuoVadis/QuoVadis.csproj -f net11.0-android -c Release -p:AndroidSdkDirectory="$env:ANDROID_HOME" -p:JavaSdkDirectory="$env:JAVA_HOME"
./tools/Sign-Android.ps1
```

The signing script creates `artifacts/PlanMyWeek-Personal.apk` and verifies the signature. On its first run it generates a private signing identity under `%LOCALAPPDATA%\Lolliesoft\QuoVadis\Signing`. The password is protected by Windows for the current user. Keep that identity and Windows account available for future updates. Do not share the signing folder or check it into Git. The APK produced directly by the build may use a different development signature. Install the one from **artifacts**.

## Build 25 · Personal APK

Run `./tools/Update-Android.ps1 -Apk artifacts/PlanMyWeek-Personal-0.13.8-build25.apk` with the main phone connected. The update keeps the existing diary, verifies a fresh recovery copy and leaves earlier copies intact. Focus entries wrap and empty weekly lists stay compact. The separate subscription test app is `PlanMyWeek-Preview-0.13.8-Paywall-Test.apk`.

## Build 24 · Personal APK

Update in place using `./tools/Update-Android.ps1 -Apk artifacts/PlanMyWeek-Personal-0.13.7-build24.apk`. The private recovery check compares all saved entries and preferences on first open. Keep the existing installation, recovery copies and cloud pairing. Update Windows before using the new optional Phone and Email fields. Android opens the dialer or an email draft and leaves the final Call or Send action to you.

The separate `PlanMyWeek-Preview-0.13.7-Paywall-Test.apk` supports 32-bit and 64-bit ARM phones. Use **About → Manage subscription** to simulate day 5 or day 35. Purchases are simulated. Use fictional entries. The contact buttons can open real apps during the trial or a simulated subscription.

## Build 23 · Personal APK

PlanMyWeek 0.13.6 updates the signed personal installation in place. Use `./tools/Update-Android.ps1 -Apk artifacts/PlanMyWeek-Personal-0.13.6-build23.apk` with the main phone attached. The first load checks a new private recovery copy against all entries and preferences. Keep earlier backups. The test APK uses a different package and simulated purchases.

## Build 22 · Personal APK

[0.13.5](ITERATION-13.md) supports an in-place update from build 21. Use the same signing identity and package with `./tools/Update-Android.ps1 -Apk artifacts/PlanMyWeek-Personal-0.13.5-build22.apk`. Never uninstall or clear storage for an update. Verify the layout snapshot on first unlock. Keep the earlier snapshots. **Plan next week** includes an optional Sunday prompt on the Weekly review notification channel. Device reminders must be enabled in Sync Centre.

## Earlier builds

[0.12.5](ITERATION-12.md) preserves the package, schema, app data, signing identity and existing provider. Use the signed personal APK with `./tools/Update-Android.ps1`. Unlock the diary for the recovery check. Keep your installed copy and existing data if an update fails.

[0.11.5](ITERATION-11.md) keeps the existing package, schema, app data and signing identity. Install `artifacts/PlanMyWeek-Personal-0.11.5-build19.apk` with `./tools/Update-Android.ps1` and unlock the diary for the recovery check. Do not uninstall first.

Direct Google Drive requires the Android and desktop OAuth clients in one project. The Android client uses the installed signing certificate, package name and Google Play services. No OAuth JSON or desktop secret is bundled. Android requests internet access and schedules checks after opt-in. The Google account chooser opens only for a user-initiated connection. A protected session can defer automatic checks until unlock. Existing manual and folder connections are preserved until changed.

## Build 18 · Personal APK

[0.10.5](ITERATION-10.md) uses the existing package, SQLite schema and signing identity. The versioned signed copy is `artifacts/PlanMyWeek-Personal-0.10.5-build18.apk`. Update in place with `./tools/Update-Android.ps1`. On first load the app checks a build 18 recovery snapshot against the loaded diary. Never uninstall for an upgrade.

Sync starts off. Folder access uses the Android system picker. Where only individual documents are available, exchange encrypted `.pmw` files. Network state helps the user decide when to sync. Drive apps handle actual uploads and account permissions. QR pairing uses a single photo through the existing camera intent. The app stores the link key in Android secure storage, separately from diary backups.

## Build 17 · Personal APK

[0.9.5](ITERATION-9.md) uses the same Android package and signing identity as build 16. The signed versioned file is `artifacts/PlanMyWeek-Personal-0.9.5-build17.apk`. The personal APK remains independent of the subscription preview. For a USB upgrade, use the in-place update script below. On first load, compare the snapshot and loaded counts before editing. A recovery snapshot shares the phone's storage. Keep an independent encrypted copy.

The schema stays at 7. Optional details include tags, waiting contact, provider location and duration, travel lead and time zone. Portable settings include favourites, monthly and yearly payment schedules, per-date payment status, new paper options, the capture inbox and digest preferences. Use a complete backup for transfer.

## Build 16 · Personal APK

Version 0.8.5 keeps the application ID, SQLite schema 7 and notebook storage. Entry details include optional subtasks, deadlines, projects, private flags, stamps and attachment references. A first launch compares the diary and the portable recovery snapshot for this build. Use a newer signed personal APK for subsequent upgrades. Never uninstall the previous version to resolve an update error.

Use **Choose items…** from the backup comparison to restore individual additions. Scope, permissions, limitations and the holiday dataset are described in the [release guide](ITERATION-8.md). New photo and contact tools delegate picking to Android. The file provider grants temporary access to an individually selected file in the app cache.

## Build 15 · Personal APK

[0.7.5](ITERATION-7.md) uses schema 7. Opening an existing build 14 database saves and verifies a private pre-upgrade copy. Each page is stored in a dedicated SQLite row, with the original portable representation checked inside the transaction. The first UI load verifies another copy. The alarm service and widget readers can safely initiate the upgrade before the first UI load.

Use the signed personal APK from the artifacts directory for an in-place upgrade. Version numbers can change independently of the Android package name. Only test replacement restores on an isolated installation.

## First launch and Recent apps

The guided tour appears once on a fresh installation after the diary opens. An upgrade keeps the existing diary and skips the welcome. **About → Replay guided tour** and **Menu → Guided tour** both open the complete guide. Use a separate test device or a clean emulator to check the first launch. Never clear a personal diary to test this.

After a Release build, run `node tests/recents-manifest.cjs` to check the twelve colour schemes and the Android share destination. The browser checks in `tests/help-ui.cjs` and `tests/theme-task-ui.cjs` use sample data.

On a Galaxy, switch from Soft Blush to Neon Synth in **Themes & writing**. Return to the diary, then check the icon above its card in Recent apps. Confirm there is one card and that it reopens to the same week, tab and hours. Repeat with Ocean Blue, including a cold launch, a widget tap, sharing text and a reminder. With fingerprint lock enabled or in split screen, PlanMyWeek updates the task description in place. A launcher that uses the underlying activity icon may show the new colour only on the next fresh launch in those cases.

## Install or update over USB

For an existing installation on one phone, use `./tools/Update-Android.ps1` after signing. The updater checks the original install date, verifies the installed APK against the release, opens PlanMyWeek and looks for the count-only first-load check in Android’s recent log. Repeating the command on the same build skips installation. The original check may have aged out of the log.

With the phone connected and authorized for USB debugging, the following installs the signed build on the single physical device. Select **PlanMyWeek** in the app drawer to launch.

```powershell
adb -d install -r artifacts/PlanMyWeek-Personal.apk
```

Keep the same package ID and signing key for every update. If Android reports an incompatible signature, stop and check the signing identity. **Uninstalling the app or clearing its storage can erase your entries and private snapshots.**

[Version 0.6.5 (build 13)](ITERATION-6.md) makes a verified private recovery copy before upgrading to schema 6. The transaction validates all records before and after moving old Phone and Email items into Notes. A failed snapshot or mismatch stops the upgrade. First load checks a second copy. Android logs counts only. Keep an independent backup outside the app.

[Version 0.6.6 (build 14)](ITERATION-6.6.md) retains schema 6. First load verifies a fresh private recovery copy for this version. Earlier copies stay in place. The update script checks the installed APK against the signed file, compares the original installation date and looks for a matching row count in the first-load log.

In portrait, Sunday appears only on **Fri–Sun**. Both tabs share the same weekly entries and scroll positions. Swipe vertically inside **To do** or **Notes** to scroll just that list. The **+** button adds an item, the checkbox marks it done and the text opens the editor. Tap a heading to fold or open that list. Tap its count to see all items. Phone and Email begin folded. Use the arrow beside **Journal** to collapse or expand the area. Rotation preserves the position of the shared schedule. Landscape shows a Sunday strip below Monday through Saturday. Tap Sunday for the full day. Print keeps seven full columns for handwriting and long Sundays.

## Back up or restore

Open **☰ → Backup & restore → Save backup** and choose a private location in Android's file picker. The JSON file includes all diary years, entries, repeats, carried items, imported events, reminder settings, vacations and appearance preferences. Anyone with access to the file can read it. Device sync is configured separately.

**Restore from backup** checks the file and shows its entry count before asking for confirmation. **Merge keeps local conflicts. Replace all replaces the whole diary and its settings.** Save a separate backup of your current diary first if you want to keep both versions. The app takes a private snapshot before replacing data in a transaction and recalculates future reminders. The backup size limit is 64 MiB.

## Encrypted automatic backups

1. Open **☰ → Automatic backups**. Choose **Daily** or **Weekly**, a local time and, for weekly copies, a weekday. The initial schedule is off and set to 9 pm daily.
2. Turn on **Automatic backups**. Choose a dedicated folder in [Android’s folder picker](https://developer.android.com/training/data-storage/shared/documents-files) and confirm a backup password of 12–256 characters. Keep the password somewhere separate from the phone. Earlier copies still need their original password after a password change.
3. Tap **Back up now** and check **Backup history** for the new copy. You can also use this button with scheduling off. A folder on the phone protects against accidental changes. Keep an independent copy elsewhere in case the phone is lost.

Each encrypted `.qvb` file contains the same diary data as a manual JSON backup, with the same 64 MiB limit on the underlying archive. The automatic schedule, folder permission, lock settings, undo history and deleted appointment and list records stay local. Saved notebook pages include their versions and recoverable page deletions. The app encrypts each file with AES-256-GCM and stores a password-derived key in [MAUI SecureStorage](https://learn.microsoft.com/en-us/dotnet/maui/platform-integration/storage/secure-storage). A replacement phone needs the original password.

**Keep backups** applies to the last 3, 7 or 14 verified copies in the current folder, including manual `.qvb` copies. The default is 7. After verifying a new file, the app removes only older files that this installation created and that still match its recorded contents. Changing folders starts a new history and leaves the previous files in place. Manually exported JSON files are separate and remain readable without a password.

**Restore** by selecting a copy in **Backup history** or choosing **☰ → Backup & restore → Open encrypted backup** to browse for a `.qvb` file. Check the entry count before confirming. This replaces the full diary, including diary settings, and recalculates reminders. To recover only a deleted entry, use **Recently deleted** instead.

Android can delay [inexact alarms](https://developer.android.com/develop/background-work/services/alarms) and background work. Reopen the app after a force-stop. A failed scheduled write normally retries in about two hours. If a warning appears, check free space and folder access, reselect the folder if it moved, then try **Back up now**. For a cloud-backed folder, check the provider separately to confirm that the file has synced.

## Undo and Recently deleted

After saving, moving, checking off, deleting, importing, carrying or restoring entries, tap **Undo** in the message. **Redo** reverses that action. The menu keeps the last change available for up to ten minutes in the current session. A new entry change replaces it. Undo leaves reminder delivery records and preferences alone.

Use **☰ → Recently deleted** for items deleted since this update. Select one or more items, review their original destinations and tap **Restore**. A conflicting entry must be moved first. A batch either restores in full or leaves the diary unchanged. Restoring a single occurrence rejoins its original series when possible. If the series is gone or changed, that date returns as a standalone appointment.

Items expire 30 days after deletion. This history stays on the phone. A full backup restore keeps that history and clears the previous undo action.

## Using the diary

- Tap **Today** to open the current week with today highlighted. The diary starts on Monday, 21 December 2026. Appointments can start at any minute from 5 am to 11:59 pm and end by midnight. Tap a half-hour, then type the hour and minute or choose a shortcut.
- Scrolling stops with midnight at the bottom. On a late start the diary fills the screen with the preceding hours. If you scroll to the end and then rotate the phone or collapse the weekly lists, midnight stays in view.
- Tap a time to add an appointment. Change its date or time to reschedule, or choose a daily, weekly, monthly or yearly repeat. Tap a **Focus** box to keep several items on the same day.
- Open **Year** for the Year in View spread. Use **☰ → Diary years** to revisit another year. Search the diary to find an entry across years.
- Open **☰ → Weekly sections** to choose any combination of To do, Notes, Phone and Email. Both portrait tabs share the lists and scroll positions.
- In **☰ → Themes & writing**, choose System, Light or Dark, a colour scheme, a cover and a typed or handwritten font. **☰ → About** shows the installed version, build and studio credit.

## Diary tools

Open **☰ → Diary tools** to use the following features.

### Carry forward

Enable **Carry forward** and choose which unfinished Focus, To do, Notes, Phone and Email items to include. Review the selection for the displayed week and confirm the move. Focus items can go to the same weekday next week or to Monday. The originals stay marked in the old week. Completed and already carried items stay behind. Enabling the option never moves items automatically.

### Holidays & vacation

Portrait uses teal holiday labels and an orange Today marker. Choose the holiday colour while holding the phone in the orientation you want to customize. Landscape and print share the original holiday colour setting. The daily Focus boxes show Canadian and US observances and seasonal dates. Mark a personal vacation by choosing the first and last dates. Removing the range keeps diary entries intact.

### Calendar import

1. Select **Phone calendar** for a read-only Android calendar request, or select an `.ics` file through the system picker (UTF-8, up to 4 MiB).
2. Choose a date range of up to 12 months and review the event list. All-day events become Focus items. Timed events keep their local start time. The review flags duplicates, occupied slots, times outside diary hours and titles outside the 1–80 character limit.
3. Check the events you want and tap **Import**. Each occurrence becomes a separate diary entry. Subsequent edits stay in the diary. The source calendar is unchanged.

The preview accepts up to 2,000 events. Split large calendars into shorter date ranges. The file reader handles floating times, UTC, recognized time zones and common daily, weekly, monthly and yearly recurrences. Check the preview for skipped events, especially with complex recurrence rules.

### Export to PDF

Choose **This week** or **Year in View**, then Letter or A4. Turn off **Include personal entries** for blank writing space. The output uses the visible weekly sections and light paper. Tap **Print or save PDF**, select **Save as PDF** in Android's print dialog, check landscape orientation and choose where to save. Use a JSON backup for a restorable diary.

### Android widgets

Choose **Today**, **This week**, **Focus**, **To do** or **Upcoming**. Turn on privacy to show counts and hide entry text. These settings apply to all copies of the PlanMyWeek widget. Add the widget from the app on supported launchers, or long-press a blank part of the home screen and select **Widgets → PlanMyWeek**. Tap the widget to return to today. The diary refreshes widgets after changes and requests a 30-minute refresh interval from Android. Android can delay background updates.

## Fingerprint lock

The lock starts off. On Android 11 or later, set a PIN, pattern or password in Android settings and enrol a fingerprint if you want to use one. Open **☰ → Fingerprint lock**, enable **Use fingerprint** and confirm in the [Android authentication prompt](https://developer.android.com/identity/sign-in/biometric-auth). Android accepts a strong biometric or the phone’s screen lock. Anyone who can authenticate with those methods can open the diary. PlanMyWeek receives the result, never the fingerprint or PIN.

Choose **Immediately**, **After 1 minute** (default), **After 5 minutes** or **After 15 minutes**. Leaving the app covers the page straight away. A quick return within the selected delay reveals the same page and draft. After the delay, a cold start or **Lock diary now**, tap **Unlock diary** or **Use phone screen lock**. A reminder or widget tap waits for authentication before opening the requested page. If you remove the phone’s screen lock, set one up again in Android settings to regain access.

With diary lock enabled, **Hide reminder details** and **Private widget** start on. Alerts say “Diary reminder” and widgets show counts. The separate Android widget privacy switch still hides details when enabled. Android asks you to confirm before you weaken these protections, extend the delay or disable the lock. The app also requests [screenshot and screen-sharing protection](https://developer.android.com/security/fraud-prevention/activities) for its window while diary lock is enabled.

These controls protect access to this app on this phone. Restoring a backup leaves the device’s lock settings in place. Keep exported JSON and PDFs private and retain your separate password for encrypted backups.

## Local reminders

On Android 13 and later, allow notifications when the diary first opens. If you decline, you can still write in the diary and return to **☰ → Reminders → Notification settings** later. **Send test** checks Android delivery without adding a diary entry.

Android has separate channels for Focus alerts and the Monday review. When details are visible, Focus alerts include the entry text, subject to Android’s lock-screen privacy settings. Reviews list only the category names. Tapping an alert opens the entry or weekly page, waiting for any draft to be saved or closed.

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
node tests/recovery-ui.cjs
dotnet run --project tests/Notice.Tests
node tests/planning-ui.cjs
node tests/search-writing-ui.cjs
node tests/android-tools-ui.cjs
node tests/help-ui.cjs
```

The calendar parser tests run without Android. The reminder UI test uses Chrome and playwright-core with a simulated native bridge. Use a test device or emulator for practice entries and restore checks.

1. Upgrade a populated 0.2.3 diary in place. Check existing items under Focus and verify a saved appointment, weekly list and reminder settings after relaunch.
2. Check 5 AM and 11:30 PM on Sunday. Move an appointment, repeat it, then review unfinished items. Confirm selected items appear once next week and completed items stay behind.
3. Import a small calendar twice and check the duplicate warnings. Save a PDF and a JSON backup. On the test device, restore the backup and compare entries and preferences.
4. Check widget privacy, tap-through, Android Back, keyboard visibility, both orientations and both halves of Year in View. For alarm delivery checks, see [iteration 2](ITERATIONS.md).

## iPhone target

The solution enables `net11.0-ios` on macOS, or with `-p:IncludeIos=true` for a paired build. The iOS project shares the diary pages and storage. It still needs compilation, signing and testing with a Mac and Xcode.
