# PlanMyWeek 0.14.5 · Build 26

Update the existing personal app on both devices before using the new task and appointment fields. Leave the diary and its app storage in place. Both apps make a first-open recovery snapshot before loading the week. The commercial preview has separate storage and simulated purchases.

## 14.0 · Compare my devices

Select the sync status at the top of the week, then **Compare my devices**. Pick the paired device if several are connected. Check when the copy was uploaded or acknowledged. A change still on an offline phone cannot appear here until it syncs.

The comparison reads the selected sync collections. It can also compare with the last saved sync while offline. It leaves both diaries unchanged. Review differences before resolving anything in the sync centre. Device totals can differ because some collections are local or excluded, because of pending changes, or because a device has yet to receive an update.

## 14.1 · Make room on the page

Drag the handle above the lists or tap it to open **Weekly layout**. Each device remembers its own portrait and landscape settings. Give a busy list more space or let the timetable use the space freed by folded lists. Double-tap Focus for a larger view. To do progress is optional and starts off.

## 14.2 · Weekly lists

- In **Lists & projects**, sort by due date or name, filter for due items or pinned items, and choose whether completed items stay visible.
- Add steps to a task, give it a due date and set its reminder. For calls and email, mark an item as waiting and choose a follow-up date.
- Use **Names & custom lists** for personal labels and extra checklists. Hold the grip of an eligible open item to move it between the four built-in lists or place it on the timetable. Private, finished and repeating items have restrictions.
- Choose a contact field when entering Phone or Email. You can still type it by hand. Selecting a contact leaves the existing entry title in place.

## 14.3 · Appointments

Set time before and after the appointment for preparation or travel. The planner shows the extra time and warns when it overlaps another booking. Choose a colour, add preparation steps, get directions from the location, mark the appointment complete or make a follow-up.

Dictation uses the device's speech tools. On Windows put the cursor in a text field and press **Win + H**. Speech, contacts and directions depend on the apps and permissions available on the device.

## 14.4 · Projects, Inbox and unfinished drafts

Open a project to find its linked entries, files and payments. In the weekly planning assistant, file Inbox ideas into the week or a custom list. Quick add can resume or discard unfinished drafts kept on this device.

The Inbox and custom checklists are visible when the diary is open. They use planner settings storage and have no individual locks. Full backups and sync include them within the selected scope. A selective entry merge, Recently Deleted and the standard entry count exclude them. Deleting a custom checklist item permanently requires confirmation.

## 14.5 · Desktop, home screen and checks

- On Samsung, long-press an empty area of the home screen, choose **Widgets** and add **PlanMyWeek · Weekly lists**. Tap a section to expand or fold it. The widget uses the diary colour and shows up to three open items for one of the four built-in lists. When details are hidden it shows counts.
- On Windows, choose **Desktop tools → Weekly companion**. Resize it, pin it above other windows, or switch between schedule and lists.
- The comparison runs on demand. The weekly renderer reuses the same sorted rows for measurement and display. Drafts and layout preferences stay local.

## Verification

Native tests cover recovery, custom preferences, scheduling, simulated sync and private labels. Browser tests in `tests` use fictional entries for layout, drag, drafts, contacts, conflicts, projects and appointment preparation. The Windows packaging script runs an isolated WebView self-test. Test physical widget placement, permissions, actual reminder delivery and battery use on the target device. The personal APK and the separate paywall preview must keep their existing package identities.
