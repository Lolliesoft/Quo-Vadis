# PlanMyWeek 0.15.4 · Build 27

Update the existing personal app in place on both devices before using the new fields. Each app keeps a recovery snapshot when it first opens the updated diary. Leave the app installed and keep its data in place. The Android paywall preview has separate storage and simulated purchases.

## 15.0 · Review changes between devices

Open **Sync Centre** from the week header. **Compare my devices** shows when the other device last uploaded or confirmed a copy. Changes on an offline device can only appear after it reconnects and syncs.

- In **Sync preferences → Deletion protection**, choose how many removals in one sync should trigger a review on this device. The default is **5**. Choose **1** to review every removal.
- Below that limit, a deliberate deletion can reach a second device automatically if the other copy is unchanged. Conflicting edits, uncertain removals and protected entries still need attention.
- When a review appears, preview each device's choices. Check the number of entries to keep and remove, change individual decisions and then apply them.
- **Undo last sync** is available for an eligible incoming update. Preview it before confirming. It restores the receiving device locally and pauses its sync. Check both diaries before resuming. Later edits can prevent undo, so use single-entry recovery if you have already changed the diary.

## 15.1 · Start and finish the day

Hold **Today** on the portrait toolbar to open **My Day**, or select it from the menu on either device. A short tap still returns to today's week. Check appointments, Focus, calls, unfinished tasks, deadlines and how much of today's working time remains free. The morning briefing also shows the daily overview.

Use **Distraction-free mode** to hide controls and weekly lists while writing. Tap **Show controls** to bring them back. In Search, save a named set of filters to reuse on this device. Removing a saved search leaves its matching entries alone.

At the end of the week, **Weekly reflection** brings together completed and unfinished work, appointment time and available journal highlights. Locked journal content stays hidden.

## 15.2 · Plan the week

1. Open **Plan my time → Working hours**. Each device starts with Monday to Friday, 9 am to 5 pm. Adjust each day or turn it off.
2. Choose the current or following week, select unfinished items and set the minutes you expect each to take. Look for items you have already carried forward twice.
3. Choose **Balance my week** or **Earliest available time**, then **Preview suggestions**. The planner allows for existing appointments, private busy periods, vacation and travel time. On a busy day you can also select a flexible appointment to move.
4. Check the proposed times and anything left out. Confirming converts the selected, scheduled items into appointments. Unscheduled items stay on their lists. Use Undo to reverse the change.

**Week templates** lets you pick reusable entries from a week and preview them on a different one. Templates carry the selected titles and planning details. Private, recurring, waiting and imported items are excluded, and files stay with the originals.

## 15.3 · People, appointments and groups of entries

- Use the same person name on related Phone, Email, Focus, To do, Notes and appointment entries. **People & follow-ups** brings their history together across weeks. Check unanswered email, record an outcome or create a separate follow-up. You decide when to call or compose a message.
- In an appointment, record the actual start and finish or use **Start now** and **Finish now**. Save the entry. **Weekly reflection** compares planned and actual time for visits with both times recorded.
- Use **Select multiple entries** to complete, categorise, move or copy eligible items together. A move or copy shifts dates by whole weeks. Review the destination before confirming. A conflict stops the group from being applied halfway. Undo reverses the group together.

## 15.4 · Recover one item

Open **Activity & recovery**. **Activity history** keeps up to 500 local change records with counts and no entry titles. **Recently deleted** also covers Inbox and custom checklist items for 30 days.

To recover something older, choose a saved recovery point or a JSON or QVB backup. Compare the relevant week with your current diary, select an entry and preview the restore. For an external backup, choose the same file again when prompted so the app can verify the copy. Private entries are omitted from this comparison.

A missing item can be added back on its own. An older version of changed list text can be added as a separate item. If an appointment conflicts, the app leaves the current booking in place. Android also shows automatic backup health when available.

## Checking this update

The native test suite uses isolated diaries for sync conflicts, undo, recovery, planning, contacts and batch changes. The four browser checks in [tests](tests) cover sync review, daily workflows, time planning and recovery. For everyday testing, preview a schedule or compare a backup and close it without applying changes to your diary.

Commercial rollout remains a separate milestone.
