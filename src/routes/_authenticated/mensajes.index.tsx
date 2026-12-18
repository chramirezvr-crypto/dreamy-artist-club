import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bell,
  Layers,
  MessageCircle,
  MessageCirclePlus,
  Plus,
  RotateCcw,
  Send,
  Settings,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserAvatar } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";

type ConversationRow = {
  id: string;
  type: "notices" | "direct" | "group";
  title?: string | null;
  avatar_url?: string | null;
  only_admins_can_send: boolean;
  max_messages_keep: number;
  created_by?: string | null;
  updated_at: string;
};

type MemberSummary = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
};

type LastMessageSummary = {
  id: string;
  conversation_id: string;
  body?: string | null;
  image_url?: string | null;
  is_hd_original: boolean;
  created_at: string;
};

type MessageStatus = "sent" | "delivered" | "read" | "failed";

type ChatMessageRow = {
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

type ListLayer = "activeChat" | "newChat" | "newGroup" | "settings";

export const Route = createFileRoute("/_authenticated/mensajes/")({
  head: () => ({
    meta: [
      { title: "Mensajes — Dreamy & Artist" },
      { name: "description", content: "Mensajes directos, grupos y avisos de la comunidad." },
    ],
  }),
  component: MessagesListPage,
});

function cleanMemberName(m?: { display_name?: string | null; username?: string | null } | null) {
  const display = m?.display_name?.trim();
  if (display) return display.replace(/^@+/, "");
  return (m?.username ?? "Miembro").replace(/^@+/, "");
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

function formatSupabaseError(err: unknown, fallback: string): string {
  if (err && typeof err === "object") {
    const e = err as { message?: string; code?: string; details?: string; hint?: string };
    const parts = [e.code, e.message, e.details, e.hint].filter(Boolean);
    if (parts.length > 0) return parts.join(" · ");
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function MessagesListPage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const isAdmin = Boolean(me?.isAdmin);
  const myId = me?.profile.id;

  const [chatStyle, setChatStyle] = useState<"drawers" | "bubbles">(() => {
    if (typeof window === "undefined") return "bubbles";
    return localStorage.getItem("dreamy_chat_style") === "drawers" ? "drawers" : "bubbles";
  });

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [fabOpen, setFabOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [contactSearch, setContactSearch] = useState("");
  const [groupTitle, setGroupTitle] = useState("");
  const [groupOnlyAdmins, setGroupOnlyAdmins] = useState(false);
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([]);
  const [retentionLimit, setRetentionLimit] = useState<number>(80);

  // Estado interno del cuadro de diálogo de chat
  const [msgText, setMsgText] = useState("");
  const [msgFile, setMsgFile] = useState<File | null>(null);
  const [msgPreview, setMsgPreview] = useState<string | null>(null);
  const [sendHd, setSendHd] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const layerStackRef = useRef<ListLayer[]>([]);
  const ignoringPopRef = useRef(false);

  const closeLayerLocal = useCallback((layer: ListLayer) => {
    if (layer === "activeChat") setActiveConvId(null);
    if (layer === "newChat") setNewChatOpen(false);
    if (layer === "newGroup") setNewGroupOpen(false);
    if (layer === "settings") setSettingsOpen(false);
  }, []);

  const openLayer = useCallback((layer: ListLayer, convId?: string) => {
    if (layerStackRef.current[layerStackRef.current.length - 1] !== layer) {
      layerStackRef.current.push(layer);
      if (typeof window !== "undefined") {
        window.history.pushState({ dreamyMsgLayer: layer }, "");
      }
    }
    if (layer === "activeChat" && convId) setActiveConvId(convId);
    if (layer === "newChat") setNewChatOpen(true);
    if (layer === "newGroup") setNewGroupOpen(true);
    if (layer === "settings") setSettingsOpen(true);
  }, []);

  const closeLayer = useCallback(
    (layer: ListLayer) => {
      closeLayerLocal(layer);
      const idx = layerStackRef.current.lastIndexOf(layer);
      if (idx !== -1) {
        layerStackRef.current.splice(idx, 1);
        if (typeof window !== "undefined" && window.history.state?.dreamyMsgLayer) {
          ignoringPopRef.current = true;
          window.history.back();
        }
      }
    },
    [closeLayerLocal],
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      if (ignoringPopRef.current) {
        ignoringPopRef.current = false;
        return;
      }
      const top = layerStackRef.current.pop();
      if (top) closeLayerLocal(top);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [closeLayerLocal]);

  function handleChangeStyle(next: "drawers" | "bubbles") {
    setChatStyle(next);
    if (typeof window !== "undefined") {
      localStorage.setItem("dreamy_chat_style", next);
      window.dispatchEvent(new Event("storage"));
    }
  }

  useEffect(() => {
    if (!msgFile) {
      setMsgPreview(null);
      setSendHd(false);
      return;
    }
    const url = URL.createObjectURL(msgFile);
    setMsgPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [msgFile]);

  const hasOpenModal = Boolean(activeConvId) || newChatOpen || newGroupOpen || settingsOpen;

  const { data: members = [] } = useQuery({
    queryKey: ["chat-members-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url")
        .eq("is_banned", false)
        .order("username", { ascending: true });
      if (error) throw error;
      return (data ?? []) as MemberSummary[];
    },
  });

  const {
    data: conversations = [],
    isLoading,
    refetch: refetchConversations,
  } = useQuery({
    queryKey: ["conversations", myId],
    enabled: Boolean(myId),
    refetchInterval: hasOpenModal ? false : 1000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("conversations")
        .select("*")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ConversationRow[];
    },
  });

  const { data: allMemberPairs = [] } = useQuery({
    queryKey: ["all-direct-member-pairs"],
    enabled: Boolean(myId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("conversation_members")
        .select("conversation_id, user_id");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: latestMessages = [], refetch: refetchLatestMessages } = useQuery({
    queryKey: ["latest-messages-preview"],
    enabled: Boolean(myId),
    refetchInterval: hasOpenModal ? false : 1000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("id, conversation_id, body, image_url, is_hd_original, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as LastMessageSummary[];
    },
  });

  const {
    data: roomMessages = [],
    isLoading: loadingRoomMessages,
    refetch: refetchRoomMessages,
  } = useQuery({
    queryKey: ["messages", activeConvId],
    enabled: Boolean(activeConvId),
    refetchInterval: activeConvId ? 1000 : false,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*, profiles(username, display_name, avatar_url)")
        .eq("conversation_id", activeConvId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as ChatMessageRow[];
    },
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [roomMessages.length, msgPreview, activeConvId]);

  const openDirectChat = useMutation({
    mutationFn: async (targetUserId: string) => {
      if (!myId) throw new Error("Sesión no disponible");

      const { data: myRows, error: myErr } = await supabase
        .from("conversation_members")
        .select("conversation_id")
        .eq("user_id", myId);
      if (myErr) throw myErr;

      const myConvIds = (myRows ?? []).map((r) => r.conversation_id);

      if (myConvIds.length > 0) {
        const { data: sharedRows, error: shErr } = await supabase
          .from("conversation_members")
          .select("conversation_id")
          .eq("user_id", targetUserId)
          .in("conversation_id", myConvIds);
        if (shErr) throw shErr;

        const sharedConvIds = (sharedRows ?? []).map((r) => r.conversation_id);

        if (sharedConvIds.length > 0) {
          const { data: existingDirect } = await supabase
            .from("conversations")
            .select("id")
            .in("id", sharedConvIds)
            .eq("type", "direct")
            .limit(1)
            .maybeSingle();

          if (existingDirect?.id) {
            return existingDirect.id;
          }
        }
      }

      const { data: created, error: convErr } = await supabase
        .from("conversations")
        .insert({
          type: "direct",
          created_by: myId,
          max_messages_keep: 80,
        })
        .select("id")
        .single();
      if (convErr || !created) {
        throw convErr ?? new Error("No se pudo crear el registro de conversación.");
      }

      const { error: memErr } = await supabase.from("conversation_members").insert([
        { conversation_id: created.id, user_id: myId, role: "member" },
        { conversation_id: created.id, user_id: targetUserId, role: "member" },
      ]);
      if (memErr) throw memErr;

      return created.id;
    },
    onSuccess: (convId) => {
      closeLayer("newChat");
      qc.invalidateQueries({ queryKey: ["conversations", myId] });
      qc.invalidateQueries({ queryKey: ["all-direct-member-pairs"] });
      openLayer("activeChat", convId);
    },
    onError: (err: unknown) => {
      console.error("[openDirectChat]", err);
      toast.error(formatSupabaseError(err, "No se pudo abrir el chat directo."));
    },
  });

  const createGroup = useMutation({
    mutationFn: async () => {
      if (!isAdmin || !myId) throw new Error("Solo los administradores pueden crear grupos.");
      const cleanName = groupTitle.trim();
      if (!cleanName) throw new Error("Escribe un nombre para el grupo.");

      const { data: created, error: convErr } = await supabase
        .from("conversations")
        .insert({
          type: "group",
          title: cleanName,
          only_admins_can_send: groupOnlyAdmins,
          max_messages_keep: 80,
          created_by: myId,
        })
        .select("id")
        .single();
      if (convErr || !created) {
        throw convErr ?? new Error("No se pudo crear el registro del grupo.");
      }

      const uniqueIds = Array.from(new Set([myId, ...selectedGroupMemberIds]));
      const rows = uniqueIds.map((uid) => ({
        conversation_id: created.id,
        user_id: uid,
        role: uid === myId ? "admin" : "member",
      }));

      const { error: memErr } = await supabase.from("conversation_members").insert(rows);
      if (memErr) throw memErr;

      return created.id;
    },
    onSuccess: (convId) => {
      toast.success("Grupo creado");
      setGroupTitle("");
      setGroupOnlyAdmins(false);
      setSelectedGroupMemberIds([]);
      closeLayer("newGroup");
      qc.invalidateQueries({ queryKey: ["conversations", myId] });
      qc.invalidateQueries({ queryKey: ["all-direct-member-pairs"] });
      openLayer("activeChat", convId);
    },
    onError: (err: unknown) => {
      console.error("[createGroup]", err);
      toast.error(formatSupabaseError(err, "No se pudo crear el grupo."));
    },
  });

  const saveRetentionSettings = useMutation({
    mutationFn: async () => {
      if (!isAdmin) throw new Error("Solo los administradores pueden cambiar estos ajustes.");
      const safeLimit = Math.min(100, Math.max(1, Number(retentionLimit) || 80));

      const { error } = await supabase
        .from("conversations")
        .update({ max_messages_keep: safeLimit })
        .neq("type", "notices");
      if (error) throw error;
      return safeLimit;
    },
    onSuccess: (safeLimit) => {
      toast.success(`Límite actualizado a ${safeLimit} mensajes (máx. 100). Avisos no se borra.`);
      closeLayer("settings");
      qc.invalidateQueries({ queryKey: ["conversations", myId] });
    },
    onError: (err: unknown) => {
      console.error("[saveRetentionSettings]", err);
      toast.error(formatSupabaseError(err, "No se pudo guardar el límite."));
    },
  });

  const sendRoomMessage = useMutation({
    mutationFn: async () => {
      if (!activeConvId || !myId) throw new Error("Sesión o chat no disponible.");
      const cleanBody = msgText.trim();
      if (!cleanBody && !msgFile) return;

      let uploadedUrl: string | null = null;
      if (msgFile) {
        const ext = (msgFile.name.split(".").pop() || "jpg")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
        const path = `${myId}/${activeConvId}/${Date.now()}-${sendHd ? "hd" : "img"}.${ext || "jpg"}`;
        const { error: upErr } = await supabase.storage
          .from("chat-media")
          .upload(path, msgFile, { contentType: msgFile.type || "image/jpeg", upsert: false });
        if (upErr) throw upErr;
        const { data: pub } = supabase.storage.from("chat-media").getPublicUrl(path);
        uploadedUrl = pub.publicUrl;
      }

      const { error: insErr } = await supabase.from("messages").insert({
        conversation_id: activeConvId,
        sender_id: myId,
        body: cleanBody || null,
        image_url: uploadedUrl,
        is_hd_original: sendHd,
        status: "sent",
      });
      if (insErr) throw insErr;
    },
    onSuccess: () => {
      setMsgText("");
      setMsgFile(null);
      setSendHd(false);
      qc.invalidateQueries({ queryKey: ["messages", activeConvId] });
      qc.invalidateQueries({ queryKey: ["latest-messages-preview"] });
    },
    onError: () => {
      toast.error("No se pudo enviar el mensaje.");
    },
  });

  const deleteRoomMessage = useMutation({
    mutationFn: async (msg: ChatMessageRow) => {
      if (msg.sender_id !== myId && !isAdmin) {
        throw new Error("Solo puedes eliminar tus propios mensajes.");
      }
      const { error } = await supabase.from("messages").delete().eq("id", msg.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Mensaje eliminado");
      qc.invalidateQueries({ queryKey: ["messages", activeConvId] });
      qc.invalidateQueries({ queryKey: ["latest-messages-preview"] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar.");
    },
  });

  const noticesConv = conversations.find((c) => c.type === "notices");

  const otherConvs = (() => {
    const seenDirectPartners = new Set<string>();
    const result: ConversationRow[] = [];

    for (const conv of conversations) {
      if (conv.type === "notices") continue;
      if (conv.type === "direct") {
        const pairIds = allMemberPairs
          .filter((p) => p.conversation_id === conv.id)
          .map((p) => p.user_id);
        const otherId = pairIds.find((id) => id !== myId);
        if (otherId) {
          if (seenDirectPartners.has(otherId)) continue;
          seenDirectPartners.add(otherId);
        }
      }
      result.push(conv);
    }

    return result;
  })();

  function getLastMessageFor(convId: string) {
    return latestMessages.find((m) => m.conversation_id === convId);
  }

  function getConvTitleAndAvatar(conv?: ConversationRow) {
    if (!conv) return { title: "Chat", avatarUrl: null as string | null };
    if (conv.type === "notices") {
      return {
        title: conv.title || "Avisos",
        avatarUrl: conv.avatar_url ?? null,
      };
    }
    if (conv.type === "group") {
      return {
        title: conv.title || "Grupo",
        avatarUrl: conv.avatar_url ?? null,
      };
    }
    const pairIds = allMemberPairs
      .filter((p) => p.conversation_id === conv.id)
      .map((p) => p.user_id);
    const otherId = pairIds.find((id) => id !== myId);
    const otherMember = members.find((m) => m.id === otherId);
    return {
      title: cleanMemberName(otherMember),
      avatarUrl: otherMember?.avatar_url ?? null,
    };
  }

  const filteredContacts = members.filter((m) => {
    if (m.id === myId) return false;
    const q = contactSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      cleanMemberName(m).toLowerCase().includes(q) ||
      (m.username ?? "").toLowerCase().includes(q)
    );
  });

  function toggleGroupMember(uid: string) {
    setSelectedGroupMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid],
    );
  }

  const activeConv = conversations.find((c) => c.id === activeConvId);
  const activeConvMeta = getConvTitleAndAvatar(activeConv);
  const canSendActiveConv = (() => {
    if (!activeConv || !myId) return false;
    if (activeConv.type === "notices") return isAdmin;
    if (activeConv.type === "group" && activeConv.only_admins_can_send) return isAdmin;
    return true;
  })();

  const isBubbles = chatStyle === "bubbles";

  return (
    <div className="relative min-h-[70vh] space-y-4 pb-20">
      {/* Barra superior de estilo (Cajones / Burbujas) y botón manual de actualizar */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-full border bg-secondary/60 p-1">
          <button
            type="button"
            onClick={() => handleChangeStyle("drawers")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors",
              !isBubbles ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            <Layers className="size-3.5" />
            Cajones
          </button>
          <button
            type="button"
            onClick={() => handleChangeStyle("bubbles")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors",
              isBubbles ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            <MessageCircle className="size-3.5" />
            Burbujas
          </button>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void Promise.all([refetchConversations(), refetchLatestMessages()]);
            toast.success("Chats actualizados");
          }}
          className="rounded-full"
        >
          <RotateCcw className="mr-1.5 size-3.5" />
          Actualizar
        </Button>
      </div>

      {/* Carrusel superior de miembros/contactos */}
      <div className="flex items-start gap-3.5 overflow-x-auto pb-1 no-scrollbar" data-no-swipe="true">
        {members
          .filter((m) => m.id !== myId)
          .slice(0, 18)
          .map((m) => {
            const label = cleanMemberName(m);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => openDirectChat.mutate(m.id)}
                className="flex w-16 shrink-0 flex-col items-center gap-1.5 text-center transition-transform active:scale-95"
              >
                <UserAvatar url={m.avatar_url} name={label} className="size-14 text-base" />
                <span className="w-full truncate text-xs font-medium text-foreground">{label}</span>
              </button>
            );
          })}
      </div>

      {/* Lista de chats (Cajones = bloque; Burbujas = cápsulas tipo Telegram) */}
      {isLoading ? (
        <p className="py-8 text-sm text-muted-foreground">Cargando chats…</p>
      ) : (
        <div className={cn(isBubbles ? "space-y-2" : "space-y-1")}>
          {noticesConv && (() => {
            const lastMsg = getLastMessageFor(noticesConv.id);
            return (
              <button
                type="button"
                onClick={() => openLayer("activeChat", noticesConv.id)}
                className={cn(
                  "flex w-full items-center gap-3.5 px-3 py-3 text-left transition-colors active:scale-[0.99]",
                  isBubbles
                    ? "rounded-3xl border bg-card/75 hover:bg-card"
                    : "rounded-xl border bg-secondary/35 hover:bg-secondary/55",
                )}
              >
                <div className="grid size-12 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
                  <Bell className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold text-foreground">Avisos</span>
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      Fijado
                    </span>
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {lastMsg?.body ||
                      (lastMsg?.image_url ? "Imagen enviada" : "Avisos importantes de la comunidad")}
                  </p>
                </div>
              </button>
            );
          })()}

          {otherConvs.map((conv) => {
            const meta = getConvTitleAndAvatar(conv);
            const lastMsg = getLastMessageFor(conv.id);
            const previewText = lastMsg?.image_url
              ? lastMsg.is_hd_original
                ? "Foto en HD (sin compresión)"
                : "Foto"
              : lastMsg?.body || "Sin mensajes aún";

            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => openLayer("activeChat", conv.id)}
                className={cn(
                  "flex w-full items-center gap-3.5 px-3 py-3 text-left transition-colors active:scale-[0.99]",
                  isBubbles
                    ? "rounded-3xl border bg-card/75 hover:bg-card"
                    : "rounded-xl border bg-secondary/35 hover:bg-secondary/55",
                )}
              >
                <UserAvatar url={meta.avatarUrl} name={meta.title} className="size-12 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-foreground">{meta.title}</p>
                  <p className="truncate text-sm text-muted-foreground">{previewText}</p>
                </div>
              </button>
            );
          })}

          {!noticesConv && otherConvs.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Aún no tienes conversaciones. Toca el botón + para iniciar una.
            </p>
          )}
        </div>
      )}

      {/* Cuadro de diálogo a pantalla completa para abrir cualquier chat */}
      <Dialog
        open={Boolean(activeConvId)}
        onOpenChange={(open) => {
          if (!open) closeLayer("activeChat");
        }}
      >
        <DialogContent className="flex h-[100dvh] w-[100vw] max-w-none flex-col overflow-hidden rounded-none border-0 bg-background p-0 text-foreground shadow-none [&>button]:hidden">
          <DialogTitle className="sr-only">{activeConvMeta.title}</DialogTitle>

          <header className="flex shrink-0 items-center justify-between gap-2 border-b bg-card/85 px-2 py-2.5 backdrop-blur">
            <div className="flex min-w-0 items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Regresar a mensajes"
                onClick={() => closeLayer("activeChat")}
              >
                <ArrowLeft className="size-5" />
              </Button>

              <UserAvatar
                url={activeConvMeta.avatarUrl}
                name={activeConvMeta.title}
                className="size-9 shrink-0"
              />

              <h2 className="truncate text-sm font-bold text-foreground sm:text-base">
                {activeConvMeta.title}
              </h2>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Actualizar chat"
              onClick={() => {
                void refetchRoomMessages();
                toast.success("Chat actualizado");
              }}
            >
              <RotateCcw className="size-4" />
            </Button>
          </header>

          <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
            {loadingRoomMessages ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Cargando mensajes…</p>
            ) : roomMessages.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Aún no hay mensajes en este chat.
              </p>
            ) : (
              roomMessages.map((msg) => {
                const mine = msg.sender_id === myId;
                const allowDelete = mine || isAdmin;
                const senderName = cleanMemberName(msg.profiles);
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
                        onClick={() => deleteRoomMessage.mutate(msg)}
                        className="rounded-full p-1.5 text-muted-foreground/75 transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}

                    <div
                      className={cn(
                        "relative max-w-[82%] px-3.5 py-2 text-sm shadow-sm",
                        isBubbles
                          ? mine
                            ? "rounded-3xl rounded-br-md border border-emerald-700/40 bg-emerald-900/75 text-zinc-50"
                            : "rounded-3xl rounded-bl-md border border-border/70 bg-card text-foreground"
                          : mine
                            ? "rounded-xl border border-emerald-700/40 bg-emerald-900/75 text-zinc-50"
                            : "rounded-xl border border-border/70 bg-card text-foreground",
                      )}
                    >
                      {!mine && activeConv?.type !== "direct" && (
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
                          {timeLabel && <span>{timeLabel}</span>}
                          {mine && (
                            <span
                              className={cn(
                                "inline-block size-2 rounded-full",
                                getStatusDotClass(msg.status),
                              )}
                            />
                          )}
                        </span>
                      </div>
                    </div>

                    {allowDelete && !mine && (
                      <button
                        type="button"
                        aria-label="Eliminar mensaje de miembro"
                        onClick={() => deleteRoomMessage.mutate(msg)}
                        className="rounded-full p-1.5 text-muted-foreground/75 transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {msgPreview && msgFile && (
            <div className="mx-3 mb-2 shrink-0 space-y-2 rounded-3xl border bg-card/90 p-3 shadow-lg backdrop-blur">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs text-muted-foreground">{msgFile.name}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSendHd((prev) => !prev)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all",
                      sendHd
                        ? "border-amber-300 bg-amber-400/20 text-amber-200"
                        : "bg-secondary/70 text-muted-foreground",
                    )}
                  >
                    HD
                  </button>
                  <button
                    type="button"
                    aria-label="Quitar imagen"
                    onClick={() => setMsgFile(null)}
                    className="grid size-7 place-items-center rounded-full bg-secondary"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>
              <img
                src={msgPreview}
                alt="Vista previa"
                className="mx-auto max-h-44 rounded-2xl object-contain"
              />
            </div>
          )}

          <div className="shrink-0 border-t bg-background/95 px-3 py-2.5 backdrop-blur">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                if (f) setMsgFile(f);
                e.target.value = "";
              }}
            />

            {canSendActiveConv ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendRoomMessage.mutate();
                }}
                className="flex items-center gap-2"
              >
                <div className="flex flex-1 items-center gap-2 rounded-full border bg-secondary/75 px-2 py-1.5">
                  <button
                    type="button"
                    aria-label="Adjuntar imagen"
                    onClick={() => fileInputRef.current?.click()}
                    className="grid size-8 shrink-0 place-items-center rounded-full bg-foreground text-background transition-transform active:scale-95"
                  >
                    <Plus className="size-4" />
                  </button>

                  <input
                    type="text"
                    value={msgText}
                    onChange={(e) => setMsgText(e.target.value)}
                    placeholder="Mensaje"
                    className="min-w-0 flex-1 bg-transparent px-1 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={sendRoomMessage.isPending || (!msgText.trim() && !msgFile)}
                  aria-label="Enviar mensaje"
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-600 text-white transition-transform hover:bg-emerald-500 active:scale-95 disabled:opacity-40"
                >
                  <Send className="size-4" />
                </button>
              </form>
            ) : (
              <div className="rounded-full border bg-secondary/50 px-4 py-2.5 text-center text-xs text-muted-foreground">
                Solo los administradores pueden enviar mensajes aquí.
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Botón flotante (+) */}
      <div
        className="fixed bottom-24 right-4 z-30 flex flex-col items-end gap-2.5 sm:bottom-8"
        data-no-swipe="true"
      >
        {fabOpen && (
          <div className="flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                openLayer("newChat");
              }}
              className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2.5 text-sm font-semibold shadow-lg transition-transform active:scale-95"
            >
              <MessageCirclePlus className="size-4 text-primary" />
              Nuevo chat
            </button>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setFabOpen(false);
                    openLayer("newGroup");
                  }}
                  className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2.5 text-sm font-semibold shadow-lg transition-transform active:scale-95"
                >
                  <Users className="size-4 text-primary" />
                  Nuevo grupo
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFabOpen(false);
                    const currentLimit =
                      otherConvs[0]?.max_messages_keep ?? noticesConv?.max_messages_keep ?? 80;
                    setRetentionLimit(Math.min(100, Math.max(1, currentLimit)));
                    openLayer("settings");
                  }}
                  className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2.5 text-sm font-semibold shadow-lg transition-transform active:scale-95"
                >
                  <Settings className="size-4 text-primary" />
                  Ajustes
                </button>
              </>
            )}
          </div>
        )}

        <button
          type="button"
          aria-label={fabOpen ? "Cerrar menú de mensajería" : "Abrir opciones de mensajería"}
          onClick={() => setFabOpen((prev) => !prev)}
          className={cn(
            "grid size-14 place-items-center rounded-full bg-dream text-primary-foreground shadow-xl transition-transform active:scale-95",
            fabOpen && "rotate-45",
          )}
        >
          {fabOpen ? <X className="size-6" /> : <Plus className="size-6" />}
        </button>
      </div>

      {/* Modal: Nuevo chat */}
      <Dialog
        open={newChatOpen}
        onOpenChange={(o) => {
          if (!o) closeLayer("newChat");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo chat</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={contactSearch}
              onChange={(e) => setContactSearch(e.target.value)}
              placeholder="Buscar contacto…"
            />
            <div className="max-h-64 space-y-1 overflow-y-auto">
              {filteredContacts.map((m) => {
                const label = cleanMemberName(m);
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={openDirectChat.isPending}
                    onClick={() => openDirectChat.mutate(m.id)}
                    className="flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition-colors hover:bg-secondary"
                  >
                    <UserAvatar url={m.avatar_url} name={label} className="size-10" />
                    <span className="truncate text-sm font-medium">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal solo para administradores: Nuevo grupo */}
      <Dialog
        open={newGroupOpen}
        onOpenChange={(o) => {
          if (!o) closeLayer("newGroup");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo grupo</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createGroup.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="group-title">Nombre del grupo</Label>
              <Input
                id="group-title"
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                placeholder="Ej. Retos del mes o Bocetos"
                maxLength={60}
              />
            </div>

            <label className="flex items-center justify-between gap-3 rounded-2xl border p-3 text-sm">
              <span>Solo admins pueden enviar mensaje</span>
              <input
                type="checkbox"
                checked={groupOnlyAdmins}
                onChange={(e) => setGroupOnlyAdmins(e.target.checked)}
                className="size-4 accent-primary"
              />
            </label>

            <div className="space-y-2">
              <Label>Integrantes</Label>
              <div className="max-h-44 space-y-1 overflow-y-auto rounded-2xl border p-2">
                {members
                  .filter((m) => m.id !== myId)
                  .map((m) => {
                    const label = cleanMemberName(m);
                    const checked = selectedGroupMemberIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleGroupMember(m.id)}
                        className={cn(
                          "flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-sm transition-colors",
                          checked ? "bg-primary/15 font-medium text-primary" : "hover:bg-secondary",
                        )}
                      >
                        <span className="truncate">{label}</span>
                        <span className="text-xs">{checked ? "Seleccionado" : "Agregar"}</span>
                      </button>
                    );
                  })}
              </div>
            </div>

            <Button type="submit" disabled={createGroup.isPending} className="w-full rounded-full bg-dream">
              {createGroup.isPending ? "Creando grupo…" : "Crear grupo"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal solo para administradores: Ajustes de retención de mensajes */}
      <Dialog
        open={settingsOpen}
        onOpenChange={(o) => {
          if (!o) closeLayer("settings");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <SlidersHorizontal className="size-4" /> Ajustes de mensajería
            </DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveRetentionSettings.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="retention-limit">
                Mensajes a conservar por chat (por defecto 80, máximo 100)
              </Label>
              <Input
                id="retention-limit"
                type="number"
                min={1}
                max={100}
                value={retentionLimit}
                onChange={(e) =>
                  setRetentionLimit(Math.min(100, Math.max(1, Number(e.target.value) || 1)))
                }
              />
              <p className="text-xs text-muted-foreground">
                Aplica a chats directos y grupos. El chat de Avisos nunca borra mensajes por este límite.
              </p>
            </div>

            <Button
              type="submit"
              disabled={saveRetentionSettings.isPending}
              className="w-full rounded-full bg-dream"
            >
              Guardar límite
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
