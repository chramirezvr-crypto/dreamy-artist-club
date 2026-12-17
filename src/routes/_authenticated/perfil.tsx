import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  Camera,
  Check,
  Coins,
  Globe,
  Heart,
  History,
  Image as ImageIcon,
  Instagram,
  Pencil,
  Plus,
  Settings,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import { ARTIST_TAGS, cleanInstagram, INSTAGRAM_RULE } from "@/lib/dreamy";
import {
  getStoredNavStyle,
  NAV_STYLE_CHANGE_EVENT,
  NAV_STYLE_STORAGE_KEY,
  type NavStyle,
} from "@/lib/nav-style";
import { cn } from "@/lib/utils";

type ContentTab = "posts" | "liked" | "saved" | "challenges" | "totems";

type MoorePostItem = {
  id: string;
  title?: string | null;
  caption?: string | null;
  image_url?: string | null;
  media_url?: string | null;
  likes_count?: number | null;
  created_at: string;
};

type ChallengeHistoryItem = {
  id: string;
  title?: string | null;
  status?: string | null;
  created_at: string;
};

type TotemHistoryItem = {
  id: string;
  amount?: number | null;
  reason?: string | null;
  created_at: string;
};

export const Route = createFileRoute("/_authenticated/perfil")({
  head: () => ({
    meta: [
      { title: "Perfil — Dreamy & Artist" },
      { name: "description", content: "Tu perfil de artista, estadísticas, publicaciones y totems." },
    ],
  }),
  component: ProfilePage,
});

function cleanHandle(v?: string | null) {
  return (v ?? "").trim().replace(/^@+/, "");
}

