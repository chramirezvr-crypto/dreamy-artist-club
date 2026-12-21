import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bell,
  BellOff,
  Bug,
  Check,
  ChevronRight,
  Download,
  HelpCircle,
  ImagePlus,
  Info,
  KeyRound,
  Loader2,
  MailCheck,
  Moon,
  MoreVertical,
  Palette,
  PanelBottom,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { useMe } from "@/lib/session";
import { themeHasDayVariant, useThemes, type Theme } from "@/lib/branding";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { subscribeToPush, isPushSubscribed } from "@/lib/push";
import { getStoredNavStyle, setStoredNavStyle, type NavStyle } from "@/lib/nav-style";
import {
  ADMIN_THEME_DEFAULTS_KEY,
  applyThemeEngine,
  normalizeThemeVariant,
  readUserThemeSettings,
  rescaleImageToHD,
  resolveEffectiveMode,
  writeUserThemeSettings,
  type AdminThemeDefaults,
  type CommunityTheme,
  type SurfaceColorMode,
  type ThemeScheduleMode,
  type ThemeVariant,
  type UserThemeSettings,
} from "@/lib/theme-engine";

export const Route = createFileRoute("/_authenticated/ajustes")({
  head: () => ({
    meta: [
      { title: "Ajustes — Dreamy & Artist" },
      {
        name: "description",
        content: "Cuenta, notificaciones, temas, comentarios y acerca de tu app.",
      },
    ],
  }),
  component: SettingsPage,
});

type SettingsScreen = "root" | "account" | "notifications" | "themes" | "feedback" | "about";

const DEFAULT_THEME = {
  id: null as string | null,
  name: "Blanco y Negro (Predeterminado)",
  colors: ["#f4f4f5", "#a1a1aa", "#27272a", "#0b0b0c"],
  background_url: null as string | null,
  supports_variants: true,
};

function readAboutDefault(): string {
  if (typeof window === "undefined") {
    return "Dreamy & Artist — Espacio creativo de la comunidad. Aquí los administradores pueden publicar notas de versión y actualizaciones.";
  }
  try {
    const raw = localStorage.getItem(ADMIN_THEME_DEFAULTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AdminThemeDefaults>;
      if (parsed.aboutText?.trim()) return parsed.aboutText;
    }
  } catch {
    // ignorar
  }
  return "Dreamy & Artist — Espacio creativo de la comunidad. Aquí los administradores pueden publicar notas de versión y actualizaciones.";
}

function mapThemesForEngine(rawThemes: Theme[] | undefined): CommunityTheme[] {
  return (rawThemes ?? []).map((t) => {
    const row = t as Record<string, unknown>;
    return {
      id: String(row.id),
      name: String(row.name ?? "Tema"),
      supportsVariants: Boolean(row.supports_variants),
      day: (row.day_variant as ThemeVariant | undefined) ?? undefined,
      night: (row.night_variant as ThemeVariant | undefined) ?? undefined,
      bg: (row.background_color as string | undefined) ?? undefined,
      card:
        (row.surface_color as string | undefined) ??
        (row.background_color as string | undefined),
      primary: (row.primary_color as string | undefined) ?? undefined,
      background_url: (row.background_url as string | null | undefined) ?? null,
    };
  });
}

