import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  HelpCircle,
  MoreVertical,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Totems } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import { ACTIVITY_TYPES, STATUS_LABEL, TYPE_LABEL, formatDate, type ActivityType } from "@/lib/dreamy";
import { cn } from "@/lib/utils";

type TypeFilter = ActivityType | "all";
type SectionView = "board" | "completed" | "expired";
type SortBy = "default" | "date" | "name" | "totems";

type RetosSearch = {
  tipo?: TypeFilter;
  vista?: "completed" | "expired";
  orden?: Exclude<SortBy, "default">;
};

export const Route = createFileRoute("/_authenticated/retos")({
  validateSearch: (s: Record<string, unknown>): RetosSearch => {
    const tipo = s["tipo"];
    const vista = s["vista"];
    const orden = s["orden"];
    return {
      ...(tipo === "daily" || tipo === "weekly" || tipo === "monthly" ? { tipo } : {}),
      ...(vista === "completed" || vista === "expired" ? { vista } : {}),
      ...(orden === "date" || orden === "name" || orden === "totems" ? { orden } : {}),
    };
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

function getCompactBadgeLabel(typeFilter: TypeFilter, sortBy: SortBy): string {
  if (sortBy === "name") return "A→Z";
  if (sortBy === "date") return "Fecha";
  if (sortBy === "totems") return "Totems";
  if (typeFilter !== "all") return TYPE_LABEL[typeFilter];
  return "Todos";
}

function Board() {
  const { tipo, vista, orden } = Route.useSearch();
  const navigate = Route.useNavigate();

  const typeFilter: TypeFilter = tipo ?? "all";
  const section: SectionView = vista === "completed" || vista === "expired" ? vista : "board";
  const sortBy: SortBy = orden ?? "default";

  const { data: me } = useMe();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery(boardQuery);

  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);

  const join = useMutation({
    mutationFn: async (activityId: string) => {
      if (!me) throw new Error();
      const { error } = await supabase
        .from("participations")
        .insert({ activity_id: activityId, user_id: me.profile.id });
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

  function updateSearch(next: {
    tipo?: TypeFilter;
    vista?: "completed" | "expired" | null;
    orden?: SortBy;
  }) {
    const mergedTipo = next.tipo !== undefined ? next.tipo : typeFilter;
    const mergedVista = next.vista !== undefined ? next.vista : section === "board" ? null : section;
    const mergedOrden = next.orden !== undefined ? next.orden : sortBy;

    const search: RetosSearch = {};
    if (mergedTipo !== "all") search.tipo = mergedTipo;
    if (mergedVista) search.vista = mergedVista;
    if (mergedOrden !== "default") search.orden = mergedOrden;

    navigate({ to: ".", search });
  }

  function applyTypeFilter(nextType: TypeFilter) {
    setFilterMenuOpen(false);
    updateSearch({ tipo: nextType, vista: null });
  }

  function applySort(nextSort: SortBy) {
    setFilterMenuOpen(false);
    updateSearch({ orden: nextSort === sortBy ? "default" : nextSort });
  }

  function openSection(nextSection: "completed" | "expired") {
    setFilterMenuOpen(false);
    setMenuOpen(false);
    updateSearch({ vista: section === nextSection ? null : nextSection });
  }

  const now = new Date();
  const allActivities = data?.activities ?? [];
  const allParts = data?.parts ?? [];
  const myId = me?.profile.id;

  const completedActivityIds = new Set(
    allParts.filter((p) => p.user_id === myId && p.status === "completed").map((p) => p.activity_id),
  );

  const expiredActivities = allActivities
    .filter((a) => new Date(a.deadline) < now)
    .sort((a, b) => new Date(b.deadline).getTime() - new Date(a.deadline).getTime());

  const completedActivities = allActivities.filter((a) => completedActivityIds.has(a.id));

  const activeActivities = allActivities
    .filter((a) => {
      if (new Date(a.deadline) < now) return false;
      if (typeFilter !== "all" && a.type !== typeFilter) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortBy === "date") {
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      }
      if (sortBy === "name") {
        return a.title.localeCompare(b.title, "es", { sensitivity: "base" });
      }
      if (sortBy === "totems") {
        return (b.reward ?? 0) - (a.reward ?? 0);
      }
      return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
    });

  const visibleList =
    section === "expired"
      ? expiredActivities
      : section === "completed"
        ? completedActivities
        : activeActivities;

  const pageTitle =
    section === "expired"
      ? "Retos caducados"
      : section === "completed"
        ? "Retos completados"
        : "Retos";

  const helpText =
    section === "expired"
      ? "Retos cuya fecha límite ya venció. Se mantienen aquí para no saturar el tablero principal."
      : section === "completed"
        ? "Retos que ya completaste y por los que sumaste Dreamy totems."
        : "Confirma tu participación y gana Dreamy totems. Usa Filtrar para elegir tipo u orden.";

  const dynamicCapsuleLabel = getCompactBadgeLabel(typeFilter, sortBy);
  const isDynamicCapsuleActive = section === "board";

  return (
    <div>
      {/* Encabezado corto + Menú de 3 puntos con Ayuda */}
      <div className="relative flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {section !== "board" && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Volver a retos activos"
              onClick={() => updateSearch({ vista: null })}
              className="size-8"
            >
              <ArrowLeft className="size-4" />
            </Button>
          )}
          <h1 className="text-lg font-semibold sm:text-3xl sm:font-bold">{pageTitle}</h1>
        </div>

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
            <div className="absolute right-0 z-30 mt-1.5 w-48 rounded-2xl border bg-card p-1.5 shadow-lg">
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
          <p>{helpText}</p>
          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            className="shrink-0 text-xs text-foreground underline-offset-2 hover:underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Barra deslizante: Filtrar + Cápsula dinámica (Todos / filtro / orden) + Completado + Caducados */}
      <div className="relative mt-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setFilterMenuOpen((prev) => !prev)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
              filterMenuOpen
                ? "border-primary bg-primary/15 text-primary"
                : "bg-card/70 hover:bg-secondary",
            )}
          >
            <SlidersHorizontal className="size-3.5" />
            Filtrar
          </button>

          <button
            type="button"
            onClick={() => updateSearch({ tipo: "all", vista: null, orden: "default" })}
            title="Restablecer a Todos"
            className={cn(
              "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
              isDynamicCapsuleActive
                ? "border-primary bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {dynamicCapsuleLabel}
          </button>

          <button
            type="button"
            onClick={() => openSection("completed")}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm transition-colors",
              section === "completed"
                ? "border-primary bg-primary font-medium text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <CheckCircle2 className="size-3.5" />
            Completado ({completedActivities.length})
          </button>

          <button
            type="button"
            onClick={() => openSection("expired")}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm transition-colors",
              section === "expired"
                ? "border-primary bg-primary font-medium text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Archive className="size-3.5" />
            Caducados ({expiredActivities.length})
          </button>
        </div>

        {/* Menú desplegable de Filtrar: Diario, Semanal, Mensual + Ordenar por Fecha, Nombre, Totems */}
        {filterMenuOpen && (
          <div className="mt-2 w-64 rounded-2xl border bg-card p-2 shadow-lg">
            <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Tipo de reto
            </p>
            {(["all", ...ACTIVITY_TYPES] as TypeFilter[]).map((f) => {
              const label = f === "all" ? "Todos" : TYPE_LABEL[f];
              const isSelected = section === "board" && typeFilter === f;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => applyTypeFilter(f)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm transition-colors",
                    isSelected ? "bg-primary/15 font-medium text-primary" : "hover:bg-secondary",
                  )}
                >
                  <span>{label}</span>
                  {isSelected && <Check className="size-4" />}
                </button>
              );
            })}

            <div className="my-1.5 border-t" />

            <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Ordenar por
            </p>
            {(
              [
                { id: "date", label: "Fecha" },
                { id: "name", label: "Nombre (A→Z)" },
                { id: "totems", label: "Cantidad de totems" },
              ] as const
            ).map((opt) => {
              const isSelected = sortBy === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applySort(opt.id)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm transition-colors",
                    isSelected ? "bg-primary/15 font-medium text-primary" : "hover:bg-secondary",
                  )}
                >
                  <span>{opt.label}</span>
                  {isSelected && <Check className="size-4" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {isLoading && <p className="mt-10 text-muted-foreground">Cargando retos…</p>}

      {!isLoading && visibleList.length === 0 && (
        <p className="mt-10 rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
          {section === "expired"
            ? "No hay retos caducados por ahora."
            : section === "completed"
              ? "Aún no tienes retos completados."
              : "No hay retos activos de este tipo por ahora."}
        </p>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {visibleList.map((a) => {
          const mine = allParts.find((p) => p.activity_id === a.id && p.user_id === myId);
          const count = allParts.filter((p) => p.activity_id === a.id).length;
          const expired = new Date(a.deadline) < now;

          return (
            <article
              key={a.id}
              className="flex flex-col rounded-2xl border bg-card/70 p-5 backdrop-blur"
              data-testid="activity-card"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary">{TYPE_LABEL[a.type]}</Badge>
                  {expired && <Badge variant="outline">Caducado</Badge>}
                </div>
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
