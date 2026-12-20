import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, ChevronRight, Layers } from "lucide-react";
import { supabase } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Totems, UserAvatar } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import { TYPE_LABEL, formatDate, type Activity } from "@/lib/dreamy";
import { cn } from "@/lib/utils";

type MemberStoryRow = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  totems?: number | null;
};

type MooreBoardPreviewRow = {
  id: string;
  name: string;
  slug: string;
};

type MoorePostThumbRow = {
  id: string;
  board_id: string;
  image_url: string;
  created_at: string;
};

export const Route = createFileRoute("/_authenticated/principal")({
  head: () => ({
    meta: [
      { title: "Principal — Dreamy & Artist" },
      { name: "description", content: "Inicio de la comunidad: miembros, tableros y próximas actividades." },
      { property: "og:title", content: "Principal — Dreamy & Artist" },
      { property: "og:description", content: "Inicio de la comunidad: miembros, tableros y próximas actividades." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PrincipalPage,
});

function cleanGreetingName(
  p?: { display_name?: string | null; username?: string | null } | null,
): string {
  const display = p?.display_name?.trim();
  if (display) return display.replace(/^@+/, "");
  return (p?.username ?? "Artista").replace(/^@+/, "");
}

function PrincipalPage() {
  const { data: me } = useMe();
  const navigate = useNavigate();

  const {
    data: members = [],
    isLoading: loadingMembers,
    isError: errorMembers,
  } = useQuery({
    queryKey: ["home-members"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url, totems")
        .eq("is_banned", false)
        .eq("membership_status", "approved")
        .order("totems", { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []) as MemberStoryRow[];
    },
  });

  const { data: boards = [] } = useQuery({
    queryKey: ["home-moore-boards"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_boards")
        .select("id, name, slug")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as MooreBoardPreviewRow[];
    },
  });

  const { data: recentPosts = [] } = useQuery({
    queryKey: ["home-moore-thumbs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_posts")
        .select("id, board_id, image_url, created_at")
        .order("created_at", { ascending: false })
        .limit(80);
      if (error) throw error;
      return (data ?? []) as MoorePostThumbRow[];
    },
  });

  const { data: upcomingActivities = [] } = useQuery({
    queryKey: ["home-upcoming-activities"],
    queryFn: async () => {
      const nowIso = new Date().toISOString();
      const { data, error } = await supabase
        .from("activities")
        .select("*")
        .gte("deadline", nowIso)
        .order("deadline", { ascending: true })
        .limit(6);
      if (error) throw error;
      return (data ?? []) as Activity[];
    },
  });

  const greetingName = cleanGreetingName(me?.profile);

  return (
    <div className="w-full max-w-full space-y-7 overflow-x-clip">
      {/* Saludo superior sin @ */}
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-bold tracking-tight sm:text-3xl">
          Hola, {greetingName}
        </h1>
      </div>

      {/* Burbuja deslizable horizontal de Miembros estilo historias */}
      <section className="min-w-0 space-y-3" data-no-swipe="true">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center rounded-full border bg-secondary/60 px-3.5 py-1 text-xs font-semibold text-foreground">
            Miembros
          </div>
          <Link
            to="/miembros"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Ver todos <ChevronRight className="size-3.5" />
          </Link>
        </div>

        <div className="rounded-3xl border bg-card/70 p-4 backdrop-blur">
          {loadingMembers ? (
            <p className="py-2 text-xs text-muted-foreground">Cargando miembros…</p>
          ) : errorMembers ? (
            <p className="py-2 text-xs text-muted-foreground">
              No se pudieron cargar los miembros en este momento.
            </p>
          ) : members.length === 0 ? (
            <p className="py-2 text-xs text-muted-foreground">
              No hay miembros aprobados para mostrar.
            </p>
          ) : (
            <div className="flex items-start gap-4 overflow-x-auto pb-1 no-scrollbar">
              {members.map((m) => {
                const label = cleanGreetingName(m);
                return (
                  <Link
                    key={m.id}
                    to="/miembros/$userId"
                    params={{ userId: m.id }}
                    className="group flex w-16 shrink-0 flex-col items-center gap-1.5 text-center"
                  >
                    <div className="rounded-full border-2 border-primary/60 p-0.5 transition-transform group-active:scale-95">
                      <UserAvatar url={m.avatar_url} name={label} className="size-14 text-base" />
                    </div>
                    <span className="w-full truncate text-xs font-medium text-foreground">
                      {label}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Sección Tableros: cuadrícula 2x2 con 4 imágenes recientes y degradado estilo Moore */}
      <section className="min-w-0 space-y-3" data-no-swipe="true">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-3.5 py-1 text-xs font-semibold text-foreground">
            <Layers className="size-3.5" />
            Tableros
          </div>
          <Link
            to="/moore"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Ver Moore <ChevronRight className="size-3.5" />
          </Link>
        </div>

        {boards.length === 0 ? (
          <div className="rounded-3xl border border-dashed p-6 text-center text-xs text-muted-foreground">
            Aún no hay tableros creados en Moore.
          </div>
        ) : (
          <div className="flex gap-3.5 overflow-x-auto pb-1 no-scrollbar">
            {boards.map((b) => {
              const thumbs = recentPosts.filter((p) => p.board_id === b.id).slice(0, 4);

              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => navigate({ to: "/moore" })}
                  className="group relative aspect-square w-44 shrink-0 overflow-hidden rounded-3xl border bg-card/80 text-left shadow-sm transition-transform active:scale-[0.98] sm:w-52"
                >
                  <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-0.5 bg-secondary/40">
                    {[0, 1, 2, 3].map((slot) => {
                      const item = thumbs[slot];
                      return (
                        <div
                          key={slot}
                          className="relative h-full w-full overflow-hidden bg-muted/40"
                        >
                          {item ? (
                            <img
                              src={item.image_url}
                              alt={b.name}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[10px] text-muted-foreground/40">
                              •
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Degradado inferior mejorado (oscuro intermedio + resplandor sutil del tema en la base) */}
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5"
                    style={{
                      background:
                        "linear-gradient(180deg, transparent 0%, rgba(10,14,15,0.68) 46%, rgba(10,14,15,0.92) 78%, color-mix(in srgb, var(--primary, #14b8a6) 42%, #0a0e0f) 100%)",
                    }}
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-16 opacity-65 blur-xl"
                    style={{
                      background:
                        "radial-gradient(ellipse at 50% 100%, color-mix(in srgb, var(--accent, #2dd4bf) 55%, transparent), transparent 72%)",
                    }}
                  />

                  <div className="pointer-events-none relative z-10 -mt-12 flex h-12 items-end p-3">
                    <p className="truncate text-sm font-bold text-white drop-shadow">{b.name}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Sección Próximas actividades */}
      <section className="min-w-0 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center rounded-full border bg-secondary/60 px-3.5 py-1 text-xs font-semibold text-foreground">
            Próximas actividades
          </div>
          <Link
            to="/retos"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Ver todos <ChevronRight className="size-3.5" />
          </Link>
        </div>

        {upcomingActivities.length === 0 ? (
          <div className="rounded-3xl border border-dashed p-6 text-center text-xs text-muted-foreground">
            No hay próximas actividades programadas por ahora.
          </div>
        ) : (
          <div className="grid w-full min-w-0 gap-3 sm:grid-cols-2">
            {upcomingActivities.map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => navigate({ to: "/retos" })}
                className={cn(
                  "flex w-full min-w-0 flex-col justify-between overflow-hidden rounded-3xl border bg-card/70 p-4 text-left backdrop-blur transition-all hover:border-primary/50 hover:bg-card/90 active:scale-[0.99]",
                )}
              >
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <Badge variant="secondary" className="shrink-0">
                      {TYPE_LABEL[act.type]}
                    </Badge>
                    <div className="shrink-0">
                      <Totems value={act.reward} />
                    </div>
                  </div>
                  <h2 className="mt-2.5 break-words text-base font-bold leading-snug">
                    {act.title}
                  </h2>
                  {act.description && (
                    <p className="mt-1 line-clamp-2 break-words text-xs text-muted-foreground">
                      {act.description}
                    </p>
                  )}
                </div>

                <div className="mt-3 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <CalendarClock className="size-3.5 shrink-0" />
                  <span className="truncate">Límite: {formatDate(act.deadline)}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
