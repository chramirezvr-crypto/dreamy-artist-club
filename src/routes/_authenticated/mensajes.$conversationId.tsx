import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Camera,
  MoreVertical,
  Plus,
  RotateCcw,
  Send,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserAvatar } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";

type MessageStatus = "sent" | "delivered" | "read" | "failed";

type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body?: string | null;
  image_url?: string | null;
  is_hd_original: boolean;
  status: MessageStatus;
  created_at: string;
  profiles?: {
    username?: string | null;
    display_name?: string | null;
    avatar_url?: string | null;
  } | null;
};

type ConversationDetail = {
  id: string;
  type: "notices" | "direct" | "group";
  title?: string | null;
  avatar_url?: string | null;
  only_admins_can_send: boolean;
  max_messages_keep: number;
  created_by?: string | null;
};

type MemberProfileLite = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
};

export const Route = createFileRoute("/_authenticated/mensajes/$conversationId")({
  head: () => ({
    meta: [
      { title: "Chat — Dreamy & Artist" },
      { name: "description", content: "Conversación de la comunidad Dreamy & Artist." },
    ],
  }),
  component: ChatRoomPage,
});

function cleanDisplayName(p?: { display_name?: string | null; username?: string | null } | null) {
  const display = p?.display_name?.trim();
  if (display) return display.replace(/^@+/, "");
  return (p?.username ?? "Artista").replace(/^@+/, "");
}

function formatMessageTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

function getStatusDotClass(status: MessageStatus) {
  switch (status) {
    case "failed":
      return "bg-red-500";
    case "read":
      return "bg-emerald-400";
    case "delivered":
      return "bg-amber-300";
    case "sent":
    default:
      return "bg-zinc-400";
  }
}

async function compressChatImage(file: File): Promise<{ blob: Blob; ext: string; mime: string }> {
  const bitmap = await createImageBitmap(file);
  const maxSide = Math.max(bitmap.width, bitmap.height);
  const limit = 1600;
  let targetW = bitmap.width;
  let targetH = bitmap.height;

  if (maxSide > limit) {
    const scale = limit / maxSide;
    targetW = Math.round(bitmap.width * scale);
    targetH = Math.round(bitmap.height * scale);
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("No se pudo procesar la imagen.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  bitmap.close();

  const usePng = file.type === "image/png";
  const mime = usePng ? "image/png" : "image/jpeg";
  const ext = usePng ? "png" : "jpg";

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, mime, usePng ? undefined : 0.82);
  });

  if (!blob) throw new Error("No se pudo comprimir la imagen.");
  return { blob, ext, mime };
}

