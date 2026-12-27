using System.Security.Cryptography;

namespace Diary.Core;

/// <summary>
/// A portable authenticated wrapper for the existing, validated JSON backup.
/// The key kept by Android SecureStorage is derived at setup. A fresh installation
/// can recover the same key from the salt in any copy and the user's password.
/// </summary>
public static class ProtectedBackup
{
    // Version 1 fixes the algorithm and work factor. An external document cannot
    // supply iteration counts, allocation sizes or an alternative cipher.
    private static ReadOnlySpan<byte> Magic => "QVB1"u8;
    private const int Salt = 16, Key = 32, Nonce = 12, Tag = 16;
    private const int Header = 4 + Salt + Nonce;
    public const int MaxBytes = Header + Tag + 16 * 1024 * 1024;

    public static byte[] CreateKey(string password)
    {
        if (string.IsNullOrWhiteSpace(password) || password.Length is < 12 or > 256)
            throw new ArgumentException("Choose a backup password between 12 and 256 characters.");
        return Derive(password, RandomNumberGenerator.GetBytes(Salt));
    }

    private static byte[] Derive(string password, ReadOnlySpan<byte> salt)
    {
        byte[] material = new byte[Salt + Key];
        salt.CopyTo(material);
        Rfc2898DeriveBytes.Pbkdf2(password, salt, material.AsSpan(Salt), 600_000, HashAlgorithmName.SHA256);
        return material;
    }

    public static byte[] Protect(ReadOnlySpan<byte> diary, ReadOnlySpan<byte> material)
    {
        if (diary.Length is 0 or > MaxBytes - Header - Tag || material.Length != Salt + Key)
            throw new InvalidDataException();
        byte[] result = new byte[Header + diary.Length + Tag];
        Magic.CopyTo(result);
        material[..Salt].CopyTo(result.AsSpan(4));
        var nonce = result.AsSpan(Header - Nonce, Nonce);
        RandomNumberGenerator.Fill(nonce);
        using var aes = new AesGcm(material[Salt..], Tag);
        aes.Encrypt(nonce, diary, result.AsSpan(Header, diary.Length), result.AsSpan(Header + diary.Length),
            result.AsSpan(0, Header));
        return result;
    }

    private static ReadOnlySpan<byte> ReadSalt(ReadOnlySpan<byte> file)
    {
        if (file.Length is <= Header + Tag or > MaxBytes || !file.StartsWith(Magic))
            throw new InvalidDataException("Choose an encrypted PlanMyWeek backup.");
        return file.Slice(4, Salt);
    }

    public static bool UsesKey(ReadOnlySpan<byte> file, ReadOnlySpan<byte> material) =>
        material.Length == Salt + Key && ReadSalt(file).SequenceEqual(material[..Salt]);

    public static byte[] Open(ReadOnlySpan<byte> file, string password)
    {
        var material = Derive(password, ReadSalt(file));
        try { return Open(file, material); }
        finally { CryptographicOperations.ZeroMemory(material); }
    }

    public static byte[] Open(ReadOnlySpan<byte> file, ReadOnlySpan<byte> material)
    {
        if (!UsesKey(file, material)) throw new CryptographicException();
        byte[] result = new byte[file.Length - Header - Tag];
        using var aes = new AesGcm(material[Salt..], Tag);
        aes.Decrypt(file.Slice(Header - Nonce, Nonce), file.Slice(Header, result.Length),
            file[^Tag..], result, file[..Header]);
        return result;
    }
}

public static class BackupSchedule
{
    // One local-time occurrence each day (or each selected weekday). If the
    // clock skips a local time in spring, run at the first valid minute.
    public static DateTimeOffset Next(DateTimeOffset now, TimeZoneInfo zone, int minutes, DayOfWeek? weekday)
    {
        if (minutes is < 0 or >= 1440 || weekday is < DayOfWeek.Sunday or > DayOfWeek.Saturday)
            throw new ArgumentOutOfRangeException();
        var local = TimeZoneInfo.ConvertTime(now, zone).Date.AddMinutes(minutes);
        for (; ; local = local.AddDays(1))
        {
            if (weekday.HasValue && local.DayOfWeek != weekday) continue;
            var valid = local;
            while (zone.IsInvalidTime(valid)) valid = valid.AddMinutes(1);
            var offset = zone.IsAmbiguousTime(valid)
                ? zone.GetAmbiguousTimeOffsets(valid).Max() : zone.GetUtcOffset(valid);
            var due = new DateTimeOffset(valid, offset);
            if (due > now) return due;
        }
    }
}
