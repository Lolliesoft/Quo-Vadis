# PlanMyWeek for Windows

This is the permanently unlocked personal edition. It shares the planner, fonts, local SQLite engine and encrypted sync format with the Android app. It is an unsigned development build. No store or subscription sign-in is needed.

## Personal edition 0.16.3 · Build 28

Choose **Personalise → Weather strip** to search for a city or use approximate location once. Weather alerts refresh while the diary is open. In **Themes & writing → Writing → My fonts & handwriting**, import a TTF or OTF, create a handwriting font or save favourites. Font sharing is optional in **Sync preferences** on both devices. Choose **Show in Focus** on a booking or weekly item to link the original to a day. Open **Unfinished Focus** to review outstanding work.

Keep the existing user data folder when updating. The worksheet prints to a normal PDF. Use a JPG, PNG or WebP image of the completed worksheet. Both devices should run build 28 before using the new fields.

## Personal edition 0.15.4 · Build 27

Open **Plan my time** for working hours, suggested appointment times and week templates. **My Day** shows calls, deadlines and remaining availability. Use **People & follow-ups** for contact history and **Activity & recovery** for a previous week's entries. In Sync Centre the automatic removal review threshold starts at five. Undoing the last incoming sync pauses sync on that computer until you resume it.

The Windows update uses the same diary and Google Drive connection. Update both personal installations before editing new fields. See [Iteration 15](ITERATION-15.md) for details.

## Personal edition 0.14.5 · Build 26

Open **Desktop tools → Weekly companion** for a resizable agenda and lists window. Pin it to keep it on top. Use **Win + H** for dictation while a text field is active. The system contact picker depends on the contacts available to Windows. You can always enter a phone number or email address yourself.

Use **Compare my devices** in the sync centre to check the most recently shared versions of the diary. Update both devices before using new task or appointment details. See [Iteration 14](ITERATION-14.md) for the planning and recovery controls.

## Personal edition 0.13.8 · Build 25

Focus entries wrap in the weekly spread, Sunday strip and Year in View. Select the box to read the full list. An empty weekly list shows its name, count and **+** button. Adding an item restores the arrow for expanding or collapsing the list.

## Personal edition 0.13.7 · Build 24

Phone and Email accept a separate optional number or address. Select the handset or paper plane to pass only that destination to the app associated with TEL or MAILTO in Windows. Select the text to edit. Update both devices before syncing new contact fields. Monday review opens Mon–Thu. The left corner of the current week is torn. Scroll the shared schedule for earlier or later Sunday hours, or select Sunday’s date to open its full day.

The coral dot next to the menu means changes need review. Open **Sync Centre → Review changes** to compare versions and choose which to keep. Keep both is available for some entries.

## Personal edition 0.13.5 · Build 22

Open **My Diaries** to browse covers and **Plan next week** to review unfinished items. **Reading & motion** and **Weather strip** apply just to this device. Sunday prompts require desktop notifications and the app running, including in the tray. The optional weather service uses your selected coordinates. The commercial development service is separate from this package.

## Start on a PC

1. Use 64-bit Windows with the .NET 10 Desktop Runtime and Microsoft Edge WebView2 Runtime installed. Windows 11 with Windows Hello configured is required for opening private entries and locking a journal.
2. Extract the whole Windows ZIP into a folder that you trust. Run **PlanMyWeek.exe** there. Keep the adjacent folders and libraries together.
3. The PC starts with its own empty diary. It saves in `%LOCALAPPDATA%\PlanMyWeek`. Replacing the program folder leaves the diary in that directory. Leave **Launch when I sign in** off until the program is in a permanent location.

## Keep a phone and PC in sync

Before pairing or changing the connection, make a separate backup on each device. Keep the recovery code private and separate from the encrypted files. **Already paired?** Keep the existing diary and recovery code. Open **Sync Centre** on each device to check the connection, choose the collections to share and manage automatic sync. Creating a new diary gives it a separate recovery code.

### Direct Google Drive

