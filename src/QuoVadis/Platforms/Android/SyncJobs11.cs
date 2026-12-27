using Android.App;
using Android.App.Job;
using Android.Content;
using Diary.Core;
using Microsoft.Extensions.DependencyInjection;
using System.Text.Json;

namespace QuoVadis;

// Only non-sensitive scheduling hints live here. The worker always consults
// the current link and the sync engine rechecks transport and pause policy.
internal static class SyncJobs11
{
    private const int Interval=4121, AfterEdit=4122;
    private const string ModeKey="drive11.scheduling";
    private static readonly object Gate=new();
    private static Context Context => Android.App.Application.Context;
    private static JobScheduler Scheduler => (JobScheduler)Context.GetSystemService(Android.Content.Context.JobSchedulerService)!;

    private static void Schedule(int id,string mode)
    {
        using var component=new ComponentName(Context,Java.Lang.Class.FromType(typeof(SyncJob11)));
        using var builder=new JobInfo.Builder(id,component);
        builder.SetPersisted(true);
        if(mode!="relay") builder.SetRequiredNetworkType(mode=="wifi"?NetworkType.Unmetered:NetworkType.Any);
        if(id==Interval) builder.SetPeriodic(20*60*1000L);
        else builder.SetMinimumLatency(30*1000L);
        using var job=builder.Build();
        if(Scheduler.Schedule(job!)==JobScheduler.ResultFailure)throw new InvalidOperationException();
    }

    internal static void Configure(JsonElement response)
    {
        if(!response.TryGetProperty("connected",out var connected))return;
        static bool On(JsonElement item,string name)=>item.TryGetProperty(name,out var field) && field.ValueKind==JsonValueKind.True;
        string mode="";
        if(connected.ValueKind==JsonValueKind.True)
        {
            if(!response.TryGetProperty("link",out var link) || link.ValueKind!=JsonValueKind.Object)return;
            // A timed pause keeps its periodic check so it can expire while
            // the app is closed. A manual pause has no work until resumed.
            bool indefinite=link.TryGetProperty("until",out var until) && until.TryGetInt64(out var value) && value<0;
            if(On(link,"auto") && !indefinite)
                mode=On(link,"relay")?"relay":On(link,"wifi")?"wifi":"any";
        }
        try
        {
            lock(Gate)
            {
                var old=Preferences.Default.Get(ModeKey,"");
                if(old!=mode)
                {
                    Preferences.Default.Set(ModeKey,mode);
                    Scheduler.Cancel(AfterEdit);
                    Scheduler.Cancel(Interval);
                }
                if(mode!="" && Scheduler.GetPendingJob(Interval)==null)
                    Schedule(Interval,mode);
            }
        }
        catch(Exception ex) { Warn(ex); }
    }

    internal static void Saved()
    {
        try
        {
            lock(Gate)
            {
                var mode=Preferences.Default.Get(ModeKey,"");
                // One pending check covers bursts of typing. Avoid replacing
                // an already-running worker or postponing it with each edit.
                if(mode!="" && Scheduler.GetPendingJob(AfterEdit)==null)Schedule(AfterEdit,mode);
            }
        }
        catch(Exception ex) { Warn(ex); }
    }

    private static void Warn(Exception ex)=>Android.Util.Log.Warn("PlanMyWeek","Background scheduling unavailable: "+ex.GetType().Name);
}

[Service(Permission="android.permission.BIND_JOB_SERVICE",Exported=true)]
public sealed class SyncJob11 : JobService
{
    private readonly Dictionary<int,CancellationTokenSource> running=new();

    public override bool OnStartJob(JobParameters? parameters)
    {
        if(parameters==null)return false;
        int id=parameters.JobId;
        var work=running[id]=new CancellationTokenSource(TimeSpan.FromMinutes(4));
        _=Task.Run(async ()=>
        {
            bool retry=false;
            try { await DiaryPage.BackgroundSync11Async(work.Token); }
            catch(Exception) { retry=true; }
            MainThread.BeginInvokeOnMainThread(()=>
            {
                if(running.GetValueOrDefault(id)==work)
                {
                    running.Remove(id);
                    JobFinished(parameters,retry);
                }
                work.Dispose();
            });
        });
        return true;
    }

    public override bool OnStopJob(JobParameters? parameters)
    {
        if(parameters!=null && running.Remove(parameters.JobId,out var work))work.Cancel();
        return true;
    }
}

public partial class MainActivity
{
    internal bool InForeground11=>diaryGate.Foreground;
    internal bool DiaryCovered11=>diaryGate.Covered;
    internal async Task NotifySync11Async()
    {
        if(diaryGate.Foreground && !diaryGate.Covered && Page is { IsDiaryReady:true } page)
            await page.CheckSync11Async();
    }
}

public sealed partial class DiaryPage
{
    private static int syncUpdate;
    internal static async Task BackgroundSync11Async(CancellationToken token)
    {
        // Protected sessions and open editors are handled by foreground JS.
        // A headless worker must never show a prompt or open protected data.
        if(DiaryProtection.Read().Enabled || MainActivity.JournalGuard ||
           await MainThread.InvokeOnMainThreadAsync(()=>Platform.CurrentActivity is MainActivity { InForeground11:true })) return;
        var db=IPlatformApplication.Current!.Services.GetRequiredService<DiaryStore>();
        if(db.HasPrivateData())return;
        var engine=new SyncEngine10(db,FileSystem.AppDataDirectory,new AndroidSyncHost());
        using var result=JsonDocument.Parse(await engine.BackgroundAsync(token));
        bool reload=result.RootElement.TryGetProperty("reload",out var field) && field.ValueKind==JsonValueKind.True;
        Interlocked.Or(ref syncUpdate,reload?3:1);
        if(reload)AndroidReminders.Current.Refresh();
        await MainThread.InvokeOnMainThreadAsync(async ()=>
        {
            if(Platform.CurrentActivity is MainActivity current)await current.NotifySync11Async();
        });
    }

    internal async Task CheckSync11Async()
    {
        if(!IsDiaryReady || paper.Handler==null)return;
        int flags=Interlocked.Exchange(ref syncUpdate,0);
        if(flags==0)return;
        try
        {
            // The WebView defers any reload while an editor has unsaved text.
            await paper.EvaluateJavaScriptAsync((flags&2)!=0
                ?"window.Sync11Activity?.(true)":"window.Sync11Activity?.(false)");
        }
        catch { Interlocked.Or(ref syncUpdate,flags); }
    }
}
