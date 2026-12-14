import { useState, useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bell, BellOff, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/session";
import { useThemes } from "@/lib/branding";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { subscribeToPush, isPushSubscribed } from "@/lib/push";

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

const DEFAULT = { id: null, name: "Dreamy Violeta (original)", colors: ["#e9a3e0", "#a9a6f0", "#f3c27a", "#1a1530"], background_url: null as string | null };

function SettingsPage() {
  const { data: me } = useMe();
  const { data: themes } = useThemes();
  const qc = useQueryClient();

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

  const choose = useMutation({
    mutationFn: async (id: string | null) => {
      const { error } = await supabase.from("profiles").update({ theme_id: id }).eq("id", me!.profile.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Tema aplicado"); qc.invalidateQueries({ queryKey: ["me"] }); },
    onError: () => toast.error("No se pudo cambiar el tema"),
  });

  if (!me) return <p className="text-muted-foreground">Cargando…</p>;
  const current = me.profile.theme_id ?? null;
  const options = [DEFAULT, ...(themes ?? []).map((t) => ({ id: t.id, name: t.name, colors: [t.primary_color, t.glow_color, t.accent_color, t.background_color], background_url: t.background_url }))];

  return (
    <div className="space-y-8">
      <Link to="/perfil" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Perfil
      </Link>

      <div>
        <h1 className="text-3xl font-bold sm:text-4xl">Ajustes de la app</h1>
        <p className="mt-1 text-muted-foreground">Configura las notificaciones en tu celular y el tema visual.</p>
      </div>

      {/* Sección Notificaciones Push */}
      <section className="rounded-2xl border bg-card/60 p-5 backdrop-blur-md">
        <div className="flex items-start gap-4">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            {pushActive ? <Bell className="size-5" /> : <BellOff className="size-5 text-muted-foreground" />}
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-semibold">Notificaciones en este dispositivo</h2>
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

      {/* Sección Temas Visuales */}
      <section className="space-y-3">
        <div>
          <h2 className="text-xl font-semibold">Tema y apariencia</h2>
          <p className="text-sm text-muted-foreground">Elige la paleta y el fondo con los que quieres ver la comunidad.</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
                  "overflow-hidden rounded-2xl border text-left transition-all",
                  on ? "ring-3 ring-ring" : "hover:border-primary/50"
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
                    <p className="truncate font-medium">{o.name}</p>
                    <div className="mt-1 flex gap-1">
                      {o.colors.map((c, i) => (
                        <span key={i} className="size-4 rounded-full border" style={{ background: c }} />
                      ))}
                    </div>
                  </div>
                  {on && <Check className="size-5 text-primary" />}
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
