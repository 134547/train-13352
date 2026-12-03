import { db } from './db.ts';
import { logAudit } from './auth.ts';

export function runJourneyAutomationCycle() {
  const graceRow = db.prepare(`SELECT value FROM application_settings WHERE key = 'grace_period_days'`).get() as { value: string } | undefined;
  const graceDays = Math.max(1, parseInt(graceRow?.value || '5', 10) || 5);

  // 1. Ensure grace_end_date and duration_days are accurate
  const activeJourneys = db.prepare(`
    SELECT id, journey_code, name, start_date, end_date, status, grace_end_date
    FROM journeys
    WHERE status != 'Archived'
  `).all() as Array<{
    id: number; journey_code: string; name: string; start_date: string; end_date: string; status: string; grace_end_date: string | null;
  }>;

  const todayStr = new Date().toISOString().slice(0, 10);

  for (const j of activeJourneys) {
    const startMs = new Date(j.start_date).getTime();
    const endMs = new Date(j.end_date).getTime();
    const durationDays = Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1);

    const graceEnd = new Date(endMs + graceDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    db.prepare(`UPDATE journeys SET duration_days = ?, grace_end_date = ? WHERE id = ?`).run(durationDays, graceEnd, j.id);

    // Notify if journey starts within 3 days
    const daysToStart = Math.round((startMs - new Date(todayStr).getTime()) / (1000 * 60 * 60 * 24));
    if (daysToStart >= 0 && daysToStart <= 3 && j.status !== 'Completed') {
      const existingNotif = db.prepare(`
        SELECT id FROM notifications WHERE journey_id = ? AND type = 'JOURNEY_STARTING'
      `).get(j.id);
      if (!existingNotif) {
        db.prepare(`
          INSERT INTO notifications (type, title, message, journey_id)
          VALUES ('JOURNEY_STARTING', ?, ?, ?)
        `).run(
          `Journey Starting Soon: ${j.name}`,
          `${j.name} (${j.journey_code}) starts on ${j.start_date}. Verify tickets and coach assignments.`,
          j.id
        );
      }
    }

    // If end_date has passed, mark Completed (entering 5-day grace period)
    if (todayStr > j.end_date && j.status !== 'Completed') {
      db.prepare(`UPDATE journeys SET status = 'Completed', updated_at = datetime('now') WHERE id = ?`).run(j.id);
      db.prepare(`
        INSERT INTO notifications (type, title, message, journey_id)
        VALUES ('JOURNEY_COMPLETED', ?, ?, ?)
      `).run(
        `Journey Completed: ${j.name}`,
        `${j.name} ended on ${j.end_date}. It will be archived automatically after the ${graceDays}-day grace period (${graceEnd}).`,
        j.id
      );
    }

    // After 5 complete days past end_date, auto-archive
    if (todayStr >= graceEnd) {
      db.prepare(`
        UPDATE journeys SET status = 'Archived', archived_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(j.id);

      db.prepare(`
        INSERT INTO notifications (type, title, message, journey_id)
        VALUES ('JOURNEY_ARCHIVED', ?, ?, ?)
      `).run(
        `Journey Auto-Archived: ${j.name}`,
        `${j.name} (${j.journey_code}) completed its ${graceDays}-day grace period and was archived automatically. All financial and ticket records remain preserved.`,
        j.id
      );

      logAudit(
        { id: null, name: 'System Scheduler' },
        'JOURNEY_AUTO_ARCHIVED',
        'Journeys',
        j.id,
        { journey_code: j.journey_code, end_date: j.end_date, grace_end_date: graceEnd }
      );
    }
  }
}

let schedulerTimer: NodeJS.Timeout | null = null;

export function startAutomationScheduler() {
  try {
    runJourneyAutomationCycle();
  } catch (err) {
    console.error('Initial automation cycle error:', err);
  }
  if (schedulerTimer) clearInterval(schedulerTimer);
  schedulerTimer = setInterval(() => {
    try {
      runJourneyAutomationCycle();
    } catch (err) {
      console.error('Scheduled automation error:', err);
    }
  }, 15 * 60 * 1000);
}
