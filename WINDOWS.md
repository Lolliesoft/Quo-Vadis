# PlanMyWeek for Windows

This is the permanently unlocked personal edition. It shares the planner, fonts, local SQLite engine and encrypted sync format with the Android app. It is an unsigned development build. No store or subscription sign-in is needed.

## Start on a PC

1. Use 64-bit Windows with the .NET 10 Desktop Runtime and Microsoft Edge WebView2 Runtime installed. Windows 11 with Windows Hello configured is required for opening private entries and locking a journal.
2. Extract the whole Windows ZIP into a folder that you trust. Run **PlanMyWeek.exe** there. Keep the adjacent folders and libraries together.
3. The PC starts with its own empty diary. It saves in `%LOCALAPPDATA%\PlanMyWeek`. Replacing the program folder leaves the diary in that directory. Leave **Launch when I sign in** off until the program is in a permanent location.

## Connect the phone and computer

Before first pairing, make a separate backup of each diary. On the device with your existing entries, open **Devices & sync** and create the shared diary. Keep the recovery code privately outside the sync folder. Pick a dedicated, empty folder in OneDrive or Google Drive that you can also open from the other device. Finish a sync, then allow the provider to upload the encrypted revision.

On Windows, open **Devices & sync**. Pair using the same recovery code and select the corresponding folder through your installed OneDrive or Google Drive desktop client. If the PC is the existing source, reverse the order. The app writes encrypted files into the folder you select. Your provider handles sign-in, uploading and downloading. Ensure the folder is available locally, and give the provider time to download files before syncing. Use the file exchange option if the phone's picker only supports individual files. Open the latest encrypted `.pmw` file, sync and save a new file for the other device. Never share the recovery code alongside your encrypted files.

The PC protects its local sync secret using Windows DPAPI for the current user. The normal working diary and WebView drafts are local files, not an encrypted vault. Keep your Windows account private. The app uses Windows Hello for protected entries and a locked journal. Minimize or close the window when leaving your desk. A manual JSON backup contains your writing in plain text. Keep it private. Backups from Android can be reviewed, merged or replaced through **All tools → Backup & restore**. Replacement requires explicit confirmation.

## Using the desk

- **Weekly planner** keeps the facing-page layout. Scroll with the mouse wheel, drag a single appointment to a free time, or open a recurring one to choose which occurrence to change.
- Point at a public appointment and press **Ctrl+C**. Turn weeks if needed, point at an empty time and press **Ctrl+V**. This internal copy stays in the app.
- Drag a JPEG or PNG up to 16 MB or a PDF up to 4 MB onto a time. Check the attachment in the editor, then save or cancel. The Windows PDF attachment action saves a copy to a destination you choose.
- **Pin weekly lists** opens an always-on-top To do and Notes window for the displayed week. Switch tabs, double-click a row to edit in the diary, or choose **+ Add**. Private items are omitted.
- On wider windows the day panel shows Dominant items, appointments and the next reminder times. The panel collapses as space gets tighter. **F11** hides the navigation to give the spread the full window.
- In **Desktop settings**, enable general Windows reminders, running in the tray or launching at sign-in independently. All three start off. Reminders run while PlanMyWeek is open, including in the tray. Windows notification and focus settings can affect delivery. Right-click the tray icon to exit.
- **Print** previews the current spread, Anno-Planning or a year. Choose the refill size, visible entries and ink. Use the Windows print preview for paper or a PDF. Check one sheet at actual size before printing a full refill.

| Shortcut | Action |
| --- | --- |
| Ctrl+N | Open a new entry on the selected day |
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
.\tools\Build-Windows.ps1
```

The UI test uses Playwright Core and local Chrome. The packaging script publishes the client in a fresh directory under `artifacts`, runs **PlanMyWeek.exe --self-test** in an isolated temporary profile and creates the Windows ZIP only on success. The test launches the packaged WebView, saves fictional appointments through the native bridge, checks persistence, exercises Windows-protected secrets, tests file collisions and writes an encrypted revision to local staging. No sign-in, real provider folder, real diary, startup registry change or notification is used.

Physical printer output, Windows Hello authentication, provider upload and download, tray notifications and launch at sign-in require an interactive test on a configured computer. Android-specific widgets, contact integration, automatic backup scheduling and Android device calendar access remain on the phone.
