namespace Diary.Core;

public interface ISyncHost10
{
    string DeviceName { get; }
    bool IsOnline { get; }
    bool IsWifi { get; }
    Task<string?> ReadSecretAsync(string name);
    Task WriteSecretAsync(string name, string? value);
    Task<string?> ChooseFolderAsync(string provider);
    Task<byte[]?> ReadFileAsync(string folder, string name, CancellationToken token);
    Task WriteFileAsync(string folder, string name, byte[] data, CancellationToken token);
    Task<string[]> ListFilesAsync(string folder, CancellationToken token);
}
