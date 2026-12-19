export type ThemeMode = "light" | "dark";
export type ThemeScheduleMode = "manual" | "system_hour" | "custom_hour";
export type SurfaceColorMode = "unified" | "custom";

export interface ThemeVariant {
  bg?: string;
  card?: string;
  primary?: string;
  text?: string;
  border?: string;
}

export interface CommunityTheme {
  id: string;
  name: string;
  supportsVariants: boolean;
  day?: ThemeVariant;
  night?: ThemeVariant;
  // Compatibilidad con temas planos existentes
  bg?: string;
  card?: string;
  primary?: string;
}

export interface UserThemeSettings {
  mode: ThemeMode;
  scheduleMode: ThemeScheduleMode;
  /** Hora de inicio del modo diurno (0-23) */
  dayStartHour: number;
  /** Hora de inicio del modo nocturno (0-23) */
  nightStartHour: number;
  selectedThemeId: string | null;
  wallpaperUrl: string | null;
  wallpaperBlurPx: number; // 0 a 28
  surfaceMode: SurfaceColorMode;
  customSurfaceHex: string;
}

export interface AdminThemeDefaults {
  defaultChatThemeId: string | null;
  defaultDayThemeId: string | null;
  defaultNightThemeId: string | null;
  aboutText: string;
}

export const USER_THEME_STORAGE_KEY = "dreamy_user_theme_settings_v1";
export const ADMIN_THEME_DEFAULTS_KEY = "dreamy_admin_theme_defaults_v1";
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
      bg: "#f7f7f8",
      card: "#ffffff",
      primary: "#111113",
      text: "#111113",
      border: "#e4e4e7",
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

export function resolveEffectiveMode(settings: UserThemeSettings, now = new Date()): ThemeMode {
  if (settings.scheduleMode === "manual") return settings.mode;

  const hour = now.getHours();
  const dayStart = settings.scheduleMode === "system_hour" ? 7 : settings.dayStartHour;
  const nightStart = settings.scheduleMode === "system_hour" ? 19 : settings.nightStartHour;

  if (dayStart < nightStart) {
    return hour >= dayStart && hour < nightStart ? "light" : "dark";
  }
  return hour >= nightStart && hour < dayStart ? "dark" : "light";
}

export function applyThemeEngine(params: {
  settings: UserThemeSettings;
  themes?: CommunityTheme[];
  defaults?: Partial<AdminThemeDefaults>;
  now?: Date;
}) {
  if (typeof document === "undefined") return;
  const { settings, themes = [], defaults, now = new Date() } = params;
  const effectiveMode = resolveEffectiveMode(settings, now);
  const allThemes = [...BUILTIN_BW_THEMES, ...themes];

  const chosen =
    allThemes.find((t) => t.id === settings.selectedThemeId) ??
    allThemes.find(
      (t) =>
        t.id ===
        (effectiveMode === "light" ? defaults?.defaultDayThemeId : defaults?.defaultNightThemeId),
    ) ??
    allThemes.find((t) => t.id === defaults?.defaultChatThemeId) ??
    BUILTIN_BW_THEMES[0];

  const variant: ThemeVariant = chosen.supportsVariants
    ? effectiveMode === "light"
      ? (chosen.day ?? BUILTIN_BW_THEMES[0].day!)
      : (chosen.night ?? BUILTIN_BW_THEMES[0].night!)
    : {
        bg: chosen.bg ?? (effectiveMode === "light" ? "#f7f7f8" : "#0b0b0c"),
        card: chosen.card ?? (effectiveMode === "light" ? "#ffffff" : "#141416"),
        primary: chosen.primary ?? (effectiveMode === "light" ? "#111113" : "#f4f4f5"),
      };

  const root = document.documentElement;
  root.classList.toggle("dark", effectiveMode === "dark");
  root.dataset.themeMode = effectiveMode;

  const baseBg = variant.bg ?? (effectiveMode === "light" ? "#f7f7f8" : "#0b0b0c");
  const surfaceCard =
    settings.surfaceMode === "custom"
      ? settings.customSurfaceHex
      : (variant.card ?? (effectiveMode === "light" ? "#ffffff" : "#141416"));

  root.style.setProperty("--background", baseBg);
  root.style.setProperty("--card", surfaceCard);
  root.style.setProperty("--popover", surfaceCard);
  root.style.setProperty("--dialog", surfaceCard);
  if (variant.primary) {
    root.style.setProperty("--primary", variant.primary);
    root.style.setProperty("--ring", variant.primary);
  }
  if (variant.border) {
    root.style.setProperty("--border", variant.border);
  }

  // Capa de fondo HD + difuminado (sin morados residuales)
  const layerId = "dreamy-wallpaper-layer";
  let layer = document.getElementById(layerId) as HTMLDivElement | null;
  if (settings.wallpaperUrl) {
    if (!layer) {
      layer = document.createElement("div");
      layer.id = layerId;
      layer.style.position = "fixed";
      layer.style.inset = "-24px";
      layer.style.zIndex = "-1";
      layer.style.pointerEvents = "none";
      layer.style.backgroundSize = "cover";
      layer.style.backgroundPosition = "center";
      document.body.prepend(layer);
    }
    layer.style.backgroundImage = `url("${settings.wallpaperUrl}")`;
    layer.style.filter = `blur(${Math.max(0, Math.min(28, settings.wallpaperBlurPx))}px)`;
    layer.style.opacity = effectiveMode === "dark" ? "0.42" : "0.35";
  } else if (layer) {
    layer.remove();
  }
}

export async function rescaleImageToHD(file: File): Promise<{ blob: Blob; ext: string; mime: string }> {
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
