import { supabase } from "@/lib/db";

export type ThemeMode = "light" | "dark";
export type ThemeScheduleMode = "manual" | "system_hour" | "custom_hour";
export type SurfaceColorMode = "unified" | "custom";

export interface ThemeVariant {
  bg?: string;
  card?: string;
  primary?: string;
  glow?: string;
  accent?: string;
  text?: string;
  border?: string;
  background_url?: string | null;
  // Compatibilidad con los campos guardados en BD
  background_color?: string;
  surface_color?: string;
  primary_color?: string;
  glow_color?: string;
  accent_color?: string;
}

export function normalizeThemeVariant(raw: unknown): ThemeVariant | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const bg = (r.bg as string | undefined) ?? (r.background_color as string | undefined);
  const card =
    (r.card as string | undefined) ??
    (r.surface_color as string | undefined) ??
    bg;
  const primary = (r.primary as string | undefined) ?? (r.primary_color as string | undefined);
  const glow = (r.glow as string | undefined) ?? (r.glow_color as string | undefined);
  const accent = (r.accent as string | undefined) ?? (r.accent_color as string | undefined);
  const border = r.border as string | undefined;
  const text = r.text as string | undefined;
  const background_url = (r.background_url as string | null | undefined) ?? null;

  if (!bg && !card && !primary) return undefined;

  return {
    bg,
    card,
    primary,
    glow,
    accent,
    border,
    text,
    background_url,
    background_color: bg,
    surface_color: card,
    primary_color: primary,
    glow_color: glow,
    accent_color: accent,
  };
}


export interface CommunityTheme {
  id: string;
  name: string;
  supportsVariants: boolean;
  day?: ThemeVariant;
  night?: ThemeVariant;
  bg?: string;
  card?: string;
  primary?: string;
  background_url?: string | null;
}

export interface UserThemeSettings {
  mode: ThemeMode;
  scheduleMode: ThemeScheduleMode;
  dayStartHour: number;
  nightStartHour: number;
  selectedThemeId: string | null;
  wallpaperUrl: string | null;
  wallpaperBlurPx: number;
  surfaceMode: SurfaceColorMode;
  customSurfaceHex: string;
}

export interface AdminThemeDefaults {
  defaultChatThemeId: string | null;
  defaultDayThemeId: string | null;
  defaultNightThemeId: string | null;
  aboutText: string;
  defaultDayPalette?: ThemeVariant & { background_url?: string | null };
  defaultNightPalette?: ThemeVariant & { background_url?: string | null };
}

export const USER_THEME_STORAGE_KEY = "dreamy_user_theme_settings_v1";
export const ADMIN_THEME_DEFAULTS_KEY = "dreamy_admin_theme_defaults_v1";
export const DAY_NIGHT_BUBBLE_KEY = "dreamy_day_night_bubble_v1";
export const THEME_CHANGE_EVENT = "dreamy:theme-changed";

export const DEFAULT_USER_THEME_SETTINGS: UserThemeSettings = {
  mode: "dark",
  scheduleMode: "manual",
  dayStartHour: 7,
  nightStartHour: 19,
  selectedThemeId: null,
  wallpaperUrl: null,
  wallpaperBlurPx: 10,
  surfaceMode: "unified",
  customSurfaceHex: "#141416",
};

export const BUILTIN_BW_THEMES: CommunityTheme[] = [
  {
    id: "builtin-bw",
    name: "Blanco y Negro (Predeterminado)",
    supportsVariants: true,
    day: {
      bg: "#ececef",
      card: "#f8f8fa",
      primary: "#18181b",
      text: "#18181b",
      border: "#d4d4d8",
    },
    night: {
      bg: "#0b0b0c",
      card: "#141416",
      primary: "#f4f4f5",
      text: "#f4f4f5",
      border: "#27272a",
    },
  },
];

let cachedRemoteThemes: CommunityTheme[] = [];
let cachedRemoteDefaults: Partial<AdminThemeDefaults> = {};
let hydratePromise: Promise<void> | null = null;

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0.5;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * toLinear(rgb.r) +
    0.7152 * toLinear(rgb.g) +
    0.0722 * toLinear(rgb.b)
  );
}

export function getAllAvailableThemes(extraThemes?: CommunityTheme[]): CommunityTheme[] {
  const remote = extraThemes ?? cachedRemoteThemes;
  return [...BUILTIN_BW_THEMES, ...remote];
}