The personal build needs a Google OAuth **Desktop app** client for Windows and the Android app registration in the same Google Cloud project. Enable the Drive API for that project and add the intended Google account as a test user if required. Download the desktop client JSON into a private location outside the repository and the Drive folder. A web client or service account file cannot be used. See [Google's desktop app authorization guide](https://developers.google.com/identity/protocols/oauth2/native-app).

1. On the device with the latest entries, open **Sync Centre** and connect to Google Drive. Finish a sync before connecting the second device. For a new pairing, use the recovery code from the first device to join on the second.
2. On Windows, choose the desktop client JSON when prompted and authorize PlanMyWeek in your browser. Sign in to the same Google account on both devices. Windows uses a temporary loopback callback and PKCE for sign-in. PlanMyWeek requests [access to its own Drive files](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) through `drive.file`.
3. Check the selected collections and the last successful sync on **both** devices. Leave the older encrypted files in place. If a conflict appears, review the two versions before resuming.

The desktop credentials and refresh token are protected locally with Windows DPAPI. Disconnecting removes the local grant and keeps the diary on this PC. To remove access for all devices, use your Google Account's connected apps settings. If Google sign-in expires, reconnect from **Sync Centre**. The app never opens a sign-in window during background checks.

### Provider folders and file exchange

For a folder shared through OneDrive or Google Drive for desktop, select a dedicated empty folder on the first device. Sync once, wait for the provider to upload the encrypted file and pair the other device with the recovery code and corresponding folder. The provider handles upload and download. Keep the folder available locally. PlanMyWeek can check a paired folder automatically while running.

When the phone's picker offers only individual files, ordinary file exchange requires opening the latest encrypted `.pmw` file, syncing and saving the next file. The optional **USB** transfer is for an already paired Samsung and a Windows computer with the Android SDK installed. It requires the phone to authorize this PC for [Android Debug Bridge](https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/docs/user/adb.1.md), which gives the PC broad debugging access. Only use it on your own trusted computer. Turn on the USB option on both devices. Transfer requires a cable, one authorized Samsung, an existing matching encrypted phone revision and the SDK's `platform-tools\adb.exe` under `Program Files (x86)\Android\android-sdk`. Windows can then share encrypted revisions with the phone and its existing provider folder. The phone cannot receive these updates over Wi-Fi using USB transfer. Direct Google Drive works without the cable.

### While the PC is running

With automatic sync enabled, PlanMyWeek checks for changes while open. **Desktop settings → Keep running in the system tray** lets it check about every two minutes while minimized or closed to the tray. A save or network reconnection brings the next check forward. An active editor, a protected session requiring Windows Hello, a paused connection or unresolved conflicts can delay a check. Exit from the tray to stop all background work. **Launch when I sign in** starts the app with Windows.

To avoid duplicate alerts, disable reminders for this PC in **Sync Centre**. To receive them here, enable both reminders for this PC and Windows notifications in **Desktop settings**. These choices are local to this computer.

The PC protects its local sync secret using Windows DPAPI for the current user. The normal working diary and WebView drafts are local files, not an encrypted vault. Keep your Windows account private. The app uses Windows Hello for protected entries and a locked journal. Minimize or close the window when leaving your desk. A manual JSON backup contains your writing in plain text. Keep it private. Backups from Android can be reviewed, merged or replaced through **All tools → Backup & restore**. Replacement requires explicit confirmation.

## Using the desk

- **Weekly planner** shows Monday through Saturday above a Sunday strip. Select Sunday for the whole day. The previous and current months sit above the four collapsible weekly lists. Phone and Email start folded. Select a heading to open or fold a list and its count to see all entries. Appointments can start at any minute from 05:00 to 23:59. Scroll with the mouse wheel. Drag a single appointment to a free time, or hover over a week arrow until the page turns and drop it in another week. Hold **Ctrl** when dropping to make a copy. Open a repeating appointment to choose which dates to change.
- Point at a public appointment and press **Ctrl+C**. Turn weeks if needed, point at an empty time and press **Ctrl+V**. This internal copy stays in the app.
- Drag a JPEG or PNG up to 16 MB or a PDF up to 4 MB onto a time. Check the attachment in the editor, then save or cancel. The Windows PDF attachment action saves a copy to a destination you choose.
- **Pin weekly lists** opens an always-on-top To do, Notes, Phone and Email window for the displayed week. Switch tabs, double-click a row to edit in the diary, or choose **+ Add**. Private items are omitted.
- **Desktop tools** opens floating views for the mini planner, Today, Upcoming and this week’s To do list. Pin individual Notes or week stickers from different weeks. Each stays above other applications until closed. Double-click a row to use the diary editor. Closing a floating window leaves its entries in place.
- **Split notebook** opens public pages beside your diary. Choose another page to add a tab. Drag the divider or focus it and use the arrow keys to change the width. **Edit page** opens the regular editor. **Pin note** keeps the page text visible above other applications. Private pages and journals stay out of these previews.
- For a quick overview away from the main window, enable **Keep running in the system tray** and **Show agenda in the tray menu** in Desktop settings. Right-click the tray icon to see upcoming public appointments and unfinished Focus items for today. Turn off the agenda and close pinned windows before screen sharing.
- On wider windows the day panel shows Focus items, appointments and the next reminder times. The panel collapses as space gets tighter. **F11** hides the navigation to give the spread the full window.
- In **Desktop settings**, enable general Windows reminders, running in the tray or launching at sign-in independently. All three start off. Reminders run while PlanMyWeek is open, including in the tray. Windows notification and focus settings can affect delivery. Right-click the tray icon to exit.
- **Print** previews the current spread, Year in View or a year. Choose the refill size, visible entries and ink. Use the Windows print preview for paper or a PDF. Check one sheet at actual size before printing a full refill.

| Shortcut | Action |
| --- | --- |
| Ctrl+N | Open a new entry on the selected day |
| Ctrl+Alt+N | Open Quick add from another app while PlanMyWeek is running. Enable Quick capture in Desktop settings first. Finish an open edit before using it. |
| Ctrl+S | Save an entry or notebook page |
| Ctrl+F | Search the diary |
| Ctrl+B / Ctrl+J | Open Notebook or the daily journal |
| Ctrl+P | Print or save PDF |
| Ctrl+Z | Undo a diary change outside the editor |
| Alt+Left / Alt+Right | Turn weeks |
| Home | Today |
| F11 | Toggle full-screen focus mode |

## Build and test

Use a Windows x64 PC with the .NET 10 or newer SDK. From PowerShell in the repository root run the following commands.

```powershell
dotnet build src/PlanMyWeek.Windows
node tests/desktop10-ui.cjs
node tests/desktop12-ui.cjs
.\tools\Build-Windows.ps1
```

The UI test uses Playwright Core and local Chrome. The packaging script publishes the client in a fresh directory under `artifacts`, runs **PlanMyWeek.exe --self-test** in an isolated temporary profile and creates the Windows ZIP only on success. The tests cover WebView2, SQLite persistence, draft protection, Windows-protected secrets, PKCE request validation, reminder preferences, locked background access, automatic folder sync, pause, offline edits, restart and a simulated USB transfer. No live sign-in, provider folder, USB device, personal diary, startup registry change or notification is used.

Physical printer output, Windows Hello authentication, provider upload and download, tray notifications and launch at sign-in require an interactive test on a configured computer. Android-specific widgets, contact integration, automatic backup scheduling and Android device calendar access remain on the phone.
