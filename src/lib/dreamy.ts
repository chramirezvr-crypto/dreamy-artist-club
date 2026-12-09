import type { Database } from "@/integrations/supabase/types";

export type ActivityType = Database["public"]["Enums"]["activity_type"];
export type ParticipationStatus = Database["public"]["Enums"]["participation_status"];
export type Activity = Database["public"]["Tables"]["activities"]["Row"];
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Participation = Database["public"]["Tables"]["participations"]["Row"];
export type TotemLog = Database["public"]["Tables"]["totem_logs"]["Row"];

/** Internal email domain: users only ever see their username. */
export const INTERNAL_EMAIL_DOMAIN = "users.dreamyartist.app";

export const USERNAME_RULE = /^[a-z0-9_.]{3,20}$/;

export const INSTAGRAM_RULE = /^[a-z0-9_.]{1,30}$/;

/** Normalizes an Instagram handle: no @, no spaces, lowercase. */
export function cleanInstagram(raw: string): string {
  return raw.trim().replace(/^@+/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/+$/, "").toLowerCase();
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function usernameToEmail(raw: string): string {
  return `${normalizeUsername(raw)}@${INTERNAL_EMAIL_DOMAIN}`;
}

export function validateUsername(raw: string): string | null {
  const u = normalizeUsername(raw);
  if (!USERNAME_RULE.test(u)) {
    return "Usa de 3 a 20 caracteres: letras, números, punto o guion bajo.";
  }
  return null;
}

export const TYPE_LABEL: Record<ActivityType, string> = {
  daily: "Diario",
  weekly: "Semanal",
  monthly: "Mensual",
};

export const STATUS_LABEL: Record<ParticipationStatus, string> = {
  confirmed: "Confirmado",
  attended: "Asistió",
  completed: "Completado",
  absent: "Ausente",
};

export const ACTIVITY_TYPES: ActivityType[] = ["daily", "weekly", "monthly"];
export const STATUSES: ParticipationStatus[] = ["confirmed", "attended", "completed", "absent"];

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