export function resolveSelectedTheme(
  settings: UserThemeSettings,
  defaults?: Partial<AdminThemeDefaults>,
  extraThemes?: CommunityTheme[],
): CommunityTheme {
  const allThemes = getAllAvailableThemes(extraThemes);
  const localDefaults = readLocalDefaultsAndBubble();
  const mergedDefaults: Partial<AdminThemeDefaults> = {
    ...localDefaults,
    ...cachedRemoteDefaults,
    ...(defaults ?? {}),
  };

  return (
    allThemes.find((t) => t.id === settings.selectedThemeId) ??
    allThemes.find(
      (t) =>
        t.id ===
        (settings.mode === "light"
          ? mergedDefaults.defaultDayThemeId
          : mergedDefaults.defaultNightThemeId),
    ) ??
    allThemes.find((t) => t.id === mergedDefaults.defaultChatThemeId) ??
    BUILTIN_BW_THEMES[0]
  );
}

/** Indica si el tema activo tiene versión diurna habilitada para cambiar a modo claro. */
export function canAdaptThemeToDay(
  settings?: UserThemeSettings,
  defaults?: Partial<AdminThemeDefaults>,
  extraThemes?: CommunityTheme[],
): { allowed: boolean; reason: string; theme: CommunityTheme } {
  const s = settings ?? readUserThemeSettings();
  const theme = resolveSelectedTheme(s, defaults, extraThemes);
  const day = normalizeThemeVariant(theme.day);
  const hasDayVariant = Boolean(
    theme.supportsVariants &&
      day &&
      (day.bg || day.card || day.primary || day.background_color || day.surface_color),
  );

  if (theme.id === "builtin-bw" || hasDayVariant) {
    return { allowed: true, reason: "", theme };
  }

  return {
    allowed: false,
    reason:
      "Este tema no tiene versión diurna; no se puede adaptar al modo claro.",
    theme,
  };
}

export function readUserThemeSettings(): UserThemeSettings {
  if (typeof window === "undefined") return DEFAULT_USER_THEME_SETTINGS;
  try {
    const raw = localStorage.getItem(USER_THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_USER_THEME_SETTINGS;
    return { ...DEFAULT_USER_THEME_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_USER_THEME_SETTINGS;
  }
}

export function writeUserThemeSettings(next: UserThemeSettings) {
  if (typeof window === "undefined") return;
  localStorage.setItem(USER_THEME_STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: next }));
}

function readLocalDefaultsAndBubble(): Partial<AdminThemeDefaults> {
  if (typeof window === "undefined") return {};
  let merged: Partial<AdminThemeDefaults> = {};
  try {
    const rawDefaults = localStorage.getItem(ADMIN_THEME_DEFAULTS_KEY);
    if (rawDefaults) merged = { ...merged, ...JSON.parse(rawDefaults) };
  } catch {
    // ignorar
  }
  try {
    const rawBubble = localStorage.getItem(DAY_NIGHT_BUBBLE_KEY);
    if (rawBubble) {
      const parsed = JSON.parse(rawBubble) as {
        day?: ThemeVariant & { background_url?: string | null };
        night?: ThemeVariant & { background_url?: string | null };
      };
      merged = {
        ...merged,
        defaultDayPalette: { ...(merged.defaultDayPalette ?? {}), ...(parsed.day ?? {}) },
        defaultNightPalette: { ...(merged.defaultNightPalette ?? {}), ...(parsed.night ?? {}) },
      };
    }
  } catch {
    // ignorar
  }
  return merged;
}

export function resolveEffectiveMode(
  settings: UserThemeSettings,
  now = new Date(),
): ThemeMode {
  if (settings.scheduleMode === "manual") return settings.mode;

  const hour = now.getHours();
  const dayStart = settings.scheduleMode === "system_hour" ? 7 : settings.dayStartHour;
  const nightStart = settings.scheduleMode === "system_hour" ? 19 : settings.nightStartHour;

  if (dayStart < nightStart) {
    return hour >= dayStart && hour < nightStart ? "light" : "dark";
  }
  return hour >= nightStart && hour < dayStart ? "dark" : "light";
}