function ChatRoomPage() {
  const { conversationId } = Route.useParams();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const myId = me?.profile.id;
  const isAdmin = Boolean(me?.isAdmin);

  const [text, setText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sendUncompressedHd, setSendUncompressedHd] = useState(false);
  const [hdBounce, setHdBounce] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const [groupSettingsOpen, setGroupSettingsOpen] = useState(false);
  const [groupNameInput, setGroupNameInput] = useState("");
  const [onlyAdminsInput, setOnlyAdminsInput] = useState(false);
  const [uploadingGroupAvatar, setUploadingGroupAvatar] = useState(false);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const groupAvatarInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      setSendUncompressedHd(false);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const { data: conversation } = useQuery({
    queryKey: ["conversation", conversationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("conversations")
        .select("*")
        .eq("id", conversationId)
        .single();
      if (error) throw error;
      return data as ConversationDetail;
    },
  });

  useEffect(() => {
    if (conversation) {
      setGroupNameInput(conversation.title ?? "");
      setOnlyAdminsInput(Boolean(conversation.only_admins_can_send));
    }
  }, [conversation]);

  const { data: members = [] } = useQuery({
    queryKey: ["chat-room-members"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url")
        .eq("is_banned", false);
      if (error) throw error;
      return (data ?? []) as MemberProfileLite[];
    },
  });

  const { data: convMemberIds = [] } = useQuery({
    queryKey: ["conversation-member-ids", conversationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("conversation_members")
        .select("user_id")
        .eq("conversation_id", conversationId);
      if (error) throw error;
      return (data ?? []).map((r) => r.user_id);
    },
  });

  const {
    data: messages = [],
    isLoading,
    refetch: refetchMessages,
  } = useQuery({
    queryKey: ["messages", conversationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*, profiles(username, display_name, avatar_url)")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as MessageRow[];
    },
  });

  // Marca como leídos los mensajes de otras personas al abrir el chat
  useEffect(() => {
    if (!myId || messages.length === 0) return;
    const unreadFromOthers = messages
      .filter((m) => m.sender_id !== myId && m.status !== "read")
      .map((m) => m.id);

    if (unreadFromOthers.length > 0) {
      supabase
        .from("messages")
        .update({ status: "read" })
        .in("id", unreadFromOthers)
        .then(() => {
          qc.invalidateQueries({ queryKey: ["messages", conversationId] });
        });
    }
  }, [messages, myId, conversationId, qc]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, previewUrl]);

  const sendMessage = useMutation({
    mutationFn: async (retryFailedMsg?: MessageRow) => {
      if (!myId || !conversation) throw new Error("Sesión o chat no disponible.");

      if (retryFailedMsg) {
        const { error: updErr } = await supabase
          .from("messages")
          .update({ status: "sent" })
          .eq("id", retryFailedMsg.id);
        if (updErr) throw updErr;
        return;
      }

      const cleanBody = text.trim();
      if (!cleanBody && !selectedFile) return;

      let uploadedUrl: string | null = null;
      let isHd = false;

      if (selectedFile) {
        isHd = sendUncompressedHd;
        const safeExt = (selectedFile.name.split(".").pop() || "jpg")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");

        const payload = isHd
          ? {
              bodyToUpload: selectedFile as Blob,
              ext: safeExt || "jpg",
              mime: selectedFile.type || "image/jpeg",
            }
          : await (async () => {
              const c = await compressChatImage(selectedFile);
              return { bodyToUpload: c.blob, ext: c.ext, mime: c.mime };
            })();

        const storagePath = `${myId}/${conversationId}/${Date.now()}-${isHd ? "hd" : "cmp"}.${payload.ext}`;
        const { error: upErr } = await supabase.storage
          .from("chat-media")
          .upload(storagePath, payload.bodyToUpload, {
            contentType: payload.mime,
            upsert: false,
          });
        if (upErr) throw upErr;

        const { data: pub } = supabase.storage.from("chat-media").getPublicUrl(storagePath);
        uploadedUrl = pub.publicUrl;
      }

      const { error: insErr } = await supabase.from("messages").insert({
        conversation_id: conversationId,
        sender_id: myId,
        body: cleanBody || null,
        image_url: uploadedUrl,
        is_hd_original: isHd,
        status: "sent",
      });

      if (insErr) {
        if (cleanBody || uploadedUrl) {
          await supabase.from("messages").insert({
            conversation_id: conversationId,
            sender_id: myId,
            body: cleanBody || null,
            image_url: uploadedUrl,
            is_hd_original: isHd,
            status: "failed",
          });
        }
        throw insErr;
      }
    },
    onSuccess: () => {
      setText("");
      setSelectedFile(null);
      setSendUncompressedHd(false);
      qc.invalidateQueries({ queryKey: ["messages", conversationId] });
      qc.invalidateQueries({ queryKey: ["latest-messages-preview"] });
    },
    onError: () => {
      toast.error("No se pudo enviar el mensaje.");
      qc.invalidateQueries({ queryKey: ["messages", conversationId] });
    },
  });

  const deleteMessage = useMutation({
    mutationFn: async (msg: MessageRow) => {
      const canDelete = msg.sender_id === myId || isAdmin;
      if (!canDelete) {
        throw new Error("Solo puedes eliminar tus propios mensajes.");
      }
      const { error } = await supabase.from("messages").delete().eq("id", msg.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Mensaje eliminado");
      qc.invalidateQueries({ queryKey: ["messages", conversationId] });
      qc.invalidateQueries({ queryKey: ["latest-messages-preview"] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar el mensaje.");
    },
  });

  const saveGroupSettings = useMutation({
    mutationFn: async () => {
      if (!isAdmin || conversation?.type !== "group") {
        throw new Error("Solo los administradores pueden editar ajustes del grupo.");
      }
      const { error } = await supabase
        .from("conversations")
        .update({
          title: groupNameInput.trim() || conversation.title || "Grupo",
          only_admins_can_send: onlyAdminsInput,
        })
        .eq("id", conversationId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Ajustes del grupo guardados");
      setGroupSettingsOpen(false);
      qc.invalidateQueries({ queryKey: ["conversation", conversationId] });
      qc.invalidateQueries({ queryKey: ["conversations", myId] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudieron guardar los ajustes.");
    },
  });

  async function handleGroupAvatarUpload(file: File) {
    if (!isAdmin || conversation?.type !== "group") return;
    if (!file.type.startsWith("image/")) {
      toast.error("Elige una imagen válida.");
      return;
    }
    setUploadingGroupAvatar(true);
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `groups/${conversationId}/avatar-${Date.now()}.${ext || "jpg"}`;
      const { error: upErr } = await supabase.storage
        .from("chat-media")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from("chat-media").getPublicUrl(path);
      const { error: updErr } = await supabase
        .from("conversations")
        .update({ avatar_url: pub.publicUrl })
        .eq("id", conversationId);
      if (updErr) throw updErr;

      toast.success("Foto del grupo actualizada");
      qc.invalidateQueries({ queryKey: ["conversation", conversationId] });
      qc.invalidateQueries({ queryKey: ["conversations", myId] });
    } catch {
      toast.error("No se pudo actualizar la foto del grupo.");
    } finally {
      setUploadingGroupAvatar(false);
      if (groupAvatarInputRef.current) groupAvatarInputRef.current.value = "";
    }
  }

  function handleToggleHdButton() {
    setSendUncompressedHd((prev) => !prev);
    setHdBounce(true);
    setTimeout(() => setHdBounce(false), 260);
  }

  function handleBackToMessages() {
    navigate({ to: "/mensajes" });
  }

  const headerMeta = (() => {
    if (!conversation) return { title: "Chat", avatarUrl: null as string | null };
    if (conversation.type === "notices") {
      return { title: "Avisos", avatarUrl: conversation.avatar_url ?? null };
    }
    if (conversation.type === "group") {
      return {
        title: conversation.title || "Grupo",
        avatarUrl: conversation.avatar_url ?? null,
      };
    }
    const otherId = convMemberIds.find((id) => id !== myId);
    const other = members.find((m) => m.id === otherId);
    return {
      title: cleanDisplayName(other),
      avatarUrl: other?.avatar_url ?? null,
    };
  })();

  const canSendInRoom = (() => {
    if (!conversation || !myId) return false;
    if (conversation.type === "notices") return isAdmin;
    if (conversation.type === "group" && conversation.only_admins_can_send) return isAdmin;
    return true;
  })();

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) handleBackToMessages();
        }}
      >
        <DialogContent className="flex h-[100dvh] w-[100vw] max-w-none flex-col overflow-hidden rounded-none border-0 bg-background p-0 text-foreground shadow-none [&>button]:hidden">
          <DialogTitle className="sr-only">{headerMeta.title}</DialogTitle>

          {/* Encabezado propio de la sala */}
          <header className="flex shrink-0 items-center justify-between gap-2 border-b bg-card/80 px-2 py-2.5 backdrop-blur">
            <div className="flex min-w-0 items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Volver a mensajes"
                onClick={handleBackToMessages}
              >
                <ArrowLeft className="size-5" />
              </Button>

              <UserAvatar
                url={headerMeta.avatarUrl}
                name={headerMeta.title}
                className="size-9 shrink-0"
              />

              <h1 className="truncate text-sm font-bold text-foreground sm:text-base">
                {headerMeta.title}
              </h1>
            </div>

            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Opciones del chat"
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                <MoreVertical className="size-5" />
              </Button>

              {menuOpen && (
                <div className="absolute right-0 z-30 mt-1.5 w-52 rounded-2xl border bg-card p-1.5 shadow-lg">
                  {isAdmin && conversation?.type === "group" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setGroupSettingsOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-secondary"
                    >
                      <Settings className="size-4 text-muted-foreground" />
                      Ajustes del grupo
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      refetchMessages();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-secondary"
                  >
                    <RotateCcw className="size-4 text-muted-foreground" />
                    Actualizar chat
                  </button>
                </div>
              )}
            </div>
          </header>

          {/* Área de mensajes desplazable con burbujas estilo WhatsApp */}
          <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
            {isLoading ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Cargando mensajes…</p>
            ) : messages.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Aún no hay mensajes en este chat.
              </p>
            ) : (
              messages.map((msg) => {
                const mine = msg.sender_id === myId;
                const allowDelete = mine || isAdmin;
                const senderName = cleanDisplayName(msg.profiles);
                const timeLabel = formatMessageTime(msg.created_at);

                return (
                  <div
                    key={msg.id}
                    className={cn(
                      "group flex items-center gap-1.5",
                      mine ? "justify-end" : "justify-start",
                    )}
                  >
                    {allowDelete && mine && (
                      <button
                        type="button"
                        aria-label="Eliminar mensaje"
                        onClick={() => deleteMessage.mutate(msg)}
                        className="rounded-full p-1.5 text-muted-foreground/75 transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}

                    <div
                      className={cn(
                        "relative max-w-[82%] px-3.5 py-2 text-sm shadow-sm",
                        mine
                          ? "rounded-2xl rounded-tr-sm border border-emerald-700/40 bg-emerald-900/75 text-zinc-50"
                          : "rounded-2xl rounded-tl-sm border border-border/70 bg-card text-foreground",
                      )}
                    >
                      {!mine && conversation?.type !== "direct" && (
                        <p className="mb-0.5 text-[11px] font-semibold text-primary">{senderName}</p>
                      )}

                      {msg.image_url && (
                        <div className="mb-1.5 overflow-hidden rounded-xl">
                          <img
                            src={msg.image_url}
                            alt={msg.body || "Imagen en chat"}
                            loading="lazy"
                            className="max-h-72 w-full object-cover"
                          />
                          {msg.is_hd_original && (
                            <span className="mt-1 inline-block rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              HD sin compresión
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-end justify-end gap-x-2 gap-y-0.5">
                        {msg.body && (
                          <span className="mr-auto whitespace-pre-line break-words leading-snug">
                            {msg.body}
                          </span>
                        )}

                        <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-[10px] opacity-75">
                          {msg.status === "failed" && mine && (
                            <button
                              type="button"
                              onClick={() => sendMessage.mutate(msg)}
                              className="font-semibold underline"
                            >
                              Reintentar
                            </button>
                          )}
                          {timeLabel && <span>{timeLabel}</span>}
                          <span
                            title={
                              msg.status === "failed"
                                ? "No enviado"
                                : msg.status === "read"
                                  ? "Leído"
                                  : msg.status === "delivered"
                                    ? "Entregado"
                                    : "Enviado"
                            }
                            className={cn(
                              "inline-block size-2 rounded-full",
                              getStatusDotClass(msg.status),
                            )}
                          />
                        </span>
                      </div>
                    </div>

                    {allowDelete && !mine && (
                      <button
                        type="button"
                        aria-label="Eliminar mensaje de miembro"
                        onClick={() => deleteMessage.mutate(msg)}
                        className="rounded-full p-1.5 text-muted-foreground/75 transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Previsualización de imagen seleccionada con botón circular + cuadrado redondeado HD */}
          {previewUrl && selectedFile && (
            <div className="mx-3 mb-2 shrink-0 space-y-2.5 rounded-3xl border bg-card/90 p-3 shadow-lg backdrop-blur">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-muted-foreground">
                  {selectedFile.name}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={sendUncompressedHd}
                    onClick={handleToggleHdButton}
                    title={
                      sendUncompressedHd
                        ? "HD activo: se enviará sin compresión"
                        : "Comprimido activo: toca para enviar en HD sin compresión"
                    }
                    className={cn(
                      "flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-all duration-200",
                      hdBounce && "scale-110",
                      sendUncompressedHd
                        ? "border-amber-300 bg-amber-400/20 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.75)]"
                        : "border-border bg-secondary/70 text-muted-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-6 place-items-center rounded-full border transition-all duration-200",
                        sendUncompressedHd
                          ? "border-amber-300 bg-amber-400/30"
                          : "border-current/40 bg-background/60",
                      )}
                    >
                      <span
                        className={cn(
                          "rounded-[4px] border border-current transition-all duration-200",
                          sendUncompressedHd ? "size-3.5 scale-110" : "size-2.5 scale-95",
                        )}
                      />
                    </span>
                    <span className="text-[11px] font-bold tracking-wide">HD</span>
                  </button>

                  <button
                    type="button"
                    aria-label="Quitar imagen"
                    onClick={() => setSelectedFile(null)}
                    className="grid size-7 place-items-center rounded-full bg-secondary text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>

              <img
                src={previewUrl}
                alt="Vista previa antes de enviar"
                className="mx-auto max-h-48 rounded-2xl object-contain"
              />
            </div>
          )}

          {/* Compositor inferior fijo de la sala */}
          <div className="shrink-0 border-t bg-background/95 px-3 py-2.5 backdrop-blur">
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                if (f) setSelectedFile(f);
                e.target.value = "";
              }}
            />

            {canSendInRoom ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage.mutate(undefined);
                }}
                className="flex items-center gap-2"
              >
                <div className="flex flex-1 items-center gap-2 rounded-full border bg-secondary/75 px-2 py-1.5">
                  <button
                    type="button"
                    aria-label="Abrir galería para enviar imagen"
                    onClick={() => galleryInputRef.current?.click()}
                    className="grid size-8 shrink-0 place-items-center rounded-full bg-foreground text-background transition-transform active:scale-95"
                  >
                    <Plus className="size-4" />
                  </button>

                  <input
                    type="text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Mensaje"
                    className="min-w-0 flex-1 bg-transparent px-1 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={sendMessage.isPending || (!text.trim() && !selectedFile)}
                  aria-label="Enviar mensaje"
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-600 text-white transition-transform hover:bg-emerald-500 active:scale-95 disabled:opacity-40"
                >
                  <Send className="size-4" />
                </button>
              </form>
            ) : (
              <div className="rounded-full border bg-secondary/50 px-4 py-2.5 text-center text-xs text-muted-foreground">
                {conversation?.type === "notices"
                  ? "Solo los administradores pueden publicar en Avisos."
                  : "Solo los administradores pueden enviar mensajes en este grupo."}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Ajustes del grupo (solo admins en grupos) */}
      <Dialog open={groupSettingsOpen} onOpenChange={(o) => !o && setGroupSettingsOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajustes del grupo</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <UserAvatar
                url={conversation?.avatar_url}
                name={conversation?.title || "Grupo"}
                className="size-14"
              />
              <div>
                <input
                  ref={groupAvatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    e.target.files?.[0] && handleGroupAvatarUpload(e.target.files[0])
                  }
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingGroupAvatar}
                  onClick={() => groupAvatarInputRef.current?.click()}
                  className="rounded-full"
                >
                  <Camera className="mr-1.5 size-3.5" />
                  {uploadingGroupAvatar ? "Subiendo…" : "Cambiar foto"}
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-group-name">Nombre del grupo</Label>
              <Input
                id="edit-group-name"
                value={groupNameInput}
                onChange={(e) => setGroupNameInput(e.target.value)}
                maxLength={60}
              />
            </div>

            <label className="flex items-center justify-between gap-3 rounded-2xl border p-3 text-sm">
              <span>Solo admins pueden enviar mensaje</span>
              <input
                type="checkbox"
                checked={onlyAdminsInput}
                onChange={(e) => setOnlyAdminsInput(e.target.checked)}
                className="size-4 accent-primary"
              />
            </label>

            <Button
              type="button"
              disabled={saveGroupSettings.isPending}
              onClick={() => saveGroupSettings.mutate()}
              className="w-full rounded-full bg-dream"
            >
              Guardar cambios
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
 { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Camera,
  MoreVertical,
  Plus,
  RotateCcw,
  Send,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserAvatar } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";

type MessageStatus = "sent" | "delivered" | "read" | "failed";

type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body?: string | null;
  image_url?: string | null;
  is_hd_original: boolean;
  status: MessageStatus;
  created_at: string;
  profiles?: {
    username?: string | null;
    display_name?: string | null;
    avatar_url?: string | null;
  } | null;
};

type ConversationDetail = {
  id: string;
  type: "notices" | "direct" | "group";
  title?: string | null;
  avatar_url?: string | null;
  only_admins_can_send: boolean;
  max_messages_keep: number;
  created_by?: string | null;
};

type MemberProfileLite = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
};

export const Route = createFileRoute("/_authenticated/mensajes/$conversationId")({
  head: () => ({
    meta: [
      { title: "Chat — Dreamy & Artist" },
      { name: "description", content: "Conversación de la comunidad Dreamy & Artist." },
    ],
  }),
  component: ChatRoomPage,
});

function cleanDisplayName(p?: { display_name?: string | null; username?: string | null } | null) {
  const display = p?.display_name?.trim();
  if (display) return display.replace(/^@+/, "");
  return (p?.username ?? "Artista").replace(/^@+/, "");
}

function formatMessageTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

function getStatusDotClass(status: MessageStatus) {
  switch (status) {
    case "failed":
      return "bg-red-500";
    case "read":
      return "bg-emerald-400";
    case "delivered":
      return "bg-amber-300";
    case "sent":
    default:
      return "bg-zinc-400";
  }
}

async function compressChatImage(file: File): Promise<{ blob: Blob; ext: string; mime: string }> {
  const bitmap = await createImageBitmap(file);
  const maxSide = Math.max(bitmap.width, bitmap.height);
  const limit = 1600;
  let targetW = bitmap.width;
  let targetH = bitmap.height;

  if (maxSide > limit) {
    const scale = limit / maxSide;
    targetW = Math.round(bitmap.width * scale);
    targetH = Math.round(bitmap.height * scale);
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("No se pudo procesar la imagen.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  bitmap.close();

  const usePng = file.type === "image/png";
  const mime = usePng ? "image/png" : "image/jpeg";
  const ext = usePng ? "png" : "jpg";

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, mime, usePng ? undefined : 0.82);
  });

  if (!blob) throw new Error("No se pudo comprimir la imagen.");
  return { blob, ext, mime };
}

function ChatRoomPage() {
  const { conversationId } = Route.useParams();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const myId = me?.profile.id;
  const isAdmin = Boolean(me?.isAdmin);

  const [text, setText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sendUncompressedHd, setSendUncompressedHd] = useState(false);
  const [hdBounce, setHdBounce] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const [groupSettingsOpen, setGroupSettingsOpen] = useState(false);
  const [groupNameInput, setGroupNameInput] = useState("");
  const [onlyAdminsInput, setOnlyAdminsInput] = useState(false);
  const [uploadingGroupAvatar, setUploadingGroupAvatar] = useState(false);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const groupAvatarInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      setSendUncompressedHd(false);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const { data: conversation } = useQuery({
    queryKey: ["conversation", conversationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("conversations")
        .select("*")
        .eq("id", conversationId)
        .single();
      if (error) throw error;
      return data as ConversationDetail;
    },
  });

  useEffect(() => {
    if (conversation) {
      setGroupNameInput(conversation.title ?? "");
      setOnlyAdminsInput(Boolean(conversation.only_admins_can_send));
    }
  }, [conversation]);

  const { data: members = [] } = useQuery({
    queryKey: ["chat-room-members"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url")
        .eq("is_banned", false);
      if (error) throw error;
      return (data ?? []) as MemberProfileLite[];
    },
  });

  const { data: convMemberIds = [] } = useQuery({
    queryKey: ["conversation-member-ids", conversationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("conversation_members")
        .select("user_id")
        .eq("conversation_id", conversationId);
      if (error) throw error;
      return (data ?? []).map((r) => r.user_id);
    },
  });

  const {
    data: messages = [],
    isLoading,
    refetch: refetchMessages,
  } = useQuery({
    queryKey: ["messages", conversationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*, profiles(username, display_name, avatar_url)")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as MessageRow[];
    },
  });

  // Marca como leídos los mensajes de otras personas al abrir el chat
  useEffect(() => {
    if (!myId || messages.length === 0) return;
    const unreadFromOthers = messages
      .filter((m) => m.sender_id !== myId && m.status !== "read")
      .map((m) => m.id);

    if (unreadFromOthers.length > 0) {
      supabase
        .from("messages")
        .update({ status: "read" })
        .in("id", unreadFromOthers)
        .then(() => {
          qc.invalidateQueries({ queryKey: ["messages", conversationId] });
        });
    }
  }, [messages, myId, conversationId, qc]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, previewUrl]);

  const sendMessage = useMutation({
    mutationFn: async (retryFailedMsg?: MessageRow) => {
      if (!myId || !conversation) throw new Error("Sesión o chat no disponible.");

      if (retryFailedMsg) {
        const { error: updErr } = await supabase
          .from("messages")
          .update({ status: "sent" })
          .eq("id", retryFailedMsg.id);
        if (updErr) throw updErr;
        return;
      }

      const cleanBody = text.trim();
      if (!cleanBody && !selectedFile) return;

      let uploadedUrl: string | null = null;
      let isHd = false;

      if (selectedFile) {
        isHd = sendUncompressedHd;
        const safeExt = (selectedFile.name.split(".").pop() || "jpg")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");

        const payload = isHd
          ? {
              bodyToUpload: selectedFile as Blob,
              ext: safeExt || "jpg",
              mime: selectedFile.type || "image/jpeg",
            }
          : await (async () => {
              const c = await compressChatImage(selectedFile);
              return { bodyToUpload: c.blob, ext: c.ext, mime: c.mime };
            })();

        const storagePath = `${myId}/${conversationId}/${Date.now()}-${isHd ? "hd" : "cmp"}.${payload.ext}`;
        const { error: upErr } = await supabase.storage
          .from("chat-media")
          .upload(storagePath, payload.bodyToUpload, {
            contentType: payload.mime,
            upsert: false,
          });
        if (upErr) throw upErr;

        const { data: pub } = supabase.storage.from("chat-media").getPublicUrl(storagePath);
        uploadedUrl = pub.publicUrl;
      }

      const { error: insErr } = await supabase.from("messages").insert({
        conversation_id: conversationId,
        sender_id: myId,
        body: cleanBody || null,
        image_url: uploadedUrl,
        is_hd_original: isHd,
        status: "sent",
      });

      if (insErr) {
        if (cleanBody || uploadedUrl) {
          await supabase.from("messages").insert({
            conversation_id: conversationId,
            sender_id: myId,
            body: cleanBody || null,
            image_url: uploadedUrl,
            is_hd_original: isHd,
            status: "failed",
          });
        }
        throw insErr;
      }
    },
    onSuccess: () => {
      setText("");
      setSelectedFile(null);
      setSendUncompressedHd(false);
      qc.invalidateQueries({ queryKey: ["messages", conversationId] });
      qc.invalidateQueries({ queryKey: ["latest-messages-preview"] });
    },
    onError: () => {
      toast.error("No se pudo enviar el mensaje.");
      qc.invalidateQueries({ queryKey: ["messages", conversationId] });
    },
  });

  const deleteMessage = useMutation({
    mutationFn: async (msg: MessageRow) => {
      const canDelete = msg.sender_id === myId || isAdmin;
      if (!canDelete) {
        throw new Error("Solo puedes eliminar tus propios mensajes.");
      }
      const { error } = await supabase.from("messages").delete().eq("id", msg.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Mensaje eliminado");
      qc.invalidateQueries({ queryKey: ["messages", conversationId] });
      qc.invalidateQueries({ queryKey: ["latest-messages-preview"] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar el mensaje.");
    },
  });

  const saveGroupSettings = useMutation({
    mutationFn: async () => {
      if (!isAdmin || conversation?.type !== "group") {
        throw new Error("Solo los administradores pueden editar ajustes del grupo.");
      }
      const { error } = await supabase
        .from("conversations")
        .update({
          title: groupNameInput.trim() || conversation.title || "Grupo",
          only_admins_can_send: onlyAdminsInput,
        })
        .eq("id", conversationId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Ajustes del grupo guardados");
      setGroupSettingsOpen(false);
      qc.invalidateQueries({ queryKey: ["conversation", conversationId] });
      qc.invalidateQueries({ queryKey: ["conversations", myId] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudieron guardar los ajustes.");
    },
  });

  async function handleGroupAvatarUpload(file: File) {
    if (!isAdmin || conversation?.type !== "group") return;
    if (!file.type.startsWith("image/")) {
      toast.error("Elige una imagen válida.");
      return;
    }
    setUploadingGroupAvatar(true);
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `groups/${conversationId}/avatar-${Date.now()}.${ext || "jpg"}`;
      const { error: upErr } = await supabase.storage
        .from("chat-media")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from("chat-media").getPublicUrl(path);
      const { error: updErr } = await supabase
        .from("conversations")
        .update({ avatar_url: pub.publicUrl })
        .eq("id", conversationId);
      if (updErr) throw updErr;

      toast.success("Foto del grupo actualizada");
      qc.invalidateQueries({ queryKey: ["conversation", conversationId] });
      qc.invalidateQueries({ queryKey: ["conversations", myId] });
    } catch {
      toast.error("No se pudo actualizar la foto del grupo.");
    } finally {
      setUploadingGroupAvatar(false);
      if (groupAvatarInputRef.current) groupAvatarInputRef.current.value = "";
    }
  }

  function handleToggleHdButton() {
    setSendUncompressedHd((prev) => !prev);
    setHdBounce(true);
    setTimeout(() => setHdBounce(false), 260);
  }

  const headerMeta = (() => {
    if (!conversation) return { title: "Chat", avatarUrl: null as string | null };
    if (conversation.type === "notices") {
      return { title: "Avisos", avatarUrl: conversation.avatar_url ?? null };
    }
    if (conversation.type === "group") {
      return {
        title: conversation.title || "Grupo",
        avatarUrl: conversation.avatar_url ?? null,
      };
    }
    const otherId = convMemberIds.find((id) => id !== myId);
    const other = members.find((m) => m.id === otherId);
    return {
      title: cleanDisplayName(other),
      avatarUrl: other?.avatar_url ?? null,
    };
  })();

  const canSendInRoom = (() => {
    if (!conversation || !myId) return false;
    if (conversation.type === "notices") return isAdmin;
    if (conversation.type === "group" && conversation.only_admins_can_send) return isAdmin;
    return true;
  })();

  return (
    <div className="mx-auto flex h-dvh max-w-2xl flex-col overflow-hidden bg-background">
      {/* Encabezado propio de la sala (sin barra superior de la app) */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b bg-card/80 px-2 py-2.5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Volver a mensajes"
            onClick={() => navigate({ to: "/mensajes" })}
          >
            <ArrowLeft className="size-5" />
          </Button>

          <UserAvatar
            url={headerMeta.avatarUrl}
            name={headerMeta.title}
            className="size-9 shrink-0"
          />

          <h1 className="truncate text-sm font-bold text-foreground sm:text-base">
            {headerMeta.title}
          </h1>
        </div>

        <div className="relative">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Opciones del chat"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <MoreVertical className="size-5" />
          </Button>

          {menuOpen && (
            <div className="absolute right-0 z-30 mt-1.5 w-52 rounded-2xl border bg-card p-1.5 shadow-lg">
              {isAdmin && conversation?.type === "group" && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setGroupSettingsOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-secondary"
                >
                  <Settings className="size-4 text-muted-foreground" />
                  Ajustes del grupo
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  refetchMessages();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-secondary"
              >
                <RotateCcw className="size-4 text-muted-foreground" />
                Actualizar chat
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Área de mensajes desplazable con burbujas estilo WhatsApp */}
      <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {isLoading ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Cargando mensajes…</p>
        ) : messages.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Aún no hay mensajes en este chat.
          </p>
        ) : (
          messages.map((msg) => {
            const mine = msg.sender_id === myId;
            const allowDelete = mine || isAdmin;
            const senderName = cleanDisplayName(msg.profiles);
            const timeLabel = formatMessageTime(msg.created_at);

            return (
              <div
                key={msg.id}
                className={cn(
                  "group flex items-center gap-1.5",
                  mine ? "justify-end" : "justify-start",
                )}
              >
                {allowDelete && mine && (
                  <button
                    type="button"
                    aria-label="Eliminar mensaje"
                    onClick={() => deleteMessage.mutate(msg)}
                    className="rounded-full p-1.5 text-muted-foreground/75 transition-colors hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}

                <div
                  className={cn(
                    "relative max-w-[82%] px-3.5 py-2 text-sm shadow-sm",
                    mine
                      ? "rounded-2xl rounded-tr-sm bg-emerald-900/75 text-zinc-50 border border-emerald-700/40"
                      : "rounded-2xl rounded-tl-sm bg-card text-foreground border border-border/70",
                  )}
                >
                  {!mine && conversation?.type !== "direct" && (
                    <p className="mb-0.5 text-[11px] font-semibold text-primary">{senderName}</p>
                  )}

                  {msg.image_url && (
                    <div className="mb-1.5 overflow-hidden rounded-xl">
                      <img
                        src={msg.image_url}
                        alt={msg.body || "Imagen en chat"}
                        loading="lazy"
                        className="max-h-72 w-full object-cover"
                      />
                      {msg.is_hd_original && (
                        <span className="mt-1 inline-block rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          HD sin compresión
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-end justify-end gap-x-2 gap-y-0.5">
                    {msg.body && (
                      <span className="mr-auto whitespace-pre-line break-words leading-snug">
                        {msg.body}
                      </span>
                    )}

                    <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-[10px] opacity-75">
                      {msg.status === "failed" && mine && (
                        <button
                          type="button"
                          onClick={() => sendMessage.mutate(msg)}
                          className="font-semibold underline"
                        >
                          Reintentar
                        </button>
                      )}
                      {timeLabel && <span>{timeLabel}</span>}
                      <span
                        title={
                          msg.status === "failed"
                            ? "No enviado"
                            : msg.status === "read"
                              ? "Leído"
                              : msg.status === "delivered"
                                ? "Entregado"
                                : "Enviado"
                        }
                        className={cn(
                          "inline-block size-2 rounded-full",
                          getStatusDotClass(msg.status),
                        )}
                      />
                    </span>
                  </div>
                </div>

                {allowDelete && !mine && (
                  <button
                    type="button"
                    aria-label="Eliminar mensaje de miembro"
                    onClick={() => deleteMessage.mutate(msg)}
                    className="rounded-full p-1.5 text-muted-foreground/75 transition-colors hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Previsualización de imagen seleccionada con botón circular + cuadrado redondeado HD */}
      {previewUrl && selectedFile && (
        <div className="mx-3 mb-2 shrink-0 space-y-2.5 rounded-3xl border bg-card/90 p-3 shadow-lg backdrop-blur">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium text-muted-foreground">
              {selectedFile.name}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={sendUncompressedHd}
                onClick={handleToggleHdButton}
                title={
                  sendUncompressedHd
                    ? "HD activo: se enviará sin compresión"
                    : "Comprimido activo: toca para enviar en HD sin compresión"
                }
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-all duration-200",
                  hdBounce && "scale-110",
                  sendUncompressedHd
                    ? "border-amber-300 bg-amber-400/20 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.75)]"
                    : "border-border bg-secondary/70 text-muted-foreground",
                )}
              >
                <span
                  className={cn(
                    "grid size-6 place-items-center rounded-full border transition-all duration-200",
                    sendUncompressedHd
                      ? "border-amber-300 bg-amber-400/30"
                      : "border-current/40 bg-background/60",
                  )}
                >
                  <span
                    className={cn(
                      "rounded-[4px] border border-current transition-all duration-200",
                      sendUncompressedHd ? "size-3.5 scale-110" : "size-2.5 scale-95",
                    )}
                  />
                </span>
                <span className="text-[11px] font-bold tracking-wide">HD</span>
              </button>

              <button
                type="button"
                aria-label="Quitar imagen"
                onClick={() => setSelectedFile(null)}
                className="grid size-7 place-items-center rounded-full bg-secondary text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          <img
            src={previewUrl}
            alt="Vista previa antes de enviar"
            className="mx-auto max-h-48 rounded-2xl object-contain"
          />
        </div>
      )}

      {/* Compositor inferior fijo de la sala */}
      <div className="shrink-0 border-t bg-background/95 px-3 py-2.5 backdrop-blur">
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            if (f) setSelectedFile(f);
            e.target.value = "";
          }}
        />

        {canSendInRoom ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage.mutate(undefined);
            }}
            className="flex items-center gap-2"
          >
            <div className="flex flex-1 items-center gap-2 rounded-full border bg-secondary/75 px-2 py-1.5">
              <button
                type="button"
                aria-label="Abrir galería para enviar imagen"
                onClick={() => galleryInputRef.current?.click()}
                className="grid size-8 shrink-0 place-items-center rounded-full bg-foreground text-background transition-transform active:scale-95"
              >
                <Plus className="size-4" />
              </button>

              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Mensaje"
                className="min-w-0 flex-1 bg-transparent px-1 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={sendMessage.isPending || (!text.trim() && !selectedFile)}
              aria-label="Enviar mensaje"
              className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-600 text-white transition-transform hover:bg-emerald-500 active:scale-95 disabled:opacity-40"
            >
              <Send className="size-4" />
            </button>
          </form>
        ) : (
          <div className="rounded-full border bg-secondary/50 px-4 py-2.5 text-center text-xs text-muted-foreground">
            {conversation?.type === "notices"
              ? "Solo los administradores pueden publicar en Avisos."
              : "Solo los administradores pueden enviar mensajes en este grupo."}
          </div>
        )}
      </div>

      {/* Ajustes del grupo (solo admins en grupos) */}
      <Dialog open={groupSettingsOpen} onOpenChange={(o) => !o && setGroupSettingsOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajustes del grupo</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <UserAvatar
                url={conversation?.avatar_url}
                name={conversation?.title || "Grupo"}
                className="size-14"
              />
              <div>
                <input
                  ref={groupAvatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    e.target.files?.[0] && handleGroupAvatarUpload(e.target.files[0])
                  }
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingGroupAvatar}
                  onClick={() => groupAvatarInputRef.current?.click()}
                  className="rounded-full"
                >
                  <Camera className="mr-1.5 size-3.5" />
                  {uploadingGroupAvatar ? "Subiendo…" : "Cambiar foto"}
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-group-name">Nombre del grupo</Label>
              <Input
                id="edit-group-name"
                value={groupNameInput}
                onChange={(e) => setGroupNameInput(e.target.value)}
                maxLength={60}
              />
            </div>

            <label className="flex items-center justify-between gap-3 rounded-2xl border p-3 text-sm">
              <span>Solo admins pueden enviar mensaje</span>
              <input
                type="checkbox"
                checked={onlyAdminsInput}
                onChange={(e) => setOnlyAdminsInput(e.target.checked)}
                className="size-4 accent-primary"
              />
            </label>

            <Button
              type="button"
              disabled={saveGroupSettings.isPending}
              onClick={() => saveGroupSettings.mutate()}
              className="w-full rounded-full bg-dream"
            >
              Guardar cambios
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
