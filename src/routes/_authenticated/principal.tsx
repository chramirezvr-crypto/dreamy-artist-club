import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Check, ChevronRight, Layers, Pin, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import { TYPE_LABEL, formatDate, type Activity } from "@/lib/dreamy";
import { cn } from "@/lib/utils";

const FEATURED_COMMUNITY_KEY = "moore_featured_community_id";

type FriendRow = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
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

type CommunityRow = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  avatar_url?: string | null;
  banner_url?: string | null;
  is_default?: boolean | null;
};

export const Route = createFileRoute("/_authenticated/principal")({
  head: () => ({
    meta: [
      { title: "Principal — Moore" },
      { name: "description", content: "Inicio: tus amigos, tableros, comunidad destacada y próximas actividades." },
      { property: "og:title", content: "Principal — Moore" },
      { property: "og:description", content: "Inicio: tus amigos, tableros, comunidad destacada y próximas actividades." },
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

function readLocalFeaturedId(userId?: string): string | null {
  if (typeof window === "undefined" || !userId) return null;
  try {
    return window.localStorage.getItem(`${FEATURED_COMMUNITY_KEY}:${userId}`);
  } catch {
    return null;
  }
}

function writeLocalFeaturedId(userId: string, communityId: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${FEATURED_COMMUNITY_KEY}:${userId}`, communityId);
  } catch {
    // ignore storage quota errors
  }
}

function PrincipalPage() {
  const { data: me } = useMe();
  const myId = me?.profile.id;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [pickerOpen, setPickerOpen] = useState(false);

  // Solo amigos aceptados
  const {
    data: friends = [],
    isLoading: loadingFriends,
    isError: errorFriends,
  } = useQuery({
    queryKey: ["home-accepted-friends", myId],
    enabled: Boolean(myId),
    queryFn: async () => {
      const { data: rels, error: relErr } = await supabase
        .from("friendships")
        .select("user_id, friend_id")
        .eq("status", "accepted")
        .or(`user_id.eq.${myId},friend_id.eq.${myId}`);
      if (relErr) throw relErr;

      const friendIds = Array.from(
        new Set(
          (rels ?? [])
            .map((r: { user_id: string; friend_id: string }) =>
              r.user_id === myId ? r.friend_id : r.user_id,
            )
            .filter(Boolean),
        ),
      );
      if (friendIds.length === 0) return [];

      const { data: profiles, error: profErr } = await supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url")
        .in("id", friendIds)
        .eq("is_banned", false)
        .eq("membership_status", "approved");
      if (profErr) throw profErr;

      return (profiles ?? []) as FriendRow[];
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

  // Comunidades disponibles + preferencia del usuario
  const { data: communities = [] } = useQuery({
    queryKey: ["communities-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("communities")
        .select("id, slug, name, description, avatar_url, banner_url, is_default")
        .order("is_default", { ascending: false })
        .order("name", { ascending: true });
      if (error) return [];
      return (data ?? []) as CommunityRow[];
    },
  });

  const { data: remoteFeaturedId } = useQuery({
    queryKey: ["featured-community-pref", myId],
    enabled: Boolean(myId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_preferences")
        .select("featured_community_id")
        .eq("user_id", myId!)
        .maybeSingle();
      if (error) return null;
      return ((data as { featured_community_id?: string | null } | null)?.featured_community_id ??
        null) as string | null;
    },
  });

  const featuredCommunity = useMemo(() => {
    if (communities.length === 0) return null;
    const preferredId = remoteFeaturedId ?? readLocalFeaturedId(myId);
    return (
      communities.find((c) => c.id === preferredId) ??
      communities.find((c) => c.is_default) ??
      communities[0] ??
      null
    );
  }, [communities, remoteFeaturedId, myId]);

  const pinFeatured = useMutation({
    mutationFn: async (communityId: string) => {
      if (!myId) throw new Error("Inicia sesión para guardar tu comunidad destacada");
      writeLocalFeaturedId(myId, communityId);
      const { error } = await supabase.from("user_preferences").upsert(
        {
          user_id: myId,
          featured_community_id: communityId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );
      if (error) {
        // Si aún no se creó la columna en DB, mantenemos el respaldo local
        console.warn("featured_community_id no disponible en DB aún:", error.message);
      }
      return communityId;
    },
    onSuccess: () => {
      toast.success("Comunidad destacada actualizada");
      setPickerOpen(false);
      qc.invalidateQueries({ queryKey: ["featured-community-pref", myId] });
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "No se pudo fijar la comunidad"),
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

      {/* Burbuja deslizable horizontal de Amigos aceptados */}
      <section className="min-w-0 space-y-3" data-no-swipe="true">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-3.5 py-1 text-xs font-semibold text-foreground">
            <Users className="size-3.5" />
            Amigos
          </div>
          <Link
            to="/miembros"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Ver todos <ChevronRight className="size-3.5" />
          </Link>
        </div>

        <div className="rounded-3xl border bg-card/70 p-4 backdrop-blur">
          {loadingFriends ? (
            <p className="py-2 text-xs text-muted-foreground">Cargando amigos…</p>
          ) : errorFriends ? (
            <p className="py-2 text-xs text-muted-foreground">
              No se pudieron cargar tus amigos en este momento.
            </p>
          ) : friends.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 py-1">
              <p className="text-xs text-muted-foreground">
                Aún no tienes amigos agregados. Explora sugerencias para conectar.
              </p>
              <Link
                to="/miembros"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/15 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/25"
              >
                Buscar amigos <ChevronRight className="size-3.5" />
              </Link>
            </div>
          ) : (
            <div className="flex items-start gap-4 overflow-x-auto pb-1 no-scrollbar">
              {friends.map((m) => {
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

      {/* Sección Tableros: cuadrícula 2x2 estilo Moore */}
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
                    <p className="truncate text-sm font-bold text-primary-foreground drop-shadow">
                      {b.name}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Comunidad destacada (elegible / fijada por el usuario) */}
      <section className="min-w-0 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-3.5 py-1 text-xs font-semibold text-foreground">
            <Pin className="size-3.5" />
            Comunidad destacada
          </div>
          {communities.length > 1 && (
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Cambiar <ChevronRight className="size-3.5" />
            </button>
          )}
        </div>

        {!featuredCommunity ? (
          <div className="rounded-3xl border border-dashed p-6 text-center text-xs text-muted-foreground">
            Aún no hay comunidades disponibles.
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-3xl border bg-card/75 backdrop-blur">
            {featuredCommunity.banner_url ? (
              <div className="h-24 w-full overflow-hidden bg-muted">
                <img
                  src={featuredCommunity.banner_url}
                  alt={featuredCommunity.name}
                  className="h-full w-full object-cover"
                />
              </div>
            ) : (
              <div className="h-16 w-full bg-dream/20" />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar
                  url={featuredCommunity.avatar_url}
                  name={featuredCommunity.name}
                  className="size-12 shrink-0 border-2 border-card"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-base font-bold">{featuredCommunity.name}</h2>
                    {featuredCommunity.is_default && (
                      <Badge variant="secondary" className="shrink-0 text-[10px]">
                        Principal
                      </Badge>
                    )}
                  </div>
                  {featuredCommunity.description && (
                    <p className="line-clamp-1 text-xs text-muted-foreground">
                      {featuredCommunity.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {communities.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPickerOpen(true)}
                    className="gap-1.5 rounded-full"
                  >
                    <Pin className="size-3.5" />
                    Fijar
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  onClick={() => navigate({ to: "/comunidades" })}
                  className="rounded-full"
                >
                  Entrar
                </Button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Sección Próximas actividades (sin Coins en la vista global) */}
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

      {/* Selector de comunidad destacada */}
      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="max-h-[82vh] max-w-md overflow-y-auto rounded-3xl border bg-card/95 p-5 backdrop-blur">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold">
              <Pin className="size-5 text-primary" />
              Elegir comunidad destacada
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-2">
            {communities.map((c) => {
              const selected = featuredCommunity?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={pinFeatured.isPending}
                  onClick={() => pinFeatured.mutate(c.id)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-2xl border p-3 text-left transition-colors hover:bg-secondary",
                    selected && "border-primary bg-primary/10",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <UserAvatar url={c.avatar_url} name={c.name} className="size-10 shrink-0" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{c.name}</p>
                      {c.description && (
                        <p className="truncate text-xs text-muted-foreground">{c.description}</p>
                      )}
                    </div>
                  </div>
                  {selected && <Check className="size-4 shrink-0 text-primary" />}
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
