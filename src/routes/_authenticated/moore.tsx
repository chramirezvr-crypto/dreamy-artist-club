import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  ChevronLeft,
  Compass,
  Download,
  FolderPlus,
  Heart,
  Pencil,
  Plus,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";

type MooreBoard = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
};

type MoorePost = {
  id: string;
  board_id: string;
  user_id: string;
  image_url: string;
  title?: string | null;
  caption?: string | null;
  description?: string | null;
  created_at: string;
  profiles?: {
    username?: string | null;
    display_name?: string | null;
    avatar_url?: string | null;
  } | null;
  moore_boards?: {
    name?: string | null;
  } | null;
};

type MooreLike = {
  id: string;
  post_id: string;
  user_id: string;
};

export const Route = createFileRoute("/_authenticated/moore")({
  head: () => ({
    meta: [
      { title: "Moore — Dreamy & Artist" },
      { name: "description", content: "Tablero y feed visual de la comunidad." },
    ],
  }),
  component: MoorePage,
});

const MIN_HD_SIDE = 1080;

async function compressForMoore(file: File): Promise<{ blob: Blob; ext: string; mime: string }> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecciona una imagen válida.");
  }

  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;

  // Mantiene al menos 1080p en el lado mayor si la imagen ya es >= 1080p;
  // si supera 1920p, escala suavemente manteniendo al menos 1080p.
  const maxSide = Math.max(width, height);
  let targetWidth = width;
  let targetHeight = height;

  if (maxSide > 1920) {
    const scale = 1920 / maxSide;
    targetWidth = Math.max(MIN_HD_SIDE, Math.round(width * scale));
    targetHeight = Math.max(MIN_HD_SIDE, Math.round(height * scale));
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("No se pudo procesar la imagen.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
  bitmap.close();

  const usePng = file.type === "image/png";
  const mime = usePng ? "image/png" : "image/jpeg";
  const ext = usePng ? "png" : "jpg";

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, mime, usePng ? undefined : 0.85);
  });

  if (!blob) {
    throw new Error("No se pudo comprimir la imagen.");
  }

  return { blob, ext, mime };
}

function getAuthorDisplayName(p?: { display_name?: string | null; username?: string | null } | null) {
  const cleanDisplay = p?.display_name?.trim();
  if (cleanDisplay) return cleanDisplay;
  return (p?.username ?? "Artista").replace(/^@+/, "");
}

function getPostText(post: MoorePost) {
  return (post.description ?? post.caption ?? "").trim();
}

