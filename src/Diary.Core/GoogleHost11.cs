namespace Diary.Core;

public sealed class GoogleConsent11Exception(string message) : Exception(message);

public interface IRelayHost11
{
    bool RequiresRemoteMatch => false;
    Task<string[]> ListRelayAsync(CancellationToken token);
    Task<byte[]?> ReadRelayAsync(string name,CancellationToken token);
    Task WriteRelayAsync(string name,byte[] data,CancellationToken token);
}

public interface IGoogleHost11
{
    Task<string?> AccessTokenAsync(bool interactive, CancellationToken token);
    Task RevokeAsync(CancellationToken token);
    Task<string?> RefreshAccessTokenAsync(CancellationToken token) => AccessTokenAsync(false,token);
}
