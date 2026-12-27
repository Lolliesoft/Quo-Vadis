using Android.Content;
using Android.Provider;
using Diary.Core;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using Uri = Android.Net.Uri;

namespace QuoVadis;

internal sealed record SavedCopy(string Id, long When, int Count, bool Manual, string Document, string Digest)
{
    public long Verified { get; init; }
}
internal sealed record CopySummary(string Id, long When, int Count, bool Manual, long Verified);
internal sealed record Verification(string? Id, long When, int Count);
internal sealed record BackupStatus(bool Ok, bool Enabled, bool Weekly, int Weekday, int Minutes, int Keep,
    string Folder, bool Password, long Next, string Warning, CopySummary[] History, bool Restored,
    bool NotifyFailure, int RemindAfter, bool Allowed, bool Overdue, BackupAttempt[] Attempts, Verification? Verification,
    long LastSaved, long ReminderAt);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(BackupStatus))]
[JsonSerializable(typeof(BackupPlan))]
internal partial class BackupJson : JsonSerializerContext;

// This phone's schedule, URI grants and file ownership must never be replaced
// by an imported diary. All access is serialized by BackupScheduler.Gate.
internal sealed class BackupPlan
{
    private const string PlanKey = "backup-plan-v1";
    private const string SecretKey = "backup-material-v1";
    private static ContentResolver Resolver => Android.App.Application.Context.ContentResolver!;
    internal const ActivityFlags Grant = ActivityFlags.GrantReadUriPermission | ActivityFlags.GrantWriteUriPermission;
    public bool Enabled { get; set; }
    public bool Weekly { get; set; }
    public int Weekday { get; set; }
    public int Minutes { get; set; } = 21 * 60;
    public int Keep { get; set; } = 7;
    public string Tree { get; set; } = "";
    public string Folder { get; set; } = "";
    public long Next { get; set; }
    public string Warning { get; set; } = "";
    public List<SavedCopy> History { get; set; } = [];
    public BackupHealth Health { get; set; } = new();

    internal long LastSaved => Math.Max(Health.LastSuccessful, History.FirstOrDefault()?.When ?? 0);

    internal static BackupPlan Load() =>
        JsonSerializer.Deserialize(Preferences.Default.Get(PlanKey, "{}"), BackupJson.Default.BackupPlan)
        ?? throw new InvalidDataException();

    internal void Save() =>
        Preferences.Default.Set(PlanKey, JsonSerializer.Serialize(this, BackupJson.Default.BackupPlan));

    internal string Response(bool password, bool restored, Verification? verification = null) => JsonSerializer.Serialize(
        new BackupStatus(true, Enabled, Weekly, Weekday, Minutes, Keep, Folder, password, Next, Warning,
            History.Select(x => new CopySummary(x.Id, x.When, x.Count, x.Manual, x.Verified)).ToArray(), restored,
            Health.NotifyFailure, Health.ActiveDelay(Enabled, Weekly), BackupAlerts.Allowed(),
            Health.Alert(Enabled, Weekly, LastSaved, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()) == "overdue",
            Health.Attempts.ToArray(), verification, LastSaved,
            Health.ActiveDelay(Enabled, Weekly) == 0 ? 0 : Health.Deadline(Weekly, LastSaved)),
        BackupJson.Default.BackupStatus);

    internal void Reschedule()
    {
        Next = Enabled ? BackupSchedule.Next(DateTimeOffset.UtcNow, TimeZoneInfo.Local, Minutes,
            Weekly ? (DayOfWeek)Weekday : null).ToUnixTimeMilliseconds() : 0;
    }

    internal void Change(JsonElement request)
    {
        if (request.TryGetProperty("enabled", out var enabled))
        {
            if (!Enabled && enabled.GetBoolean() && !Health.RemindWithoutSchedule)
                Health.Started = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            Enabled = enabled.GetBoolean();
        }
        if (request.TryGetProperty("weekly", out var weekly)) Weekly = weekly.GetBoolean();
        if (request.TryGetProperty("weekday", out var day)) Weekday = day.GetInt32();
        if (request.TryGetProperty("minutes", out var time)) Minutes = time.GetInt32();
        if (request.TryGetProperty("keep", out var keep)) Keep = keep.GetInt32();
        if (Keep is not (3 or 7 or 14) || Minutes is < 0 or > 1439 || Weekday is < 0 or > 6)
            throw new ArgumentException();
        if (request.TryGetProperty("enabled", out _) || request.TryGetProperty("weekly", out _) ||
            request.TryGetProperty("weekday", out _) || request.TryGetProperty("minutes", out _))
            Reschedule();
    }

