using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Diary.Core;
using Google.Apis.Auth.OAuth2;
using Google.Apis.Auth.OAuth2.Flows;
using Google.Apis.Auth.OAuth2.Requests;
using Google.Apis.Auth.OAuth2.Responses;
using Google.Apis.Util.Store;

namespace PlanMyWeek.Windows;

// Google's desktop SDK handles PKCE and exchanges the code in the native
// process. The browser displays consent. No tokens or config go to WebView2.
internal sealed partial class WindowsSyncHost : IGoogleHost11
{
    internal const string DriveScope = "https://www.googleapis.com/auth/drive.file";
    const string GrantKey = "GoogleDrive.Desktop.11";
    const string Account = "PlanMyWeek";
    sealed record Grant(string Id, string Secret, string Refresh);
    readonly SemaphoreSlim googleGate = new(1,1);
    TokenResponse? cached;
    Grant? candidate;
    public Task<string?> AccessTokenAsync(bool interactive, CancellationToken token) =>
        GoogleAsync(interactive, false, token);

    public Task<string?> RefreshAccessTokenAsync(CancellationToken token) =>
        GoogleAsync(false, true, token);

    // Signing out on this PC must not cut off the other devices in the project.
    public async Task RevokeAsync(CancellationToken token)
    {
        await googleGate.WaitAsync(token);
        try
        {
            cached = null;
            candidate = null;
            await WriteSecretAsync(GrantKey, null);
        }
        finally { googleGate.Release(); }
    }

    // Consent alone is insufficient. If the user picked a wrong account,
    // keep the previous sign-in until the engine verifies the linked diary.
    internal async Task FinishGoogleConsent(bool verified)
    {
        await googleGate.WaitAsync();
        try
        {
            if (candidate == null) return;
            var selected = candidate;
            candidate = null;
            cached = null;
            if (verified) await WriteSecretAsync(GrantKey,JsonSerializer.Serialize(selected));
        }
        finally { googleGate.Release(); }
    }

    async Task<string?> GoogleAsync(bool interactive, bool refresh, CancellationToken token)
    {
        await googleGate.WaitAsync(token);
        try
        {
            if (!interactive && !refresh && cached is { IsStale: false, AccessToken.Length: > 0 })
                return cached.AccessToken;

            if (refresh) cached = null;
            var stored = await ReadSecretAsync(GrantKey);
            Grant? grant = candidate ?? (stored == null ? null : JsonSerializer.Deserialize<Grant>(stored));
            if (!interactive && string.IsNullOrEmpty(grant?.Refresh)) return null;
            if (interactive && (grant == null || string.IsNullOrEmpty(grant.Refresh)))
            {
                var file = await owner.InvokeAsync(() =>
                {
                    using var pick = new OpenFileDialog
                    {
                        Title = "Connect Google Drive · Choose your Google OAuth Desktop app JSON",
                        Filter = "Google Desktop client (*.json)|*.json",
                        RestoreDirectory = true, Multiselect = false, CheckFileExists = true
                    };
                    return pick.ShowDialog(owner) == DialogResult.OK ? pick.FileName : null;
                }, token);
                if (file == null) throw new OperationCanceledException();
                await using var stream = File.OpenRead(file);
                if (stream.Length is <= 0 or > 65536)
                    throw new GoogleConsent11Exception("Choose a Google OAuth Desktop app client JSON under 64 KB.");
                var bytes = new byte[stream.Length];
                await stream.ReadExactlyAsync(bytes, token);
                try
                {
                    var client = ReadClient(bytes);
                    grant = new Grant(client.ClientId, client.ClientSecret, "");
                }
                catch (Exception ex) when (ex is JsonException or InvalidDataException or InvalidOperationException)
                {
                    throw new GoogleConsent11Exception("Choose a Desktop app client JSON from the same Google Cloud project as the phone. Web and service account clients cannot be used.");
                }
                finally { CryptographicOperations.ZeroMemory(bytes); }
            }
            if (grant == null) return null;
            var clientSecrets = new ClientSecrets { ClientId = grant.Id, ClientSecret = grant.Secret };
            TokenResponse result;
            try
            {
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
                timeout.CancelAfter(TimeSpan.FromSeconds(interactive ? 180 : 30));
                if (interactive)
                {
                    var receiver = new LocalServerCodeReceiver(
                        "<!doctype html><meta charset=utf-8><title>PlanMyWeek</title><p>Return to PlanMyWeek to check the connection. You can close this tab.</p>",
                        LocalServerCodeReceiver.CallbackUriChooserStrategy.ForceLoopbackIp);
                    var init = new GoogleAuthorizationCodeFlow.Initializer {
                        ClientSecrets = clientSecrets, Prompt = "select_account consent"
                    };
                    var credential = await GoogleWebAuthorizationBroker.AuthorizeAsync(
                        init, [DriveScope], Account, true, timeout.Token, new NoDiskCache(), new StateReceiver(receiver));
                    result = credential.Token;
                    if (string.IsNullOrWhiteSpace(result.RefreshToken))
                        throw new GoogleConsent11Exception("Google did not grant ongoing access. Connect again and allow PlanMyWeek to access its own Drive files.");
                }
                else
                {
                    using var flow = new GoogleAuthorizationCodeFlow(new GoogleAuthorizationCodeFlow.Initializer {
                        ClientSecrets = clientSecrets, Scopes = [DriveScope]
                    });
                    result = await flow.RefreshTokenAsync(Account, grant.Refresh, timeout.Token);
                }
            }
            catch (TokenResponseException e)
            {
                if (!interactive && e.Error?.Error is "invalid_grant" or "invalid_client")
                {
                    cached = null;
                    if (candidate == null) await WriteSecretAsync(GrantKey, null);
                    candidate = null;
                }
                if (interactive)
                    throw new GoogleConsent11Exception("Google could not verify this desktop client. Check the OAuth project and your test account, then reconnect.");
                return null;
            }
            catch (OperationCanceledException) when (interactive && !token.IsCancellationRequested)
            { throw new GoogleConsent11Exception("Google sign-in was cancelled or expired. Reconnect when ready."); }
            catch (Exception e) when (interactive && e is System.Net.HttpListenerException or System.ComponentModel.Win32Exception)
            { throw new GoogleConsent11Exception("Allow PlanMyWeek to open your browser and receive Google's sign-in response on this computer, then reconnect."); }
            if (string.IsNullOrWhiteSpace(result.AccessToken) ||
                !string.IsNullOrEmpty(result.Scope) && !result.Scope.Split(' ').Contains(DriveScope)) return null;
            var renewal = string.IsNullOrWhiteSpace(result.RefreshToken) ? grant.Refresh : result.RefreshToken;
            if (interactive || candidate != null)
                candidate = grant with { Refresh = renewal };
            else if (renewal != grant.Refresh)
                await WriteSecretAsync(GrantKey, JsonSerializer.Serialize(grant with { Refresh = renewal }));
            cached = result;
            return result.AccessToken;
        }
        finally { googleGate.Release(); }
    }

