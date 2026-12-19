import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Theme = Database["public"]["Tables"]["themes"]["Row"] & {
  /** 5.ª opción de color: tono difuso para tarjetas, modales y superficies (opcional). */
  surface_color?: string | null;
};
export type AppSettings = Database["public"]["Tables"]["app_settings"]["Row"];

export const settingsQuery = queryOptions({
  queryKey: ["app-settings"],
  queryFn: async () => (await supabase.from("app_settings").select("*").eq("id", 1).maybeSingle()).data,
  staleTime: 60_000,
});
export const useSettings = () => useQuery(settingsQuery);

export const themesQuery = queryOptions({
  queryKey: ["themes"],
  queryFn: async () => (await supabase.from("themes").select("*").order("created_at")).data ?? [],
});
export const useThemes = () => useQuery(themesQuery);

export const tagsQuery = queryOptions({
  queryKey: ["tags"],
  queryFn: async () => (await supabase.from("tags").select("*").order("name")).data ?? [],
});
export const useTags = () => useQuery(tagsQuery);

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
  "--dream-surface",
] as const;

/** Applies a theme's colors to the whole document (dialogs included). Null restores the default palette. */
export function applyTheme(t: Theme | null | undefined) {
  if (typeof document === "undefined") return;
  const root = document.documentElement.style;
  const body = document.body.style;
  if (!t) {
    THEME_VARS.forEach((v) => root.removeProperty(v));
    body.removeProperty("background-image");
    return;
  }
  root.setProperty("--primary", t.primary_color);
  root.setProperty("--ring", t.primary_color);
  root.setProperty("--primary-glow", t.glow_color);
  root.setProperty("--accent", t.accent_color);
  root.setProperty("--background", t.background_color);

  const surfaceHex = t.surface_color?.trim();
  if (surfaceHex) {
    root.setProperty("--secondary", `color-mix(in oklab, ${surfaceHex} 75%, ${t.primary_color} 12%)`);
root.setProperty("--muted", `color-mix(in oklab, ${surfaceHex} 68%, ${t.background_color})`);
root.setProperty("--sidebar", surfaceHex);
  } else {
    root.removeProperty("--dream-surface");
    root.removeProperty("--card");
    root.removeProperty("--popover");
  }

  if (t.background_url) {
    body.setProperty(
      "background-image",
      `linear-gradient(color-mix(in oklab, ${t.background_color} 70%, transparent), color-mix(in oklab, ${t.background_color} 85%, transparent)), url("${t.background_url}")`,
    );
    body.setProperty("background-size", "cover");
    body.setProperty("background-attachment", "fixed");
  } else {
    body.removeProperty("background-image");
  }
}
