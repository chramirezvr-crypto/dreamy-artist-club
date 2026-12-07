import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/session";
import { useThemes } from "@/lib/branding";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/ajustes")({
  head: () => ({
    meta: [
      { title: "Ajustes — Dreamy & Artist" },
      { name: "description", content: "Elige la paleta de colores y el fondo de tu app." },
      { property: "og:title", content: "Ajustes — Dreamy & Artist" },
      { property: "og:description", content: "Elige la paleta de colores y el fondo de tu app." },
    ],
  }),
  component: SettingsPage,
});

const DEFAULT = { id: null, name: "Dreamy Violeta (original)", colors: ["#e9a3e0", "#a9a6f0", "#f3c27a", "#1a1530"], background_url: null as string | null };

function SettingsPage() {
  const { data: me } = useMe();
  const { data: themes } = useThemes();
  const qc = useQueryClient();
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
    <div className="space-y-6">
      <Link to="/perfil" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Perfil</Link>
      <div>
        <h1 className="text-3xl font-bold sm:text-4xl">Ajustes de la app</h1>
        <p className="mt-1 text-muted-foreground">Elige la paleta y el fondo con los que quieres ver la comunidad.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {options.map((o) => {
          const on = current === o.id;
          return (
            <button key={o.id ?? "default"} type="button" aria-pressed={on} disabled={choose.isPending} onClick={() => choose.mutate(o.id)}
              className={cn("overflow-hidden rounded-2xl border text-left transition-all", on ? "ring-3 ring-ring" : "hover:border-primary/50")}>
              <div className="h-24 bg-cover bg-center" style={{ backgroundColor: o.colors[3], backgroundImage: o.background_url ? `url("${o.background_url}")` : `radial-gradient(circle at 30% 30%, ${o.colors[0]}66, transparent 60%), radial-gradient(circle at 80% 70%, ${o.colors[1]}55, transparent 60%)` }} />
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 bg-card/80 p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{o.name}</p>
                  <div className="mt-1 flex gap-1">{o.colors.map((c, i) => <span key={i} className="size-4 rounded-full border" style={{ background: c }} />)}</div>
                </div>
                {on && <Check className="size-5 text-primary" />}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
