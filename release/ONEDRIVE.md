# PlanMyWeek OneDrive setup

Automatic OneDrive is optional. A working Google Drive link continues unchanged until you choose a switch.

1. Use a [Microsoft Entra public client registration](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-registration) that supports the intended account type. Enable public client flows. The app uses the Microsoft identity platform [device authorization flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-device-code).
2. Grant only the delegated Graph [Files.ReadWrite.AppFolder permission](https://learn.microsoft.com/en-us/graph/onedrive-sharepoint-appfolder). PlanMyWeek requests offline access for background renewal. Use the same **Application (client) ID** on every device. It is a public GUID. No client secret is needed.
3. From Sync Centre choose OneDrive, or preview a switch from an existing linked provider. Enter the application ID. Write down the short-lived code from the native dialog and open Microsoft. Enter it only in Microsoft's own device sign-in page. Verify the account, app name and permissions before continuing. Keep this code private.
4. On the first device select the collections to share and complete a sync. On a replacement device use the saved PlanMyWeek recovery kit with the same account and app registration. For a provider switch, pause edits elsewhere, confirm the copy, then switch the remaining devices and sync each before editing.

The migration checks the latest authenticated version per writer, verifies a local encrypted recovery copy and copies current versions with referenced attachments. It leaves the original cloud files in place. Older history stays with the original provider. A lost device can still read files it already has. Protect the account and retire the device in Sync Centre.

Microsoft login tokens stay in native protected storage. The app uses a private subfolder within the app folder. Its storage screen reports the size of recognized PlanMyWeek files. The provider's full account quota may be unavailable with app-folder access. Conditional deletion applies only to eligible older revisions after a byte check. No date alone authorizes removal.

Rehearse with synthetic accounts before release. Confirm sign-in, background refresh, Android resume, account mismatch, quota errors and actual cross-device transfers on a dedicated test vault.
