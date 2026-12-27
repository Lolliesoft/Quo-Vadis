using QuoVadis;

internal static class LockTests
{
    public static void Run()
    {
        static void Check(bool assertion, string message)
        {
            if (!assertion) throw new InvalidOperationException(message);
        }

        var gate = new DiaryGate();
        gate.Start(false);
        gate.Resume(0, 60);
        Check(!gate.Covered && gate.WaitAsync().IsCompletedSuccessfully, "Upgrade must leave the diary open");
        gate.Authorize(true);
        gate.Pause(1000);
        var pending = gate.WaitAsync();
        Check(gate.Covered && !pending.IsCompleted, "Pause must hide content and block new requests");
        gate.Resume(60999, 60);
        Check(!gate.Covered && pending.Wait(2000), "Grace period should let the owner resume a draft");
        gate.Pause(62000);
        gate.Pause(71000);
        gate.Resume(122000, 60);
        Check(gate.Covered, "The delay must expire even after a duplicate pause");
        gate.Pause(123000);
        gate.Resume(123001, 60);
        Check(gate.Covered, "Returning quickly must never bypass an existing lock");
        gate.Authorize(true);
        gate.Pause(124000);
        gate.Resume(124000, 0);
        Check(gate.Covered, "Immediate locking must cover even a short pause");
        gate.Authorize(true);
        gate.Lock();
        Check(gate.Covered, "Manual lock must skip the grace period");
        gate.Authorize(false);
        Check(!gate.Covered, "Verified disable should let the owner return");

        var cold = new DiaryGate();
        cold.Start(true);
        var load = cold.WaitAsync();
        cold.Resume(0, 900);
        Check(cold.Covered && !load.IsCompleted, "A cold launch must require authentication");
        cold.Authorize(true);
        Check(load.Wait(2000), "The load must resume after authentication");
        cold.Pause(800);
        try
        {
            cold.Authorize(false);
            throw new InvalidOperationException("A stale callback disabled protection");
        }
        catch (OperationCanceledException) { }
        var request = cold.WaitAsync();
        cold.Destroy();
        try
        {
            request.GetAwaiter().GetResult();
            throw new InvalidOperationException("Activity destruction must cancel any blocked requests");
        }
        catch (OperationCanceledException) { }
        Console.WriteLine("Diary lock lifecycle tests passed.");
    }
}
