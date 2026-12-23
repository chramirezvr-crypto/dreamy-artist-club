import { supabase } from "@/lib/db";

const TOUR_DONE_PREFIX = "dreamy_tour_done_";
const PUSH_REMIND_AT_PREFIX = "dreamy_push_remind_at_";
export const REMINDER_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 horas

export type UserOnboardingPrefs = {
  onboarding_completed: boolean;
  push_reminder_snoozed_until: string | null;
};

export function readLocalOnboarding(userId: string): UserOnboardingPrefs {
  if (typeof window === "undefined") {
    return { onboarding_completed: true, push_reminder_snoozed_until: null };
  }
  const completed = localStorage.getItem(`${TOUR_DONE_PREFIX}${userId}`) === "1";
  const snoozedMs = Number(localStorage.getItem(`${PUSH_REMIND_AT_PREFIX}${userId}`) || "0");
  return {
    onboarding_completed: completed,
    push_reminder_snoozed_until:
      Number.isFinite(snoozedMs) && snoozedMs > 0 ? new Date(snoozedMs).toISOString() : null,
  };
}

export function writeLocalOnboarding(userId: string, prefs: UserOnboardingPrefs) {
  if (typeof window === "undefined") return;
  localStorage.setItem(`${TOUR_DONE_PREFIX}${userId}`, prefs.onboarding_completed ? "1" : "0");
  if (prefs.push_reminder_snoozed_until) {
    localStorage.setItem(
      `${PUSH_REMIND_AT_PREFIX}${userId}`,
      String(new Date(prefs.push_reminder_snoozed_until).getTime()),
    );
  } else {
    localStorage.removeItem(`${PUSH_REMIND_AT_PREFIX}${userId}`);
  }
}

export async function fetchRemoteOnboarding(userId: string): Promise<UserOnboardingPrefs> {
  const { data, error } = await supabase
    .from("user_preferences")
    .select("onboarding_completed, push_reminder_snoozed_until")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) {
    return readLocalOnboarding(userId);
  }

  const prefs: UserOnboardingPrefs = {
    onboarding_completed: Boolean(data.onboarding_completed),
    push_reminder_snoozed_until: data.push_reminder_snoozed_until ?? null,
  };
  writeLocalOnboarding(userId, prefs);
  return prefs;
}

export async function saveOnboardingCompleted(userId: string, completed = true) {
  const current = readLocalOnboarding(userId);
  const next: UserOnboardingPrefs = { ...current, onboarding_completed: completed };
  writeLocalOnboarding(userId, next);

  await supabase.from("user_preferences").upsert(
    {
      user_id: userId,
      onboarding_completed: completed,
      onboarding_completed_at: completed ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
}

export async function savePushSnooze(userId: string, durationMs = REMINDER_INTERVAL_MS) {
  const untilIso = new Date(Date.now() + durationMs).toISOString();
  const current = readLocalOnboarding(userId);
  const next: UserOnboardingPrefs = { ...current, push_reminder_snoozed_until: untilIso };
  writeLocalOnboarding(userId, next);

  await supabase.from("user_preferences").upsert(
    {
      user_id: userId,
      onboarding_completed: current.onboarding_completed,
      push_reminder_snoozed_until: untilIso,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
}

export function isPushPermissionGranted(): boolean {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  return Notification.permission === "granted";
}

export function shouldShowPushReminder(prefs: UserOnboardingPrefs): boolean {
  if (isPushPermissionGranted()) return false;
  if (!prefs.onboarding_completed) return false;
  if (!prefs.push_reminder_snoozed_until) return true;
  return Date.now() >= new Date(prefs.push_reminder_snoozed_until).getTime();
}
