namespace QuoVadis;

// Main-thread state for a single Activity. Neither an authenticated session nor
// its deadline survives process death. Times come from elapsedRealtime, which
// includes sleep and cannot be extended by changing the wall clock.
internal sealed class DiaryGate
{
    private bool enabled, locked, foreground, destroyed;
    private long? left;
    private TaskCompletionSource? waiting;

    public bool Covered => enabled && (locked || !foreground);
    public bool Foreground => foreground && !destroyed;

    public void Start(bool protect) => enabled = locked = protect;

    public void Pause(long now)
    {
        foreground = false;
        if (enabled) left ??= now;
    }

    public void Resume(long now, int seconds)
    {
        foreground = true;
        if (enabled && left is long start && (now < start || now - start >= seconds * 1000L))
            locked = true;
        left = null;
        ReleaseIfVisible();
    }

    public void Lock() => locked = true;

    // Only called after Android confirms the user, or for an already
    // authenticated settings change that doesn't weaken protection.
    public void Authorize(bool protect)
    {
        if (!Foreground) throw new OperationCanceledException();
        enabled = protect;
        locked = false;
        ReleaseIfVisible();
    }

    public async Task WaitAsync()
    {
        while (Covered && !destroyed)
        {
            waiting ??= new(TaskCreationOptions.RunContinuationsAsynchronously);
            await waiting.Task;
        }
        if (destroyed) throw new OperationCanceledException();
    }

    private void ReleaseIfVisible()
    {
        if (Covered) return;
        waiting?.TrySetResult();
        waiting = null;
    }

    public void Destroy()
    {
        destroyed = true;
        waiting?.TrySetCanceled();
    }
}
