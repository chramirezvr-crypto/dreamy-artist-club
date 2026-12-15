import { useState, useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  HelpCircle,
  Loader2,
  MoreVertical,
  PanelBottom,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/session";
import { useThemes } from "@/lib/branding";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { subscribeToPush, isPushSubscribed } from "@/lib/push";
import { getStoredNavStyle, setStoredNavStyle, type NavStyle } from "@/lib/nav-style";

export const Route = createFileRoute("/_authenticated/ajustes")({
  head: () => ({
    meta: [
      { title: "Ajustes — Dreamy & Artist" },
      { name: "description", content: "Elige la paleta de colores y configura las notificaciones de tu app." },
      { property: "og:title", content: "Ajustes — Dreamy & Artist" },
      { property: "og:description", content: "Elige la paleta de colores y configura las notificaciones de tu app." },
    ],
  }),
  component: SettingsPage,
});

const DEFAULT = {
  id: null,
  name: "Dreamy Violeta (original)",
  colors: ["#e9a3e0", "#a9a6f0", "#f3c27a", "#1a1530"],
  background_url: null as string | null,
};

function SettingsPage() {
  const { data: me } = useMe();
  const { data: themes } = useThemes();
  const qc = useQueryClient();

  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [navStyle, setNavStyle] = useState<NavStyle>(() => getStoredNavStyle());

  // Estado de las notificaciones
  const [pushActive, setPushActive] = useState<boolean | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    isPushSubscribed().then(setPushActive);
  }, []);

  const handleEnablePush = async () => {
    if (!me?.profile?.id) return;
    setPushBusy(true);
    try {
      const publicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
      await subscribeToPush(me.profile.id, publicKey);
      setPushActive(true);
      toast.success("¡Notificaciones activadas en este dispositivo!");
    } catch (err: any) {
      toast.error(err.message || "No se pudieron activar las notificaciones");
    } finally {
      setPushBusy(false);
    }
  };

  const handleChangeNavStyle = (next: NavStyle) => {
    setNavStyle(next);
    setStoredNavStyle(next);
    toast.success(next === "bubble" ? "Barra tipo burbuja activada" : "Barra tipo caja activada");
  };

  const choose = useMutation({
    mutationFn: async (id: string | null) => {
      const { error } = await supabase.from("profiles").update({ theme_id: id }).eq("id", me!.profile.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tema aplicado");
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: () => toast.error("No se pudo cambiar el tema"),
  });

  if (!me) return <p className="text-muted-foreground">Cargando…</p>;
  const current = me.profile.theme_id ?? null;
  const options = [
    DEFAULT,
    ...(themes ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      colors: [t.primary_color, t.glow_color, t.accent_color, t.background_color],
      background_url: t.background_url,
    })),
  ];

  return (
    <div className="space-y-6">
      {/* Encabezado compacto + menú de 3 puntos con Ayuda */}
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

        {helpOpen && (
          <div className="mt-3 flex items-start justify-between gap-3 rounded-2xl border bg-card/60 px-4 py-3 text-sm text-muted-foreground">
            <p>Configura las notificaciones de este dispositivo, el estilo de barra inferior y desliza los temas.</p>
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

      {/* Sección Notificaciones Push */}
      <section className="rounded-2xl border bg-card/60 p-5 backdrop-blur-md">
        <div className="flex items-start gap-4">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            {pushActive ? <Bell className="size-5" /> : <BellOff className="size-5 text-muted-foreground" />}
          </div>
          <div className="flex-1">
            <h2 className="text-base font-semibold sm:text-lg">Notificaciones en este dispositivo</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Recibe avisos de administradores y recordatorios antes de que cierren los retos directamente en la barra de tu celular o computadora.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              {pushActive ? (
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-medium text-emerald-400">
                  <Check className="size-3.5" />
                  Notificaciones activadas
                </div>
              ) : (
                <Button
                  onClick={handleEnablePush}
                  disabled={pushBusy}
                  className="rounded-full bg-dream shadow-md transition-all hover:opacity-90"
                >
                  {pushBusy ? (
                    <>
                      <Loader2 className="mr-2 size-4 animate-spin" />
                      Activando…
                    </>
                  ) : (
                    <>
                      <Bell className="mr-2 size-4" />
                      Activar notificaciones
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Sección Estilo de Barra Inferior: Caja vs Burbuja */}
      <section className="space-y-3 rounded-2xl border bg-card/60 p-5 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <PanelBottom className="size-4 text-muted-foreground" />
          <h2 className="text-base font-semibold sm:text-lg">Estilo de barra inferior</h2>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            aria-pressed={navStyle === "box"}
            onClick={() => handleChangeNavStyle("box")}
            className={cn(
              "flex flex-col items-start gap-1.5 rounded-2xl border p-3.5 text-left transition-all",
              navStyle === "box"
                ? "border-primary bg-primary/15 ring-2 ring-ring"
                : "bg-card/50 hover:border-primary/50",
            )}
          >
            <div className="flex w-full items-center justify-between">
              <span className="text-sm font-semibold">Caja</span>
              {navStyle === "box" && <Check className="size-4 text-primary" />}
            </div>
            <span className="text-xs text-muted-foreground">Barra clásica pegada abajo.</span>
          </button>

          <button
            type="button"
            aria-pressed={navStyle === "bubble"}
            onClick={() => handleChangeNavStyle("bubble")}
            className={cn(
              "flex flex-col items-start gap-1.5 rounded-2xl border p-3.5 text-left transition-all",
              navStyle === "bubble"
                ? "border-primary bg-primary/15 ring-2 ring-ring"
                : "bg-card/50 hover:border-primary/50",
            )}
          >
            <div className="flex w-full items-center justify-between">
              <span className="text-sm font-semibold">Burbuja</span>
              {navStyle === "bubble" && <Check className="size-4 text-primary" />}
            </div>
            <span className="text-xs text-muted-foreground">Cápsula flotante con borde.</span>
          </button>
        </div>
      </section>

      {/* Sección Temas Visuales en fila horizontal deslizable */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-muted-foreground" />
          <h2 className="text-base font-semibold sm:text-lg">Tema y apariencia</h2>
        </div>

        <div className="flex flex-nowrap gap-3 overflow-x-auto pb-2 no-scrollbar">
          {options.map((o) => {
            const on = current === o.id;
            return (
              <button
                key={o.id ?? "default"}
                type="button"
                aria-pressed={on}
                disabled={choose.isPending}
                onClick={() => choose.mutate(o.id)}
                className={cn(
                  "w-48 shrink-0 overflow-hidden rounded-2xl border text-left transition-all sm:w-56",
                  on ? "ring-3 ring-ring" : "hover:border-primary/50",
                )}
              >
                <div
                  className="h-24 bg-cover bg-center"
                  style={{
                    backgroundColor: o.colors[3],
                    backgroundImage: o.background_url
                      ? `url("${o.background_url}")`
                      : `radial-gradient(circle at 30% 30%, ${o.colors[0]}66, transparent 60%), radial-gradient(circle at 80% 70%, ${o.colors[1]}55, transparent 60%)`,
                  }}
                />
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 bg-card/80 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{o.name}</p>
                    <div className="mt-1 flex gap-1">
                      {o.colors.map((c, i) => (
                        <span key={i} className="size-4 rounded-full border" style={{ background: c }} />
                      ))}
                    </div>
                  </div>
                  {on && <Check className="size-5 shrink-0 text-primary" />}
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
