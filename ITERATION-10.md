# PlanMyWeek 0.10.5 · Build 18

The personal [Android app](ANDROID.md) and [Windows app](WINDOWS.md) are permanently unlocked. The diary still opens offline. Installing the update does not link a device or upload anything.

## Connect a phone and computer

1. Start on the device that already has your diary. Make a separate encrypted backup and keep its password. If the computer already has entries, back it up too.
2. Make an empty, private PlanMyWeek folder inside [OneDrive](https://support.microsoft.com/en-us/onedrive/sync-your-computer-s-files-and-folders-with-onedrive) or [Google Drive](https://support.google.com/drive/answer/10838124?hl=en). Use the **same drive and folder** on both devices. Choose one provider per link.
3. Open **☰ → Protect & recover → Devices & sync → Connect a folder**. Select the drive, give this device a name, then choose the folder in the system picker. The drive selection labels the link. It does not sign you in or verify the account. Check that you actually chose the synced location.
4. Choose what to include. Ordinary weeks, lists, pages and private items travel in an encrypted file. Daily journals, financial records, pictures and attachments, appearance and reading position are opt-in. Locks, reminders and notification choices stay local. Turning sharing off leaves previous copies in place.
5. Tap **Sync now**. Check the result in **Sync history**. A verified file means that the app read its write back. Your drive handles delivery. Wait for it to finish uploading.
6. Open **Pairing & recovery kit**. Store a printout securely, away from the files. The QR and text contain the same reusable secret. Anyone with the secret and the files can open that diary. Never share screenshots of this screen. A recovery code alone contains no entries.
7. On the other device choose **Pair another device**. Type the code or use Android's camera to photograph the QR on another display. Select the same folder. Check the settings on this device, sync and review any conflicts. Sync the first device again to see the new device listed.

### When only files are available

Some [Android document providers](https://developer.android.com/training/data-storage/shared/documents-files) can open or create a file but cannot grant persistent access to a folder. If a drive is absent from the folder picker, go back and enable **Exchange individual files** during setup. On the original device choose **Sync now → Save encrypted file**. Save the new `.pmw` file in the shared folder using the provider picker. On a second device that also uses file exchange, choose the latest file during pairing.

For subsequent manual transfers **open the other device’s newest encrypted file, sync, then save your updated file**. Keep the generated filenames. You can mix manual transfer on the phone and a synced folder on the PC. If your provider does not appear in either picker, use a local folder and transfer the encrypted files with your drive app. No direct cloud login runs inside PlanMyWeek.

### Everyday use and recovery

- **Wi-Fi or wired only** starts on. It controls when PlanMyWeek checks a folder. Set upload rules in your drive app too. Automatic checks on opening are optional. Save edits locally at any time. Sync explicitly before switching devices.
- **Review changes** offers this device, the other version, both where supported or a decision later. Unresolved comparisons leave the local diary unchanged. Recheck if a widget or another device writes during a comparison. Compare again if a previously offline device returns.
- **Remember my place** adds **Continue where I left off** for a shared week or an ordinary notebook page. It never opens a private journal on startup. Personalize notifications separately on each device to avoid duplicate alerts.
- **Attachments** shows paper clip storage and the size of the most recent encrypted revision written by this device. Each published change is a new complete revision. Keep the latest file from every writer and wait for offline devices to catch up before reviewing older copies. The existing 64 MiB limit applies to the uncompressed diary format.
- **Disconnect this device** removes its local sync key and link. It leaves local entries and previously shared files in place. For a lost device, remove account access through the drive, then use a new private folder and new code on the remaining devices. Previous keys can still read old files.
- Device sync is separate from automatic backup, deleted items, undo and archive. A safety copy is made before a merged diary replaces local rows. An Android update retains the package ID and creates a separate first-open snapshot. Keep a backup outside the device.

## Iteration scope

| Area | Included |
| --- | --- |
| 10.0 | Opt-in OneDrive or Google Drive folder, manual file exchange, offline writing |
| 10.1 | Encrypted revisions, per-device change tracking, conflict review, recovery copy |
| 10.2 | Adaptive tablet layout, adjustable fold, side notebook and pen-only writing |
| 10.3 | [Windows desktop](WINDOWS.md), keyboard shortcuts, attachments and a floating scratchpad |
| 10.4 | Device list, sync settings, history, QR pairing and printable recovery kit |
| 10.5 | [Fictional demo](release/demo.html), [pricing preview](store-preview/index.html), [store checklist](release/LISTING.md), [customer support drafts](release/CUSTOMER-CARE.md) and local Android bundle rehearsal |

The eight additions are QR pairing, the desktop sticky window, reading position, attachment review, selective journal and financial sharing, offline and pending indicators, printable recovery kit and a separate fictional demo.

## Subscription preview

The annual PlanMyWeek subscription includes Android and Windows for **$7.99**. PlanMyWeek Plus costs **$10.99** annually and adds cross-device sync and device management. Prices are simulated in CAD for Canada and USD for the US. Both plans renew annually until cancelled. The personal builds contain no paywall or purchase flow. Real billing, purchase verification across platforms and store submission remain release work.

## Verification

Run `dotnet run --project tests/Diary.Core.Tests` for upgrades and temporary SQLite diaries, including diverging writers, hidden collections, duplicate retries, missing access, corrupted copies and disconnection. Run `node tests/sync10-ui.cjs`, `node tests/tablet10-ui.cjs` and `node tests/desktop10-ui.cjs` with local Playwright Core and Chrome. See [Windows packaging](WINDOWS.md) for the native self-test and [release preparation](release/LISTING.md) for the remaining checks.

The tests simulate provider folders and use fictional content. Test actual uploads in both directions on each provider using a disposable diary before relying on automatic checks. Verify the physical stylus, foldable hinge, Windows Hello, live notification delivery and a printed kit separately.