export function applyThemeEngine(params?: {
  settings?: UserThemeSettings;
  themes?: CommunityTheme[];
  defaults?: Partial<AdminThemeDefaults>;
  now?: Date;
}) {
  if (typeof document === "undefined") return;
  const settings = params?.settings ?? readUserThemeSettings();
  const localDefaults = readLocalDefaultsAndBubble();
  const defaults: Partial<AdminThemeDefaults> = {
    ...localDefaults,
    ...cachedRemoteDefaults,
    ...(params?.defaults ?? {}),
  };
  const now = params?.now ?? new Date();

    let effectiveMode = resolveEffectiveMode(settings, now);
  const chosen = resolveSelectedTheme(settings, defaults, params?.themes);

  const rawDay = normalizeThemeVariant(chosen.day);
  const rawNight = normalizeThemeVariant(chosen.night);

  // Si el tema no soporta variantes y está en modo claro, evitamos buguear su paleta
  const hasDayVariant = Boolean(
    chosen.supportsVariants &&
      rawDay &&
      (rawDay.bg || rawDay.card || rawDay.primary || rawDay.background_color || rawDay.surface_color),
  );
  if (effectiveMode === "light" && chosen.id !== "builtin-bw" && !hasDayVariant) {
    effectiveMode = "dark";
  }

  const modeBubble =
    effectiveMode === "light"
      ? defaults.defaultDayPalette
      : defaults.defaultNightPalette;

  const variant: ThemeVariant = chosen.supportsVariants
    ? effectiveMode === "light"
      ? (rawDay ?? BUILTIN_BW_THEMES[0].day!)
      : (rawNight ?? BUILTIN_BW_THEMES[0].night!)
    : {
        bg: chosen.bg ?? "#0b0b0c",
        card: chosen.card ?? "#141416",
        primary: chosen.primary ?? "#f4f4f5",
        background_url: chosen.background_url ?? null,
      };

  const root = document.documentElement;
  root.classList.toggle("dark", effectiveMode === "dark");
  root.dataset.themeMode = effectiveMode;
  root.dataset.themeSupportsDay = chosen.id === "builtin-bw" || hasDayVariant ? "true" : "false";

  const baseBg =
    variant.bg ??
    modeBubble?.bg ??
    (effectiveMode === "light" ? "#ececef" : "#0b0b0c");

  const surfaceCard =
    settings.surfaceMode === "custom"
      ? settings.customSurfaceHex
      : (variant.card ??
        modeBubble?.card ??
        (effectiveMode === "light" ? "#f8f8fa" : "#141416"));

  const isLightSurface = relativeLuminance(surfaceCard) > 0.55;
  const ink = isLightSurface ? "#18181b" : "#f4f4f5";
  const inkMuted = isLightSurface ? "#52525b" : "#a1a1aa";
  const secondaryBg = isLightSurface ? "#e4e4e7" : "#27272a";
  const borderHex = isLightSurface ? "#d4d4d8" : "#27272a";

  root.style.colorScheme = effectiveMode;
  root.style.setProperty("--background", baseBg);
  root.style.setProperty("--foreground", effectiveMode === "light" ? "#18181b" : "#f4f4f5");
  root.style.setProperty("--card", surfaceCard);
  root.style.setProperty("--card-foreground", ink);
  root.style.setProperty("--popover", surfaceCard);
  root.style.setProperty("--popover-foreground", ink);
  root.style.setProperty("--dialog", surfaceCard);
  root.style.setProperty("--muted", secondaryBg);
  root.style.setProperty("--muted-foreground", inkMuted);
  root.style.setProperty("--secondary", secondaryBg);
  root.style.setProperty("--secondary-foreground", ink);
  root.style.setProperty("--border", variant.border ?? borderHex);
  root.style.setProperty("--input", borderHex);

  // Degradados fundidos con el fondo/superficie del tema (no con el botón)
  root.style.setProperty("--gradient-from", baseBg);
  root.style.setProperty("--gradient-to", surfaceCard);
  root.style.setProperty(
    "--card-scrim",
    `linear-gradient(180deg, transparent 0%, color-mix(in srgb, ${surfaceCard} 55%, transparent) 52%, color-mix(in srgb, ${surfaceCard} 94%, transparent) 100%)`,
  );

  const primaryHex = variant.primary ?? modeBubble?.primary;
  if (primaryHex) {
    const isLightPrimary = relativeLuminance(primaryHex) > 0.6;
    root.style.setProperty("--primary", primaryHex);
    root.style.setProperty("--primary-foreground", isLightPrimary ? "#111113" : "#ffffff");
    root.style.setProperty("--ring", primaryHex);
  }

  root.style.setProperty("--totem-bg", secondaryBg);
  root.style.setProperty("--totem-fg", ink);
  root.style.setProperty("--totem-border", primaryHex ?? borderHex);

  const effectiveWallpaper =
    settings.wallpaperUrl ||
    variant.background_url ||
    chosen.background_url ||
    modeBubble?.background_url ||
    null;

  root.dataset.wallpaperActive = effectiveWallpaper ? "true" : "false";

  const layerId = "dreamy-wallpaper-layer";
  let layer = document.getElementById(layerId) as HTMLDivElement | null;
  if (effectiveWallpaper) {
    if (!layer) {
      layer = document.createElement("div");
      layer.id = layerId;
      layer.style.position = "fixed";
      layer.style.inset = "-24px";
      layer.style.zIndex = "0";
      layer.style.pointerEvents = "none";
      layer.style.backgroundSize = "cover";
      layer.style.backgroundPosition = "center";
      document.body.prepend(layer);
    }
    layer.style.backgroundImage = `url("${effectiveWallpaper}")`;
    layer.style.filter = `blur(${Math.max(0, Math.min(28, settings.wallpaperBlurPx))}px)`;
    layer.style.opacity = effectiveMode === "dark" ? "0.42" : "0.35";
    document.body.style.backgroundColor = "transparent";
  } else {
    if (layer) layer.remove();
    document.body.style.backgroundColor = baseBg;
  }
}

