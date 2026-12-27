# PlanMyWeek 0.6.6 · Build 14

The Android personal edition is permanently unlocked. There is no account, subscription, trial clock or purchase flow in this APK.

## Three ways to write

In portrait, look between the appointment grid and the two weekly lists. The strip stays on both Mon–Thu and Fri–Sun when you collapse or hide the lists. The sliders on the left manage the lists and the arrow on the right changes their height.

| Tap | What opens |
| --- | --- |
| **Notebook** | Your most recent page at its saved reading position. Tap **All pages** to browse, or start there automatically on the first visit. |
| **Scratchpad** | One page for the week on screen. Switching from Thursday to Friday keeps the same pad. |
| **Journal** | The selected date, or today in the current week. When browsing a different week it starts on the first visible day. Tap any of the seven dates to change days. |

Return to the same week, tab, schedule and list positions. A draft can be resumed without creating a second page. Archived years stay protected. In landscape, use **☰ → Write** to keep the two-page spread and Sunday strip clear.

[See the portrait week](release/art/01-week.png) · [Daily journal](release/art/02-journal.png) · [Weekend](release/art/03-weekend.png)

## Planning the week

- **Tap the week heading** to jump to a date or choose **Current time**. Today and Year remain available.
- **Hold an entry and release** to see its actions. Drag a booking to move it. Twelve appointment categories have colour markers on the week and text labels in Day view.
- **☰ → Organise → Task templates** saves a routine. A Dominant can appear once, daily or weekly. To do and Notes belong to the week. Preview the dates, choose the items and confirm. Existing matches are skipped. Undo can reverse the batch.
- **☰ → Plan → Weekly review** counts completed, open and carried items separately. You still decide what to carry forward.

## Personal settings

Under **☰ → Personalise**, open **Diary layout** to choose the opening cover, weekend shading, start hour and how many hours to show in portrait. By default the current week follows the clock and other weeks start at 5 am. You can still scroll from 5 am to midnight. The opening cover and weekend shading start off.

In **Home screen & alerts**, opt into touch feedback or a silent badge for today's unfinished Dominants. Hiding reminder details pauses this badge. Android notification permissions and launcher settings determine whether a number or dot appears.

In **Protect & recover → Backup health**, choose a reminder after 1, 3 or 7 days without a successful backup. It can run without an automatic schedule. A two-hour grace period allows a late backup to finish. A warning stays quiet until the backup status changes.

Under **Help**, replay the guided tour or open **About** for privacy, terms, support and version history. Upgrades skip the automatic welcome. Copy support details includes the app version, build and orientation without copying entries.

## Updating safely

Use the same signing identity and Android package with [the in-place update script](ANDROID.md). Build 14 uses the same schema as build 13. The first load compares the diary rows and preferences with a second read and verifies a new private recovery copy. Previous copies remain on the device. Keep an independent encrypted backup before changing phones or clearing storage.

## Verification and store preparation

- The populated upgrade test checks a byte-for-byte backup match, the 2027–2028 boundary, existing snapshots, reminder history and reopening. Android installation checks compare the package hash and first install date. The app reports only counts for its recovery check.
- Automated checks cover both portrait tabs, landscape, hidden lists, drafts, day selection, touches and holds, the midnight limit, task previews, backup warnings, alerts and the twelve launcher and Recent apps resources.
- The [store preview](store-preview/index.html) runs locally with fictional entries and simulated purchases. [Listing and release checklist](release/LISTING.md) includes the two planned markets. The [remaining device checks](ITERATIONS.md#66--everyday-use-final-polish-and-google-play-readiness) are tracked separately.

From the project root, after the Android build, run the following with Chrome and `playwright-core` available for browser tests.

```powershell
dotnet run --project tests/Diary.Core.Tests
dotnet run --project tests/Calendar.Tests
dotnet run --project tests/Notice.Tests
node tests/recents-manifest.cjs
node tests/theme-task-ui.cjs
node tests/help-ui.cjs
node tests/writing-shortcuts-ui.cjs
node tests/everyday-ui.cjs
node tests/tasks-ui.cjs
node tests/midnight-ui.cjs
node tests/android-tools-ui.cjs
node tests/store-preview.test.cjs
node tests/store-preview-ui.cjs
./tools/Test-PlayBundle.ps1
```

The package rehearsal uses the personal code and checks the unsigned bundle structure under `artifacts/PlayRehearsal`. The Android SDK may also emit a development-signed copy. Neither file is suitable for uploading to Google Play. A store edition needs separate billing, registration, signing and testing before publication.