    internal static ClientSecrets ReadClient(byte[] body)
    {
        // Use only the installed id and secret. Never trust endpoint URLs,
        // redirect URLs or scopes supplied by a selected configuration file.
        using var file = JsonDocument.Parse(body);
        var root = file.RootElement;
        if (!root.TryGetProperty("installed", out var c) || c.ValueKind != JsonValueKind.Object ||
            !c.TryGetProperty("client_id", out var id) || !c.TryGetProperty("client_secret", out var secret) ||
            id.GetString() is not { Length: > 20 and <= 256 } identifier ||
            secret.GetString() is not { Length: >= 8 and <= 512 } value ||
            !Regex.IsMatch(identifier, @"\A[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com\z") ||
            value.Any(char.IsWhiteSpace) || value.Any(char.IsControl))
            throw new InvalidDataException();
        return new ClientSecrets { ClientId = identifier, ClientSecret = value };
    }

    internal sealed class StateReceiver(ICodeReceiver inner) : ICodeReceiver
    {
        public string RedirectUri => inner.RedirectUri;
        public async Task<AuthorizationCodeResponseUrl> ReceiveCodeAsync(AuthorizationCodeRequestUrl url, CancellationToken taskCancellationToken)
        {
            var callback = new Uri(RedirectUri);
            if (callback.Scheme != "http" || callback.Host != "127.0.0.1" || !callback.IsLoopback ||
                callback.IsDefaultPort || !string.IsNullOrEmpty(callback.UserInfo) ||
                url.RedirectUri != RedirectUri ||
                url is not GoogleAuthorizationCodeRequestUrl { CodeChallengeMethod: "S256", CodeChallenge.Length: > 0 })
                throw new InvalidOperationException();
            string state = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            url.State = state;
            var response = await inner.ReceiveCodeAsync(url, taskCancellationToken);
            if (!string.Equals(response.State, state, StringComparison.Ordinal) || string.IsNullOrEmpty(response.Code))
                throw new OperationCanceledException();
            return response;
        }
    }

    // Passing null would let the SDK persist tokens in a FileDataStore.
    sealed class NoDiskCache : IDataStore
    {
        public Task StoreAsync<T>(string key, T value) => Task.CompletedTask;
        public Task DeleteAsync<T>(string key) => Task.CompletedTask;
        public Task<T> GetAsync<T>(string key) => Task.FromResult(default(T)!);
        public Task ClearAsync() => Task.CompletedTask;
    }
}
