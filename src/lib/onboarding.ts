const TOUR_DONE_PREFIX = "dreamy_tour_done_";
const PUSH_REMIND_AT_PREFIX = "dreamy_push_remind_at_";
const REMINDER_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 horas (ajústalo a lo que prefieras)

export function hasCompletedOnboarding(userId: string): boolean {
  if (typeof window === "undefined") return true;
  return localStorage.getItem(`${TOUR_DONE_PREFIX}${userId}`) === "1";
}

export function markOnboardingCompleted(userId: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(`${TOUR_DONE_PREFIX}${userId}`, "1");
}

export function resetOnboarding(userId: string) {
  if (typeof window === "undefined") return;
  localStorage.removeItem(`${TOUR_DONE_PREFIX}${userId}`);
  localStorage.removeItem(`${PUSH_REMIND_AT_PREFIX}${userId}`);
}

export function snoozePushReminder(userId: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(`${PUSH_REMIND_AT_PREFIX}${userId}`, String(Date.now()));
}

export function isPushCurrentlyEnabled(): boolean {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  return Notification.permission === "granted";
}

export function shouldShowPushReminder(userId: string): boolean {
  if (typeof window === "undefined") return false;
  if (isPushCurrentlyEnabled()) return false;
  if (!hasCompletedOnboarding(userId)) return false;

  const raw = localStorage.getItem(`${PUSH_REMIND_AT_PREFIX}${userId}`);
  if (!raw) return true;
  const lastDismissed = Number(raw);
  if (!Number.isFinite(lastDismissed)) return true;
  return Date.now() - lastDismissed >= REMINDER_INTERVAL_MS;
}
