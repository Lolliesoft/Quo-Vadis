# PlanMyWeek 0.11.5 · Build 19

The personal editions for [Android](ANDROID.md) and [Windows](WINDOWS.md) are permanently unlocked. Automatic Google Drive sync is opt-in. Editing, offline use and existing folder or file exchange continue to work without a Google developer project.

## If the two diaries are already paired

1. Keep a recovery backup and your pairing code separate. Install this update **over** the existing app on each device. Keep the Windows profile, Android app ID and signing certificate.
2. Set up the Google clients below. Use the same Google account and the same project on both devices.
3. In the first diary, choose **Menu → Devices & sync → Automatic Google Drive sync → Start on this device**. Choose **Continue with Google**. On Windows select the downloaded desktop JSON when prompted. Approve access in Google's own sign-in screen. Wait for a successful upload.
4. On the second device, select **Automatic Google Drive sync → Join from this device**. Approve access to the same account. Both devices reuse their saved pairing and selected collections. A fresh installation needs the recovery code.
5. Check **Sync preferences** on each device. For first-time pairing, choose the optional collections and save. Journals, payments, attachments, appearance and reading position are independent. **Automatic sync** is a separate switch on each device.
6. Check **Linked devices** after both diaries have synced. After a change, a confirmation means that device has committed the current set of revisions. A successful upload by itself only confirms delivery to Drive. Use **Sync history** to check the last upload and received changes.

To switch back, use **Google Drive connection → Return to file exchange** on both previously paired devices. A verified copy of the latest revisions goes to the original folder or phone staging area. Existing Drive files remain intact. For a fresh installation keep the recovery kit and back up locally before disconnecting.

## Google project for a personal build

Use a dedicated project and leave billing off. The project is separate from the Google Drive folder that holds encrypted data.

1. [Create a Google Cloud project](https://console.cloud.google.com/projectcreate), select the new project and [enable the Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com).
2. Configure [Google Auth Platform](https://console.cloud.google.com/auth/overview). Use External for a personal Google account. Supply your own support and contact addresses. Review Google's terms. In Testing, add the intended Drive account under [Audience](https://console.cloud.google.com/auth/audience).
3. Add only [the drive.file scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) under Data Access. This lets the app create and manage its own Drive files.
4. [Register the Android client](https://developers.google.com/workspace/guides/create-credentials) with package `com.lolliesoft.quovadis` and the SHA-1 signing certificate fingerprint of the installed APK. Obtain it with Android SDK `apksigner verify --print-certs`. Signing keys and passwords stay local. Android uses [Google Play services authorization](https://developer.android.com/identity/authorization).
5. Create an OAuth **Desktop app** client in that same project. Download the JSON to a private location outside the repository and shared folders. Use the PC's native file picker. PlanMyWeek protects the saved authorization with Windows DPAPI. Never post the file in chat.
6. Google requires [manual client registration in the Cloud console](https://developers.google.com/identity/protocols/oauth2/resources/best-practices). [Testing authorizations can expire after seven days](https://developers.google.com/identity/protocols/oauth2). Use **Google Drive connection → Reconnect Google Drive** if prompted.

## What runs automatically

- **11.0** Direct Google Drive sign-in uses the app's own **PlanMyWeek Auto Sync** folder. The encrypted link binds the Google account and folder. Missing, shared or mismatched folders stop sync.
- **11.1** The existing key, device identities, preferences and common revision are retained. PlanMyWeek verifies a local recovery copy before switching and authenticates old revisions before uploading. The original exchange files stay in place.
- **11.2** Samsung checks after saving, on open, on return and after network recovery. Android schedules a periodic check at about 20 minutes and requests an earlier check after an edit. Android may delay background jobs. Unlock protected writing in the app to sync it. Wi-Fi only is optional.
- **11.3** Windows checks while the diary is open and about every two minutes while minimized or running in the tray. Windows settings control tray behavior and launch at sign-in. A full exit stops checks. An open editor defers the interface refresh.
- **11.4** Independent changes merge. A conflicting edit pauses sync for review. Inspect both versions, keep one or use **Keep both** where offered. A local recovery snapshot precedes replacement. Deletions go into Recently deleted where supported.
- **11.5** Uploads are verified, resumable for larger files and retried after network errors. Account mismatches, missing revisions or damaged data stop unsafe merges. Existing folder, OneDrive and manual exchange workflows are retained.

## Eight controls and improvements

| Feature | How to use it |
| --- | --- |
| Live status | Check the header or desktop sidebar for pending changes, network delays, paused sync and review. |
| History and confirmations | Compare **Sync history** and **Linked devices**. Confirmations apply to direct Drive sync. |
| Continue on another device | Enable **Remember my place** on both devices to reopen a week or non-private notebook page after a startup sync. |
| Device reminders | Turn off **Reminders on this device** on either device without changing the other. Windows also has a desktop notifications switch. |
| Attachment transfers | With direct sync, encrypted photos and PDFs are reused across revisions. Unchanged attachments do not need to upload again. |
| Recovery copies | Checkpoints protect migration and incoming edits. Keep separate backups as well. |
| Storage and cleanup | Review **Drive storage**. With confirmation, move up to 50 authenticated older revisions to Drive trash. Keep at least four revisions per writer, every copy from the last 30 days and all media. |
| Pause and resume | Pause on one device for an hour, until local midnight or until you resume. Local edits wait on that device. |

### Optional USB exchange

For an existing Google Drive folder on Windows and a Samsung using manual exchange, enable **USB exchange** on both devices only if you trust the PC and have already authorized USB debugging. See [Windows setup](WINDOWS.md). The PC must be running and the phone must be plugged in. Windows verifies an encrypted revision from the paired phone before returning any files. The Google Drive desktop client handles cloud uploads from the PC folder. Direct Google Drive sync works independently and disables this option on migration.

## Verification

Run `dotnet run --project tests/Diary.Core.Tests`, `node tests/sync11-ui.cjs`, `node tests/sync10-ui.cjs`, `node tests/desktop10-ui.cjs` and `./tools/Build-Windows.ps1`. The automatic tests use synthetic diaries, simulated USB, in-memory Drive storage and a mock HTTP service. No personal account or live credentials are required for these tests.

For a live check after consent, compare both counts, review any conflicts and wait for both devices to confirm the same revisions. Check the next real change in each direction without manual file exchange. Confirm the same result after reopening each diary.