function RichHashtagMentionText({
  text,
  onTagClick,
  onMentionClick,
}: {
  text: string;
  onTagClick?: (tag: string) => void;
  onMentionClick?: (handle: string) => void;
}) {
  if (!text) return null;
  const parts = text.split(/([#@][A-Za-z0-9_áéíóúÁÉÍÓÚñÑ.-]+)/g);

  return (
    <span className="whitespace-pre-line break-words">
      {parts.map((chunk, i) => {
        if (chunk.startsWith("#") && chunk.length > 1) {
          const clean = chunk.slice(1).toLowerCase();
          return (
            <button
              key={i}
              type="button"
              onClick={() => onTagClick?.(clean)}
              className="font-semibold text-primary hover:underline"
            >
              {chunk}
            </button>
          );
        }
        if (chunk.startsWith("@") && chunk.length > 1) {
          const clean = chunk.slice(1).toLowerCase();
          return (
            <button
              key={i}
              type="button"
              onClick={() => onMentionClick?.(clean)}
              className="font-semibold text-emerald-400 hover:underline"
            >
              {chunk}
            </button>
          );
        }
        return <span key={i}>{chunk}</span>;
      })}
    </span>
  );
}

function MoorePage() {
  const { data: me } = useMe();
  const qc = useQueryClient();

  const [activeBoardId, setActiveBoardId] = useState<string | "all">("all");
  const [searchFilter, setSearchFilter] = useState<string>("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [boardModalOpen, setBoardModalOpen] = useState(false);

  const [newBoardName, setNewBoardName] = useState("");
  const [newBoardDesc, setNewBoardDesc] = useState("");

  const [selectedBoardId, setSelectedBoardId] = useState<string>("");
  const [titleInput, setTitleInput] = useState("");
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [viewerPost, setViewerPost] = useState<MoorePost | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editBoardId, setEditBoardId] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const { data: boards = [] } = useQuery({
    queryKey: ["moore-boards"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_boards")
        .select("*")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as MooreBoard[];
    },
  });

  const { data: communityHandles = [] } = useQuery({
    queryKey: ["moore-mention-profiles"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("username, display_name")
        .eq("is_banned", false)
        .limit(20);
      if (error) return [] as Array<{ username: string; display_name?: string | null }>;
      return (data ?? []) as Array<{ username: string; display_name?: string | null }>;
    },
  });

  useEffect(() => {
    if (boards.length > 0 && !selectedBoardId) {
      setSelectedBoardId(activeBoardId !== "all" ? activeBoardId : boards[0].id);
    }
  }, [boards, activeBoardId, selectedBoardId]);

  const {
    data: posts = [],
    isLoading: loadingPosts,
    refetch: refetchPosts,
  } = useQuery({
    queryKey: ["moore-posts", activeBoardId],
    queryFn: async () => {
      let query = supabase
        .from("moore_posts")
        .select("*, profiles(username, display_name, avatar_url), moore_boards(name)")
        .order("created_at", { ascending: false });

      if (activeBoardId !== "all") {
        query = query.eq("board_id", activeBoardId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as MoorePost[];
    },
  });

  // Feed general completo para sugerencias relacionadas de al menos 10 publicaciones
  const { data: allFeedPosts = [] } = useQuery({
    queryKey: ["moore-all-posts-suggestions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_posts")
        .select("*, profiles(username, display_name, avatar_url), moore_boards(name)")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) return [] as MoorePost[];
      return (data ?? []) as MoorePost[];
    },
  });

  const { data: likes = [] } = useQuery({
    queryKey: ["moore-likes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("moore_likes").select("*");
      if (error) throw error;
      return (data ?? []) as MooreLike[];
    },
  });

  const myId = me?.profile.id;

  const { data: savedPostIds = [] } = useQuery({
    queryKey: ["moore-saved-ids", myId],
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

  const createBoard = useMutation({
    mutationFn: async () => {
      if (!me?.isAdmin) throw new Error("Solo administradores pueden crear tableros.");
      const cleanName = newBoardName.trim();
      if (!cleanName) throw new Error("Escribe un nombre para el tablero.");
      const slug = `${cleanName
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")}-${Date.now().toString().slice(-4)}`;

      const { error } = await supabase.from("moore_boards").insert({
        name: cleanName,
        slug,
        description: newBoardDesc.trim() || null,
        created_by: me.profile.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tablero creado en Moore");
      setNewBoardName("");
      setNewBoardDesc("");
      setBoardModalOpen(false);
      qc.invalidateQueries({ queryKey: ["moore-boards"] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo crear el tablero.");
    },
  });

  const publishPost = useMutation({
    mutationFn: async () => {
      if (!me) throw new Error("Sesión no disponible.");
      if (!file) throw new Error("Elige una imagen.");
      const targetBoard =
        selectedBoardId || (activeBoardId !== "all" ? activeBoardId : boards[0]?.id);
      if (!targetBoard) throw new Error("Selecciona un tablero.");

      const compressed = await compressForMoore(file);
      const path = `${me.profile.id}/${Date.now()}.${compressed.ext}`;

      const { error: upErr } = await supabase.storage
        .from("moore-media")
        .upload(path, compressed.blob, {
          contentType: compressed.mime,
          upsert: false,
        });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from("moore-media").getPublicUrl(path);
      const cleanTitle = titleInput.trim() || null;
      const cleanText = caption.trim() || null;

      const { error: insErr } = await supabase.from("moore_posts").insert({
        board_id: targetBoard,
        user_id: me.profile.id,
        image_url: pub.publicUrl,
        title: cleanTitle,
        caption: cleanText,
        description: cleanText,
      });
      if (insErr) throw insErr;
    },
    onSuccess: () => {
      toast.success("Publicado en Moore (comprimido y optimizado)");
      setFile(null);
      setTitleInput("");
      setCaption("");
      setUploadOpen(false);
      qc.invalidateQueries({ queryKey: ["moore-posts"] });
      qc.invalidateQueries({ queryKey: ["moore-all-posts-suggestions"] });
      qc.invalidateQueries({ queryKey: ["moore-boards"] });
      if (myId) qc.invalidateQueries({ queryKey: ["profile-uploaded-posts", myId] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo publicar.");
    },
  });

  const toggleLike = useMutation({
    mutationFn: async (postId: string) => {
      if (!me) throw new Error("Sesión no disponible.");
      const existing = likes.find((l) => l.post_id === postId && l.user_id === me.profile.id);
      if (existing) {
        const { error } = await supabase.from("moore_likes").delete().eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("moore_likes").insert({
          post_id: postId,
          user_id: me.profile.id,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["moore-likes"] });
      if (myId) qc.invalidateQueries({ queryKey: ["profile-liked-posts", myId] });
    },
    onError: () => toast.error("No se pudo actualizar la reacción."),
  });

  const toggleSavePost = useMutation({
    mutationFn: async (postId: string) => {
      if (!myId) throw new Error("Sesión no disponible.");
      const alreadySaved = savedPostIds.includes(postId);
      if (alreadySaved) {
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
    onSuccess: (isNowSaved) => {
      toast.success(isNowSaved ? "Guardada en tu perfil" : "Quitada de guardados");
      qc.invalidateQueries({ queryKey: ["moore-saved-ids", myId] });
      qc.invalidateQueries({ queryKey: ["profile-saved-posts", myId] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar la publicación.");
    },
  });

  const updatePostDetails = useMutation({
    mutationFn: async () => {
      if (!viewerPost || !myId || viewerPost.user_id !== myId) {
        throw new Error("Solo el autor puede editar esta publicación.");
      }
      const cleanDesc = editDescription.trim() || null;
      const { data: updated, error } = await supabase
        .from("moore_posts")
        .update({
          title: editTitle.trim() || null,
          caption: cleanDesc,
          description: cleanDesc,
          board_id: editBoardId || viewerPost.board_id,
        })
        .eq("id", viewerPost.id)
        .select("*, profiles(username, display_name, avatar_url), moore_boards(name)")
        .single();
      if (error) throw error;
      return updated as MoorePost;
    },
    onSuccess: (updatedPost) => {
      toast.success("Publicación actualizada");
      setViewerPost(updatedPost);
      setEditModalOpen(false);
      qc.invalidateQueries({ queryKey: ["moore-posts"] });
      qc.invalidateQueries({ queryKey: ["moore-all-posts-suggestions"] });
      if (myId) qc.invalidateQueries({ queryKey: ["profile-uploaded-posts", myId] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar la publicación.");
    },
  });

  async function handleMainFeedOrRefresh() {
    if (activeBoardId !== "all") {
      setActiveBoardId("all");
    }
    setSearchFilter("");
    await refetchPosts();
    toast.success("Moore actualizado");
  }

  function openPostInViewer(post: MoorePost) {
    setViewerPost(post);
  }

  function openEditForCurrentViewer() {
    if (!viewerPost) return;
    setEditTitle(viewerPost.title ?? "");
    setEditDescription(getPostText(viewerPost));
    setEditBoardId(viewerPost.board_id);
    setEditModalOpen(true);
  }

  async function handleDownloadPostImage(post: MoorePost) {
    try {
      const res = await fetch(post.image_url);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(post.title || "moore-obra").toLowerCase().replace(/\s+/g, "-")}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Imagen descargada");
    } catch {
      window.open(post.image_url, "_blank", "noopener,noreferrer");
    }
  }

  function insertIntoCaption(token: string) {
    setCaption((prev) => {
      const sep = prev.length > 0 && !/\s$/.test(prev) ? " " : "";
      return `${prev}${sep}${token}`;
    });
  }

  const visiblePosts = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return posts;
    return posts.filter((p) => {
      const hay = `${p.title ?? ""} ${getPostText(p)} ${p.profiles?.username ?? ""} ${p.profiles?.display_name ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [posts, searchFilter]);

  // Sugerencias relacionadas: prioriza mismo tablero y devuelve al menos 10 cuando hay suficientes
  const relatedPosts = useMemo(() => {
    if (!viewerPost) return [] as MoorePost[];
    const pool = allFeedPosts.length > 0 ? allFeedPosts : posts;
    const withoutCurrent = pool.filter((p) => p.id !== viewerPost.id);

    const sameBoard = withoutCurrent.filter((p) => p.board_id === viewerPost.board_id);
    const otherBoards = withoutCurrent.filter((p) => p.board_id !== viewerPost.board_id);

    const combined = [...sameBoard, ...otherBoards];
    return combined.slice(0, Math.max(10, Math.min(18, combined.length)));
  }, [viewerPost, allFeedPosts, posts]);

  const activeViewerPost = useMemo(() => {
    if (!viewerPost) return null;
    return (
      posts.find((p) => p.id === viewerPost.id) ||
      allFeedPosts.find((p) => p.id === viewerPost.id) ||
      viewerPost
    );
  }, [viewerPost, posts, allFeedPosts]);

  const viewerPostLikes = activeViewerPost
    ? likes.filter((l) => l.post_id === activeViewerPost.id)
    : [];
  const viewerLikedByMe = Boolean(
    myId && activeViewerPost && viewerPostLikes.some((l) => l.user_id === myId),
  );
  const viewerSavedByMe = activeViewerPost ? savedPostIds.includes(activeViewerPost.id) : false;
  const viewerIsOwner = Boolean(myId && activeViewerPost && activeViewerPost.user_id === myId);
  const viewerAuthorLabel = activeViewerPost
    ? getAuthorDisplayName(activeViewerPost.profiles)
    : "Artista";
  const viewerPostText = activeViewerPost ? getPostText(activeViewerPost) : "";
  const viewerBoardLabel = activeViewerPost?.moore_boards?.name;

  return (
    <div className="space-y-5">
      {/* Barra superior: (+) Subir, (Feed/Refrescar), cápsulas de Tableros y (+ Tablero solo admin) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          aria-label="Subir a Moore"
          onClick={() => {
            setSelectedBoardId(activeBoardId !== "all" ? activeBoardId : boards[0]?.id ?? "");
            setUploadOpen(true);
          }}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-dream text-primary-foreground shadow-glow transition-transform active:scale-95"
        >
          <Plus className="size-5" />
        </button>

        <button
          type="button"
          aria-label="Feed principal y actualizar Moore"
          onClick={handleMainFeedOrRefresh}
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-full border transition-colors",
            activeBoardId === "all" && !searchFilter
              ? "border-primary bg-primary/15 text-primary"
              : "bg-card/70 text-foreground hover:bg-secondary",
          )}
        >
          {activeBoardId === "all" ? (
            <RefreshCw className="size-4" />
          ) : (
            <Compass className="size-4" />
          )}
        </button>

        {boards.map((b) => {
          const isActive = activeBoardId === b.id;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => setActiveBoardId(b.id)}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold transition-colors",
                isActive
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card/70 text-muted-foreground hover:text-foreground",
              )}
            >
              {b.name}
            </button>
          );
        })}

        {me?.isAdmin && (
          <button
            type="button"
            onClick={() => setBoardModalOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-primary/60 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
          >
            <FolderPlus className="size-3.5" />
            Nuevo tablero
          </button>
        )}
      </div>

      {searchFilter && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border bg-card/70 px-3.5 py-2 text-xs">
          <span>
            Filtro activo: <strong className="text-primary">{searchFilter}</strong>
          </span>
          <button
            type="button"
            onClick={() => setSearchFilter("")}
            className="font-semibold text-muted-foreground hover:text-foreground"
          >
            Limpiar
          </button>
        </div>
      )}

      {/* Feed vertical estilo masonry/Pinterest ordenado de más reciente a más antiguo */}
      {loadingPosts ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Cargando Moore…</p>
      ) : visiblePosts.length === 0 ? (
        <div className="rounded-3xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          Aún no hay publicaciones aquí. Toca el botón <span className="font-semibold text-foreground">+</span> para compartir una obra o referencia.
        </div>
      ) : (
        <div className="columns-2 gap-3 space-y-3 sm:columns-3">
          {visiblePosts.map((post) => {
            const postLikes = likes.filter((l) => l.post_id === post.id);
            const likedByMe = Boolean(myId && postLikes.some((l) => l.user_id === myId));
            const authorLabel = getAuthorDisplayName(post.profiles);

            return (
              <article
                key={post.id}
                onClick={() => openPostInViewer(post)}
                className="relative mb-3 cursor-pointer break-inside-avoid overflow-hidden rounded-3xl border bg-card/70 shadow-sm transition-transform active:scale-[0.98]"
              >
                <img
                  src={post.image_url}
                  alt={post.title || getPostText(post) || `Dibujo de ${authorLabel}`}
                  loading="lazy"
                  className="block h-auto w-full object-cover"
                />

                {/* Esquina superior interior: Nombre del usuario (sin @) */}
                <div className="pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                  {authorLabel}
                </div>

                {/* Esquina inferior interior: Reacción / Me gusta */}
                <button
                  type="button"
                  aria-label="Me gusta"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleLike.mutate(post.id);
                  }}
                  className={cn(
                    "absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold shadow-md backdrop-blur-sm transition-transform active:scale-95",
                    likedByMe
                      ? "bg-rose-500 text-white"
                      : "bg-black/65 text-white hover:bg-black/80",
                  )}
                >
                  <Heart className={cn("size-3.5", likedByMe && "fill-current")} />
                  <span>{postLikes.length}</span>
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* Cuadro de diálogo tipo Tablero de Avisos al abrir una publicación en Moore */}
      <Dialog open={Boolean(activeViewerPost)} onOpenChange={(o) => !o && setViewerPost(null)}>
        <DialogContent className="flex h-[90dvh] w-[95vw] max-w-2xl flex-col overflow-hidden rounded-3xl border bg-card/95 p-0 text-foreground shadow-2xl backdrop-blur [&>button]:hidden">
          <DialogTitle className="sr-only">
            {activeViewerPost?.title || "Detalle de publicación"}
          </DialogTitle>

          {activeViewerPost && (
            <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-5">
              {/* Imagen con regresar arriba-izquierda y lápiz arriba-derecha si es el autor */}
              <div className="relative overflow-hidden rounded-2xl border bg-black/30">
                <img
                  src={activeViewerPost.image_url}
                  alt={activeViewerPost.title || viewerPostText || viewerAuthorLabel}
                  className="max-h-[60dvh] w-full object-contain"
                />

                <button
                  type="button"
                  aria-label="Regresar"
                  onClick={() => setViewerPost(null)}
                  className="absolute left-3 top-3 z-10 grid size-10 place-items-center rounded-full bg-background/85 text-foreground shadow-md backdrop-blur transition-transform active:scale-95"
                >
                  <ChevronLeft className="size-5" />
                </button>

                {viewerIsOwner && (
                  <button
                    type="button"
                    aria-label="Editar publicación"
                    onClick={openEditForCurrentViewer}
                    className="absolute right-3 top-3 z-10 grid size-10 place-items-center rounded-full bg-background/85 text-foreground shadow-md backdrop-blur transition-transform active:scale-95"
                  >
                    <Pencil className="size-4" />
                  </button>
                )}
              </div>

              {/* Botones debajo de la imagen: Me gusta, Descargar y Guardar */}
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl border bg-secondary/45 p-2">
                <button
                  type="button"
                  disabled={toggleLike.isPending}
                  onClick={() => toggleLike.mutate(activeViewerPost.id)}
                  className={cn(
                    "inline-flex min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2 py-2 text-[11px] font-semibold transition-colors sm:px-3.5 sm:text-xs",
                    viewerLikedByMe
                    ? "border-rose-500/40 bg-rose-500/15 text-rose-400"
                    : "bg-background/70 text-foreground hover:bg-background",
                  )}
                  >
                  <Heart className={cn("size-3.5 shrink-0", viewerLikedByMe && "fill-current")} />
                  <span className="truncate">Me gusta</span>
                  <span className="font-bold">{viewerPostLikes.length}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadPostImage(activeViewerPost)}
                  className="inline-flex min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border bg-background/70 px-2 py-2 text-[11px] font-semibold text-foreground transition-colors hover:bg-background sm:px-3.5 sm:text-xs"
                  >
                  <Download className="size-3.5 shrink-0" />
                  <span className="truncate">Descargar</span>
                </button>

                <button
                  type="button"
                  disabled={toggleSavePost.isPending}
                  onClick={() => toggleSavePost.mutate(activeViewerPost.id)}
                  className={cn(
                    "inline-flex min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 py-2 text-[11px] font-bold transition-colors sm:px-4 sm:text-xs",
                    viewerSavedByMe
                    ? "bg-primary text-primary-foreground"
                    : "bg-dream text-primary-foreground shadow-sm",
                  )}
                  >
                  <Bookmark className={cn("size-3.5 shrink-0", viewerSavedByMe && "fill-current")} />
                  <span className="truncate">{viewerSavedByMe ? "Guardado" : "Guardar"}</span>
                </button>
              </div>

              {/* Autor, título y descripción con #tags y @menciones */}
              <div className="space-y-2 rounded-2xl border bg-secondary/35 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold">{viewerAuthorLabel}</span>
                  {viewerBoardLabel && (
                    <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {viewerBoardLabel}
                    </span>
                  )}
                </div>

                {activeViewerPost.title && (
                  <h2 className="text-lg font-bold leading-snug text-foreground">
                    {activeViewerPost.title}
                  </h2>
                )}

                {viewerPostText && (
                  <p className="text-sm leading-relaxed text-foreground/90">
                    <RichHashtagMentionText
                      text={viewerPostText}
                      onTagClick={(tag) => {
                        setSearchFilter(`#${tag}`);
                        setViewerPost(null);
                      }}
                      onMentionClick={(handle) => {
                        setSearchFilter(`@${handle}`);
                        setViewerPost(null);
                      }}
                    />
                  </p>
                )}
              </div>

              {/* Sugerencias relacionadas (al menos 10 si hay disponibles) */}
              <div className="space-y-2.5 pt-1">
                <h3 className="text-sm font-bold text-foreground">
                  Más para explorar {viewerBoardLabel ? `en ${viewerBoardLabel}` : ""}
                </h3>

                {relatedPosts.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    No hay más publicaciones sugeridas por ahora.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {relatedPosts.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => openPostInViewer(rel)}
                        className="group relative aspect-[3/4] overflow-hidden rounded-2xl border bg-secondary/50 text-left transition-transform active:scale-95"
                      >
                        <img
                          src={rel.image_url}
                          alt={rel.title || getPostText(rel) || "Sugerencia"}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-2">
                          <p className="truncate text-[11px] font-semibold text-white">
                            {rel.title || getAuthorDisplayName(rel.profiles)}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal para subir imagen comprimida a Moore con Título y Descripción (# y @) */}
      <Dialog open={uploadOpen} onOpenChange={(o) => !o && setUploadOpen(false)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Publicar en Moore</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              publishPost.mutate();
            }}
          >
            <p className="text-xs text-muted-foreground">
              Se comprime automáticamente conservando calidad HD (mínimo 1080p) para un feed rápido.
            </p>

            <div className="space-y-2">
              <Label>Tablero</Label>
              <select
                value={selectedBoardId}
                onChange={(e) => setSelectedBoardId(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="moore-title">Título</Label>
              <Input
                id="moore-title"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="Título de tu publicación"
                maxLength={100}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="moore-cap">Descripción (usa # para tags y @ para menciones)</Label>
              <Textarea
                id="moore-cap"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Describe la obra y agrega #etiquetas o @usuario…"
                rows={3}
                maxLength={320}
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => insertIntoCaption("#")}
                  className="rounded-full border bg-secondary/70 px-2.5 py-0.5 text-xs font-semibold text-primary hover:bg-secondary"
                >
                  + #tag
                </button>
                {communityHandles.slice(0, 4).map((m) => (
                  <button
                    key={m.username}
                    type="button"
                    onClick={() => insertIntoCaption(`@${m.username}`)}
                    className="rounded-full border bg-secondary/70 px-2.5 py-0.5 text-xs font-medium text-emerald-400 hover:bg-secondary"
                  >
                    @{m.username}
                  </button>
                ))}
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-full"
              >
                <Upload className="mr-2 size-4" />
                {file ? "Cambiar imagen" : "Elegir imagen"}
              </Button>
              {file && <span className="truncate text-xs text-muted-foreground">{file.name}</span>}
            </div>

            {previewUrl && (
              <div className="relative overflow-hidden rounded-2xl border bg-secondary/30 p-2">
                <button
                  type="button"
                  aria-label="Quitar imagen"
                  onClick={() => setFile(null)}
                  className="absolute right-3 top-3 grid size-7 place-items-center rounded-full bg-black/70 text-white"
                >
                  <X className="size-4" />
                </button>
                <img
                  src={previewUrl}
                  alt="Vista previa en Moore"
                  className="mx-auto max-h-56 rounded-xl object-contain"
                />
              </div>
            )}

            <Button
              type="submit"
              disabled={publishPost.isPending || !file}
              className="w-full rounded-full bg-dream"
            >
              {publishPost.isPending ? "Comprimiendo y subiendo…" : "Publicar en Moore"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal para editar publicación (solo autor) */}
      <Dialog open={editModalOpen} onOpenChange={(o) => !o && setEditModalOpen(false)}>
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
              updatePostDetails.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="edit-moore-post-title">Título</Label>
              <Input
                id="edit-moore-post-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Título de la publicación"
                maxLength={100}
              />
            </div>

            <div className="space-y-2">
              <Label>Tablero</Label>
              <select
                value={editBoardId}
                onChange={(e) => setEditBoardId(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-moore-post-desc">Descripción (#tags y @menciones)</Label>
              <Textarea
                id="edit-moore-post-desc"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                rows={4}
                maxLength={320}
              />
            </div>

            <Button
              type="submit"
              disabled={updatePostDetails.isPending}
              className="w-full rounded-full bg-dream"
            >
              {updatePostDetails.isPending ? "Guardando…" : "Guardar cambios"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal solo para administradores: crear nuevo tablero en Moore */}
      <Dialog open={boardModalOpen} onOpenChange={(o) => !o && setBoardModalOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo tablero en Moore</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createBoard.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="board-name">Nombre del tablero</Label>
              <Input
                id="board-name"
                value={newBoardName}
                onChange={(e) => setNewBoardName(e.target.value)}
                placeholder="Ej. Retos pasados, Bocetos, Referencias"
                maxLength={40}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="board-desc">Descripción corta</Label>
              <Input
                id="board-desc"
                value={newBoardDesc}
                onChange={(e) => setNewBoardDesc(e.target.value)}
                placeholder="Opcional"
                maxLength={120}
              />
            </div>
            <Button type="submit" disabled={createBoard.isPending} className="w-full rounded-full bg-dream">
              Crear tablero
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
