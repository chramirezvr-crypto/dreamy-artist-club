import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronLeft,
  Clock,
  Download,
  Globe,
  Heart,
  History,
  Image as ImageIcon,
  Instagram,
  Shield,
  Sparkles,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import {
  useMe,
  type AquelarreSummary,
  type CommunityRoleBadge,
  type SystemRole,
} from "@/lib/session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TotemIcon, UserAvatar } from "@/components/dreamy/brand";
import { STATUS_LABEL, formatDate, type ParticipationStatus } from "@/lib/dreamy";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/miembros_/$userId")({
  head: () => ({
    meta: [
      { title: "Perfil de artista — Dreamy & Artist" },
      {
        name: "description",
        content: "Explora el perfil, tags, totems y retos de un miembro de Dreamy & Artist.",
      },
      { property: "og:title", content: "Perfil de artista — Dreamy & Artist" },
      {
        property: "og:description",
        content: "Explora el perfil, tags, totems y retos de un miembro de Dreamy & Artist.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MemberDetailPage,
});

type ProfileTab = "posts" | "liked" | "saved" | "challenges" | "totems";

type PostSquareItem = {
  id: string;
  user_id?: string;
  board_id?: string | null;
  title?: string | null;
  caption?: string | null;
  description?: string | null;
  image_url?: string | null;
  media_url?: string | null;
  likes_count?: number | null;
};

type TotemLogItem = {
  id: string;
  amount: number;
  reason?: string | null;
  created_at: string;
};

function makeGlyph({ text }: { text: string }) {
  return function G({ className }: { className?: string }) {
    return (
      <span className={cn("inline-grid place-items-center text-[10px] font-bold", className)}>
        {text}
      </span>
    );
  };
}

const SOCIALS = [
  { key: "instagram", label: "Instagram", icon: Instagram, base: "https://instagram.com/" },
  { key: "tiktok", label: "TikTok", icon: makeGlyph({ text: "TT" }), base: "https://tiktok.com/@" },
  { key: "x", label: "X", icon: makeGlyph({ text: "X" }), base: "https://x.com/" },
  {
    key: "artstation",
    label: "ArtStation",
    icon: makeGlyph({ text: "AS" }),
    base: "https://artstation.com/",
  },
  {
    key: "behance",
    label: "Behance",
    icon: makeGlyph({ text: "Be" }),
    base: "https://behance.net/",
  },
  { key: "web", label: "Portafolio", icon: Globe, base: "https://" },
];

function socialHref(key: string, value: string) {
  const v = value.trim();
  if (/^https?:\/\//i.test(v)) return v;
  const base = SOCIALS.find((s) => s.key === key)?.base ?? "https://";
  return base + (key === "web" ? v : v.replace(/^@/, ""));
}

function resolveBannerBlur(profile: Record<string, unknown>, userId: string): number {
  if (typeof profile.banner_blur === "number" && Number.isFinite(profile.banner_blur)) {
    return Math.min(5, Math.max(0, profile.banner_blur));
  }
  if (typeof window !== "undefined") {
    const savedLocal = localStorage.getItem(`dreamy_banner_blur_${userId}`);
    if (savedLocal !== null) {
      const parsed = Number(savedLocal);
      if (Number.isFinite(parsed)) return Math.min(5, Math.max(0, parsed));
    }
  }
  return 1;
}

function MemberDetailPage() {
  const { userId } = Route.useParams();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const myId = me?.profile.id;

  const [previewOpen, setPreviewOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>("posts");
  const [selectedPost, setSelectedPost] = useState<PostSquareItem | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["member-detail", userId],
    queryFn: async () => {
      const [
        { data: profile, error: pErr },
        { data: roles },
        { data: tagRows },
        { data: participations },
        { data: totemLogs },
        { data: extraRoleRows },
      ] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).single(),
        supabase.from("user_roles").select("role").eq("user_id", userId),
        supabase.from("profile_tags").select("tags(id, name)").eq("user_id", userId),
        supabase
          .from("participations")
          .select("id, status, activities(title)")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("totem_logs")
          .select("id, amount, reason, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("profile_community_roles")
          .select("community_roles(id, name, slug, color_hex)")
          .eq("profile_id", userId),
      ]);

      if (pErr || !profile || profile.is_banned) {
        throw pErr ?? new Error("Perfil no disponible");
      }

      const roleSet = new Set<SystemRole>(
        (roles ?? []).map((r: { role: string }) => r.role as SystemRole),
      );
      const systemRole: SystemRole = roleSet.has("owner")
        ? "owner"
        : roleSet.has("admin")
          ? "admin"
          : roleSet.has("moderator")
            ? "moderator"
            : "member";

      const tags = (tagRows ?? [])
        .map((r) => {
          const t = r.tags as { id: string; name: string } | { id: string; name: string }[] | null;
          return Array.isArray(t) ? t[0] : t;
        })
        .filter((t): t is { id: string; name: string } => Boolean(t?.name));

      const communityRoles: CommunityRoleBadge[] = (extraRoleRows ?? [])
        .map((row) => {
          const raw = row.community_roles as CommunityRoleBadge | CommunityRoleBadge[] | null;
          return Array.isArray(raw) ? raw[0] : raw;
        })
        .filter((r): r is CommunityRoleBadge => Boolean(r?.id))
        .slice(0, 2);

      let aquelarre: AquelarreSummary | null = null;
      const aquelarreId = (profile as Record<string, unknown>).aquelarre_id as
        | string
        | null
        | undefined;
      if (aquelarreId) {
        const { data: aq } = await supabase
          .from("aquelarres")
          .select("id, name, slug, color_hex, badge_url")
          .eq("id", aquelarreId)
          .maybeSingle();
        aquelarre = (aq as AquelarreSummary | null) ?? null;
      }

      const normalizedParticipations = (participations ?? []).map((p) => {
        const act = p.activities as { title: string } | { title: string }[] | null;
        const activityObj = Array.isArray(act) ? act[0] : act;
        return {
          id: p.id,
          status: p.status as ParticipationStatus,
          title: activityObj?.title ?? "Reto",
        };
      });

      return {
        profile: profile as Record<string, unknown> & {
          id: string;
          username: string;
          display_name?: string | null;
          avatar_url?: string | null;
          banner_url?: string | null;
          banner_blur?: number | null;
          bio?: string | null;
          socials?: Record<string, string> | null;
          instagram_handle?: string | null;
          totems: number;
          is_banned?: boolean;
        },
        systemRole,
        aquelarre,
        communityRoles,
        tags,
        participations: normalizedParticipations,
        totemLogs: (totemLogs ?? []) as TotemLogItem[],
      };
    },
  });

  const { data: uploadedPosts = [] } = useQuery({
    queryKey: ["member-uploaded-posts", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_posts")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      if (error) return [] as PostSquareItem[];
      return (data ?? []) as PostSquareItem[];
    },
  });

  const { data: likedPosts = [] } = useQuery({
    queryKey: ["member-liked-posts", userId],
    queryFn: async () => {
      const { data: likes, error: likeErr } = await supabase
        .from("moore_likes")
        .select("post_id")
        .eq("user_id", userId);
      if (likeErr || !likes?.length) return [] as PostSquareItem[];
      const ids = likes.map((l) => l.post_id).filter(Boolean);
      const { data: posts, error: postErr } = await supabase
        .from("moore_posts")
        .select("*")
        .in("id", ids)
        .order("created_at", { ascending: false });
      if (postErr) return [] as PostSquareItem[];
      return (posts ?? []) as PostSquareItem[];
    },
  });

  const { data: savedPosts = [] } = useQuery({
    queryKey: ["member-saved-posts", userId],
    queryFn: async () => {
      const { data: saved, error: saveErr } = await supabase
        .from("moore_saved_posts")
        .select("post_id")
        .eq("user_id", userId);
      if (saveErr || !saved?.length) return [] as PostSquareItem[];
      const ids = saved.map((s) => s.post_id).filter(Boolean);
      const { data: posts, error: postErr } = await supabase
        .from("moore_posts")
        .select("*")
        .in("id", ids)
        .order("created_at", { ascending: false });
      if (postErr) return [] as PostSquareItem[];
      return (posts ?? []) as PostSquareItem[];
    },
  });

  const { data: allMooreFeed = [] } = useQuery({
    queryKey: ["member-moore-suggestions"],
    enabled: Boolean(selectedPost),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_posts")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(40);
      if (error) return [] as PostSquareItem[];
      return (data ?? []) as PostSquareItem[];
    },
  });

  const { data: allMooreLikes = [] } = useQuery({
    queryKey: ["member-all-moore-likes", userId],
    queryFn: async () => {
      const { data, error } = await supabase.from("moore_likes").select("post_id, user_id");
      if (error) return [] as Array<{ post_id: string; user_id: string }>;
      return (data ?? []) as Array<{ post_id: string; user_id: string }>;
    },
  });

  const { data: mySavedIds = [] } = useQuery({
    queryKey: ["member-viewer-saved-ids", myId],
    enabled: Boolean(myId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_saved_posts")
        .select("post_id")
        .eq("user_id", myId!);
      if (error) return [] as string[];
      return (data ?? []).map((r) => String(r.post_id));
    },
  });

  const { data: friendsCount = 0 } = useQuery({
    queryKey: ["member-friends-count", userId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("friendships")
        .select("id", { count: "exact", head: true })
        .or(`user_id.eq.${userId},friend_id.eq.${userId}`)
        .eq("status", "accepted");
      if (error) return 0;
      return count ?? 0;
    },
  });

  const { data: friendshipRelation, refetch: refetchFriendship } = useQuery({
    queryKey: ["friendship-relation", myId, userId],
    enabled: Boolean(myId && myId !== userId),
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("friendships")
        .select("id, user_id, friend_id, status")
        .or(
          `and(user_id.eq.${myId},friend_id.eq.${userId}),and(user_id.eq.${userId},friend_id.eq.${myId})`,
        )
        .limit(1);
      if (error || !rows?.length) return null;
      return rows[0] as {
        id: string;
        user_id: string;
        friend_id: string;
        status: "pending" | "accepted" | "rejected";
      };
    },
  });

  const sendFriendRequest = useMutation({
    mutationFn: async () => {
      if (!myId || myId === userId) throw new Error("No puedes enviarte solicitud a ti mismo.");
      const { error } = await supabase.from("friendships").insert({
        user_id: myId,
        friend_id: userId,
        status: "pending",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Solicitud de amistad enviada");
      refetchFriendship();
      qc.invalidateQueries({ queryKey: ["member-friends-count", userId] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo enviar la solicitud.");
    },
  });

  const respondFriendRequest = useMutation({
    mutationFn: async (nextStatus: "accepted" | "rejected") => {
      if (!friendshipRelation) return;
      const { error } = await supabase
        .from("friendships")
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq("id", friendshipRelation.id);
      if (error) throw error;
    },
    onSuccess: (_, nextStatus) => {
      toast.success(nextStatus === "accepted" ? "¡Ahora son amigos!" : "Solicitud rechazada");
      refetchFriendship();
      qc.invalidateQueries({ queryKey: ["member-friends-count", userId] });
      if (myId) qc.invalidateQueries({ queryKey: ["profile-friends-count", myId] });
    },
    onError: () => toast.error("No se pudo actualizar la solicitud."),
  });

  const removeFriendship = useMutation({
    mutationFn: async () => {
      if (!friendshipRelation) return;
      const { error } = await supabase
        .from("friendships")
        .delete()
        .eq("id", friendshipRelation.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Amistad eliminada");
      refetchFriendship();
      qc.invalidateQueries({ queryKey: ["member-friends-count", userId] });
      if (myId) qc.invalidateQueries({ queryKey: ["profile-friends-count", myId] });
    },
    onError: () => toast.error("No se pudo eliminar la amistad."),
  });

  const togglePostLike = useMutation({
    mutationFn: async (postId: string) => {
      if (!myId) return;
      const exists = allMooreLikes.some((l) => l.post_id === postId && l.user_id === myId);
      if (exists) {
        const { error } = await supabase
          .from("moore_likes")
          .delete()
          .eq("post_id", postId)
          .eq("user_id", myId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("moore_likes").insert({
          post_id: postId,
          user_id: myId,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["member-all-moore-likes", userId] });
      qc.invalidateQueries({ queryKey: ["member-liked-posts", userId] });
      qc.invalidateQueries({ queryKey: ["moore-likes"] });
    },
    onError: () => toast.error("No se pudo actualizar el me gusta"),
  });

  const togglePostSave = useMutation({
    mutationFn: async (postId: string) => {
      if (!myId) return false;
      const exists = mySavedIds.includes(postId);
      if (exists) {
        const { error } = await supabase
          .from("moore_saved_posts")
          .delete()
          .eq("post_id", postId)
          .eq("user_id", myId);
        if (error) throw error;
        return false;
      } else {
        const { error } = await supabase.from("moore_saved_posts").insert({
          post_id: postId,
          user_id: myId,
        });
        if (error) throw error;
        return true;
      }
    },
    onSuccess: (nowSaved) => {
      toast.success(nowSaved ? "Guardada en tu perfil" : "Quitada de guardados");
      qc.invalidateQueries({ queryKey: ["member-viewer-saved-ids", myId] });
      if (myId) qc.invalidateQueries({ queryKey: ["profile-saved-posts", myId] });
    },
    onError: () => toast.error("No se pudo guardar"),
  });

  async function downloadImage(url: string, name: string) {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = `${name.toLowerCase().replace(/\s+/g, "-") || "obra"}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      toast.success("Imagen descargada");
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  const totalReactions = useMemo(() => {
    if (!uploadedPosts.length) return 0;
    const postIds = new Set(uploadedPosts.map((p) => p.id));
    const fromTable = allMooreLikes.filter((l) => postIds.has(l.post_id)).length;
    const fromCol = uploadedPosts.reduce((acc, p) => acc + (Number(p.likes_count) || 0), 0);
    return Math.max(fromTable, fromCol);
  }, [uploadedPosts, allMooreLikes]);

  const relatedSuggestions = useMemo(() => {
    if (!selectedPost) return [] as PostSquareItem[];
    const pool = allMooreFeed.length > 0 ? allMooreFeed : uploadedPosts;
    const others = pool.filter((p) => p.id !== selectedPost.id);
    const sameBoard = selectedPost.board_id
      ? others.filter((p) => p.board_id === selectedPost.board_id)
      : [];
    const rest = others.filter(
      (p) => !selectedPost.board_id || p.board_id !== selectedPost.board_id,
    );
    const ordered = [...sameBoard, ...rest];
    return ordered.slice(0, Math.max(10, Math.min(18, ordered.length)));
  }, [selectedPost, allMooreFeed, uploadedPosts]);

  if (isLoading) {
    return <p className="text-muted-foreground">Cargando perfil…</p>;
  }

  if (isError || !data) {
    return (
      <div className="space-y-4 rounded-3xl border bg-card/70 p-8 text-center backdrop-blur">
        <p className="text-muted-foreground">No encontramos este perfil o ya no está disponible.</p>
        <Button asChild variant="outline" className="rounded-full">
          <Link to="/miembros">
            <ArrowLeft className="mr-1.5 size-4" /> Volver a Miembros
          </Link>
        </Button>
      </div>
    );
  }

  const { profile, systemRole, aquelarre, communityRoles, tags, participations, totemLogs } = data;
  const bannerBlur = resolveBannerBlur(profile, userId);
  const savedSocials = (profile.socials as Record<string, string> | null) ?? {};
  const activeSocials = SOCIALS.filter((s) => savedSocials[s.key]?.trim());
  const squareItems =
    activeTab === "posts" ? uploadedPosts : activeTab === "liked" ? likedPosts : savedPosts;
  const isSelf = Boolean(myId && myId === userId);
  const incomingPending =
    friendshipRelation?.status === "pending" && friendshipRelation.friend_id === myId;
  const outgoingPending =
    friendshipRelation?.status === "pending" && friendshipRelation.user_id === myId;
  const areFriends = friendshipRelation?.status === "accepted";

  const roleBadgeLabel =
    systemRole === "owner"
      ? "Owner"
      : systemRole === "admin"
        ? "Admin"
        : systemRole === "moderator"
          ? "Moderador"
          : "Miembro";

  const selectedPostSrc = selectedPost?.image_url || selectedPost?.media_url || "";
  const selectedPostLikesCount = selectedPost
    ? Math.max(
        allMooreLikes.filter((l) => l.post_id === selectedPost.id).length,
        Number(selectedPost.likes_count) || 0,
      )
    : 0;
  const selectedLikedByMe = Boolean(
    selectedPost &&
      myId &&
      allMooreLikes.some((l) => l.post_id === selectedPost.id && l.user_id === myId),
  );
  const selectedSavedByMe = Boolean(selectedPost && mySavedIds.includes(selectedPost.id));
  const selectedDescText = (selectedPost?.description ?? selectedPost?.caption ?? "").trim();

  return (
    <div className="space-y-4">
      <div>
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="-ml-2 rounded-full text-muted-foreground hover:text-foreground"
        >
          <Link to="/miembros">
            <ArrowLeft className="mr-1.5 size-4" /> Volver a Miembros
          </Link>
        </Button>
      </div>

      {/* Burbuja 1: Perfil principal */}
      <section className="relative overflow-hidden rounded-3xl border bg-card/85 backdrop-blur">
        <div className="relative h-36 w-full overflow-hidden bg-muted sm:h-44">
          {profile.banner_url && (
            <img
              src={profile.banner_url}
              alt={`Banner de @${profile.username}`}
              style={{ filter: `blur(${bannerBlur * 1.5}px)` }}
              className="h-full w-full scale-105 object-cover transition-[filter] duration-150"
            />
          )}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                "var(--card-scrim, linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--card) 55%, transparent) 52%, var(--card) 100%))",
            }}
          />
        </div>

        <div className="relative z-10 -mt-10 space-y-4 px-5 pb-6">
          <div className="flex items-end justify-between gap-3">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              aria-label="Ver foto de perfil en grande"
              className="shrink-0 rounded-full transition-transform active:scale-95"
            >
              <UserAvatar
                url={profile.avatar_url}
                name={profile.username}
                className="size-20 border-4 border-card text-3xl shadow-md"
              />
            </button>

            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {aquelarre && (
                <span
                  style={{ borderColor: aquelarre.color_hex, color: aquelarre.color_hex }}
                  className="inline-flex items-center gap-1.5 rounded-full border bg-background/80 px-2.5 py-0.5 text-xs font-semibold"
                >
                  {aquelarre.badge_url ? (
                    <img
                      src={aquelarre.badge_url}
                      alt={aquelarre.name}
                      className="size-3.5 rounded-full object-cover"
                    />
                  ) : (
                    <Sparkles className="size-3" />
                  )}
                  {aquelarre.name}
                </span>
              )}
              <Badge variant="secondary" className="gap-1">
                <Shield className="size-3" />
                {roleBadgeLabel}
              </Badge>
            </div>
          </div>

          <div>
            <h1 className="truncate text-2xl font-bold">
              {profile.display_name || `@${profile.username}`}
            </h1>
            {profile.display_name && (
              <p className="truncate text-sm text-muted-foreground">@{profile.username}</p>
            )}
            {profile.instagram_handle && (
              <a
                href={`https://instagram.com/${profile.instagram_handle.replace(/^@/, "")}`}
                target="_blank"
                rel="noreferrer"
                className="mt-0.5 inline-block text-xs text-primary underline-offset-2 hover:underline"
              >
                @{profile.instagram_handle.replace(/^@/, "")}
              </a>
            )}
          </div>

          {communityRoles.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {communityRoles.map((role) => (
                <span
                  key={role.id}
                  style={{
                    borderColor: `${role.color_hex}88`,
                    backgroundColor: `${role.color_hex}22`,
                    color: role.color_hex,
                  }}
                  className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium"
                >
                  @{role.slug}
                </span>
              ))}
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5 text-[11px] sm:text-xs">
            <div className="flex min-w-0 items-center justify-center gap-1 rounded-full border bg-secondary/65 px-2 py-1.5">
              <Users className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="font-bold">{friendsCount}</span>
              <span className="truncate text-muted-foreground">Amigos</span>
            </div>

            <div className="flex min-w-0 items-center justify-center gap-1 rounded-full border bg-secondary/65 px-2 py-1.5">
              <TotemIcon className="size-3.5 shrink-0" />
              <span className="font-bold">{profile.totems}</span>
              <span className="truncate text-muted-foreground">Totems</span>
            </div>

            <div className="flex min-w-0 items-center justify-center gap-1 rounded-full border bg-secondary/65 px-2 py-1.5">
              <Heart className="size-3.5 shrink-0 text-rose-400" />
              <span className="font-bold">{totalReactions}</span>
              <span className="truncate text-muted-foreground">Me gusta</span>
            </div>
          </div>

          {!isSelf && myId && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {areFriends ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={removeFriendship.isPending}
                  onClick={() => removeFriendship.mutate()}
                  className="rounded-full"
                >
                  <UserCheck className="mr-1.5 size-4 text-emerald-400" />
                  Amigos
                </Button>
              ) : incomingPending ? (
                <>
                  <Button
                    type="button"
                    disabled={respondFriendRequest.isPending}
                    onClick={() => respondFriendRequest.mutate("accepted")}
                    className="rounded-full bg-dream"
                  >
                    <Check className="mr-1.5 size-4" />
                    Aceptar solicitud
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={respondFriendRequest.isPending}
                    onClick={() => respondFriendRequest.mutate("rejected")}
                    className="rounded-full"
                  >
                    <X className="mr-1.5 size-4" />
                    Rechazar
                  </Button>
                </>
              ) : outgoingPending ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={removeFriendship.isPending}
                  onClick={() => removeFriendship.mutate()}
                  className="rounded-full"
                >
                  <Clock className="mr-1.5 size-4" />
                  Solicitud enviada
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={sendFriendRequest.isPending}
                  onClick={() => sendFriendRequest.mutate()}
                  className="rounded-full bg-dream"
                >
                  <UserPlus className="mr-1.5 size-4" />
                  {sendFriendRequest.isPending ? "Enviando…" : "Enviar solicitud de amistad"}
                </Button>
              )}
            </div>
          )}

          {profile.bio && (
            <p className="whitespace-pre-line text-sm text-muted-foreground">{profile.bio}</p>
          )}

          {activeSocials.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {activeSocials.map((s) => (
                <a
                  key={s.key}
                  href={socialHref(s.key, savedSocials[s.key] ?? "")}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-3 py-1 text-xs transition-colors hover:bg-secondary"
                >
                  <s.icon className="size-3.5" /> {s.label}
                </a>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Burbuja 2: Tags separados */}
      <section className="space-y-2.5 rounded-3xl border bg-card/85 p-4 backdrop-blur sm:px-5">
        <h2 className="text-sm font-semibold">Tags</h2>
        {tags.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {tags.map((t) => (
              <span
                key={t.id}
                className="rounded-full border border-transparent bg-dream px-3 py-1 text-xs text-primary-foreground"
              >
                #{t.name}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Sin tags activados.</p>
        )}
      </section>

      {/* Burbuja 3: Publicaciones, retos e historial */}
      <section className="space-y-4 rounded-3xl border bg-card/85 p-4 backdrop-blur sm:p-6">
        <div
          className="grid grid-cols-5 gap-1 rounded-2xl bg-secondary/60 p-1.5"
          data-no-swipe="true"
        >
          <button
            type="button"
            aria-label="Publicaciones subidas"
            onClick={() => setActiveTab("posts")}
            className={cn(
              "flex items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "posts"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <ImageIcon className="size-4" />
          </button>

          <button
            type="button"
            aria-label="Publicaciones con me gusta"
            onClick={() => setActiveTab("liked")}
            className={cn(
              "flex items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "liked"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Heart className="size-4" />
          </button>

          <button
            type="button"
            aria-label="Publicaciones guardadas"
            onClick={() => setActiveTab("saved")}
            className={cn(
              "flex items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "saved"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Bookmark className="size-4" />
          </button>

          <button
            type="button"
            aria-label="Retos"
            onClick={() => setActiveTab("challenges")}
            className={cn(
              "flex items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "challenges"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Trophy className="size-4" />
          </button>

          <button
            type="button"
            aria-label="Historial de totems"
            onClick={() => setActiveTab("totems")}
            className={cn(
              "flex items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "totems"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <History className="size-4" />
          </button>
        </div>

        {(activeTab === "posts" || activeTab === "liked" || activeTab === "saved") && (
          <div>
            {squareItems.length > 0 ? (
              <div className="grid grid-cols-3 gap-1.5">
                {squareItems.map((item) => {
                  const src = item.image_url || item.media_url;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedPost(item)}
                      className="aspect-square overflow-hidden rounded-xl bg-secondary/50 text-left transition-transform active:scale-95"
                    >
                      {src ? (
                        <img
                          src={src}
                          alt={item.title || item.caption || "Publicación"}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center p-2 text-center text-xs text-muted-foreground">
                          {item.title || item.caption || "Publicación"}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {activeTab === "posts"
                  ? "Aún no ha subido publicaciones."
                  : activeTab === "liked"
                    ? "Aún no ha dado like a publicaciones."
                    : "Aún no tiene publicaciones guardadas."}
              </p>
            )}
          </div>
        )}

        {activeTab === "challenges" && (
          <div>
            <h2 className="text-lg font-semibold">Retos</h2>
            {participations.length > 0 ? (
              <ul className="mt-3 divide-y">
                {participations.map((p) => (
                  <li
                    key={p.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
                  >
                    <p className="truncate text-sm">{p.title}</p>
                    <Badge variant="secondary">{STATUS_LABEL[p.status]}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                Aún no participa en ningún reto.
              </p>
            )}
          </div>
        )}

        {activeTab === "totems" && (
          <div>
            <h2 className="text-lg font-semibold">Historial de totems</h2>
            {totemLogs.length > 0 ? (
              <ul className="mt-3 divide-y">
                {totemLogs.map((l) => (
                  <li
                    key={l.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {l.reason || "Movimiento de totems"}
                      </p>
                      <p className="text-xs text-muted-foreground">{formatDate(l.created_at)}</p>
                    </div>
                    <span
                      className={cn(
                        "font-semibold",
                        l.amount > 0 ? "text-accent" : "text-destructive",
                      )}
                    >
                      {l.amount > 0 ? "+" : ""}
                      {l.amount}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                Aún no tiene movimientos registrados.
              </p>
            )}
          </div>
        )}
      </section>

      <Dialog open={Boolean(selectedPost)} onOpenChange={(open) => !open && setSelectedPost(null)}>
        <DialogContent className="flex h-[93dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border bg-card/95 p-0 text-foreground shadow-2xl [&>button]:hidden">
          <DialogTitle className="sr-only">
            {selectedPost?.title || selectedDescText || "Publicación"}
          </DialogTitle>

          <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-5">
            <div className="relative overflow-hidden rounded-2xl border bg-background/60">
              {selectedPostSrc ? (
                <img
                  src={selectedPostSrc}
                  alt={selectedPost?.title || selectedDescText || "Publicación"}
                  className="max-h-[62dvh] w-full object-contain"
                />
              ) : (
                <div className="flex min-h-52 items-center justify-center p-6 text-sm text-muted-foreground">
                  Sin imagen
                </div>
              )}

              <button
                type="button"
                aria-label="Regresar"
                onClick={() => setSelectedPost(null)}
                className="absolute left-3 top-3 z-10 grid size-10 place-items-center rounded-full bg-background/85 text-foreground shadow-md backdrop-blur transition-transform active:scale-95"
              >
                <ChevronLeft className="size-5" />
              </button>
            </div>

            {selectedPost && (
              <>
                <div className="grid grid-cols-3 gap-1.5 rounded-2xl border bg-secondary/45 p-2">
                  <button
                    type="button"
                    disabled={togglePostLike.isPending}
                    onClick={() => togglePostLike.mutate(selectedPost.id)}
                    className={cn(
                      "inline-flex min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2 py-2 text-[11px] font-semibold transition-colors sm:px-3.5 sm:text-xs",
                      selectedLikedByMe
                        ? "border-rose-500/40 bg-rose-500/15 text-rose-400"
                        : "bg-background/70 text-foreground hover:bg-background",
                    )}
                  >
                    <Heart className={cn("size-3.5 shrink-0", selectedLikedByMe && "fill-current")} />
                    <span className="truncate">Me gusta</span>
                    <span className="font-bold">{selectedPostLikesCount}</span>
                  </button>

                  {selectedPostSrc ? (
                    <button
                      type="button"
                      onClick={() =>
                        downloadImage(selectedPostSrc, selectedPost.title || "publicacion-moore")
                      }
                      className="inline-flex min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border bg-background/70 px-2 py-2 text-[11px] font-semibold text-foreground transition-colors hover:bg-background sm:px-3.5 sm:text-xs"
                    >
                      <Download className="size-3.5 shrink-0" />
                      <span className="truncate">Descargar</span>
                    </button>
                  ) : (
                    <div />
                  )}

                  <button
                    type="button"
                    disabled={togglePostSave.isPending}
                    onClick={() => togglePostSave.mutate(selectedPost.id)}
                    className={cn(
                      "inline-flex min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 py-2 text-[11px] font-bold transition-colors sm:px-4 sm:text-xs",
                      selectedSavedByMe
                        ? "bg-primary text-primary-foreground"
                        : "bg-dream text-primary-foreground shadow-sm",
                    )}
                  >
                    <Bookmark
                      className={cn("size-3.5 shrink-0", selectedSavedByMe && "fill-current")}
                    />
                    <span className="truncate">{selectedSavedByMe ? "Guardado" : "Guardar"}</span>
                  </button>
                </div>

                {(selectedPost.title || selectedDescText) && (
                  <div className="space-y-1.5 rounded-2xl border bg-secondary/35 p-4">
                    {selectedPost.title && (
                      <h2 className="text-lg font-bold">{selectedPost.title}</h2>
                    )}
                    {selectedDescText && (
                      <p className="whitespace-pre-line text-sm text-foreground/90">
                        {selectedDescText}
                      </p>
                    )}
                  </div>
                )}

                {relatedSuggestions.length > 0 && (
                  <div className="space-y-2.5 pt-1">
                    <h3 className="text-sm font-bold">Más para explorar</h3>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {relatedSuggestions.map((rel) => {
                        const relSrc = rel.image_url || rel.media_url || "";
                        return (
                          <button
                            key={rel.id}
                            type="button"
                            onClick={() => setSelectedPost(rel)}
                            className="group relative aspect-[3/4] overflow-hidden rounded-2xl border bg-secondary/50 text-left transition-transform active:scale-95"
                          >
                            {relSrc ? (
                              <img
                                src={relSrc}
                                alt={rel.title || "Sugerencia"}
                                loading="lazy"
                                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center p-2 text-center text-xs text-muted-foreground">
                                {rel.title || "Publicación"}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-sm border bg-card/95 p-4 backdrop-blur">
          <DialogHeader>
            <DialogTitle className="truncate text-base">@{profile.username}</DialogTitle>
          </DialogHeader>
          <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl border bg-secondary/40">
            {profile.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={`Foto de perfil de @${profile.username}`}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-5xl font-bold text-muted-foreground">
                {profile.username.charAt(0).toUpperCase() || "?"}
              </span>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