export async function hydrateAndApplyThemeEngine(): Promise<void> {
  if (hydratePromise) return hydratePromise;
  applyThemeEngine();

  hydratePromise = (async () => {
    try {
      const [{ data: themesRows }, { data: brandingRow }] = await Promise.all([
        supabase.from("themes").select("*"),
        supabase.from("branding_settings").select("*").eq("id", "global").maybeSingle(),
      ]);

      if (Array.isArray(themesRows) && themesRows.length > 0) {
        cachedRemoteThemes = themesRows.map((t: Record<string, unknown>) => ({
          id: String(t.id),
          name: String(t.name ?? "Tema"),
          supportsVariants: Boolean(t.supports_variants),
          day: normalizeThemeVariant(t.day_variant),
          night: normalizeThemeVariant(t.night_variant),
          bg: (t.background_color as string | undefined) ?? undefined,
          card: (t.surface_color as string | undefined) ?? (t.background_color as string | undefined),
          primary: (t.primary_color as string | undefined) ?? undefined,
          background_url: (t.background_url as string | null | undefined) ?? null,
        }));
      }

      if (brandingRow) {
        const row = brandingRow as Record<string, unknown>;
        cachedRemoteDefaults = {
          defaultChatThemeId: (row.default_chat_theme_id as string | null) ?? null,
          defaultDayThemeId: (row.default_day_theme_id as string | null) ?? "builtin-bw",
          defaultNightThemeId: (row.default_night_theme_id as string | null) ?? "builtin-bw",
          aboutText: (row.about_text as string | undefined) ?? "",
          defaultDayPalette: (row.default_day_variant as ThemeVariant | undefined) ?? undefined,
          defaultNightPalette: (row.default_night_variant as ThemeVariant | undefined) ?? undefined,
        };
      }

      applyThemeEngine();
    } catch {
      // Mantiene caché local si falla la red
    } finally {
      hydratePromise = null;
    }
  })();

  return hydratePromise;
}

export function installGlobalThemeListener() {
  if (typeof window === "undefined") return () => {};
  hydrateAndApplyThemeEngine();

  const onThemeChanged = () => applyThemeEngine();
  const onStorage = (e: StorageEvent) => {
    if (
      e.key === USER_THEME_STORAGE_KEY ||
      e.key === ADMIN_THEME_DEFAULTS_KEY ||
      e.key === DAY_NIGHT_BUBBLE_KEY
    ) {
      applyThemeEngine();
    }
  };
  const interval = window.setInterval(() => {
    const current = readUserThemeSettings();
    if (current.scheduleMode !== "manual") applyThemeEngine();
  }, 60_000);

  window.addEventListener(THEME_CHANGE_EVENT, onThemeChanged);
  window.addEventListener("storage", onStorage);

  return () => {
    window.clearInterval(interval);
    window.removeEventListener(THEME_CHANGE_EVENT, onThemeChanged);
    window.removeEventListener("storage", onStorage);
  };
}

export async function rescaleImageToHD(
  file: File,
): Promise<{ blob: Blob; ext: string; mime: string }> {
  const bitmap = await createImageBitmap(file);
  const maxSide = Math.max(bitmap.width, bitmap.height);
  const targetMax = maxSide < 1280 ? 1280 : Math.min(maxSide, 1920);
  const scale = targetMax / maxSide;

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("No se pudo procesar la imagen.");
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const isPng = file.type === "image/png";
  const mime = isPng ? "image/png" : "image/jpeg";
  const ext = isPng ? "png" : "jpg";
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mime, isPng ? undefined : 0.88),
  );
  if (!blob) throw new Error("No se pudo exportar la imagen HD.");
  return { blob, ext, mime };
}
