using Account = Android.Accounts.Account;
using AccountManager = Android.Accounts.AccountManager;
using Android.App;
using Android.Content;
using Android.Gms.Auth.Api.Identity;
using Android.Gms.Common.Apis;
using Android.Gms.Extensions;
using Diary.Core;
using IdentityClient = Android.Gms.Auth.Api.Identity.Identity;

namespace QuoVadis;

// Account selection is confined to Android's chooser. Neither credentials nor
// access tokens are sent to the WebView, a file in Drive, or diagnostic logs.
public partial class MainActivity
{
    private const int PickAccount11 = 11341, AuthorizeDrive11 = 11342;
    private TaskCompletionSource<Intent?>? driveDialog;
    private TaskCompletionSource? driveResume;
    private int driveRequest;

    private void FinishDriveDialog(int requestCode, Result result, Intent? data)
    {
        if (driveRequest != requestCode || requestCode is not (PickAccount11 or AuthorizeDrive11)) return;
        driveDialog?.TrySetResult(result == Result.Ok ? data : null);
    }

    internal async Task<Intent?> DriveDialogAsync(PendingIntent? consent, CancellationToken token)
    {
        await WaitForDiaryAsync().WaitAsync(token);
        if (!diaryGate.Foreground || driveDialog!=null) throw new OperationCanceledException();
        var dialog=driveDialog=new(TaskCreationOptions.RunContinuationsAsynchronously);
        try
        {
            if (consent==null)
            {
                using var pick=AccountManager.NewChooseAccountIntent(null,null,["com.google"],
                    "Choose the Google Drive account for PlanMyWeek",null,null,null);
                StartActivityForResult(pick,driveRequest=PickAccount11);
            }
            else StartIntentSenderForResult(consent.IntentSender,driveRequest=AuthorizeDrive11,null,0,0,0);
            var data=await dialog.Task.WaitAsync(token);
            // onActivityResult may precede onResume. Do not start the next
            // consent screen until our own Activity is foreground again.
            if(IsDestroyed || IsFinishing)throw new OperationCanceledException();
            if(!diaryGate.Foreground)
            {
                driveResume=new(TaskCreationOptions.RunContinuationsAsynchronously);
                await driveResume.Task.WaitAsync(token);
            }
            await WaitForDiaryAsync().WaitAsync(token);
            return data;
        }
        finally { driveRequest=0; driveDialog=null; driveResume=null; }
    }
}

public sealed partial class DiaryPage
{
    private sealed partial class AndroidSyncHost : IGoogleHost11
    {
        private const string AccountKey = "drive11.account";
        private const string FileScope = "https://www.googleapis.com/auth/drive.file";
        private static IAuthorizationClient Client =>
            IdentityClient.GetAuthorizationClient(Android.App.Application.Context);
        private string? lastAccessToken;
        private string? candidateAccount;

        // The picker proves user consent, but only the engine can verify that
        // the account owns this paired diary. A failed attempt must leave
        // the previous account usable for silent and background requests.
        internal async Task FinishGoogleConsent(bool verified)
        {
            var selected=candidateAccount;
            candidateAccount=null;
            if(selected==null)return;
            lastAccessToken=null;
            if(verified)await WriteSecretAsync(AccountKey,selected);
        }

        public async Task<string?> AccessTokenAsync(bool interactive, CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            try
            {
                // Select only during user-initiated connection. Subsequent
                // requests always bind to the previously authorised account.
                string? name;
                if (interactive)
                {
                    var selected=await MainThread.InvokeOnMainThreadAsync(()=>Current.DriveDialogAsync(null,token));
                    name=selected?.GetStringExtra(AccountManager.KeyAccountName);
                    if (string.IsNullOrWhiteSpace(name) ||
                        selected?.GetStringExtra(AccountManager.KeyAccountType)!="com.google")
                        throw new OperationCanceledException();
                }
                else
                {
                    // A 401 during connection must retry against the proposed
                    // account, never against the previous verified account.
                    name=candidateAccount ?? await ReadSecretAsync(AccountKey);
                    if(string.IsNullOrWhiteSpace(name))return null;
                }
                using var account=new Account(name,"com.google");
                using var required=new Scope(FileScope);
                using var request=AuthorizationRequest.InvokeBuilder().SetAccount(account)
                    .SetRequestedScopes([required]).Build();
                var client=Client;
                var response=await client.Authorize(request).AsAsync<AuthorizationResult>().WaitAsync(token);
                if (response.HasResolution)
                {
                    if(!interactive || response.PendingIntent is not { } consent) return null;
                    var data=await MainThread.InvokeOnMainThreadAsync(()=>Current.DriveDialogAsync(consent,token));
                    if(data==null) throw new OperationCanceledException();
                    response=client.GetAuthorizationResultFromIntent(data);
                }
                if (response.GrantedScopes?.Contains(FileScope)!=true ||
                    string.IsNullOrEmpty(response.AccessToken))
                {
                    if(!interactive)return null;
                    throw new GoogleConsent11Exception("Google Drive access was not granted. Open Devices & sync and allow access to PlanMyWeek files.");
                }
                if(interactive)candidateAccount=name;
                return lastAccessToken=response.AccessToken;
            }
            catch (OperationCanceledException) { throw; }
            catch (GoogleConsent11Exception) { throw; }
            catch (ApiException e) when (interactive && e.StatusCode == 10)
            {
                throw new GoogleConsent11Exception("Google does not recognise this installed build. Check its Android package and signing certificate in the Drive project.");
            }
            catch (Exception)
            {
                if(!interactive) return null;
                throw new GoogleConsent11Exception("Couldn’t authorise Drive. Check Google Play services, your account and the connection, then try again.");
            }
        }

        public async Task<string?> RefreshAccessTokenAsync(CancellationToken token)
        {
            // Google may still cache a rejected token. Clear only that token
            // and retry silently once. Never launch a dialog from a worker.
            if (lastAccessToken is { } invalid)
            {
                lastAccessToken=null;
                using var clear=ClearTokenRequest.InvokeBuilder().SetToken(invalid).Build();
                await Client.ClearToken(clear).AsAsync().WaitAsync(token);
            }
            return await AccessTokenAsync(false,token);
        }

        public async Task RevokeAsync(CancellationToken token)
        {
            // Disconnect just this installation. Revoking the Google grant
            // would also affect the user's other paired devices.
            var cached=lastAccessToken;
            candidateAccount=null;
            lastAccessToken=null;
            await WriteSecretAsync(AccountKey,null);
            if(cached==null)return;
            using var clear=ClearTokenRequest.InvokeBuilder().SetToken(cached).Build();
            await Client.ClearToken(clear).AsAsync().WaitAsync(TimeSpan.FromSeconds(5),token);
        }
    }
}
