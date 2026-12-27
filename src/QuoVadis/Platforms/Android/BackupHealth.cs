namespace QuoVadis;

// No document names, entry text or key material are needed to decide whether
// to alert. This small record survives retention of fewer than seven copies.
internal sealed record BackupAttempt(long When, bool Saved);

internal sealed class BackupHealth
{
    public bool NotifyFailure { get; set; } = true;
    public int RemindAfter { get; set; } = -1;
    public bool RemindWithoutSchedule { get; set; }
    public long Started { get; set; }
    public long LastSuccessful { get; set; }
    public string Alerted { get; set; } = "";
    public List<BackupAttempt> Attempts { get; set; } = [];

    internal int Delay(bool weekly) => RemindAfter == -1 ? weekly ? 7 : 3 : RemindAfter;

    // A saved schedule from earlier builds must not opt a manual-only diary
    // into notifications. Explicitly choosing a delay works with either mode.
    internal int ActiveDelay(bool enabled, bool weekly) =>
        enabled || RemindWithoutSchedule ? Delay(weekly) : 0;

    internal void SetDelay(int days, long now, bool enabled)
    {
        if (days is not (0 or 1 or 3 or 7)) throw new ArgumentException();
        if (days > 0 && (Started == 0 || !enabled && !RemindWithoutSchedule)) Started = now;
        RemindAfter = days;
        RemindWithoutSchedule = days > 0;
    }

    internal void Record(long when, bool saved)
    {
        if (saved) LastSuccessful = when;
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

    internal long NextAlarm(bool enabled, bool weekly, long lastSaved, long scheduled, long now)
    {
        long next = enabled ? scheduled : 0;
        if (ActiveDelay(enabled, weekly) == 0) return next;
        long due = Deadline(weekly, lastSaved);
        return due > now && (next == 0 || due < next) ? due : next;
    }

    internal string Alert(bool enabled, bool weekly, long lastSaved, long now)
    {
        long late = ActiveDelay(enabled, weekly) == 0 ? 0 : Deadline(weekly, lastSaved);
        if (late > 0 && now >= late) return "overdue";
        return enabled && NotifyFailure && Attempts.FirstOrDefault() is { Saved: false } ? "failed" : "";
    }
}
