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
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

// Dentro de applyThemeEngine(...) reemplaza el bloque de variables CSS por este:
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

if (variant.primary) {
  const isLightPrimary = relativeLuminance(variant.primary) > 0.6;
  root.style.setProperty("--primary", variant.primary);
  root.style.setProperty("--primary-foreground", isLightPrimary ? "#111113" : "#ffffff");
  root.style.setProperty("--ring", variant.primary);
}
