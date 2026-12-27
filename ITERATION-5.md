# Quo Vadis on Android · Iteration 5

Version **0.5.5 · Build 12** combines six milestones in a single update. Open **☰ → Guided tour** for three illustrated tips. **About → Version history** lists the changes by build.

## Updating a diary you already use

Install the signed update **over the existing app**. Keep the same signing identity and package name. Do not clear storage or uninstall the diary to fix an installation error. See [Android installation and recovery](ANDROID.md) for the update procedure.

When the previous diary is first opened, the app saves a private copy before changing the database. It checks the original entries, IDs, settings, repeat exceptions, carry history and reminder records before committing. A background alarm can trigger the same check before the first page opens. The first screen load also compares the diary it displays against the stored entries. Private safety copies live inside the app. Keep an independent backup in a folder you control.

## 5.0 · Review the week and adjust a day

1. Open the week you want to finish and choose **☰ → Weekly review**. Look through unfinished daily Dominant items and the Phone, Email, To do and Notes lists.
2. Choose **Carry**, **Done** or **Leave** for each item. Carry keeps a record on the original page and puts the item on the corresponding day or list next week. Done marks the item complete. Leave keeps it on the current page.
3. Tap **Review changes** and confirm the changes to apply. The reminder by itself never moves anything. Use **Undo** to reverse the whole review.

The review reminder starts off. Choose Sunday at 6 pm or 8 pm, or Monday at 7 am to close the previous week. It appears when unfinished items remain. The existing Monday notification about the **new** week's lists has a separate switch under **Reminders**.

Tap a date or choose **☰ → Day view** for a larger schedule. Hold an appointment on the weekly page or use the dotted handle in Day view to drag it to a free time. For a precise time or a different date, open the appointment and change its date and time. **Save** moves it. **Copy to selected date and time** creates an independent appointment. Editing the first appointment in a repeating series affects the series.

Use **Repeat** on a daily Dominant item or a weekly list item. Weekly lists support weekly and fortnightly repeats. Editing the starting entry changes the series. Editing a later occurrence changes that date only. A monthly or yearly repeat skips a date that does not exist, such as 29 February in a non-leap year.

Tap a Dominant notification to open its entry. Expand the notification to see the other actions.

- **Done** opens the diary so you can choose the item to complete.
- **Snooze** offers 10, 15, 30 or 60 minutes.
- **Tomorrow** uses the next morning's reminder time. It leaves the entry on its original date.

Android notification permissions and channel settings still apply. The phone can delay an alert when precise alarms are unavailable.

## 5.1 · Personalize the paper

Open **☰ → Themes & writing → Writing**. Choose a typeface, adjust the size from 15 to 23 pt, and pick a default ink and favourite highlighter. The sample shows how the choices look together. Turn **Cross out completed items** on or off.

In an entry, **Ink** opens six inks and five highlighter colours. **Highlight** toggles the marker. **Use diary ink** returns that entry to your default colour. Save to keep the changes. Changing the favourite highlighter leaves existing entries alone.

Under **Leather cover**, choose Smooth, Crosshatch or Pebbled. Try **Preview page turn** or turn the animation off. The preview and page turns respect the device's reduced motion setting.

## 5.2 · Dates, durations and bookmarks

Open **☰ → Dates & events**. Set **Starts** and choose **Birthday**, **Anniversary** or **All-day event**. Birthdays and anniversaries start with a yearly repeat and an alert one day before. Change **Repeat** or **Remind me** before saving. Alerts can be off, on the day, a day before or a week before. They use the morning time under **Reminders** and require Dominant notifications.

For a plan spanning several days, use **Through** to choose the last day, up to 366 days including the first. Timed appointments use half-hour steps from 5 am and must end by midnight. **Show current time** on the Dates & events page controls the time marker.

Use **☰ → Bookmark ribbon → Mark this page** to remember a week and portrait tab. Later choose **Open bookmarked week** or **Move ribbon here**. **Today** still takes you to the current week.

## 5.3 · Find entries and reuse a routine

Tap **Search** to look up words, dates or holidays. Narrow the results to a week, a year or your own date range. Choose an entry type and use **Unfinished** to exclude completed and carried items. Tap a pin to put an item at the top of results. **Pinned** shows those entries together. A pin on a repeating search result applies to the series.

Choose a short date range to see individual repeats. Broader searches group repeating entries so a daily appointment does not fill every page. For a holiday in another year, select a range in that year.

Open the source week and choose **☰ → Copy weekly routine**. Pick a destination week, check the entries you want and tap **Copy**. The preview flags occupied times, existing repeats and matching list items. Copies start unfinished and are independent of any series. Original entries stay on the source page.

## 5.4 · Add from Android

- **Quick add** is in the diary menu and on the home-screen widget. To add the widget, choose **Diary tools → Choose widget → Add to home screen**. Turn on **Hide entry details** for counts only.
- Tap the microphone or **Dictate** to use your phone's speech service. Review the returned text and choose where to save it. Quo Vadis requests offline recognition when available. Your Android speech service determines whether it processes speech online.
- To bring in a message, select plain text in another app, tap **Share** and choose **Quo Vadis**. The draft opens in Notes. Change the destination or date as needed and tap **Save**. The four weekly lists allow 240 characters per item. Appointments and daily Dominant entries allow 80.
- **Share** inside the editor opens Android's sharing chooser with the current text and, for timed entries, the date and time. Review sensitive text before choosing another app.
- Recognized phone numbers, email addresses and common street addresses become buttons below the entry. They open the dialler, an email draft or a map search. Check the destination in that app before continuing.

With fingerprint lock enabled, shortcuts and reminder actions go through the diary's normal unlock screen. For more privacy, turn on **Hide reminder details** and **Private widget** under **Fingerprint lock**.

## 5.5 · Check a backup without restoring

1. Under **☰ → Automatic backups**, choose a folder and set a password if needed. Save a copy with **Back up now**. Keep the password somewhere you can reach without the phone.
2. Open **☰ → Backup health**. The marks show the last recorded result on up to seven recent backup days. The schedule shows when the next automatic copy is expected.
3. Tap **Verify saved copy**. To check an older copy, open **Saved copies** and tap **Verify** beside its date. To check a file from elsewhere, choose **Verify another encrypted file** in **Backup history**. An older copy may need its original password.
4. Verification opens the encrypted file, checks its integrity and validates the archived diary and settings. The result shows the entry count. **Verify** leaves the current diary untouched. Tapping the date in history instead starts a separate restore process that requires confirmation.

With automatic backups enabled, **Notify on failure** warns about failed writes. **Remind me after** defaults to three days on a daily schedule and seven days on a weekly schedule. Choose one, three or seven days without a saved copy, or turn off overdue alerts. A two-hour grace period allows for a delayed backup. Open **Backup alerts** to preview either message.

If an alert appears, check folder access and free space, then choose **Retry backup**. If notifications are blocked, allow the **Backup health** channel in Android settings. A successful check confirms that this phone can read the selected file. Check sync separately if the folder belongs to a cloud provider.

The automatic schedule, folder permission, alert preferences, snoozes, lock settings, undo history and recently deleted items stay on the device. Manual JSON exports are readable files. Store them privately. For encrypted copies, use the automatic backup page and the `.qvb` verification flow.
