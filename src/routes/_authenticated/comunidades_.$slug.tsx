import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpen,
  Compass,
  Gamepad2,
  Info,
  MessageCircle,
  Pin,
  ScrollText,
  Shield,
  Sparkles,
  Trophy,
  UserCheck,
  Users,
} from "lucide-react";
import { supabase } from "@/lib/db";
import { useMe } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Coins, UserAvatar } from "@/components/dreamy/brand";
import { CheckinCard } from "@/components/dreamy/checkin-card";
import { RankingsView } from "@/components/dreamy/rankings-view";
import { cn } from "@/lib/utils";

type CommunityDetail = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  rules?: string | null;
  avatar_url?: string | null;
  banner_url?: string | null;
  is_default?: boolean | null;
  coin_name_singular?: string | null;
  coin_name_plural?: string | null;
  coin_emoji?: string | null;
  coin_image_url?: string | null;
};

type FeaturedRow = {
  id: string;
  title: string;
  summary?: string | null;
  image_url?: string | null;
  link_url?: string | null;
  is_pinned?: boolean | null;
};

type SectionKey =
  | "amigos"
  | "moore"
  | "chat"
  | "retos"
  | "actividades"
  | "interactivos"
  | "featured"
  | "miembros"
  | "descripcion"
  | "reglas"
  | "rankings"
  | "admin";