function ProfilePage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const profile = me?.profile;
  const myId = profile?.id;
  const isAdmin = Boolean(me?.isAdmin);

  const [activeTab, setActiveTab] = useState<ContentTab>("posts");
  const [editorOpen, setEditorOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [instagram, setInstagram] = useState("");
  const [tiktok, setTiktok] = useState("");
  const [portfolio, setPortfolio] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [navStyle, setNavStyle] = useState<NavStyle>(() => getStoredNavStyle());

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const syncStyle = () => setNavStyle(getStoredNavStyle());
    const onCustomEvent = (e: Event) => {
      const detail = (e as CustomEvent<NavStyle>).detail;
      if (detail === "box" || detail === "bubble") setNavStyle(detail);
      else syncStyle();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === NAV_STYLE_STORAGE_KEY) syncStyle();
    };
    window.addEventListener(NAV_STYLE_CHANGE_EVENT, onCustomEvent);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(NAV_STYLE_CHANGE_EVENT, onCustomEvent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (!profile) return;
    const p = profile as Record<string, unknown>;
    setDisplayName(String(p.display_name ?? p.username ?? ""));
    setBio(String(p.bio ?? ""));
    setInstagram(cleanHandle(String(p.instagram_handle ?? "")));
    setTiktok(cleanHandle(String(p.tiktok_handle ?? "")));
    setPortfolio(String(p.portfolio_url ?? ""));
    const rawTags = Array.isArray(p.tags) ? (p.tags as string[]) : [];
    setSelectedTags(rawTags);
  }, [profile]);

  // Publicaciones propias en Moore
  const { data: uploadedPosts = [] } = useQuery({
    queryKey: ["profile-uploaded-posts", myId],
    enabled: Boolean(myId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_posts")
        .select("*")
        .eq("user_id", myId!)
        .order("created_at", { ascending: false });
      if (error) return [] as MoorePostItem[];
      return (data ?? []) as MoorePostItem[];
    },
  });

  // Publicaciones a las que el usuario dio like en Moore
  const { data: likedPosts = [] } = useQuery({
    queryKey: ["profile-liked-posts", myId],
    enabled: Boolean(myId),
    queryFn: async () => {
      const { data: likes, error: likeErr } = await supabase
        .from("moore_likes")
        .select("post_id")
        .eq("user_id", myId!);
      if (likeErr || !likes?.length) return [] as MoorePostItem[];
      const ids = likes.map((l) => l.post_id).filter(Boolean);
      const { data: posts, error: postErr } = await supabase
        .from("moore_posts")
        .select("*")
        .in("id", ids)
        .order("created_at", { ascending: false });
      if (postErr) return [] as MoorePostItem[];
      return (posts ?? []) as MoorePostItem[];
    },
  });

  // Publicaciones guardadas (si existe la tabla moore_bookmarks / saved_posts)
  const { data: savedPosts = [] } = useQuery({
    queryKey: ["profile-saved-posts", myId],
    enabled: Boolean(myId),
    queryFn: async () => {
      const { data: saved, error: saveErr } = await supabase
        .from("moore_saved_posts")
        .select("post_id")
        .eq("user_id", myId!);
      if (saveErr || !saved?.length) return [] as MoorePostItem[];
      const ids = saved.map((s) => s.post_id).filter(Boolean);
      const { data: posts, error: postErr } = await supabase
        .from("moore_posts")
        .select("*")
        .in("id", ids)
        .order("created_at", { ascending: false });
      if (postErr) return [] as MoorePostItem[];
      return (posts ?? []) as MoorePostItem[];
    },
  });

  // Mis retos
  const { data: myChallenges = [] } = useQuery({
    queryKey: ["profile-challenges", myId],
    enabled: Boolean(myId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("challenge_submissions")
        .select("id, status, created_at, challenges(title)")
        .eq("user_id", myId!)
        .order("created_at", { ascending: false });
      if (error) return [] as ChallengeHistoryItem[];
      return ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
        const ch = row.challenges as { title?: string | null } | null;
        return {
          id: String(row.id),
          title: ch?.title ?? "Reto de la comunidad",
          status: String(row.status ?? "Enviado"),
          created_at: String(row.created_at ?? ""),
        };
      });
    },
  });

  // Historial de Dreamy totems
  const { data: totemHistory = [] } = useQuery({
    queryKey: ["profile-totem-history", myId],
    enabled: Boolean(myId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("totem_transactions")
        .select("*")
        .eq("user_id", myId!)
        .order("created_at", { ascending: false });
      if (error) return [] as TotemHistoryItem[];
      return (data ?? []) as TotemHistoryItem[];
    },
  });

  // Contador de amigos (si existe tabla friendships)
  const { data: friendsCount = 0 } = useQuery({
    queryKey: ["profile-friends-count", myId],
    enabled: Boolean(myId),
    queryFn: async () => {
      const { count, error } = await supabase
        .from("friendships")
        .select("id", { count: "exact", head: true })
        .or(`user_id.eq.${myId},friend_id.eq.${myId}`)
        .eq("status", "accepted");
      if (error) return 0;
      return count ?? 0;
    },
  });

  // Total de reacciones (corazones recibidos en las publicaciones del usuario)
  const totalReactions = useMemo(() => {
    return uploadedPosts.reduce((acc, item) => acc + (Number(item.likes_count) || 0), 0);
  }, [uploadedPosts]);

  const saveProfileDetails = useMutation({
    mutationFn: async () => {
      if (!myId) throw new Error("Sesión no disponible.");
      const cleanedIg = cleanInstagram(instagram);
      if (cleanedIg && !INSTAGRAM_RULE.test(cleanedIg)) {
        throw new Error("El usuario de Instagram no tiene un formato válido.");
      }

      const { error } = await supabase
        .from("profiles")
        .update({
          display_name: displayName.trim() || null,
          bio: bio.trim() || null,
          instagram_handle: cleanedIg || null,
          tiktok_handle: cleanHandle(tiktok) || null,
          portfolio_url: portfolio.trim() || null,
          tags: selectedTags,
        })
        .eq("id", myId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Perfil actualizado");
      setEditorOpen(false);
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar el perfil.");
    },
  });

  async function handleAvatarUpload(file: File) {
    if (!myId) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Selecciona una imagen válida.");
      return;
    }
    setUploadingAvatar(true);
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `avatars/${myId}/avatar-${Date.now()}.${ext || "jpg"}`;
      const { error: upErr } = await supabase.storage
        .from("chat-media")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from("chat-media").getPublicUrl(path);
      const { error: updErr } = await supabase
        .from("profiles")
        .update({ avatar_url: pub.publicUrl })
        .eq("id", myId);
      if (updErr) throw updErr;

      toast.success("Foto de perfil actualizada");
      qc.invalidateQueries({ queryKey: ["me"] });
    } catch {
      toast.error("No se pudo actualizar la foto de perfil.");
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  }

  async function handleBannerUpload(file: File) {
    if (!myId) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Selecciona una imagen válida para el banner.");
      return;
    }
    setUploadingBanner(true);
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `banners/${myId}/banner-${Date.now()}.${ext || "jpg"}`;
      const { error: upErr } = await supabase.storage
        .from("chat-media")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from("chat-media").getPublicUrl(path);
      const { error: updErr } = await supabase
        .from("profiles")
        .update({ banner_url: pub.publicUrl })
        .eq("id", myId);
      if (updErr) throw updErr;

      toast.success("Banner actualizado");
      qc.invalidateQueries({ queryKey: ["me"] });
    } catch {
      toast.error("No se pudo actualizar el banner.");
    } finally {
      setUploadingBanner(false);
      if (bannerInputRef.current) bannerInputRef.current.value = "";
    }
  }

  function applyNavPreference(next: NavStyle) {
    setNavStyle(next);
    localStorage.setItem(NAV_STYLE_STORAGE_KEY, next);
    window.dispatchEvent(new CustomEvent<NavStyle>(NAV_STYLE_CHANGE_EVENT, { detail: next }));
    toast.success("Estilo de barra actualizado");
  }

  function toggleTag(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }

  const pRecord = (profile ?? {}) as Record<string, unknown>;
  const shownName =
    String(pRecord.display_name ?? "").trim() || String(pRecord.username ?? "Artista");
  const shownUsername = cleanHandle(String(pRecord.username ?? ""));
  const shownBio = String(pRecord.bio ?? "").trim();
  const shownAvatar = (pRecord.avatar_url as string | null | undefined) ?? null;
  const shownBanner = (pRecord.banner_url as string | null | undefined) ?? null;
  const shownIg = cleanHandle(String(pRecord.instagram_handle ?? ""));
  const shownTt = cleanHandle(String(pRecord.tiktok_handle ?? ""));
  const shownPortfolio = String(pRecord.portfolio_url ?? "").trim();
  const activeTags = Array.isArray(pRecord.tags) ? (pRecord.tags as string[]) : [];
  const totemsValue = Number(pRecord.totems ?? 0);

  const currentSquarePosts =
    activeTab === "posts" ? uploadedPosts : activeTab === "liked" ? likedPosts : savedPosts;

  return (
    <div className="space-y-4 pb-8">
      {/* Tarjeta principal del perfil con banner difuminado que se funde con el contenedor */}
      <section className="relative overflow-hidden rounded-3xl border bg-card/85 shadow-sm">
        {/* Banner tipo TikTok con difuminado inferior fundido hacia el fondo de la tarjeta */}
        <div className="relative h-36 w-full overflow-hidden bg-gradient-to-br from-primary/35 via-secondary to-card sm:h-44">
          {shownBanner && (
            <img
              src={shownBanner}
              alt="Banner de perfil"
              className="h-full w-full scale-105 object-cover blur-[1.5px]"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/15 via-card/45 to-card" />

          {/* Cambiar banner sutil */}
          <input
            ref={bannerInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleBannerUpload(e.target.files[0])}
          />
          <button
            type="button"
            disabled={uploadingBanner}
            onClick={() => bannerInputRef.current?.click()}
            className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-background/75 px-3 py-1.5 text-xs font-medium text-foreground backdrop-blur transition-transform active:scale-95"
            data-no-swipe="true"
          >
            <ImageIcon className="size-3.5" />
            {uploadingBanner ? "Subiendo…" : "Banner"}
          </button>

          {/* Dos botones circulares apilados: Lápiz (Editor de perfil) arriba de Tuerca (Ajustes) */}
          <div className="absolute right-3 top-3 z-10 flex flex-col gap-2" data-no-swipe="true">
            <button
              type="button"
              aria-label="Editor de perfil"
              onClick={() => setEditorOpen(true)}
              className="grid size-10 place-items-center rounded-full bg-background/85 text-foreground shadow-md backdrop-blur transition-transform hover:bg-background active:scale-95"
            >
              <Pencil className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Ajustes de perfil"
              onClick={() => setSettingsOpen(true)}
              className="grid size-10 place-items-center rounded-full bg-background/85 text-foreground shadow-md backdrop-blur transition-transform hover:bg-background active:scale-95"
            >
              <Settings className="size-4" />
            </button>
          </div>
        </div>

        {/* Contenido superior dentro del recuadro del perfil */}
        <div className="relative z-10 -mt-10 space-y-4 px-5 pb-5">
          {/* Foto de perfil con acceso rápido de cámara */}
          <div className="flex items-end justify-between gap-3">
            <div className="relative inline-block">
              <UserAvatar
                url={shownAvatar}
                name={shownName}
                className="size-20 border-4 border-card text-xl shadow-md"
              />
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && handleAvatarUpload(e.target.files[0])}
              />
              <button
                type="button"
                aria-label="Cambiar foto de perfil"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                className="absolute bottom-0 right-0 grid size-8 place-items-center rounded-full border bg-card text-foreground shadow transition-transform active:scale-95"
              >
                <Camera className="size-3.5" />
              </button>
            </div>

            <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-foreground">
              {isAdmin ? "Admin" : "Miembro"}
            </span>
          </div>

          {/* Nombre y @usuario */}
          <div>
            <h1 className="text-xl font-bold leading-tight text-foreground">{shownName}</h1>
            {shownUsername && (
              <p className="text-sm text-muted-foreground">@{shownUsername}</p>
            )}
          </div>

          {/* Contadores: Amigos, Dreamy totems (en burbuja compacta) y Reacciones */}
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-secondary/75 px-3 py-1.5">
              <Users className="size-3.5 text-muted-foreground" />
              <span className="font-bold">{friendsCount}</span>
              <span className="text-xs text-muted-foreground">Amigos</span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full bg-secondary/75 px-3 py-1.5">
              <Coins className="size-3.5 text-amber-400" />
              <span className="font-bold">{totemsValue}</span>
              <span className="text-xs text-muted-foreground">Totems</span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full bg-secondary/75 px-3 py-1.5">
              <Heart className="size-3.5 text-rose-400" />
              <span className="font-bold">{totalReactions}</span>
              <span className="text-xs text-muted-foreground">Reacciones</span>
            </div>
          </div>

          {/* Descripción debajo de los contadores */}
          {shownBio && (
            <p className="whitespace-pre-line rounded-2xl bg-secondary/45 px-3.5 py-2.5 text-sm leading-relaxed text-foreground/95">
              {shownBio}
            </p>
          )}

          {/* Redes sociales en su formato habitual */}
          {(shownIg || shownTt || shownPortfolio) && (
            <div className="flex flex-wrap gap-2">
              {shownIg && (
                <a
                  href={`https://instagram.com/${shownIg}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
                >
                  <Instagram className="size-3.5" />
                  Instagram
                </a>
              )}
              {shownTt && (
                <a
                  href={`https://tiktok.com/@${shownTt}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
                >
                  <span className="font-bold">TT</span>
                  TikTok
                </a>
              )}
              {shownPortfolio && (
                <a
                  href={shownPortfolio.startsWith("http") ? shownPortfolio : `https://${shownPortfolio}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
                >
                  <Globe className="size-3.5" />
                  Portafolio
                </a>
              )}
            </div>
          )}

          {/* Título Tags y solo los tags ya activados */}
          <div className="space-y-2 pt-1">
            <h2 className="text-sm font-bold text-foreground">Tags</h2>
            {activeTags.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {activeTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-foreground"
                  >
                    {tag.startsWith("#") ? tag : `#${tag}`}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Sin tags activados aún.</p>
            )}
          </div>
        </div>
      </section>

      {/* Burbuja de contenido con 5 íconos: Subidas, Likes, Guardadas, Mis retos, Historial Totems */}
      <section className="space-y-3 rounded-3xl border bg-card/85 p-4 shadow-sm">
        <div
          className="grid grid-cols-5 gap-1 rounded-2xl bg-secondary/65 p-1.5"
          data-no-swipe="true"
        >
          <button
            type="button"
            aria-label="Publicaciones subidas"
            onClick={() => setActiveTab("posts")}
            className={cn(
              "flex flex-col items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "posts"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <ImageIcon className="size-4" />
          </button>

          <button
            type="button"
            aria-label="Publicaciones que me gustan"
            onClick={() => setActiveTab("liked")}
            className={cn(
              "flex flex-col items-center justify-center rounded-xl py-2 transition-colors",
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
              "flex flex-col items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "saved"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Bookmark className="size-4" />
          </button>

          <button
            type="button"
            aria-label="Mis retos"
            onClick={() => setActiveTab("challenges")}
            className={cn(
              "flex flex-col items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "challenges"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Trophy className="size-4" />
          </button>

          <button
            type="button"
            aria-label="Historial de Dreamy totems"
            onClick={() => setActiveTab("totems")}
            className={cn(
              "flex flex-col items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "totems"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <History className="size-4" />
          </button>
        </div>

        {/* Primeros 3 íconos: cuadrícula cuadrada igual a Moore */}
        {(activeTab === "posts" || activeTab === "liked" || activeTab === "saved") && (
          <div>
            {currentSquarePosts.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {activeTab === "posts"
                  ? "Aún no has subido publicaciones en Moore."
                  : activeTab === "liked"
                    ? "Aún no has dado like a publicaciones."
                    : "Aún no tienes publicaciones guardadas."}
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {currentSquarePosts.map((post) => {
                  const imgSrc = post.image_url || post.media_url;
                  return (
                    <div
                      key={post.id}
                      className="aspect-square overflow-hidden rounded-xl bg-secondary/50"
                    >
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={post.title || post.caption || "Publicación"}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center p-2 text-center text-xs text-muted-foreground">
                          {post.title || post.caption || "Publicación"}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 4to ícono: Mis retos en lista vertical */}
        {activeTab === "challenges" && (
          <div className="space-y-2">
            {myChallenges.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Aún no tienes participaciones en retos.
              </p>
            ) : (
              myChallenges.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-secondary/45 px-3.5 py-2.5 text-sm"
                >
                  <span className="truncate font-medium">{item.title || "Reto"}</span>
                  <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-xs text-muted-foreground">
                    {item.status || "Registrado"}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {/* 5to ícono: Historial de Dreamy totems en lista vertical */}
        {activeTab === "totems" && (
          <div className="space-y-2">
            {totemHistory.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Aún no hay movimientos registrados en tu historial de totems.
              </p>
            ) : (
              totemHistory.map((tx) => {
                const amount = Number(tx.amount ?? 0);
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-secondary/45 px-3.5 py-2.5 text-sm"
                  >
                    <span className="truncate text-foreground">
                      {tx.reason || "Movimiento de Dreamy totems"}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 font-bold",
                        amount >= 0 ? "text-emerald-400" : "text-rose-400",
                      )}
                    >
                      {amount >= 0 ? `+${amount}` : amount}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>

      {/* Vista / Modal: Editor de perfil (nombres, descripción, redes sociales y tags) */}
      <Dialog open={editorOpen} onOpenChange={(o) => !o && setEditorOpen(false)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="size-4" /> Editor de perfil
            </DialogTitle>
          </DialogHeader>

          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveProfileDetails.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="edit-display-name">Nombre de artista</Label>
              <Input
                id="edit-display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Tu nombre visible"
                maxLength={50}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-bio">Descripción</Label>
              <Textarea
                id="edit-bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Cuéntale a la comunidad sobre ti…"
                rows={3}
                maxLength={240}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="edit-ig">Instagram</Label>
                <Input
                  id="edit-ig"
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  placeholder="@usuario"
                  autoCapitalize="none"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-tt">TikTok</Label>
                <Input
                  id="edit-tt"
                  value={tiktok}
                  onChange={(e) => setTiktok(e.target.value)}
                  placeholder="@usuario"
                  autoCapitalize="none"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-portfolio">Portafolio o enlace</Label>
              <Input
                id="edit-portfolio"
                value={portfolio}
                onChange={(e) => setPortfolio(e.target.value)}
                placeholder="https://..."
              />
            </div>

            <div className="space-y-2">
              <Label>Mis tags</Label>
              <div className="flex flex-wrap gap-2">
                {ARTIST_TAGS.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                        active
                          ? "border-primary bg-primary/20 text-primary"
                          : "bg-secondary/60 text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {active ? <Check className="size-3" /> : <Plus className="size-3" />}
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setEditorOpen(false)}
                className="rounded-full"
              >
                <X className="mr-1 size-4" /> Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saveProfileDetails.isPending}
                className="rounded-full bg-dream"
              >
                {saveProfileDetails.isPending ? "Guardando…" : "Guardar cambios"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: Ajustes de perfil */}
      <Dialog open={settingsOpen} onOpenChange={(o) => !o && setSettingsOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings className="size-4" /> Ajustes de perfil
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Estilo de navegación inferior</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => applyNavPreference("bubble")}
                  className={cn(
                    "rounded-2xl border px-3 py-2.5 text-sm font-medium transition-colors",
                    navStyle === "bubble"
                      ? "border-primary bg-primary/15 text-primary"
                      : "bg-secondary/50 text-foreground",
                  )}
                >
                  Burbuja
                </button>
                <button
                  type="button"
                  onClick={() => applyNavPreference("box")}
                  className={cn(
                    "rounded-2xl border px-3 py-2.5 text-sm font-medium transition-colors",
                    navStyle === "box"
                      ? "border-primary bg-primary/15 text-primary"
                      : "bg-secondary/50 text-foreground",
                  )}
                >
                  Barra fija
                </button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
