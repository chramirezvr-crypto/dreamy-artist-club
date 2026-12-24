import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  Camera,
  Check,
  ChevronLeft,
  Download,
  Globe,
  Heart,
  History,
  Image as ImageIcon,
  Instagram,
  LogOut,
  Pencil,
  Plus,
  Settings,
  Shield,
  Sparkles,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TotemIcon, UserAvatar } from "@/components/dreamy/brand";
import { AvatarLightbox } from "@/components/dreamy/avatar-lightbox";
import { useTags } from "@/lib/branding";
import { useMe, type CommunityRoleBadge, type AquelarreSummary } from "@/lib/session";
import { STATUS_LABEL, formatDate } from "@/lib/dreamy";
import { cn } from "@/lib/utils";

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
  created_at?: string;
  profiles?: {
    username?: string | null;
    display_name?: string | null;
  } | null;
  moore_boards?: {
    name?: string | null;
  } | null;
};

export const Route = createFileRoute("/_authenticated/perfil")({
  head: () => ({
    meta: [
      { title: "Mi perfil — Dreamy & Artist" },
      { name: "description", content: "Tu perfil, tus Dreamy totems y su historial." },
      { property: "og:title", content: "Mi perfil — Dreamy & Artist" },
      { property: "og:description", content: "Tu perfil, tus Dreamy totems y su historial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: allTags } = useTags();

  const uid = me?.profile.id;

  const [bio, setBio] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [socials, setSocials] = useState<Record<string, string>>({});
  const [bannerBlur, setBannerBlur] = useState<number>(1);
  const [selectedAquelarreId, setSelectedAquelarreId] = useState<string>("");
  const [selectedExtraRoleIds, setSelectedExtraRoleIds] = useState<string[]>([]);

  const [uploading, setUploading] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>("posts");

  const [selectedPost, setSelectedPost] = useState<PostSquareItem | null>(null);
  const [editPostOpen, setEditPostOpen] = useState(false);
  const [editPostTitle, setEditPostTitle] = useState("");
  const [editPostDesc, setEditPostDesc] = useState("");

  const fileRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (me) {
      setBio(me.profile.bio ?? "");
      setDisplayName(me.profile.display_name ?? "");
      setSocials((me.profile.socials as Record<string, string> | null) ?? {});
      const profileRecord = me.profile as Record<string, unknown>;
      const savedLocal = localStorage.getItem(`dreamy_banner_blur_${me.profile.id}`);
      const rawBlur =
        typeof profileRecord.banner_blur === "number"
          ? profileRecord.banner_blur
          : savedLocal !== null
            ? Number(savedLocal)
            : 1;
      setBannerBlur(Math.min(5, Math.max(0, Number.isFinite(rawBlur) ? rawBlur : 1)));
      setSelectedAquelarreId(String(profileRecord.aquelarre_id ?? ""));
      setSelectedExtraRoleIds((me.communityRoles ?? []).map((r) => r.id));
    }
  }, [me]);

  const { data: aquelarres = [] } = useQuery({
    queryKey: ["aquelarres-list"],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("aquelarres")
        .select("id, name, slug, color_hex, badge_url")
        .order("name", { ascending: true });
      if (error) return [] as AquelarreSummary[];
      return (data ?? []) as AquelarreSummary[];
    },
  });

  const { data: extraRolesCatalog = [] } = useQuery({
    queryKey: ["community-roles-catalog"],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("community_roles")
        .select("id, name, slug, color_hex")
        .order("name", { ascending: true });
      if (error) return [] as CommunityRoleBadge[];
      return (data ?? []) as CommunityRoleBadge[];
    },
  });

  const { data: logs } = useQuery({
    queryKey: ["logs", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase
        .from("totem_logs")
        .select("*")
        .eq("user_id", uid!)
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const { data: mine } = useQuery({
    queryKey: ["my-parts", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase
        .from("participations")
        .select("id, status, activities(title, deadline)")
        .eq("user_id", uid!)
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const { data: myTagIds } = useQuery({
    queryKey: ["my-tags", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase
        .from("profile_tags")
        .select("tag_id")
        .eq("user_id", uid!);
      return new Set((data ?? []).map((r) => r.tag_id));
    },
  });

  const { data: uploadedPosts = [] } = useQuery({
    queryKey: ["profile-uploaded-posts", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_posts")
        .select("*, profiles(username, display_name), moore_boards(name)")
        .eq("user_id", uid!)
        .order("created_at", { ascending: false });
      if (error) return [] as PostSquareItem[];
      return (data ?? []) as PostSquareItem[];
    },
  });

  const { data: likedPosts = [] } = useQuery({
    queryKey: ["profile-liked-posts", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data: likes, error: likeErr } = await supabase
        .from("moore_likes")
        .select("post_id")
        .eq("user_id", uid!);
      if (likeErr || !likes?.length) return [] as PostSquareItem[];
      const ids = likes.map((l) => l.post_id).filter(Boolean);
      const { data: posts, error: postErr } = await supabase
        .from("moore_posts")
        .select("*, profiles(username, display_name), moore_boards(name)")
        .in("id", ids)
        .order("created_at", { ascending: false });
      if (postErr) return [] as PostSquareItem[];
      return (posts ?? []) as PostSquareItem[];
    },
  });

  const { data: savedPosts = [] } = useQuery({
    queryKey: ["profile-saved-posts", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data: saved, error: saveErr } = await supabase
        .from("moore_saved_posts")
        .select("post_id")
        .eq("user_id", uid!);
      if (saveErr || !saved?.length) return [] as PostSquareItem[];
      const ids = saved.map((s) => s.post_id).filter(Boolean);
      const { data: posts, error: postErr } = await supabase
        .from("moore_posts")
        .select("*, profiles(username, display_name), moore_boards(name)")
        .in("id", ids)
        .order("created_at", { ascending: false });
      if (postErr) return [] as PostSquareItem[];
      return (posts ?? []) as PostSquareItem[];
    },
  });

  const { data: allMooreFeed = [] } = useQuery({
    queryKey: ["profile-moore-suggestions"],
    enabled: Boolean(selectedPost),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_posts")
        .select("*, profiles(username, display_name), moore_boards(name)")
        .order("created_at", { ascending: false })
        .limit(40);
      if (error) return [] as PostSquareItem[];
      return (data ?? []) as PostSquareItem[];
    },
  });

  const { data: allMooreLikes = [] } = useQuery({
    queryKey: ["profile-all-moore-likes"],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase.from("moore_likes").select("post_id, user_id");
      if (error) return [] as Array<{ post_id: string; user_id: string }>;
      return (data ?? []) as Array<{ post_id: string; user_id: string }>;
    },
  });

  const { data: mySavedIds = [] } = useQuery({
    queryKey: ["profile-saved-ids", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_saved_posts")
        .select("post_id")
        .eq("user_id", uid!);
      if (error) return [] as string[];
      return (data ?? []).map((r) => String(r.post_id));
    },
  });

  const { data: friendsCount = 0 } = useQuery({
    queryKey: ["profile-friends-count", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("friendships")
        .select("id", { count: "exact", head: true })
        .or(`user_id.eq.${uid},friend_id.eq.${uid}`)
        .eq("status", "accepted");
      if (error) return 0;
      return count ?? 0;
    },
  });

  const totalLikesReceived = useMemo(() => {
    if (!uploadedPosts.length) return 0;
    const myPostIds = new Set(uploadedPosts.map((p) => p.id));
    return allMooreLikes.filter((l) => myPostIds.has(l.post_id)).length;
  }, [uploadedPosts, allMooreLikes]);

  const save = useMutation({
    mutationFn: async () => {
      if (!uid) return;
      const clampedBlur = Math.min(5, Math.max(0, Math.round(bannerBlur)));
      localStorage.setItem(`dreamy_banner_blur_${uid}`, String(clampedBlur));

      const nextAquelarreId = selectedAquelarreId.trim() || null;

      const { error } = await supabase
        .from("profiles")
        .update({
          bio: bio.trim() || null,
          display_name: displayName.trim() || null,
          socials: cleanSocials(socials),
          banner_blur: clampedBlur,
          aquelarre_id: nextAquelarreId,
        })
        .eq("id", uid);

      if (error) {
        const { error: fallbackErr } = await supabase
          .from("profiles")
          .update({
            bio: bio.trim() || null,
            display_name: displayName.trim() || null,
            socials: cleanSocials(socials),
          })
          .eq("id", uid);
        if (fallbackErr) throw fallbackErr;
      }

      const cappedRoles = selectedExtraRoleIds.slice(0, 2);
      const { error: delRolesErr } = await supabase
        .from("profile_community_roles")
        .delete()
        .eq("profile_id", uid);
      if (!delRolesErr && cappedRoles.length > 0) {
        await supabase.from("profile_community_roles").insert(
          cappedRoles.map((roleId) => ({
            profile_id: uid,
            role_id: roleId,
          })),
        );
      }
    },
    onSuccess: () => {
      toast.success("Perfil actualizado");
      setEditorOpen(false);
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: () => toast.error("No se pudo guardar"),
  });

  const toggleTag = useMutation({
    mutationFn: async (tagId: string) => {
      if (!uid) return;
      const { error } = myTagIds?.has(tagId)
        ? await supabase.from("profile_tags").delete().eq("user_id", uid).eq("tag_id", tagId)
        : await supabase.from("profile_tags").insert({ user_id: uid, tag_id: tagId });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-tags", uid] }),
    onError: () => toast.error("No se pudo actualizar tus tags"),
  });

  const togglePostLike = useMutation({
    mutationFn: async (postId: string) => {
      if (!uid) return;
      const exists = allMooreLikes.some((l) => l.post_id === postId && l.user_id === uid);
      if (exists) {
        const { error } = await supabase
          .from("moore_likes")
          .delete()
          .eq("post_id", postId)
          .eq("user_id", uid);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("moore_likes").insert({
          post_id: postId,
          user_id: uid,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["profile-all-moore-likes"] });
      qc.invalidateQueries({ queryKey: ["profile-liked-posts", uid] });
      qc.invalidateQueries({ queryKey: ["moore-likes"] });
    },
    onError: () => toast.error("No se pudo actualizar el me gusta"),
  });

  const togglePostSave = useMutation({
    mutationFn: async (postId: string) => {
      if (!uid) return false;
      const exists = mySavedIds.includes(postId);
      if (exists) {
        const { error } = await supabase
          .from("moore_saved_posts")
          .delete()
          .eq("post_id", postId)
          .eq("user_id", uid);
        if (error) throw error;
        return false;
      } else {
        const { error } = await supabase.from("moore_saved_posts").insert({
          post_id: postId,
          user_id: uid,
        });
        if (error) throw error;
        return true;
      }
    },
    onSuccess: (nowSaved) => {
      toast.success(nowSaved ? "Guardada en tu perfil" : "Quitada de guardados");
      qc.invalidateQueries({ queryKey: ["profile-saved-ids", uid] });
      qc.invalidateQueries({ queryKey: ["profile-saved-posts", uid] });
    },
    onError: () => toast.error("No se pudo guardar"),
  });

  const updatePost = useMutation({
    mutationFn: async () => {
      if (!selectedPost || !uid) return;
      const cleanDesc = editPostDesc.trim() || null;
      const { data: updated, error } = await supabase
        .from("moore_posts")
        .update({
          title: editPostTitle.trim() || null,
          caption: cleanDesc,
          description: cleanDesc,
        })
        .eq("id", selectedPost.id)
        .eq("user_id", uid)
        .select("*, profiles(username, display_name), moore_boards(name)")
        .single();
      if (error) throw error;
      return updated as PostSquareItem;
    },
    onSuccess: (updated) => {
      toast.success("Publicación actualizada");
      setSelectedPost(updated);
      setEditPostOpen(false);
      qc.invalidateQueries({ queryKey: ["profile-uploaded-posts", uid] });
      qc.invalidateQueries({ queryKey: ["moore-posts"] });
    },
    onError: () => toast.error("No se pudo editar la publicación"),
  });

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await qc.cancelQueries();
      qc.clear();
      await supabase.auth.signOut();
      navigate({ to: "/auth", replace: true });
    } catch {
      setSigningOut(false);
      toast.error("No se pudo cerrar sesión");
    }
  }

  async function uploadAvatar(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Elige una imagen");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("La imagen debe pesar menos de 5 MB");
      return;
    }
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${uid}/avatar-${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw error;
      const { data, error: e2 } = await supabase.storage
        .from("avatars")
        .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
      if (e2 || !data) throw e2;
      const { error: e3 } = await supabase
        .from("profiles")
        .update({ avatar_url: data.signedUrl })
        .eq("id", uid!);
      if (e3) throw e3;
      toast.success("Foto actualizada");
      qc.invalidateQueries({ queryKey: ["me"] });
    } catch {
      toast.error("No se pudo subir la foto");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function uploadBanner(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Elige una imagen para el banner");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error("La imagen debe pesar menos de 8 MB");
      return;
    }
    setUploadingBanner(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${uid}/banner-${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw error;
      const { data, error: e2 } = await supabase.storage
        .from("avatars")
        .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
      if (e2 || !data) throw e2;
      const { error: e3 } = await supabase
        .from("profiles")
        .update({ banner_url: data.signedUrl })
        .eq("id", uid!);
      if (e3) throw e3;
      toast.success("Banner actualizado");
      qc.invalidateQueries({ queryKey: ["me"] });
    } catch {
      toast.error("No se pudo subir el banner");
    } finally {
      setUploadingBanner(false);
      if (bannerRef.current) bannerRef.current.value = "";
    }
  }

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

  function toggleExtraRole(roleId: string) {
    setSelectedExtraRoleIds((prev) => {
      if (prev.includes(roleId)) return prev.filter((id) => id !== roleId);
      if (prev.length >= 2) {
        toast.info("Solo puedes elegir hasta 2 roles extra (además de tu aquelarre y Miembro).");
        return prev;
      }
      return [...prev, roleId];
    });
  }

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

  if (!me) return <p className="text-muted-foreground">Cargando…</p>;

  const savedSocials = (me.profile.socials as Record<string, string> | null) ?? {};
  const bannerUrl = (me.profile as Record<string, unknown>).banner_url as string | null | undefined;
  const enabledTags = (allTags ?? []).filter((t) => myTagIds?.has(t.id));
  const squareItems =
    activeTab === "posts" ? uploadedPosts : activeTab === "liked" ? likedPosts : savedPosts;

  const roleBadgeLabel =
    me.systemRole === "owner"
      ? "Owner"
      : me.systemRole === "admin"
        ? "Admin"
        : me.systemRole === "moderator"
          ? "Moderador"
          : "Miembro";

  const selectedPostSrc = selectedPost?.image_url || selectedPost?.media_url || "";
  const selectedPostLikesCount = selectedPost
    ? allMooreLikes.filter((l) => l.post_id === selectedPost.id).length
    : 0;
  const selectedLikedByMe = Boolean(
    selectedPost &&
      uid &&
      allMooreLikes.some((l) => l.post_id === selectedPost.id && l.user_id === uid),
  );
  const selectedSavedByMe = Boolean(selectedPost && mySavedIds.includes(selectedPost.id));
  const selectedIsOwner = Boolean(selectedPost && uid && selectedPost.user_id === uid);
  const selectedDescText = (selectedPost?.description ?? selectedPost?.caption ?? "").trim();

  return (
    <div className="space-y-4">
      {/* Burbuja 1: Perfil principal (Banner, Avatar, Roles, Aquelarre, Bio, Redes) */}
      <section className="relative overflow-hidden rounded-3xl border bg-card/85 backdrop-blur">
        <div className="relative h-36 w-full overflow-hidden bg-muted sm:h-44">
          {bannerUrl && (
            <img
              src={bannerUrl}
              alt="Banner de perfil"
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

          <input
            ref={bannerRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && uploadBanner(e.target.files[0])}
          />
          <button
            type="button"
            disabled={uploadingBanner}
            onClick={() => bannerRef.current?.click()}
            className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-background/75 px-3 py-1.5 text-xs font-medium text-foreground backdrop-blur transition-transform active:scale-95"
            data-no-swipe="true"
          >
            <ImageIcon className="size-3.5" />
            {uploadingBanner ? "Subiendo…" : "Banner"}
          </button>

          <div className="absolute right-3 top-3 z-10 flex flex-col gap-2" data-no-swipe="true">
            <button
              type="button"
              onClick={() => setEditorOpen(true)}
              aria-label="Editor de perfil"
              className="grid size-10 place-items-center rounded-full border bg-background/85 text-foreground shadow-sm backdrop-blur transition-colors hover:bg-background"
            >
              <Pencil className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate({ to: "/ajustes" })}
              aria-label="Ajustes de la app"
              className="grid size-10 place-items-center rounded-full border bg-background/85 text-foreground shadow-sm backdrop-blur transition-colors hover:bg-background"
            >
              <Settings className="size-4" />
            </button>
          </div>
        </div>

        <div className="relative z-10 -mt-10 space-y-4 px-5 pb-6">
          <div className="flex items-end justify-between gap-3">
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                aria-label="Ver foto de perfil en grande"
                className="block rounded-full transition-transform active:scale-95"
              >
                <UserAvatar
                  url={me.profile.avatar_url}
                  name={me.profile.username}
                  className="size-20 border-4 border-card text-3xl shadow-md"
                />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fileRef.current?.click();
                }}
                disabled={uploading}
                aria-label="Cambiar foto de perfil"
                className="absolute -bottom-1 -right-1 grid size-8 place-items-center rounded-full bg-dream text-primary-foreground shadow-glow"
              >
                <Camera className="size-4" />
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && uploadAvatar(e.target.files[0])}
            />

            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {me.aquelarre && (
                <span
                  style={{ borderColor: me.aquelarre.color_hex, color: me.aquelarre.color_hex }}
                  className="inline-flex items-center gap-1.5 rounded-full border bg-background/80 px-2.5 py-0.5 text-xs font-semibold"
                >
                  {me.aquelarre.badge_url ? (
                    <img
                      src={me.aquelarre.badge_url}
                      alt={me.aquelarre.name}
                      className="size-3.5 rounded-full object-cover"
                    />
                  ) : (
                    <Sparkles className="size-3" />
                  )}
                  {me.aquelarre.name}
                </span>
              )}
              <Badge variant="secondary" className="gap-1">
                <Shield className="size-3" />
                {roleBadgeLabel}
              </Badge>
            </div>
          </div>

          {uploading && <p className="text-xs text-muted-foreground">Subiendo foto…</p>}

          <div>
            <h1 className="truncate text-2xl font-bold">
              {me.profile.display_name || `@${me.profile.username}`}
            </h1>
            {me.profile.display_name && (
              <p className="truncate text-sm text-muted-foreground">@{me.profile.username}</p>
            )}
          </div>

          {(me.communityRoles ?? []).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {me.communityRoles.map((role) => (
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

          <div className="grid grid-cols-3 gap-1.5 text-xs">
            <div className="flex min-w-0 items-center justify-center gap-1 rounded-full border bg-secondary/65 px-2.5 py-1.5">
              <Users className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="font-bold">{friendsCount}</span>
              <span className="truncate text-muted-foreground">Amigos</span>
            </div>

            <div
              className="flex min-w-0 items-center justify-center gap-1 rounded-full border bg-secondary/65 px-2.5 py-1.5"
              data-testid="totem-balance"
            >
              <TotemIcon className="size-3.5 shrink-0" />
              <span className="font-bold">{me.profile.totems}</span>
              <span className="truncate text-muted-foreground">Totems</span>
            </div>

            <div className="flex min-w-0 items-center justify-center gap-1 rounded-full border bg-secondary/65 px-2.5 py-1.5">
              <Heart className="size-3.5 shrink-0 text-rose-400" />
              <span className="font-bold">{totalLikesReceived}</span>
              <span className="truncate text-muted-foreground">Me gusta</span>
            </div>
          </div>

          {me.profile.bio && (
            <p className="whitespace-pre-line text-sm text-muted-foreground">{me.profile.bio}</p>
          )}

          {SOCIALS.some((x) => savedSocials[x.key]) && (
            <div className="flex flex-wrap gap-2">
              {SOCIALS.filter((x) => savedSocials[x.key]).map((x) => (
                <a
                  key={x.key}
                  href={socialHref(x.key, savedSocials[x.key] ?? "")}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-3 py-1 text-xs transition-colors hover:bg-secondary"
                >
                  <x.icon className="size-3.5" /> {x.label}
                </a>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Burbuja 2: Tags separados de los roles y aquelarres */}
      <section className="space-y-2.5 rounded-3xl border bg-card/85 p-4 backdrop-blur sm:px-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Tags</h2>
          <button
            type="button"
            onClick={() => setEditorOpen(true)}
            className="text-xs font-medium text-primary hover:underline"
          >
            Editar
          </button>
        </div>
        {enabledTags.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {enabledTags.map((t) => (
              <span
                key={t.id}
                className="rounded-full border border-transparent bg-dream px-3 py-1 text-xs text-primary-foreground"
              >
                #{t.name}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">No tienes tags activados todavía.</p>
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
            aria-label="Mis retos"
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
            aria-label="Historial de Dreamy totems"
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
            {squareItems.length ? (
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
                  ? "Aún no has subido publicaciones."
                  : activeTab === "liked"
                    ? "Aún no has dado like a publicaciones."
                    : "Aún no tienes publicaciones guardadas."}
              </p>
            )}
          </div>
        )}

        {activeTab === "challenges" && (
          <div>
            <h2 className="text-lg font-semibold">Mis retos</h2>
            {mine?.length ? (
              <ul className="mt-3 divide-y">
                {mine.map((p) => (
                  <li
                    key={p.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
                  >
                    <p className="truncate text-sm">{p.activities?.title}</p>
                    <Badge variant="secondary">{STATUS_LABEL[p.status]}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                Todavía no participas en ningún reto.
              </p>
            )}
          </div>
        )}

        {activeTab === "totems" && (
          <div>
            <h2 className="text-lg font-semibold">Historial de totems</h2>
            {logs?.length ? (
              <ul className="mt-3 divide-y">
                {logs.map((l) => (
                  <li
                    key={l.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{l.reason}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(l.created_at)}
                      </p>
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
                Aún no tienes movimientos.
              </p>
            )}
          </div>
        )}
      </section>

      {/* Burbuja 4: Cerrar sesión */}
      <section className="rounded-3xl border bg-card/85 p-4 backdrop-blur">
        <Button
          type="button"
          variant="outline"
          disabled={signingOut}
          onClick={handleSignOut}
          className="w-full justify-center gap-2 rounded-full"
        >
          <LogOut className="size-4" />
          {signingOut ? "Cerrando sesión…" : "Cerrar sesión"}
        </Button>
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

              {selectedIsOwner && selectedPost && (
                <button
                  type="button"
                  aria-label="Editar publicación"
                  onClick={() => {
                    setEditPostTitle(selectedPost.title ?? "");
                    setEditPostDesc(selectedDescText);
                    setEditPostOpen(true);
                  }}
                  className="absolute right-3 top-3 z-10 grid size-10 place-items-center rounded-full bg-background/85 text-foreground shadow-md backdrop-blur transition-transform active:scale-95"
                >
                  <Pencil className="size-4" />
                </button>
              )}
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
                        downloadImage(
                          selectedPostSrc,
                          selectedPost.title || "publicacion-moore",
                        )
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
                    <Bookmark className={cn("size-3.5 shrink-0", selectedSavedByMe && "fill-current")} />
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

      <Dialog open={editPostOpen} onOpenChange={(o) => !o && setEditPostOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="size-4" /> Editar publicación
            </DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              updatePost.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="edit-profile-post-title">Título</Label>
              <Input
                id="edit-profile-post-title"
                value={editPostTitle}
                onChange={(e) => setEditPostTitle(e.target.value)}
                maxLength={100}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-profile-post-desc">Descripción (#tags y @menciones)</Label>
              <Textarea
                id="edit-profile-post-desc"
                value={editPostDesc}
                onChange={(e) => setEditPostDesc(e.target.value)}
                rows={4}
                maxLength={320}
              />
            </div>
            <Button
              type="submit"
              disabled={updatePost.isPending}
              className="w-full rounded-full bg-dream"
            >
              {updatePost.isPending ? "Guardando…" : "Guardar cambios"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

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
              save.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="display_name">Nombre de artista</Label>
              <Input
                id="display_name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={50}
                placeholder="Ej. Alix | Ilustradora"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="bio">Bio</Label>
              <Textarea
                id="bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={280}
                placeholder="Cuéntanos qué te inspira…"
              />
            </div>

            {aquelarres.length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="aquelarre-select">Mi aquelarre (solo 1)</Label>
                <select
                  id="aquelarre-select"
                  value={selectedAquelarreId}
                  onChange={(e) => setSelectedAquelarreId(e.target.value)}
                  className="w-full rounded-xl border bg-card px-3 py-2 text-sm"
                >
                  <option value="">Sin aquelarre</option>
                  {aquelarres.map((aq) => (
                    <option key={aq.id} value={aq.id}>
                      {aq.name} (@{aq.slug})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {extraRolesCatalog.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium">
                  Roles extra ({selectedExtraRoleIds.length}/2)
                </p>
                <p className="text-xs text-muted-foreground">
                  Sirven para @menciones y no chocan con tus tags.
                </p>
                <div className="flex flex-wrap gap-2">
                  {extraRolesCatalog.map((role) => {
                    const active = selectedExtraRoleIds.includes(role.id);
                    return (
                      <button
                        key={role.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleExtraRole(role.id)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors",
                          active
                            ? "border-primary bg-primary/20 text-primary"
                            : "bg-secondary/50 text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {active ? <Check className="size-3" /> : <Plus className="size-3" />}
                        @{role.slug}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2 rounded-2xl border bg-secondary/35 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="banner-blur-slider" className="text-sm font-medium">
                  Difuminado del banner
                </Label>
                <span className="rounded-full bg-background px-2.5 py-0.5 text-xs font-bold text-primary">
                  {bannerBlur} / 5
                </span>
              </div>
              <input
                id="banner-blur-slider"
                type="range"
                min={0}
                max={5}
                step={1}
                value={bannerBlur}
                onChange={(e) => setBannerBlur(Number(e.target.value))}
                className="h-2 w-full cursor-pointer accent-primary"
              />
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>0 (Nítido)</span>
                <span>5 (Muy difuminado)</span>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-sm font-medium">Redes sociales</p>
              {SOCIALS.map((x) => (
                <div
                  key={x.key}
                  className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2"
                >
                  <Label
                    htmlFor={`s-${x.key}`}
                    className="flex w-28 items-center gap-1.5 text-xs text-muted-foreground"
                  >
                    <x.icon className="size-4 shrink-0" /> {x.label}
                  </Label>
                  <Input
                    id={`s-${x.key}`}
                    value={socials[x.key] ?? ""}
                    onChange={(e) => setSocials({ ...socials, [x.key]: e.target.value })}
                    placeholder={x.placeholder}
                    maxLength={200}
                  />
                </div>
              ))}
            </div>

            {allTags?.length ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Mis tags</p>
                <p className="text-xs text-muted-foreground">Toca los que te representan.</p>
                <div className="flex flex-wrap gap-2">
                  {allTags.map((t) => {
                    const on = myTagIds?.has(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={on}
                        disabled={toggleTag.isPending}
                        onClick={() => toggleTag.mutate(t.id)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors",
                          on
                            ? "border-transparent bg-dream text-primary-foreground"
                            : "bg-secondary/50 text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {on ? <Check className="size-3" /> : <Plus className="size-3" />}
                        #{t.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setEditorOpen(false)}
                className="rounded-full"
              >
                <X className="mr-1 size-4" /> Cancelar
              </Button>
              <Button type="submit" disabled={save.isPending} className="rounded-full bg-dream">
                {save.isPending ? "Guardando…" : "Guardar perfil"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AvatarLightbox
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        url={me.profile.avatar_url}
        name={me.profile.username}
      />
    </div>
  );
}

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
  {
    key: "instagram",
    label: "Instagram",
    icon: Instagram,
    placeholder: "@usuario",
    base: "https://instagram.com/",
  },
  {
    key: "tiktok",
    label: "TikTok",
    icon: makeGlyph({ text: "TT" }),
    placeholder: "@usuario",
    base: "https://tiktok.com/@",
  },
  {
    key: "x",
    label: "X",
    icon: makeGlyph({ text: "X" }),
    placeholder: "@usuario",
    base: "https://x.com/",
  },
  {
    key: "artstation",
    label: "ArtStation",
    icon: makeGlyph({ text: "AS" }),
    placeholder: "usuario",
    base: "https://artstation.com/",
  },
  {
    key: "behance",
    label: "Behance",
    icon: makeGlyph({ text: "Be" }),
    placeholder: "usuario",
    base: "https://behance.net/",
  },
  {
    key: "web",
    label: "Portafolio",
    icon: Globe,
    placeholder: "https://…",
    base: "https://",
  },
];

function socialHref(key: string, value: string) {
  const v = value.trim();
  if (/^https?:\/\//i.test(v)) return v;
  const base = SOCIALS.find((s) => s.key === key)?.base ?? "https://";
  return base + (key === "web" ? v : v.replace(/^@/, ""));
}

function cleanSocials(s: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const { key } of SOCIALS) if (s[key]?.trim()) out[key] = s[key].trim();
  return out;
}
