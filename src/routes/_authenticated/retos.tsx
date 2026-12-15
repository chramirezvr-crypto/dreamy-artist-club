import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Check, HelpCircle, MoreVertical, SlidersHorizontal, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Totems } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import { ACTIVITY_TYPES, STATUS_LABEL, TYPE_LABEL, formatDate, type ActivityType } from "@/lib/dreamy";
import { cn } from "@/lib/utils";

type Filter = ActivityType | "all";

export const Route = createFileRoute("/_authenticated/retos")({
  validateSearch: (s: Record<string, unknown>): { tipo?: Filter } => {
    const t = s["tipo"];
    return t === "daily" || t === "weekly" || t === "monthly" ? { tipo: t } : {};
  },
  head: () => ({
    meta: [
      { title: "Retos — Dreamy & Artist" },
      { name: "description", content: "Tablero de actividades y retos de la comunidad." },
      { property: "og:title", content: "Retos — Dreamy & Artist" },
      { property: "og:description", content: "Tablero de actividades y retos de la comunidad." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Board,
});

export const boardQuery = {
  queryKey: ["board"],
  queryFn: async () => {
    const [{ data: activities, error }, { data: parts }] = await Promise.all([
      supabase.from("activities").select("*").order("deadline", { ascending: true }),
      supabase.from("participations").select("id, activity_id, user_id, status"),
    ]);
    if (error) throw error;
    return { activities: activities ?? [], parts: parts ?? [] };
  },
};

function Board() {
  const { tipo } = Route.useSearch();
  const navigate = Route.useNavigate();
  const filter: Filter = tipo ?? "all";
  const { data: me } = useMe();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery(boardQuery);

  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);

  const join = useMutation({
    mutationFn: async (activityId: string) => {
      if (!me) throw new Error();
      const { error } = await supabase.from("participations").insert({ activity_id: activityId, user_id: me.profile.id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("¡Participación confirmada!");
      qc.invalidateQueries({ queryKey: ["board"] });
    },
    onError: () => toast.error("No se pudo confirmar."),
  });
  const leave = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("participations").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["board"] }),
  });

  function selectFilter(next: Filter) {
    setFilterMenuOpen(false);
    navigate({ to: ".", search: next === "all" ? {} : { tipo: next } });
  }

  const activeFilterLabel = filter === "all" ? "Todos" : TYPE_LABEL[filter];
  const list = (data?.activities ?? []).filter((a) => filter === "all" || a.type === filter);

  return (
    <div>
      {/* Encabezado corto + Menú de 3 puntos con Ayuda */}
      <div className="relative flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold sm:text-3xl sm:font-bold">Retos</h1>

        <div className="relative">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Opciones de Retos"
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
          <p>Confirma tu participación y gana Dreamy totems.</p>
          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            className="shrink-0 text-xs text-foreground underline-offset-2 hover:underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Barra deslizante con cápsula Filtrar + cápsula del filtro activo + opciones */}
      <div className="relative mt-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setFilterMenuOpen((prev) => !prev)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border bg-card/70 px-3.5 py-1.5 text-sm font-medium transition-colors hover:bg-secondary"
          >
            <SlidersHorizontal className="size-3.5" />
            Filtrar
          </button>

          <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-primary bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground">
            {activeFilterLabel}
          </span>

          {(["all", ...ACTIVITY_TYPES] as Filter[])
            .filter((f) => f !== filter)
            .map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => selectFilter(f)}
                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {f === "all" ? "Todos" : TYPE_LABEL[f]}
              </button>
            ))}
        </div>

        {filterMenuOpen && (
          <div className="mt-2 w-52 rounded-2xl border bg-card p-1.5 shadow-lg">
            {(["all", ...ACTIVITY_TYPES] as Filter[]).map((f) => {
              const label = f === "all" ? "Todos" : TYPE_LABEL[f];
              const isSelected = filter === f;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => selectFilter(f)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors",
                    isSelected ? "bg-primary/15 font-medium text-primary" : "hover:bg-secondary",
                  )}
                >
                  <span>{label}</span>
                  {isSelected && <Check className="size-4" />}
                </button>
              );
            })}
            {/* Espacio reservado a futuro para el visor de retos caducados */}
          </div>
        )}
      </div>

      {isLoading && <p className="mt-10 text-muted-foreground">Cargando retos…</p>}
      {!isLoading && list.length === 0 && (
        <p className="mt-10 rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
          No hay retos de este tipo por ahora.
        </p>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {list.map((a) => {
          const mine = data?.parts.find((p) => p.activity_id === a.id && p.user_id === me?.profile.id);
          const count = data?.parts.filter((p) => p.activity_id === a.id).length ?? 0;
          const expired = new Date(a.deadline) < new Date();
          return (
            <article key={a.id} className="flex flex-col rounded-2xl border bg-card/70 p-5 backdrop-blur" data-testid="activity-card">
              <div className="flex items-start justify-between gap-3">
                <Badge variant="secondary">{TYPE_LABEL[a.type]}</Badge>
                <Totems value={a.reward} />
              </div>
              <h2 className="mt-3 text-xl font-semibold">{a.title}</h2>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">{a.description}</p>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className={cn("inline-flex items-center gap-1", expired && "text-destructive")}>
                  <CalendarClock className="size-3.5" /> {expired ? "Cerró" : "Límite"}: {formatDate(a.deadline)}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Users className="size-3.5" /> {count} participantes
                </span>
              </div>
              <div className="mt-4 flex items-center justify-between gap-3">
                {mine ? (
                  <>
                    <Badge className="bg-primary/20 text-primary hover:bg-primary/20">
                      <Check className="mr-1 size-3" /> {STATUS_LABEL[mine.status]}
                    </Badge>
                    {mine.status === "confirmed" && !expired && (
                      <Button size="sm" variant="ghost" onClick={() => leave.mutate(mine.id)}>
                        Cancelar
                      </Button>
                    )}
                  </>
                ) : (
                  <Button
                    size="sm"
                    className="rounded-full bg-dream"
                    disabled={expired || join.isPending}
                    onClick={() => join.mutate(a.id)}
                  >
                    {expired ? "Reto cerrado" : "Confirmar participación"}
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
