export type NavStyle = "box" | "bubble";

export const NAV_STYLE_STORAGE_KEY = "dreamy_nav_style";
export const NAV_STYLE_CHANGE_EVENT = "dreamy:nav-style-change";

export function getStoredNavStyle(): NavStyle {
  if (typeof window === "undefined") return "box";
  const raw = window.localStorage.getItem(NAV_STYLE_STORAGE_KEY);
  return raw === "bubble" ? "bubble" : "box";
}

export function setStoredNavStyle(style: NavStyle): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(NAV_STYLE_STORAGE_KEY, style);
  window.dispatchEvent(new CustomEvent<NavStyle>(NAV_STYLE_CHANGE_EVENT, { detail: style }));
}
