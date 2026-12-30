import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Theme = Database["public"]["Tables"]["themes"]["Row"] & {
  /** 5.ª opción de color: tono difuso para tarjetas, modales y superficies (opcional). */
  surface_color?: string | null;
  /** Indica si el tema tiene variantes explícitas de día/noche. */
  supports_variants?: boolean | null;
  day_variant?: Record<string, string> | null;
  night_variant?: Record<string, string> | null;
};
export type AppSettings = Database["public"]["Tables"]["app_settings"]["Row"];

export const settingsQuery = queryOptions({
  queryKey: ["app-settings"],
  queryFn: async () =>
    (await supabase.from("app_settings").select("*").eq("id", 1).maybeSingle()).data,
  staleTime: 60_000,
});
export const useSettings = () => useQuery(settingsQuery);

export const themesQuery = queryOptions({
  queryKey: ["themes"],
  queryFn: async () =>
    (await supabase.from("themes").select("*").order("created_at")).data ?? [],
});
export const useThemes = () => useQuery(themesQuery);

export const tagsQuery = queryOptions({
  queryKey: ["tags"],
  queryFn: async () => (await supabase.from("tags").select("*").order("name")).data ?? [],
});
export const useTags = () => useQuery(tagsQuery);

/** Determina si un tema tiene versión diurna usable sin forzar adaptación. */
export function themeHasDayVariant(t: Theme | null | undefined): boolean {
  if (!t) return true;
  if (t.supports_variants === false) return false;
  const day = t.day_variant;
  if (!day || typeof day !== "object") return Boolean(t.supports_variants);
  return Boolean(day.bg || day.card || day.primary || day.background_color || day.surface_color);
}

/** Uploads an image to a private bucket and returns a long-lived signed URL. */
export async function uploadImage(
  bucket: "avatars" | "branding",
  folder: string,
  file: File,
): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Elige una imagen");
  if (file.size > 5 * 1024 * 1024) throw new Error("La imagen debe pesar menos de 5 MB");
  const ext = file.name.split(".").pop() || "png";
  const path = `${folder}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, file, { upsert: true, contentType: file.type });
  if (error) throw error;
  const { data, error: e2 } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
  if (e2 || !data) throw e2 ?? new Error("No se pudo subir");
  return data.signedUrl;
}

const THEME_VARS = [
  "--primary",
  "--ring",
  "--primary-glow",
  "--accent",
  "--background",
  "--card",
  "--popover",
  "--secondary",
  "--muted",
  "--sidebar",
  "--dream-surface",
  "--gradient-from",
  "--gradient-to",
  "--card-scrim",
] as const;

/** Applies a theme's colors to the whole document (dialogs included). Null restores the default palette. */
export function applyTheme(t: Theme | null | undefined) {
  if (typeof document === "undefined") return;
  const root = document.documentElement.style;
  const body = document.body.style;
  if (!t) {
    THEME_VARS.forEach((v) => root.removeProperty(v));
    body.removeProperty("background-image");
    body.removeProperty("background-size");
    body.removeProperty("background-attachment");
    return;
  }

  const bgHex = t.background_color;
  const surfaceHex = t.surface_color?.trim() || bgHex;

  root.setProperty("--primary", t.primary_color);
  root.setProperty("--ring", t.primary_color);
  root.setProperty("--primary-glow", t.glow_color);
  root.setProperty("--accent", t.accent_color);
  root.setProperty("--background", bgHex);

  // Degradados fundidos con el fondo y superficie del tema (sin teñir con --primary)
  root.setProperty("--gradient-from", bgHex);
  root.setProperty("--gradient-to", surfaceHex);
  root.setProperty(
    "--card-scrim",
    `linear-gradient(180deg, transparent 0%, color-mix(in oklab, ${surfaceHex} 55%, transparent) 52%, color-mix(in oklab, ${surfaceHex} 95%, transparent) 100%)`,
  );

  if (t.surface_color?.trim()) {
    root.setProperty("--card", surfaceHex);
    root.setProperty("--popover", surfaceHex);
    root.setProperty("--dream-surface", surfaceHex);
    root.setProperty("--sidebar", surfaceHex);
    root.setProperty("--secondary", `color-mix(in oklab, ${surfaceHex} 88%, ${bgHex} 12%)`);
    root.setProperty("--muted", `color-mix(in oklab, ${surfaceHex} 72%, ${bgHex} 28%)`);
  } else {
    root.removeProperty("--dream-surface");
    root.removeProperty("--card");
    root.removeProperty("--popover");
    root.removeProperty("--secondary");
    root.removeProperty("--muted");
    root.removeProperty("--sidebar");
  }

  if (t.background_url) {
    body.setProperty(
      "background-image",
      `linear-gradient(color-mix(in oklab, ${bgHex} 72%, transparent), color-mix(in oklab, ${bgHex} 88%, transparent)), url("${t.background_url}")`,
    );
    body.setProperty("background-size", "cover");
    body.setProperty("background-attachment", "fixed");
  } else {
    body.removeProperty("background-image");
    body.removeProperty("background-size");
    body.removeProperty("background-attachment");
  }
}
export type CurrencyMeta = {
  singular: string;
  plural: string;
  emoji: string;
  imageUrl: string | null;
};

/** Moneda GLOBAL (Ores) para cosméticos en toda la plataforma. */
export function getOreMeta(s: Partial<AppSettings> & Record<string, any> | null | undefined): CurrencyMeta {
  return {
    singular: s?.ore_name_singular || "Ore",
    plural: s?.ore_name_plural || "Ores",
    emoji: s?.ore_emoji || "💎",
    imageUrl: s?.ore_image_url || null,
  };
}

/** Moneda LOCAL (Coins) personalizable por el dueño de cada comunidad (antes Tótems). */
export function getCoinMeta(
  community: {
    coin_name_singular?: string | null;
    coin_name_plural?: string | null;
    coin_emoji?: string | null;
    coin_image_url?: string | null;
  } | null | undefined,
  fallbackSettings?: Partial<AppSettings> | null,
): CurrencyMeta {
  return {
    singular: community?.coin_name_singular || "Tótem",
    plural: community?.coin_name_plural || "Tótems",
    emoji: community?.coin_emoji || fallbackSettings?.totem_emoji || "🪬",
    imageUrl: community?.coin_image_url ?? fallbackSettings?.totem_image_url ?? null,
  };
}
