namespace QuoVadis;

// No document names, entry text or key material are needed to decide whether
// to alert. This small record survives retention of fewer than seven copies.
internal sealed record BackupAttempt(long When, bool Saved);

internal sealed class BackupHealth
{
    public bool NotifyFailure { get; set; } = true;
    public int RemindAfter { get; set; } = -1;
    public long Started { get; set; }
    public string Alerted { get; set; } = "";
    public List<BackupAttempt> Attempts { get; set; } = [];

    internal int Delay(bool weekly) => RemindAfter == -1 ? weekly ? 7 : 3 : RemindAfter;

    internal void Record(long when, bool saved)
    {
        var day = DateTimeOffset.FromUnixTimeMilliseconds(when).LocalDateTime.Date;
        Attempts.RemoveAll(a => DateTimeOffset.FromUnixTimeMilliseconds(a.When).LocalDateTime.Date == day);
        Attempts.Insert(0, new(when, saved));
        if (Attempts.Count > 7) Attempts.RemoveRange(7, Attempts.Count - 7);
    }

    internal long Deadline(bool weekly, long lastSaved)
    {
        int days = Delay(weekly);
        long from = lastSaved > 0 ? lastSaved : Started;
        if (days == 0 || from <= 0) return 0;
        // A scheduled copy may be completing, particularly after a clock change
        // or when Android defers an idle alarm. Give it the normal retry window.
        return from + (days * 24L + 2) * 60 * 60 * 1000;
    }

    internal string Alert(bool enabled, bool weekly, long lastSaved, long now)
    {
        if (!enabled) return "";
        long late = Deadline(weekly, lastSaved);
        if (late > 0 && now >= late) return "overdue";
        return NotifyFailure && Attempts.FirstOrDefault() is { Saved: false } ? "failed" : "";
    }
}