export const Route = createFileRoute("/_authenticated/comunidades_/$slug")({
  head: () => ({
    meta: [
      { title: "Comunidad — Moore" },
      { name: "description", content: "Vista inmersiva de la comunidad." },
      { property: "og:title", content: "Comunidad — Moore" },
      { property: "og:description", content: "Vista inmersiva de la comunidad." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CommunityImmersivePage,
});

function CommunityImmersivePage() {
  const { slug } = Route.useParams();
  const { data: me } = useMe();
  const myId = me?.profile?.id;
  const myName = me?.profile?.display_name || me?.profile?.username || "Perfil";
  const [active, setActive] = useState<SectionKey>("amigos");

  const { data: community, isLoading } = useQuery({
    queryKey: ["community-detail", slug],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("communities")
        .select(
          "id, slug, name, description, rules, avatar_url, banner_url, is_default, coin_name_singular, coin_name_plural, coin_emoji, coin_image_url",
        )
        .eq("slug", slug)
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as CommunityDetail | null;
    },
  });

  const { data: myCoins = 0 } = useQuery({
    queryKey: ["community-coins", community?.id, myId],
    enabled: Boolean(community?.id && myId),
    queryFn: async () => {
      const { data } = await supabase
        .from("community_balances")
        .select("balance")
        .eq("community_id", community!.id)
        .eq("user_id", myId!)
        .maybeSingle();
      return Number((data as { balance?: number } | null)?.balance ?? 0);
    },
  });

  const { data: myMembership } = useQuery({
    queryKey: ["community-my-membership", community?.id, myId],
    enabled: Boolean(community?.id && myId),
    queryFn: async () => {
      const { data } = await supabase
        .from("community_members")
        .select("role")
        .eq("community_id", community!.id)
        .eq("user_id", myId!)
        .maybeSingle();
      return (data ?? null) as { role?: string | null } | null;
    },
  });

  const { data: featured = [] } = useQuery({
    queryKey: ["community-featured", community?.id],
    enabled: Boolean(community?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("community_featured")
        .select("id, title, summary, image_url, link_url, is_pinned")
        .eq("community_id", community!.id)
        .order("is_pinned", { ascending: false })
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false });
      if (error) return [];
      return (data ?? []) as FeaturedRow[];
    },
  });

  const { data: friendsInCommunity = [] } = useQuery({
    queryKey: ["community-friends", community?.id, myId],
    enabled: Boolean(community?.id && myId),
    queryFn: async () => {
      const { data: fs } = await supabase
        .from("friendships")
        .select("user_id, friend_id, status")
        .eq("status", "accepted")
        .or(`user_id.eq.${myId},friend_id.eq.${myId}`);
      const friendIds = (fs ?? []).map((f: any) =>
        f.user_id === myId ? f.friend_id : f.user_id,
      );
      if (friendIds.length === 0) return [];
      const { data: members } = await supabase
        .from("community_members")
        .select("user_id")
        .eq("community_id", community!.id)
        .in("user_id", friendIds);
      const ids = (members ?? []).map((m: any) => m.user_id);
      if (ids.length === 0) return [];
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url")
        .in("id", ids);
      return (profs ?? []) as {
        id: string;
        username: string;
        display_name?: string | null;
        avatar_url?: string | null;
      }[];
    },
  });

  const canManage = Boolean(
    me?.isOwner ||
      me?.isAdmin ||
      ["owner", "admin", "moderator"].includes(myMembership?.role ?? ""),
  );

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <div className="h-48 animate-pulse rounded-3xl border bg-card/50" />
        <div className="h-12 animate-pulse rounded-2xl border bg-card/50" />
        <div className="h-40 animate-pulse rounded-3xl border bg-card/50" />
      </div>
    );
  }

  if (!community) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
        <h1 className="font-display text-2xl font-bold">Comunidad no encontrada</h1>
        <p className="text-sm text-muted-foreground">
          No encontramos una comunidad con el identificador /{slug}.
        </p>
        <Button asChild className="rounded-full">
          <Link to="/principal">
            <ArrowLeft className="mr-2 size-4" />
            Regresar a Principal
          </Link>
        </Button>
      </div>
    );
  }

  // Orden exacto definido en la Fase 6
  const sections: {
    key: SectionKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    show: boolean;
  }[] = [
    { key: "amigos", label: "Amigos", icon: UserCheck, show: true },
    { key: "moore", label: "Moore", icon: Compass, show: true },
    { key: "chat", label: "Chat", icon: MessageCircle, show: true },
    { key: "retos", label: "Retos mensuales", icon: Trophy, show: true },
    { key: "actividades", label: "Actividades", icon: Gamepad2, show: true },
    { key: "interactivos", label: "Interactivos", icon: Sparkles, show: true },
    { key: "featured", label: "Blogs / Featured", icon: BookOpen, show: true },
    { key: "miembros", label: "Miembros", icon: Users, show: true },
    { key: "descripcion", label: "Descripción", icon: Info, show: true },
    { key: "reglas", label: "Reglas", icon: ScrollText, show: true },
    { key: "rankings", label: "Rankings & Check-in", icon: Trophy, show: true },
    { key: "admin", label: "Administración", icon: Shield, show: canManage },
  ];

  return (
    <div className="min-h-screen pb-24">
      {/* Banner inmersivo con burbuja de perfil + Coins y nombre de la comunidad */}
      <div className="relative h-48 w-full overflow-hidden bg-gradient-to-br from-primary/40 via-secondary to-accent/30 sm:h-56">
        {community.banner_url && (
          <img
            src={community.banner_url}
            alt={`Banner de ${community.name}`}
            className="h-full w-full object-cover"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/35"
        />

        {/* Barra superior inmersiva: solo burbuja de perfil + Coins y nombre de la comunidad */}
        <div className="relative z-10 mx-auto flex max-w-4xl items-center gap-3 px-4 pt-4">
          <Link
            to="/perfil"
            aria-label="Ir a mi perfil"
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-black/45 p-1 pr-2 backdrop-blur transition hover:bg-black/60"
          >
            <UserAvatar
              url={me?.profile.avatar_url ?? null}
              name={myName}
              className="size-8 text-xs ring-2 ring-white/70"
            />
            <Coins
              value={myCoins}
              community={community}
              className="bg-black/30 px-2 py-0.5 text-xs text-white"
            />
          </Link>

          <h1 className="min-w-0 flex-1 truncate text-center font-display text-lg font-bold text-white sm:text-xl">
            {community.name}
          </h1>

          <div className="w-8 shrink-0" />
        </div>

        {/* Avatar e identidad sobre la base del banner */}
        <div className="absolute inset-x-0 bottom-0 z-10 mx-auto flex max-w-4xl items-end gap-3 px-4 pb-4">
          <UserAvatar
            url={community.avatar_url ?? null}
            name={community.name}
            className="size-14 shrink-0 text-lg ring-2 ring-white/80 sm:size-16"
          />
          <div className="min-w-0 flex-1 text-white">
            <p className="truncate text-xs text-white/80">/{community.slug}</p>
            <p className="line-clamp-1 text-sm text-white/95">
              {community.description || "Comunidad artística dentro de Moore."}
            </p>
          </div>
        </div>
      </div>

      {/* Carrusel horizontal de las 12 burbujas en orden exacto */}
      <div className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl gap-2 overflow-x-auto px-4 py-3 no-scrollbar">
          {sections
            .filter((s) => s.show)
            .map((s) => {
              const Icon = s.icon;
              const isActive = active === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setActive(s.key)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors sm:text-sm",
                    isActive
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : "bg-card text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )}
                >
                  <Icon className="size-3.5 shrink-0" />
                  <span>{s.label}</span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Contenido de la sección activa */}
      <div className="mx-auto max-w-4xl px-4 py-5">
        {active === "amigos" && (
          <section className="space-y-3 rounded-3xl border bg-card/70 p-5">
            <h2 className="font-display text-lg font-bold">Amigos en esta comunidad</h2>
            {friendsInCommunity.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Aún no hay amigos añadidos en {community.name}.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {friendsInCommunity.map((f) => (
                  <Link
                    key={f.id}
                    to="/miembros_/$userId"
                    params={{ userId: f.id }}
                    className="flex items-center gap-2.5 rounded-2xl border bg-background/60 p-2.5 transition hover:bg-secondary"
                  >
                    <UserAvatar
                      url={f.avatar_url ?? null}
                      name={f.display_name || f.username}
                      className="size-9"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {f.display_name || f.username}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">@{f.username}</p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}

        {active === "moore" && (
          <section className="space-y-3 rounded-3xl border bg-card/70 p-5">
            <h2 className="font-display text-lg font-bold">Moore de {community.name}</h2>
            <p className="text-sm text-muted-foreground">
              Publicaciones y tableros fijados dentro de esta comunidad.
            </p>
            <Button asChild size="sm" className="rounded-full">
              <Link to="/moore">Abrir Moore</Link>
            </Button>
          </section>
        )}

        {active === "chat" && (
          <section className="space-y-3 rounded-3xl border bg-card/70 p-5">
            <h2 className="font-display text-lg font-bold">Chat de la comunidad</h2>
            <p className="text-sm text-muted-foreground">
              Conversaciones y grupos activos de {community.name}.
            </p>
            <Button asChild size="sm" className="rounded-full">
              <Link to="/mensajes">Ir a Mensajes</Link>
            </Button>
          </section>
        )}

        {active === "retos" && (
          <section className="space-y-3 rounded-3xl border bg-card/70 p-5">
            <h2 className="font-display text-lg font-bold">Retos mensuales</h2>
            <p className="text-sm text-muted-foreground">
              Participa para ganar recompensas en Coins dentro de {community.name}.
            </p>
            <Button asChild size="sm" className="rounded-full">
              <Link to="/retos" search={{}}>
                Ver Retos
              </Link>
            </Button>
          </section>
        )}

        {active === "actividades" && (
          <section className="space-y-3 rounded-3xl border bg-card/70 p-5">
            <h2 className="font-display text-lg font-bold">Actividades (minijuegos)</h2>
            <p className="text-sm text-muted-foreground">
              Juega y desbloquea premios en Coins de {community.name}.
            </p>
            <Button asChild size="sm" className="rounded-full">
              <Link to="/retos" search={{ tab: "actividades" }}>
                Abrir Actividades
              </Link>
            </Button>
          </section>
        )}

        {active === "interactivos" && (
          <section className="space-y-3 rounded-3xl border bg-card/70 p-5">
            <h2 className="font-display text-lg font-bold">Interactivos</h2>
            <p className="text-sm text-muted-foreground">
              Próximamente: Quizzes, Encuestas, Votación de paletas, Ruleta de prompts y Adivina el
              OC.
            </p>
          </section>
        )}

        {active === "featured" && (
          <section className="space-y-3 rounded-3xl border bg-card/70 p-5">
            <h2 className="font-display text-lg font-bold">Blogs / Featured</h2>
            {featured.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                El staff aún no ha destacado publicaciones en esta comunidad.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {featured.map((item) => (
                  <article
                    key={item.id}
                    className="overflow-hidden rounded-2xl border bg-background/60"
                  >
                    {item.image_url && (
                      <img
                        src={item.image_url}
                        alt={item.title}
                        className="h-32 w-full object-cover"
                      />
                    )}
                    <div className="space-y-1 p-3">
                      <div className="flex items-center gap-1.5">
                        {item.is_pinned && (
                          <Badge className="gap-1 text-[10px]">
                            <Pin className="size-2.5" />
                            Fijado
                          </Badge>
                        )}
                        <h3 className="truncate font-semibold">{item.title}</h3>
                      </div>
                      {item.summary && (
                        <p className="line-clamp-2 text-xs text-muted-foreground">{item.summary}</p>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {active === "miembros" && (
          <section className="space-y-3 rounded-3xl border bg-card/70 p-5">
            <h2 className="font-display text-lg font-bold">Miembros de {community.name}</h2>
            <p className="text-sm text-muted-foreground">
              Consulta a las personas que forman parte de esta comunidad.
            </p>
            <Button asChild size="sm" className="rounded-full">
              <Link to="/miembros">Ver Miembros</Link>
            </Button>
          </section>
        )}

        {active === "descripcion" && (
          <section className="space-y-2 rounded-3xl border bg-card/70 p-5">
            <h2 className="font-display text-lg font-bold">Descripción</h2>
            <p className="text-sm whitespace-pre-line text-muted-foreground">
              {community.description || "Aún no hay una descripción para esta comunidad."}
            </p>
          </section>
        )}

        {active === "reglas" && (
          <section className="space-y-2 rounded-3xl border bg-card/70 p-5">
            <h2 className="font-display text-lg font-bold">Reglas de la comunidad</h2>
            <p className="text-sm whitespace-pre-line text-muted-foreground">
              {community.rules ||
                "Sé respetuoso con todos los miembros, da créditos a los artistas y mantén el contenido adecuado para la comunidad."}
            </p>
          </section>
        )}

        {active === "rankings" && (
          <div className="space-y-5">
            <CheckinCard communityId={community.id} />
            <RankingsView community={community} canAwardCoins={canManage} />
          </div>
        )}

        {active === "admin" && canManage && (
          <section className="space-y-3 rounded-3xl border bg-card/70 p-5">
            <h2 className="font-display text-lg font-bold">Administración</h2>
            <p className="text-sm text-muted-foreground">
              Gestiona retos, actividades, miembros y configuración de {community.name}.
            </p>
            <Button asChild size="sm" className="rounded-full">
              <Link to="/admin">Abrir panel de administración</Link>
            </Button>
          </section>
        )}
      </div>

      {/* Botón fijo inferior "Regresar" que reemplaza la barra inferior general */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex justify-center border-t bg-card/90 px-4 py-3 backdrop-blur">
        <Button asChild variant="secondary" className="w-full max-w-xs rounded-full shadow-sm">
          <Link to="/principal">
            <ArrowLeft className="mr-2 size-4" />
            Regresar a Principal
          </Link>
        </Button>
      </div>
    </div>
  );
}
