package os.symbiote.notes;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** A few times a day: reminders that another app or a sync put into the notes. */
public class ScanJob extends JobService {
  @Override public boolean onStartJob(final JobParameters job) {
    new Thread(new Runnable() {
      @Override public void run() {
        try { Phone.rescan(ScanJob.this); Phone.turn(ScanJob.this); } catch (Exception next) { /* the next run tries again */ }
        jobFinished(job, false);
      }
    }).start();
    return true;
  }
  @Override public boolean onStopJob(JobParameters job) { return false; }
}