    internal void SetAlerts(JsonElement request)
    {
        if (request.TryGetProperty("notifyFailure", out var notify)) Health.NotifyFailure = notify.GetBoolean();
        if (request.TryGetProperty("remindAfter", out var delay))
            Health.SetDelay(delay.GetInt32(), DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), Enabled);
    }

    internal static async Task<byte[]?> ReadKeyAsync()
    {
        try
        {
            string? secret = await SecureStorage.Default.GetAsync(SecretKey);
            return secret == null ? null : Convert.FromBase64String(secret);
        }
        catch (Exception)
        {
            // A restored phone might no longer have the corresponding keystore key.
            // Recovery with the original password remains available.
            return null;
        }
    }

    internal static Task SetKeyAsync(byte[] key) => SecureStorage.Default.SetAsync(SecretKey, Convert.ToBase64String(key));

    internal void SelectFolder(Uri tree)
    {
        string id = DocumentsContract.GetTreeDocumentId(tree) ?? throw new IOException();
        using var root = DocumentsContract.BuildDocumentUriUsingTree(tree, id) ?? throw new IOException();
        using var query = Resolver.Query(root, ["_display_name"], null, null, null);
        if (query == null || !query.MoveToFirst()) throw new IOException();
        string name = query.GetString(0) ?? "Backup folder";
        Resolver.TakePersistableUriPermission(tree, Grant);
        if (Tree != tree.ToString())
        {
            var previous = Tree;
            Tree = tree.ToString()!;
            // Keep every previous file. Another folder gets its own retention window.
            Health.LastSuccessful = LastSaved;
            History.Clear();
            Health.Attempts.Clear();
            if (!Health.RemindWithoutSchedule) Health.Started = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            if (previous.Length != 0)
            {
                try
                {
                    using var old = Uri.Parse(previous);
                    Resolver.ReleasePersistableUriPermission(old!, Grant);
                }
                catch (Exception) { /* The provider may have already revoked access. */ }
            }
        }
        Folder = name;
        Warning = "";
    }

    internal static byte[] Read(Uri file)
    {
        using var input = Resolver.OpenInputStream(file) ?? throw new IOException();
        using var result = new MemoryStream();
        var buffer = new byte[32 * 1024];
        int n;
        while ((n = input.Read(buffer)) > 0)
        {
            if (result.Length + n > ProtectedBackup.MaxBytes) throw new InvalidDataException();
            result.Write(buffer, 0, n);
        }
        return result.ToArray();
    }

    internal byte[] ReadCopy(string? id)
    {
        var copy = History.Find(c => c.Id == id) ?? throw new FileNotFoundException();
        using var file = Uri.Parse(copy.Document) ?? throw new IOException();
        var bytes = Read(file);
        if (Convert.ToHexString(SHA256.HashData(bytes)) != copy.Digest) throw new InvalidDataException();
        return bytes;
    }

    internal void Write(DiaryStore store, byte[] key, bool manual)
    {
        byte[] data = store.ExportBackup();
        try
        {
            int count = store.InspectBackup(data);
            byte[] encrypted = ProtectedBackup.Protect(data, key);
            using var tree = Uri.Parse(Tree) ?? throw new IOException();
            using var parent = DocumentsContract.BuildDocumentUriUsingTree(tree, DocumentsContract.GetTreeDocumentId(tree))
                ?? throw new IOException();
            var id = Guid.NewGuid().ToString("N");
            string name = $"PlanMyWeek-{DateTime.Now:yyyy-MM-dd-HHmmss}-{id[..8]}.qvb";
            using var file = DocumentsContract.CreateDocument(Resolver, parent, "application/octet-stream", name)
                ?? throw new IOException();
            if (History.Exists(c => c.Document == file.ToString())) throw new IOException();
            using (var output = Resolver.OpenOutputStream(file, "w") ?? throw new IOException())
            {
                output.Write(encrypted);
                output.Flush();
            }
            var saved = Read(file);
            if (!saved.AsSpan().SequenceEqual(encrypted)) throw new IOException();
            var checkedData = ProtectedBackup.Open(saved, key);
            try
            {
                if (!checkedData.AsSpan().SequenceEqual(data)) throw new IOException();
            }
            finally { CryptographicOperations.ZeroMemory(checkedData); }
            long savedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            History.Insert(0, new SavedCopy(id, savedAt, count, manual,
                file.ToString()!, Convert.ToHexString(SHA256.HashData(encrypted))) { Verified = savedAt });
            Health.Record(savedAt, true);
            Warning = "";
            Save();
            Prune();
        }
        finally { CryptographicOperations.ZeroMemory(data); }
    }

    private void Prune()
    {
        // Never enumerate or delete by name. Only this installation's recorded
        // document URIs are eligible, and the exact ciphertext must still match.
        foreach (var old in History.Skip(Keep).ToArray())
        {
            try
            {
                using var file = Uri.Parse(old.Document) ?? throw new IOException();
                if (Convert.ToHexString(SHA256.HashData(Read(file))) != old.Digest ||
                    !DocumentsContract.DeleteDocument(Resolver, file))
                    throw new IOException();
            }
            catch (Exception)
            {
                // Stop tracking changed, deleted or inaccessible documents so
                // a future run cannot accidentally remove a replacement file.
                Warning = "An older copy could not be removed. Check the backup folder.";
            }
            History.Remove(old);
        }
    }
}