function SettingsPage() {
  const { data: me } = useMe();
  const { data: themes } = useThemes();
  const qc = useQueryClient();

  const [screen, setScreen] = useState<SettingsScreen>("root");
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [navStyle, setNavStyle] = useState<NavStyle>(() => getStoredNavStyle());

  const [themeSettings, setThemeSettings] = useState<UserThemeSettings>(() =>
    readUserThemeSettings(),
  );

  // Notificaciones
  const [pushActive, setPushActive] = useState<boolean | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  // Cuenta / Seguridad
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [authEmail, setAuthEmail] = useState<string>("");

  // Fondo HD
  const [wallpaperBusy, setWallpaperBusy] = useState(false);

  // Enviar comentarios / bugs
  const [bugTitle, setBugTitle] = useState("");
  const [bugDesc, setBugDesc] = useState("");
  const [bugBusy, setBugBusy] = useState(false);

  // Acerca de (editable por admin)
  const [aboutText, setAboutText] = useState<string>(() => readAboutDefault());
  const [aboutSaving, setAboutSaving] = useState(false);

  const effectiveMode = resolveEffectiveMode(themeSettings);
  const activeThemeId = themeSettings.selectedThemeId ?? me?.profile.theme_id ?? null;
  const activeThemeObj = (themes ?? []).find((t) => t.id === activeThemeId) as Theme | undefined;
  const canUseDayMode = themeHasDayVariant(activeThemeObj);

  useEffect(() => {
    isPushSubscribed().then(setPushActive);
    supabase.auth.getUser().then(({ data }) => {
      setAuthEmail(data.user?.email ?? "");
    });
  }, []);

  useEffect(() => {
    applyThemeEngine({
      settings: themeSettings,
      themes: mapThemesForEngine(themes as Theme[] | undefined),
    });
  }, [themeSettings, themes]);

  const updateThemeSettings = (patch: Partial<UserThemeSettings>) => {
    setThemeSettings((prev) => {
      const next = { ...prev, ...patch };
      writeUserThemeSettings(next);
      return next;
    });
  };

  const handleSunMoonToggle = () => {
    const nextMode = effectiveMode === "dark" ? "light" : "dark";
    if (nextMode === "light" && !canUseDayMode) {
      toast.info(
        "Este tema no se puede adaptar al modo claro porque no tiene versión diurna.",
      );
      return;
    }
    updateThemeSettings({
      scheduleMode: "manual",
      mode: nextMode,
    });
    toast.success(nextMode === "light" ? "Tema claro activado" : "Tema oscuro activado");
  };

  const handleEnablePush = async () => {
    if (!me?.profile?.id) return;
    setPushBusy(true);
    try {
      const publicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
      await subscribeToPush(me.profile.id, publicKey);
      setPushActive(true);
      toast.success("¡Notificaciones activadas en este dispositivo!");
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "No se pudieron activar las notificaciones",
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleChangeNavStyle = (next: NavStyle) => {
    setNavStyle(next);
    setStoredNavStyle(next);
    toast.success(
      next === "bubble" ? "Barra tipo burbuja activada" : "Barra tipo caja activada",
    );
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error("La contraseña debe tener al menos 6 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Las contraseñas no coinciden.");
      return;
    }
    setPasswordBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Contraseña actualizada correctamente.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudo cambiar la contraseña.");
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleDownloadBackup = async () => {
    if (!me) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      app: "Dreamy & Artist",
      authEmail: authEmail || null,
      profile: {
        id: me.profile.id,
        username: me.profile.username,
        display_name: me.profile.display_name,
        bio: me.profile.bio,
        totems: me.profile.totems,
        socials: me.profile.socials,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `respaldo-dreamy-${me.profile.username}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Respaldo de tu cuenta descargado.");
  };

  const handleSendRecoveryLink = async () => {
    if (!authEmail) {
      toast.error("No se encontró un correo vinculado a esta cuenta.");
      return;
    }
    setRecoveryBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(authEmail, {
        redirectTo: `${window.location.origin}/auth`,
      });
      if (error) throw error;
      toast.success(`Enviamos un enlace de recuperación a ${authEmail}.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudo enviar el enlace.");
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleWallpaperUpload = async (file: File) => {
    if (!me?.profile?.id) return;
    setWallpaperBusy(true);
    try {
      const hd = await rescaleImageToHD(file);
      const path = `wallpapers/${me.profile.id}-${Date.now()}.${hd.ext}`;
      const { error } = await supabase.storage
        .from("branding")
        .upload(path, hd.blob, { contentType: hd.mime, upsert: true });
      if (error) throw error;
      const { data: pub } = supabase.storage.from("branding").getPublicUrl(path);
      updateThemeSettings({ wallpaperUrl: pub.publicUrl });
      toast.success("Fondo reescalado a HD y aplicado.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudo subir el fondo.");
    } finally {
      setWallpaperBusy(false);
    }
  };

  const handleSubmitBug = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bugTitle.trim() || !bugDesc.trim()) {
      toast.error("Escribe un título y describe el error.");
      return;
    }
    setBugBusy(true);
    try {
      const { error } = await supabase.from("bug_reports").insert({
        user_id: me?.profile?.id ?? null,
        title: bugTitle.trim(),
        description: bugDesc.trim(),
        meta: {
          route: "/ajustes",
          themeMode: effectiveMode,
          userAgent: navigator.userAgent,
        },
      });
      if (error) throw error;
      setBugTitle("");
      setBugDesc("");
      toast.success("¡Reporte enviado! Gracias por ayudar a mejorar la app.");
    } catch {
      const prev = JSON.parse(localStorage.getItem("dreamy_local_bugs") || "[]");
      prev.unshift({
        id: Date.now(),
        title: bugTitle.trim(),
        description: bugDesc.trim(),
        createdAt: new Date().toISOString(),
      });
      localStorage.setItem("dreamy_local_bugs", JSON.stringify(prev));
      setBugTitle("");
      setBugDesc("");
      toast.success("Reporte guardado localmente para revisión.");
    } finally {
      setBugBusy(false);
    }
  };

  const handleSaveAbout = async () => {
    if (!me?.isAdmin) return;
    setAboutSaving(true);
    try {
      try {
        const raw = localStorage.getItem(ADMIN_THEME_DEFAULTS_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        localStorage.setItem(
          ADMIN_THEME_DEFAULTS_KEY,
          JSON.stringify({ ...parsed, aboutText }),
        );
      } catch {
        // ignorar
      }
      await supabase
        .from("branding_settings")
        .upsert({ id: "global", about_text: aboutText }, { onConflict: "id" });
      toast.success("Acerca de actualizado.");
    } catch {
      toast.success("Acerca de guardado.");
    } finally {
      setAboutSaving(false);
    }
  };

  const chooseTheme = useMutation({
    mutationFn: async (id: string | null) => {
      const nextTheme = (themes ?? []).find((t) => t.id === id) as Theme | undefined;
      const nextCanDay = themeHasDayVariant(nextTheme);
      const patch: Partial<UserThemeSettings> = { selectedThemeId: id };
      if (!nextCanDay && themeSettings.mode === "light") {
        patch.mode = "dark";
      }
      updateThemeSettings(patch);
      if (me?.profile?.id) {
        await supabase.from("profiles").update({ theme_id: id }).eq("id", me.profile.id);
      }
    },
    onSuccess: () => {
      toast.success("Tema aplicado");
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: () => toast.error("No se pudo cambiar el tema"),
  });

  if (!me) return <p className="text-muted-foreground">Cargando…</p>;

  const currentThemeId = activeThemeId;
  const themeOptions = [
    DEFAULT_THEME,
    ...(themes ?? []).map((t) => {
      const row = t as Theme;
      return {
        id: row.id,
        name: row.name,
        colors: [row.primary_color, row.glow_color, row.accent_color, row.background_color],
        background_url: row.background_url,
        supports_variants: themeHasDayVariant(row),
      };
    }),
  ];

  const menuRows: Array<{
    id: Exclude<SettingsScreen, "root">;
    title: string;
    subtitle: string;
    icon: typeof ShieldCheck;
  }> = [
    {
      id: "account",
      title: "Cuenta",
      subtitle: "Seguridad, contraseña, correo y respaldo",
      icon: ShieldCheck,
    },
    {
      id: "notifications",
      title: "Notificaciones",
      subtitle: pushActive ? "Activadas en este dispositivo" : "Habilitar notificaciones push",
      icon: Bell,
    },
    {
      id: "themes",
      title: "Temas",
      subtitle: "Claro/oscuro, horario, fondo HD y difuminado",
      icon: Palette,
    },
    {
      id: "feedback",
      title: "Enviar comentarios",
      subtitle: "Reportar bugs o sugerencias",
      icon: Bug,
    },
    {
      id: "about",
      title: "Acerca de",
      subtitle: "Versión y notas de actualización",
      icon: Info,
    },
  ];

  const screenTitle: Record<Exclude<SettingsScreen, "root">, string> = {
    account: "Cuenta",
    notifications: "Notificaciones",
    themes: "Temas",
    feedback: "Enviar comentarios",
    about: "Acerca de",
  };

  const fullScreenSubView =
    screen !== "root" && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[1060] flex h-dvh w-screen flex-col bg-background text-foreground"
          >
            <header className="flex shrink-0 items-center justify-between gap-2 border-b bg-card/95 px-3 py-2.5 backdrop-blur">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Volver a Ajustes"
                  onClick={() => setScreen("root")}
                >
                  <ArrowLeft className="size-5" />
                </Button>
                <h2 className="text-base font-semibold sm:text-xl">{screenTitle[screen]}</h2>
              </div>

              <button
                type="button"
                aria-label="Cambiar entre tema claro y oscuro"
                aria-disabled={effectiveMode === "dark" && !canUseDayMode}
                onClick={handleSunMoonToggle}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border bg-secondary/70 px-2.5 py-1 text-xs font-medium",
                  effectiveMode === "dark" && !canUseDayMode && "opacity-60",
                )}
              >
                <Sun
                  className={cn(
                    "size-3.5",
                    effectiveMode === "light" ? "text-amber-400" : "text-muted-foreground",
                  )}
                />
                <Moon
                  className={cn(
                    "size-3.5",
                    effectiveMode === "dark" ? "text-sky-300" : "text-muted-foreground",
                  )}
                />
              </button>
            </header>

            <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
              {screen === "account" && (
                <section className="mx-auto max-w-2xl space-y-5 rounded-2xl border bg-card p-5">
                  <div className="rounded-xl border bg-background/60 p-3.5 text-sm">
                    <p className="text-xs text-muted-foreground">Correo vinculado</p>
                    <p className="mt-0.5 font-medium">{authEmail || "No disponible"}</p>
                  </div>

                  <form onSubmit={handleChangePassword} className="space-y-3 border-b pb-5">
                    <h3 className="text-sm font-semibold">Cambiar contraseña</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="acc-new-pass">Nueva contraseña</Label>
                        <Input
                          id="acc-new-pass"
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Mínimo 6 caracteres"
                          minLength={6}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="acc-conf-pass">Confirmar contraseña</Label>
                        <Input
                          id="acc-conf-pass"
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repite tu contraseña"
                          minLength={6}
                        />
                      </div>
                    </div>
                    <Button
                      type="submit"
                      disabled={passwordBusy || !newPassword}
                      className="rounded-full"
                    >
                      <KeyRound className="mr-2 size-4" />
                      {passwordBusy ? "Guardando…" : "Cambiar contraseña"}
                    </Button>
                  </form>

                  <div className="flex flex-wrap gap-2.5">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleDownloadBackup}
                      className="rounded-full"
                    >
                      <Download className="mr-2 size-4" />
                      Descargar respaldo (.json)
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={recoveryBusy}
                      onClick={handleSendRecoveryLink}
                      className="rounded-full"
                    >
                      <MailCheck className="mr-2 size-4" />
                      {recoveryBusy ? "Enviando…" : "Enviar enlace de recuperación"}
                    </Button>
                  </div>
                </section>
              )}

              {screen === "notifications" && (
                <section className="mx-auto max-w-2xl rounded-2xl border bg-card p-5">
                  <div className="flex items-start gap-4">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-foreground">
                      {pushActive ? (
                        <Bell className="size-5" />
                      ) : (
                        <BellOff className="size-5 text-muted-foreground" />
                      )}
                    </div>
                    <div className="flex-1">
                      <h3 className="text-base font-semibold">Notificaciones en este dispositivo</h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Recibe avisos de administradores y recordatorios antes de que cierren los retos.
                      </p>
                      <div className="mt-4">
                        {pushActive ? (
                          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-medium text-emerald-400">
                            <Check className="size-3.5" />
                            Notificaciones activadas
                          </div>
                        ) : (
                          <Button
                            onClick={handleEnablePush}
                            disabled={pushBusy}
                            className="rounded-full"
                          >
                            {pushBusy ? (
                              <>
                                <Loader2 className="mr-2 size-4 animate-spin" />
                                Activando…
                              </>
                            ) : (
                              <>
                                <Bell className="mr-2 size-4" />
                                Habilitar notificaciones
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {screen === "themes" && (
                <div className="mx-auto max-w-2xl space-y-5">
                  <section className="space-y-3 rounded-2xl border bg-card p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">Alternancia diurna / nocturna</h3>
                      {!canUseDayMode && (
                        <span className="text-[11px] text-muted-foreground">
                          Sin versión diurna
                        </span>
                      )}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {(
                        [
                          { id: "manual", label: "Manual (Sol/Luna)" },
                          { id: "system_hour", label: "Automático (hora)" },
                          { id: "custom_hour", label: "Hora personalizada" },
                        ] as Array<{ id: ThemeScheduleMode; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateThemeSettings({ scheduleMode: opt.id })}
                          className={cn(
                            "rounded-xl border px-3 py-2 text-xs font-medium transition-colors",
                            themeSettings.scheduleMode === opt.id
                              ? "border-primary bg-primary text-primary-foreground"
                              : "bg-background/60 hover:bg-secondary",
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {themeSettings.scheduleMode === "custom_hour" && (
                      <div className="grid grid-cols-2 gap-3 pt-2">
                        <div className="space-y-1">
                          <Label htmlFor="day-hour">Inicio diurno (0-23)</Label>
                          <Input
                            id="day-hour"
                            type="number"
                            min={0}
                            max={23}
                            value={themeSettings.dayStartHour}
                            onChange={(e) =>
                              updateThemeSettings({
                                dayStartHour: Math.max(0, Math.min(23, Number(e.target.value) || 0)),
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="night-hour">Inicio nocturno (0-23)</Label>
                          <Input
                            id="night-hour"
                            type="number"
                            min={0}
                            max={23}
                            value={themeSettings.nightStartHour}
                            onChange={(e) =>
                              updateThemeSettings({
                                nightStartHour: Math.max(
                                  0,
                                  Math.min(23, Number(e.target.value) || 0),
                                ),
                              })
                            }
                          />
                        </div>
                      </div>
                    )}
                  </section>

                  <section className="space-y-3 rounded-2xl border bg-card p-5">
                    <h3 className="text-sm font-semibold">Color de fondo y cuadros de diálogo</h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(
                        [
                          { id: "unified", label: "Unificar color" },
                          { id: "custom", label: "Elegir color" },
                        ] as Array<{ id: SurfaceColorMode; label: string }>
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updateThemeSettings({ surfaceMode: m.id })}
                          className={cn(
                            "rounded-xl border px-3 py-2 text-xs font-medium",
                            themeSettings.surfaceMode === m.id
                              ? "border-primary bg-primary text-primary-foreground"
                              : "bg-background/60",
                          )}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    {themeSettings.surfaceMode === "custom" && (
                      <div className="flex items-center gap-3 pt-1">
                        <input
                          type="color"
                          value={themeSettings.customSurfaceHex}
                          onChange={(e) =>
                            updateThemeSettings({ customSurfaceHex: e.target.value })
                          }
                          className="h-10 w-14 cursor-pointer rounded-lg border bg-transparent"
                        />
                        <span className="text-xs text-muted-foreground">
                          {themeSettings.customSurfaceHex}
                        </span>
                      </div>
                    )}
                  </section>

                  <section className="space-y-3 rounded-2xl border bg-card p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">Fondo de pantalla (reescalado HD)</h3>
                      {themeSettings.wallpaperUrl && (
                        <button
                          type="button"
                          onClick={() => updateThemeSettings({ wallpaperUrl: null })}
                          className="inline-flex items-center gap-1 text-xs text-destructive hover:underline"
                        >
                          <Trash2 className="size-3.5" /> Quitar
                        </button>
                      )}
                    </div>

                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-3 text-xs font-medium hover:bg-secondary/60">
                      <ImagePlus className="size-4" />
                      {wallpaperBusy ? "Reescalando a HD…" : "Subir imagen de fondo"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={wallpaperBusy}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleWallpaperUpload(f);
                        }}
                      />
                    </label>

                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Difuminado del fondo</span>
                        <span className="font-semibold">{themeSettings.wallpaperBlurPx} px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={28}
                        value={themeSettings.wallpaperBlurPx}
                        onChange={(e) =>
                          updateThemeSettings({ wallpaperBlurPx: Number(e.target.value) })
                        }
                        onPointerDown={(e) => e.stopPropagation()}
                        className="w-full accent-primary touch-none"
                      />
                    </div>
                  </section>

                  <section className="space-y-3 rounded-2xl border bg-card p-5">
                    <div className="flex items-center gap-2">
                      <PanelBottom className="size-4 text-muted-foreground" />
                      <h3 className="text-sm font-semibold">Estilo de barra inferior</h3>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {(["box", "bubble"] as NavStyle[]).map((style) => (
                        <button
                          key={style}
                          type="button"
                          onClick={() => handleChangeNavStyle(style)}
                          className={cn(
                            "rounded-2xl border p-3 text-left transition-all",
                            navStyle === style
                              ? "border-primary bg-primary/15 ring-2 ring-ring"
                              : "bg-background/60",
                          )}
                        >
                          <p className="text-sm font-semibold">
                            {style === "box" ? "Caja" : "Burbuja"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {style === "box" ? "Barra clásica pegada." : "Cápsula flotante."}
                          </p>
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-3 rounded-2xl border bg-card p-5">
                    <div className="flex items-center gap-2">
                      <Sparkles className="size-4 text-muted-foreground" />
                      <h3 className="text-sm font-semibold">Temas disponibles</h3>
                    </div>
                    <div className="flex flex-nowrap gap-3 overflow-x-auto pb-2 no-scrollbar">
                      {themeOptions.map((o) => {
                        const on = currentThemeId === o.id;
                        return (
                          <button
                            key={o.id ?? "default"}
                            type="button"
                            disabled={chooseTheme.isPending}
                            onClick={() => chooseTheme.mutate(o.id)}
                            className={cn(
                              "w-48 shrink-0 overflow-hidden rounded-2xl border text-left transition-all",
                              on ? "ring-2 ring-ring" : "hover:border-primary/50",
                            )}
                          >
                            <div
                              className="h-20 bg-cover bg-center"
                              style={{
                                backgroundColor: o.colors[3],
                                backgroundImage: o.background_url
                                  ? `url("${o.background_url}")`
                                  : undefined,
                              }}
                            />
                            <div className="flex items-center justify-between gap-2 bg-background/70 p-3">
                              <p className="truncate text-xs font-semibold">{o.name}</p>
                              {on && <Check className="size-4 shrink-0 text-primary" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                </div>
              )}

              {screen === "feedback" && (
                <form
                  onSubmit={handleSubmitBug}
                  className="mx-auto max-w-2xl space-y-4 rounded-2xl border bg-card p-5"
                >
                  <p className="text-sm text-muted-foreground">
                    Reporta bugs, fallos visuales o comportamientos inesperados.
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="bug-title">Título del reporte</Label>
                    <Input
                      id="bug-title"
                      value={bugTitle}
                      onChange={(e) => setBugTitle(e.target.value)}
                      placeholder="Ej. El teclado se abre al editar perfil"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="bug-desc">Descripción</Label>
                    <Textarea
                      id="bug-desc"
                      rows={5}
                      value={bugDesc}
                      onChange={(e) => setBugDesc(e.target.value)}
                      placeholder="¿Qué estabas haciendo y qué ocurrió?"
                    />
                  </div>
                  <Button type="submit" disabled={bugBusy} className="rounded-full">
                    <Send className="mr-2 size-4" />
                    {bugBusy ? "Enviando…" : "Enviar comentario"}
                  </Button>
                </form>
              )}

              {screen === "about" && (
                <section className="mx-auto max-w-2xl space-y-4 rounded-2xl border bg-card p-5">
                  {me.isAdmin ? (
                    <>
                      <Label htmlFor="about-editor">
                        Notas de versión y actualizaciones (editable por admin)
                      </Label>
                      <Textarea
                        id="about-editor"
                        rows={7}
                        value={aboutText}
                        onChange={(e) => setAboutText(e.target.value)}
                      />
                      <Button
                        type="button"
                        disabled={aboutSaving}
                        onClick={handleSaveAbout}
                        className="rounded-full"
                      >
                        {aboutSaving ? "Guardando…" : "Guardar Acerca de"}
                      </Button>
                    </>
                  ) : (
                    <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                      {aboutText}
                    </p>
                  )}
                </section>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="space-y-5">
      <div>
        <div className="relative flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link
              to="/perfil"
              aria-label="Volver a Perfil"
              className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <ArrowLeft className="size-4" />
            </Link>
            <h1 className="text-lg font-semibold sm:text-3xl sm:font-bold">Ajustes</h1>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              role="switch"
              aria-checked={effectiveMode === "dark"}
              aria-disabled={effectiveMode === "dark" && !canUseDayMode}
              aria-label="Alternar entre tema claro y oscuro"
              onClick={handleSunMoonToggle}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1.5 shadow-sm transition-colors hover:bg-secondary",
                effectiveMode === "dark" && !canUseDayMode && "opacity-60",
              )}
            >
              <Sun
                className={cn(
                  "size-4 transition-colors",
                  effectiveMode === "light" ? "text-amber-400" : "text-muted-foreground",
                )}
              />
              <span
                className={cn(
                  "h-4 w-7 rounded-full border p-0.5 transition-colors",
                  effectiveMode === "dark" ? "justify-end bg-foreground/20" : "bg-secondary",
                )}
              >
                <span
                  className={cn(
                    "block size-3 rounded-full bg-foreground transition-transform",
                    effectiveMode === "dark" ? "translate-x-3" : "translate-x-0",
                  )}
                />
              </span>
              <Moon
                className={cn(
                  "size-4 transition-colors",
                  effectiveMode === "dark" ? "text-sky-300" : "text-muted-foreground",
                )}
              />
            </button>

            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Opciones de Ajustes"
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                <MoreVertical className="size-5" />
              </Button>

              {menuOpen && (
                <div className="absolute right-0 z-30 mt-1.5 w-44 rounded-2xl border bg-card p-1.5 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setHelpOpen((prev) => !prev);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-secondary"
                  >
                    <HelpCircle className="size-4 text-muted-foreground" />
                    Ayuda
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {helpOpen && (
          <div className="mt-3 flex items-start justify-between gap-3 rounded-2xl border bg-card px-4 py-3 text-sm text-muted-foreground">
            <p>
              Toca cualquier categoría para abrirla en pantalla completa. Usa el interruptor Sol/Luna para alternar claro u oscuro.
            </p>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="shrink-0 text-xs text-foreground underline-offset-2 hover:underline"
            >
              Cerrar
            </button>
          </div>
        )}
      </div>

      <nav aria-label="Categorías de ajustes" className="overflow-hidden rounded-2xl border bg-card">
        {menuRows.map((item, idx) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setScreen(item.id)}
              className={cn(
                "flex w-full items-center justify-between gap-3 px-4 py-4 text-left transition-colors hover:bg-secondary/60",
                idx > 0 && "border-t",
              )}
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary/70 text-foreground">
                  <Icon className="size-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-base font-medium">{item.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>
                </div>
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          );
        })}
      </nav>

      {fullScreenSubView}
    </div>
  );
}
