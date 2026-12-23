import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Ban,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  History,
  ImagePlus,
  Lock,
  MoreVertical,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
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

type MessageStatus = "sent" | "delivered" | "read" | "failed";

type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body?: string | null;
  image_url?: string | null;
  is_hd_original: boolean;
  status: MessageStatus;
  edited_at?: string | null;
  reactions?: Record<string, string[]> | null;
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
  description?: string | null;
  avatar_url?: string | null;
  only_admins_can_send: boolean;
  max_messages_keep: number;
  created_by?: string | null;
  theme_id?: string | null;
  lock_theme?: boolean | null;
  is_collab?: boolean | null;
  collab_intent?: string | null;
  delivery_deadline?: string | null;
  closes_at?: string | null;
  trusted_admin_id?: string | null;
};

type MemberProfileLite = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
};

type ChatThemePreset = {
  id: string;
  name: string;
  bgStyle: string;
  mineBgColor: string;
  otherBgColor: string;
  capsuleClass: string;
};

type LayerKind =
  | "headerMenu"
  | "messageActionMenu"
  | "confirmDelete"
  | "confirmDeleteGroup"
  | "editMessage"
  | "miniProfile"
  | "themePicker"
  | "groupSettings"
  | "addMembers";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

const FALLBACK_THEMES: ChatThemePreset[] = [
  {
    id: "default-dark",
    name: "Noche Dreamy",
    bgStyle: "radial-gradient(circle at top, rgba(99,102,241,0.22), #0d1117 72%)",
    mineBgColor: "#14532d",
    otherBgColor: "#1b1630",
    capsuleClass: "bg-card/90 border-border/70",
  },
  {
    id: "berry-glass",
    name: "Baya Neón",
    bgStyle: "linear-gradient(180deg, rgba(131,24,67,0.32) 0%, #0f172a 100%)",
    mineBgColor: "#be185d",
    otherBgColor: "#1e1b4b",
    capsuleClass: "bg-slate-900/90 border-pink-400/30",
  },
  {
    id: "ocean-telegram",
    name: "Cielo Telegram",
    bgStyle: "linear-gradient(180deg, rgba(14,116,144,0.32) 0%, #0f172a 100%)",
    mineBgColor: "#0369a1",
    otherBgColor: "#111827",
    capsuleClass: "bg-slate-900/90 border-sky-400/30",
  },
];

export const Route = createFileRoute("/_authenticated/mensajes/$conversationId")({
  head: () => ({
    meta: [
      { title: "Chat — Dreamy & Artist" },
      { name: "description", content: "Conversación de la comunidad Dreamy & Artist." },
    ],
  }),
  component: ChatRoomPage,
});

function toCssUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("data:image/") ||
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith("/")
  ) {
    return `url("${trimmed.replace(/"/g, "%22").replace(/[\r\n]/g, "")}")`;
  }
  return null;
}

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

function formatDateTimeShort(iso?: string | null) {
  if (!iso) return "No definida";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "No definida";
  return date.toLocaleString([], {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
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

async function compressChatImage(
  file: File,
  maxSideLimit = 1600,
): Promise<{ blob: Blob; ext: string; mime: string }> {
  const bitmap = await createImageBitmap(file);
  const maxSide = Math.max(bitmap.width, bitmap.height);
  let targetW = bitmap.width;
  let targetH = bitmap.height;

  if (maxSide > maxSideLimit) {
    const scale = maxSideLimit / maxSide;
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
    canvas.toBlob(resolve, mime, usePng ? undefined : 0.85);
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

  const [viewMode, setViewMode] = useState<"drawers" | "bubbles">(() => {
    if (typeof window === "undefined") return "bubbles";
    return localStorage.getItem("dreamy_chat_style") === "drawers" ? "drawers" : "bubbles";
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const [messageMenuOpen, setMessageMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmDeleteGroupOpen, setConfirmDeleteGroupOpen] = useState(false);
  const [selectedMessage, setSelectedMessage] = useState<MessageRow | null>(null);
  const [floatingAnchor, setFloatingAnchor] = useState<{ top: number; left: number } | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editText, setEditText] = useState("");
  const [miniProfileOpen, setMiniProfileOpen] = useState(false);
  const [miniTargetUserId, setMiniTargetUserId] = useState<string | null>(null);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [groupSettingsOpen, setGroupSettingsOpen] = useState(false);
  const [addMembersOpen, setAddMembersOpen] = useState(false);

  const [groupNameInput, setGroupNameInput] = useState("");
  const [groupDescInput, setGroupDescInput] = useState("");
  const [onlyAdminsInput, setOnlyAdminsInput] = useState(false);
  const [lockThemeInput, setLockThemeInput] = useState(false);
  const [groupThemeInput, setGroupThemeInput] = useState<string>("default-dark");
  const [uploadingGroupAvatar, setUploadingGroupAvatar] = useState(false);
  const [uploadingPersonalBg, setUploadingPersonalBg] = useState(false);
  const [showAllMembers, setShowAllMembers] = useState(false);
  const [membersToAddIds, setMembersToAddIds] = useState<string[]>([]);

  const [nickname, setNickname] = useState("");
  const [selectedThemeId, setSelectedThemeId] = useState<string>("default-dark");
  const [personalBgUrl, setPersonalBgUrl] = useState<string | null>(null);
  const [retentionLimit, setRetentionLimit] = useState<20 | 100>(100);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const groupAvatarInputRef = useRef<HTMLInputElement>(null);
  const personalBgInputRef = useRef<HTMLInputElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const didInitialScrollRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<{ id: string; time: number } | null>(null);
  const layerStackRef = useRef<LayerKind[]>([]);
  const ignoringPopRef = useRef(false);

  const closeLayerLocal = useCallback((layer: LayerKind) => {
    if (layer === "headerMenu") setMenuOpen(false);
    if (layer === "messageActionMenu") {
      setMessageMenuOpen(false);
      setFloatingAnchor(null);
    }
    if (layer === "confirmDelete") setConfirmDeleteOpen(false);
    if (layer === "confirmDeleteGroup") setConfirmDeleteGroupOpen(false);
    if (layer === "editMessage") setEditModalOpen(false);
    if (layer === "miniProfile") setMiniProfileOpen(false);
    if (layer === "themePicker") setThemePickerOpen(false);
    if (layer === "groupSettings") setGroupSettingsOpen(false);
    if (layer === "addMembers") setAddMembersOpen(false);
  }, []);

  const openLayer = useCallback((layer: LayerKind) => {
    if (layerStackRef.current[layerStackRef.current.length - 1] !== layer) {
      layerStackRef.current.push(layer);
      if (typeof window !== "undefined") {
        window.history.pushState({ dreamyChatLayer: layer }, "");
      }
    }
    if (layer === "headerMenu") setMenuOpen(true);
    if (layer === "messageActionMenu") setMessageMenuOpen(true);
    if (layer === "confirmDelete") setConfirmDeleteOpen(true);
    if (layer === "confirmDeleteGroup") setConfirmDeleteGroupOpen(true);
    if (layer === "editMessage") setEditModalOpen(true);
    if (layer === "miniProfile") setMiniProfileOpen(true);
    if (layer === "themePicker") setThemePickerOpen(true);
    if (layer === "groupSettings") setGroupSettingsOpen(true);
    if (layer === "addMembers") setAddMembersOpen(true);
  }, []);

  const closeLayer = useCallback(
    (layer: LayerKind) => {
      closeLayerLocal(layer);
      const idx = layerStackRef.current.lastIndexOf(layer);
      if (idx !== -1) {
        layerStackRef.current.splice(idx, 1);
        if (typeof window !== "undefined" && window.history.state?.dreamyChatLayer) {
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

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedTheme = localStorage.getItem(`dreamy_chat_theme_${conversationId}`);
    if (savedTheme) setSelectedThemeId(savedTheme);

    const savedNick = localStorage.getItem(`dreamy_chat_nick_${conversationId}`);
    if (savedNick) setNickname(savedNick);

    const savedBg = localStorage.getItem(`dreamy_chat_bg_${conversationId}`)?.trim() || null;
    setPersonalBgUrl(savedBg);

    const savedRetention = localStorage.getItem(`dreamy_chat_retention_${conversationId}`);
    if (savedRetention === "20") setRetentionLimit(20);
  }, [conversationId]);

  useEffect(() => {
    const syncStyle = () => {
      const next = localStorage.getItem("dreamy_chat_style") === "drawers" ? "drawers" : "bubbles";
      setViewMode(next);
    };
    window.addEventListener("storage", syncStyle);
    return () => window.removeEventListener("storage", syncStyle);
  }, []);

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
      setGroupDescInput(conversation.collab_intent || conversation.description || "");
      setOnlyAdminsInput(Boolean(conversation.only_admins_can_send));
      setLockThemeInput(Boolean(conversation.lock_theme));
      if (conversation.theme_id) {
        setGroupThemeInput(conversation.theme_id);
      }
    }
  }, [conversation]);

  const isCollab = Boolean(conversation?.is_collab);
  const isCollabClosed = useMemo(() => {
    if (!isCollab || !conversation?.closes_at) return false;
    return new Date(conversation.closes_at).getTime() <= Date.now();
  }, [isCollab, conversation?.closes_at]);

  const canManageGroup = useMemo(() => {
    if (!myId || conversation?.type !== "group") return false;
    if (isAdmin) return true;
    if (!isCollab) return false;
    return conversation.created_by === myId || conversation.trusted_admin_id === myId;
  }, [myId, conversation, isAdmin, isCollab]);

  const effectiveQueryLimit = isCollab ? 1000 : retentionLimit;

  const { data: adminThemes = FALLBACK_THEMES } = useQuery({
    queryKey: ["public-chat-themes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("themes")
        .select("id, name, primary_color, glow_color, accent_color, background_color, background_url")
        .order("created_at", { ascending: false });
      if (error || !data?.length) return FALLBACK_THEMES;
      return data.map((row: Record<string, string | null>) => {
        const bg = row.background_color || "#1a1530";
        const glow = row.glow_color || "#a9a6f0";
        const primary = row.primary_color || "#14532d";
        const safeBgUrl = toCssUrl(row.background_url);
        return {
          id: String(row.id),
          name: String(row.name || "Tema"),
          bgStyle: safeBgUrl
            ? `linear-gradient(180deg, rgba(10,12,20,0.45), rgba(10,12,20,0.75)), ${safeBgUrl}`
            : `radial-gradient(circle at top, ${glow}38, ${bg} 72%)`,
          mineBgColor: primary,
          otherBgColor: bg,
          capsuleClass: "bg-card/90 border-border/70",
        } as ChatThemePreset;
      });
    },
  });

  const themeLockedByAdmin = Boolean(conversation?.type === "group" && conversation?.lock_theme);
  const effectiveThemeId =
    themeLockedByAdmin && conversation?.theme_id ? conversation.theme_id : selectedThemeId;

  const activeTheme = useMemo(
    () => adminThemes.find((t) => t.id === effectiveThemeId) ?? FALLBACK_THEMES[0],
    [adminThemes, effectiveThemeId],
  );

  const backgroundLayerStyle = useMemo<CSSProperties>(() => {
    const personalCssUrl = !themeLockedByAdmin ? toCssUrl(personalBgUrl) : null;

    if (personalCssUrl) {
      return {
        backgroundColor: activeTheme.otherBgColor || "#0d1117",
        backgroundImage: `linear-gradient(180deg, rgba(10,12,20,0.35), rgba(10,12,20,0.68)), ${personalCssUrl}`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      };
    }

    return {
      backgroundColor: activeTheme.otherBgColor || "#0d1117",
      backgroundImage: activeTheme.bgStyle,
      backgroundSize: "cover",
      backgroundPosition: "center",
      backgroundRepeat: "no-repeat",
    };
  }, [themeLockedByAdmin, personalBgUrl, activeTheme]);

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

  const { data: convMemberIds = [], refetch: refetchConvMembers } = useQuery({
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

  const groupMembers = useMemo(
    () => members.filter((m) => convMemberIds.includes(m.id)),
    [members, convMemberIds],
  );

  const availableToAddMembers = useMemo(
    () => members.filter((m) => !convMemberIds.includes(m.id)),
    [members, convMemberIds],
  );

  const otherUserId = useMemo(
    () => convMemberIds.find((id) => id !== myId) ?? null,
    [convMemberIds, myId],
  );

  const targetProfileId = miniTargetUserId ?? otherUserId;
  const targetMember = useMemo(
    () => members.find((m) => m.id === targetProfileId) ?? null,
    [members, targetProfileId],
  );

  const { data: friendshipStatus, refetch: refetchFriendship } = useQuery({
    queryKey: ["friendship-status", myId, targetProfileId],
    enabled: Boolean(myId && targetProfileId && targetProfileId !== myId),
    queryFn: async () => {
      const { data } = await supabase
        .from("friendships")
        .select("status")
        .or(
          `and(user_id.eq.${myId},friend_id.eq.${targetProfileId}),and(user_id.eq.${targetProfileId},friend_id.eq.${myId})`,
        )
        .maybeSingle();
      return (data?.status as string | undefined) ?? "none";
    },
  });

  const hasOpenOverlay =
    menuOpen ||
    messageMenuOpen ||
    confirmDeleteOpen ||
    confirmDeleteGroupOpen ||
    editModalOpen ||
    miniProfileOpen ||
    themePickerOpen ||
    groupSettingsOpen ||
    addMembersOpen;

  const {
    data: messages = [],
    isLoading,
    refetch: refetchMessages,
  } = useQuery({
    queryKey: ["messages", conversationId, effectiveQueryLimit],
    refetchInterval: hasOpenOverlay ? false : 1000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*, profiles(username, display_name, avatar_url)")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(effectiveQueryLimit);
      if (error) throw error;
      return ((data ?? []) as MessageRow[]).reverse();
    },
  });

  useEffect(() => {
    const channel = supabase
      .channel(`room-${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["messages", conversationId, effectiveQueryLimit] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, effectiveQueryLimit, qc]);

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
          qc.invalidateQueries({ queryKey: ["messages", conversationId, effectiveQueryLimit] });
        });
    }
  }, [messages, myId, conversationId, effectiveQueryLimit, qc]);

  useEffect(() => {
    didInitialScrollRef.current = false;
  }, [conversationId]);

  useEffect(() => {
    if (isLoading || messages.length === 0) return;
    const scrollToBottom = (behavior: ScrollBehavior) => {
      const el = messagesContainerRef.current;
      if (el) {
        el.scrollTo({ top: el.scrollHeight, behavior });
      } else {
        bottomRef.current?.scrollIntoView({ behavior });
      }
    };

    if (!didInitialScrollRef.current) {
      didInitialScrollRef.current = true;
      requestAnimationFrame(() => {
        scrollToBottom("auto");
        requestAnimationFrame(() => scrollToBottom("auto"));
      });
      return;
    }

    scrollToBottom("smooth");
  }, [messages.length, previewUrl, isLoading, conversationId]);

  const sendMessage = useMutation({
    mutationFn: async (retryFailedMsg?: MessageRow) => {
      if (!myId || !conversation) throw new Error("Sesión o chat no disponible.");
      if (isCollabClosed) throw new Error("La actividad finalizó.");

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
        await supabase.from("messages").insert({
          conversation_id: conversationId,
          sender_id: myId,
          body: cleanBody || null,
          image_url: uploadedUrl,
          is_hd_original: isHd,
          status: "failed",
        });
        throw insErr;
      }
    },
    onSuccess: () => {
      setText("");
      setSelectedFile(null);
      setSendUncompressedHd(false);
      qc.invalidateQueries({ queryKey: ["messages", conversationId, effectiveQueryLimit] });
      qc.invalidateQueries({ queryKey: ["latest-messages-preview"] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo enviar el mensaje.");
      qc.invalidateQueries({ queryKey: ["messages", conversationId, effectiveQueryLimit] });
    },
  });

  const editMessageMutation = useMutation({
    mutationFn: async ({ msg, nextBody }: { msg: MessageRow; nextBody: string }) => {
      if (msg.sender_id !== myId) throw new Error("Solo puedes editar tus mensajes.");
      const { error } = await supabase
        .from("messages")
        .update({ body: nextBody.trim(), edited_at: new Date().toISOString() })
        .eq("id", msg.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Mensaje editado");
      closeLayer("editMessage");
      closeLayer("messageActionMenu");
      setSelectedMessage(null);
      qc.invalidateQueries({ queryKey: ["messages", conversationId, effectiveQueryLimit] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo editar.");
    },
  });

  const reactMessageMutation = useMutation({
    mutationFn: async ({ msg, emoji }: { msg: MessageRow; emoji: string }) => {
      if (!myId) return;
      const current = { ...(msg.reactions ?? {}) };
      const users = new Set(current[emoji] ?? []);
      if (users.has(myId)) users.delete(myId);
      else users.add(myId);
      current[emoji] = Array.from(users);

      const { error } = await supabase
        .from("messages")
        .update({ reactions: current })
        .eq("id", msg.id);
      if (error) throw error;
    },
    onSuccess: () => {
      closeLayer("messageActionMenu");
      setSelectedMessage(null);
      qc.invalidateQueries({ queryKey: ["messages", conversationId, effectiveQueryLimit] });
    },
    onError: () => toast.error("No se pudo guardar la reacción."),
  });

  const deleteMessage = useMutation({
    mutationFn: async (msg: MessageRow) => {
      const canDelete = msg.sender_id === myId || isAdmin;
      if (!canDelete) throw new Error("Solo puedes eliminar tus propios mensajes.");
      const { error } = await supabase.from("messages").delete().eq("id", msg.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Mensaje eliminado");
      closeLayer("confirmDelete");
      closeLayer("messageActionMenu");
      setSelectedMessage(null);
      qc.invalidateQueries({ queryKey: ["messages", conversationId, effectiveQueryLimit] });
      qc.invalidateQueries({ queryKey: ["latest-messages-preview"] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar el mensaje.");
    },
  });

  const deleteGroupMutation = useMutation({
    mutationFn: async () => {
      if (!canManageGroup || conversation?.type !== "group") {
        throw new Error("No tienes permiso para eliminar este grupo.");
      }
      const { error } = await supabase.from("conversations").delete().eq("id", conversationId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Grupo eliminado");
      layerStackRef.current = [];
      qc.invalidateQueries({ queryKey: ["conversations", myId] });
      qc.invalidateQueries({ queryKey: ["latest-messages-preview"] });
      navigate({ to: "/mensajes" });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar el grupo.");
    },
  });

  const resetChatMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("messages")
        .delete()
        .eq("conversation_id", conversationId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Chat reiniciado");
      qc.invalidateQueries({ queryKey: ["messages", conversationId, effectiveQueryLimit] });
    },
    onError: () => toast.error("No se pudo reiniciar el chat."),
  });

  const addFriendMutation = useMutation({
    mutationFn: async () => {
      if (!myId || !targetProfileId || targetProfileId === myId) {
        throw new Error("Usuario no disponible.");
      }
      const { error } = await supabase.from("friendships").insert({
        user_id: myId,
        friend_id: targetProfileId,
        status: "pending",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Solicitud de amistad enviada");
      void refetchFriendship();
    },
    onError: () => toast.error("No se pudo enviar la solicitud."),
  });

  const blockUserMutation = useMutation({
    mutationFn: async () => {
      if (!myId || !otherUserId) throw new Error("Usuario no disponible.");
      const { error } = await supabase.from("blocked_users").insert({
        user_id: myId,
        blocked_user_id: otherUserId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Usuario bloqueado");
      navigate({ to: "/mensajes" });
    },
    onError: () => toast.error("No se pudo bloquear al usuario."),
  });

  const saveGroupSettings = useMutation({
    mutationFn: async () => {
      if (!canManageGroup || conversation?.type !== "group") {
        throw new Error("No tienes permiso para editar ajustes del grupo.");
      }
      const payload = {
        title: groupNameInput.trim() || conversation.title || "Grupo",
        description: groupDescInput.trim() || null,
        collab_intent: isCollab ? groupDescInput.trim() || null : conversation.collab_intent ?? null,
        only_admins_can_send: onlyAdminsInput,
        theme_id: groupThemeInput,
        lock_theme: lockThemeInput,
      };
      const attempt = await supabase.from("conversations").update(payload).eq("id", conversationId);
      if (attempt.error) {
        const fallback = await supabase
          .from("conversations")
          .update({
            title: payload.title,
            only_admins_can_send: payload.only_admins_can_send,
          })
          .eq("id", conversationId);
        if (fallback.error) throw fallback.error;
        toast.warning("Guardado parcial: revisa las columnas del grupo en Supabase.");
      }
    },
    onSuccess: () => {
      toast.success("Ajustes del grupo guardados");
      closeLayer("groupSettings");
      qc.invalidateQueries({ queryKey: ["conversation", conversationId] });
      qc.invalidateQueries({ queryKey: ["conversations", myId] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudieron guardar los ajustes.");
    },
  });

  const addMembersMutation = useMutation({
    mutationFn: async (userIds: string[]) => {
      if (!canManageGroup || conversation?.type !== "group") {
        throw new Error("No tienes permiso para añadir miembros.");
      }
      if (userIds.length === 0) return;
      const rows = userIds.map((uid) => ({
        conversation_id: conversationId,
        user_id: uid,
        role: "member",
      }));
      const { error } = await supabase.from("conversation_members").insert(rows);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Miembros añadidos al grupo");
      setMembersToAddIds([]);
      closeLayer("addMembers");
      void refetchConvMembers();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudieron añadir los miembros.");
    },
  });

  async function handleGroupAvatarUpload(file: File) {
    if (!canManageGroup || conversation?.type !== "group") return;
    if (!file.type.startsWith("image/")) {
      toast.error("Elige una imagen válida.");
      return;
    }
    setUploadingGroupAvatar(true);
    try {
      const compressed = await compressChatImage(file, 1024);
      const path = `groups/${conversationId}/avatar-${Date.now()}.${compressed.ext}`;
      const { error: upErr } = await supabase.storage
        .from("chat-media")
        .upload(path, compressed.blob, { upsert: true, contentType: compressed.mime });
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

  async function handlePersonalBgUpload(file: File) {
    if (themeLockedByAdmin) {
      toast.info("El administrador fijó el tema de este grupo.");
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("Elige una imagen válida.");
      return;
    }
    setUploadingPersonalBg(true);
    try {
      const compressed = await compressChatImage(file, 1920);
      let finalUrl: string | null = null;

      if (myId) {
        const path = `backgrounds/${myId}/${conversationId}-${Date.now()}.${compressed.ext}`;
        const { error: upErr } = await supabase.storage
          .from("chat-media")
          .upload(path, compressed.blob, { upsert: true, contentType: compressed.mime });
        if (!upErr) {
          const { data: pub } = supabase.storage.from("chat-media").getPublicUrl(path);
          finalUrl = pub.publicUrl;
        }
      }

      if (!finalUrl) {
        finalUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
          reader.readAsDataURL(compressed.blob);
        });
      }

      setPersonalBgUrl(finalUrl);
      if (typeof window !== "undefined") {
        localStorage.setItem(`dreamy_chat_bg_${conversationId}`, finalUrl);
      }
      toast.success("Fondo personal actualizado (HD comprimido)");
    } catch {
      toast.error("No se pudo aplicar el fondo personal.");
    } finally {
      setUploadingPersonalBg(false);
      if (personalBgInputRef.current) personalBgInputRef.current.value = "";
    }
  }

  function handleClearPersonalBg() {
    setPersonalBgUrl(null);
    if (typeof window !== "undefined") {
      localStorage.removeItem(`dreamy_chat_bg_${conversationId}`);
    }
    toast.success("Fondo personal eliminado");
  }

  function handleToggleHdButton() {
    setSendUncompressedHd((prev) => !prev);
    setHdBounce(true);
    setTimeout(() => setHdBounce(false), 260);
  }

  function handleBackToMessages() {
    layerStackRef.current = [];
    navigate({ to: "/mensajes" });
  }

  function openFullMemberProfile(userId: string) {
    layerStackRef.current = [];
    setMenuOpen(false);
    setMessageMenuOpen(false);
    setMiniProfileOpen(false);
    requestAnimationFrame(() => {
      void navigate({ to: "/miembros/$userId", params: { userId } });
    });
  }

  function handleDoubleTapMessage(msg: MessageRow, e: PointerEvent<HTMLDivElement>) {
    const now = Date.now();
    const prev = lastTapRef.current;
    if (prev && prev.id === msg.id && now - prev.time < 280) {
      lastTapRef.current = null;
      const rect = e.currentTarget.getBoundingClientRect();
      const maxLeft = typeof window !== "undefined" ? window.innerWidth - 268 : 12;
      setFloatingAnchor({
        top: Math.max(76, rect.top - 64),
        left: Math.min(Math.max(12, maxLeft), Math.max(12, rect.left)),
      });
      setSelectedMessage(msg);
      openLayer("messageActionMenu");
    } else {
      lastTapRef.current = { id: msg.id, time: now };
    }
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
    const baseName = cleanDisplayName(targetMember ?? members.find((m) => m.id === otherUserId));
    return {
      title: nickname.trim() ? `${nickname.trim()} (${baseName})` : baseName,
      avatarUrl: (targetMember ?? members.find((m) => m.id === otherUserId))?.avatar_url ?? null,
    };
  })();

  const canSendInRoom = (() => {
    if (!conversation || !myId) return false;
    if (isCollabClosed) return false;
    if (conversation.type === "notices") return isAdmin;
    if (conversation.type === "group" && conversation.only_admins_can_send) return isAdmin;
    return true;
  })();

  const isBubbles = viewMode === "bubbles";
  const visibleMembers = showAllMembers ? groupMembers : groupMembers.slice(0, 5);
  const allAvailableSelected =
    availableToAddMembers.length > 0 &&
    availableToAddMembers.every((m) => membersToAddIds.includes(m.id));

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) handleBackToMessages();
        }}
      >
        <DialogContent className="flex h-[100dvh] w-[100vw] max-w-none flex-col overflow-hidden rounded-none border-0 bg-transparent p-0 text-foreground shadow-none [&>button]:hidden">
          <div
            aria-hidden="true"
            style={backgroundLayerStyle}
            className="pointer-events-none fixed inset-0 z-0"
          />
          <DialogTitle className="sr-only">{headerMeta.title}</DialogTitle>

          {/* Encabezado */}
          {messageMenuOpen && selectedMessage ? (
            <header className="relative z-40 flex shrink-0 items-center justify-between gap-2 border-b bg-card/95 px-2 py-2.5 backdrop-blur">
              <div className="flex min-w-0 items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Cancelar selección"
                  onClick={() => {
                    closeLayer("messageActionMenu");
                    setSelectedMessage(null);
                  }}
                >
                  <X className="size-5" />
                </Button>
                <span className="truncate text-sm font-semibold">Mensaje seleccionado</span>
              </div>

              <div className="flex items-center gap-1">
                {selectedMessage.body && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Copiar mensaje"
                    onClick={() => {
                      void navigator.clipboard?.writeText(selectedMessage.body ?? "");
                      toast.success("Copiado");
                      closeLayer("messageActionMenu");
                      setSelectedMessage(null);
                    }}
                  >
                    <Copy className="size-4" />
                  </Button>
                )}

                {selectedMessage.sender_id === myId && selectedMessage.body && !isCollabClosed && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Editar mensaje"
                    onClick={() => {
                      setEditText(selectedMessage.body ?? "");
                      openLayer("editMessage");
                    }}
                  >
                    <Pencil className="size-4" />
                  </Button>
                )}

                {(selectedMessage.sender_id === myId || isAdmin) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Eliminar mensaje"
                    onClick={() => openLayer("confirmDelete")}
                  >
                    <Trash2 className="size-4 text-red-500" />
                  </Button>
                )}
              </div>
            </header>
          ) : (
            <header
              className={cn(
                "relative z-40 flex shrink-0 items-center justify-between gap-2 px-2 py-2.5 backdrop-blur",
                isBubbles
                  ? cn("mx-2 mt-2 rounded-full border px-3 shadow-sm", activeTheme.capsuleClass)
                  : "border-b bg-card/90",
              )}
            >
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

                <button
                  type="button"
                  onClick={() => {
                    if (conversation?.type === "direct" && otherUserId) {
                      setMiniTargetUserId(otherUserId);
                      openLayer("miniProfile");
                    } else if (conversation?.type === "group") {
                      setShowAllMembers(false);
                      openLayer("groupSettings");
                    }
                  }}
                  className="flex min-w-0 items-center gap-2.5 rounded-full px-2 py-1 text-left transition-colors hover:bg-secondary/60"
                >
                  <UserAvatar
                    url={headerMeta.avatarUrl}
                    name={headerMeta.title}
                    className="size-9 shrink-0"
                  />
                  <div className="min-w-0">
                    <h1 className="truncate text-sm font-bold text-foreground sm:text-base">
                      {headerMeta.title}
                    </h1>
                    {isCollab && (
                      <p className="truncate text-[10px] font-medium text-primary">
                        {isCollabClosed
                          ? "La actividad finalizó"
                          : `Entrega: ${formatDateTimeShort(conversation?.delivery_deadline)}`}
                      </p>
                    )}
                  </div>
                </button>
              </div>

              <div className="flex items-center gap-1">
                {conversation?.type === "group" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Configurar grupo"
                    onClick={() => {
                      setShowAllMembers(false);
                      openLayer("groupSettings");
                    }}
                  >
                    <Pencil className="size-4" />
                  </Button>
                )}

                <div className="relative">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Opciones del chat"
                    onClick={() => (menuOpen ? closeLayer("headerMenu") : openLayer("headerMenu"))}
                  >
                    <MoreVertical className="size-5" />
                  </Button>

                  {menuOpen && (
                    <>
                      <button
                        type="button"
                        aria-label="Cerrar menú"
                        onClick={() => closeLayer("headerMenu")}
                        className="fixed inset-0 z-40 cursor-default bg-transparent"
                      />
                      <div className="fixed right-3 top-16 z-50 w-56 rounded-2xl border bg-popover p-1.5 text-popover-foreground shadow-2xl">
                        {conversation?.type === "direct" && otherUserId && (
                          <button
                            type="button"
                            disabled={friendshipStatus !== "none" || addFriendMutation.isPending}
                            onClick={() => {
                              setMiniTargetUserId(otherUserId);
                              closeLayer("headerMenu");
                              addFriendMutation.mutate();
                            }}
                            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-secondary disabled:opacity-60"
                          >
                            {friendshipStatus === "accepted" ? (
                              <UserCheck className="size-4 text-emerald-400" />
                            ) : (
                              <UserPlus className="size-4 text-muted-foreground" />
                            )}
                            {friendshipStatus === "accepted"
                              ? "Ya son amigos"
                              : friendshipStatus === "pending"
                                ? "Solicitud enviada"
                                : "Añadir amigo"}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            closeLayer("headerMenu");
                            if (themeLockedByAdmin) {
                              toast.info("El administrador fijó el tema de este grupo.");
                              return;
                            }
                            openLayer("themePicker");
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-secondary"
                        >
                          {themeLockedByAdmin ? (
                            <Lock className="size-4 text-muted-foreground" />
                          ) : (
                            <Palette className="size-4 text-muted-foreground" />
                          )}
                          {themeLockedByAdmin ? "Tema fijado por admin" : "Modificar tema de chat"}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            closeLayer("headerMenu");
                            void refetchMessages();
                            toast.success("Chat actualizado");
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-secondary"
                        >
                          <RotateCcw className="size-4 text-muted-foreground" />
                          Actualizar chat
                        </button>

                        {!isCollab && (
                          <button
                            type="button"
                            onClick={() => {
                              closeLayer("headerMenu");
                              resetChatMutation.mutate();
                            }}
                            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-secondary"
                          >
                            <Trash2 className="size-4 text-muted-foreground" />
                            Reiniciar chat
                          </button>
                        )}

                        {conversation?.type === "direct" && otherUserId && (
                          <button
                            type="button"
                            onClick={() => {
                              closeLayer("headerMenu");
                              blockUserMutation.mutate();
                            }}
                            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-destructive hover:bg-destructive/10"
                          >
                            <Ban className="size-4" />
                            Bloquear
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </header>
          )}

          {/* Ventana flotante cerca del mensaje seleccionado */}
          {messageMenuOpen && selectedMessage && floatingAnchor && (
            <div
              style={{ top: floatingAnchor.top, left: floatingAnchor.left }}
              className="fixed z-50 flex items-center gap-1 rounded-full border bg-popover/95 px-2.5 py-1.5 shadow-2xl backdrop-blur"
            >
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => reactMessageMutation.mutate({ msg: selectedMessage, emoji })}
                  className="grid size-7 place-items-center rounded-full text-base transition-transform hover:scale-110 active:scale-95"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {/* Área de mensajes */}
          <div
            ref={messagesContainerRef}
            className="relative z-10 flex-1 space-y-2 overflow-y-auto bg-transparent px-3 py-3"
          >
            {isCollab && (
              <div className="rounded-2xl border bg-card/85 px-3.5 py-2.5 text-xs backdrop-blur">
                <p className="font-semibold text-primary">Colaboración</p>
                {conversation?.collab_intent && (
                  <p className="mt-0.5 text-foreground/90">{conversation.collab_intent}</p>
                )}
                <p className="mt-1 text-muted-foreground">
                  Entrega: {formatDateTimeShort(conversation?.delivery_deadline)} · Cierre:{" "}
                  {formatDateTimeShort(conversation?.closes_at)}
                </p>
              </div>
            )}

            {isLoading ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Cargando mensajes…</p>
            ) : messages.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Aún no hay mensajes en este chat.
              </p>
            ) : (
              messages.map((msg) => {
                const mine = msg.sender_id === myId;
                const senderName = cleanDisplayName(msg.profiles);
                const timeLabel = formatMessageTime(msg.created_at);
                const isSelected = messageMenuOpen && selectedMessage?.id === msg.id;

                const reactionEntries = Object.entries(msg.reactions ?? {}).filter(
                  ([, ids]) => Array.isArray(ids) && ids.length > 0,
                );

                return (
                  <div
                    key={msg.id}
                    className={cn("flex items-end gap-1.5", mine ? "justify-end" : "justify-start")}
                  >
                    {!mine && conversation?.type === "group" && (
                      <button
                        type="button"
                        aria-label={`Ver perfil de ${senderName}`}
                        onClick={() => {
                          setMiniTargetUserId(msg.sender_id);
                          openLayer("miniProfile");
                        }}
                        className="shrink-0 rounded-full"
                      >
                        <UserAvatar
                          url={msg.profiles?.avatar_url}
                          name={senderName}
                          className="size-7"
                        />
                      </button>
                    )}

                    <div
                      onPointerUp={(e) => handleDoubleTapMessage(msg, e)}
                      style={{
                        backgroundColor: mine ? activeTheme.mineBgColor : activeTheme.otherBgColor,
                      }}
                      className={cn(
                        "relative max-w-[82%] touch-manipulation select-none px-3.5 py-2 text-sm text-zinc-50 shadow-sm transition-transform",
                        isSelected && "ring-2 ring-primary",
                        isBubbles
                          ? mine
                            ? "rounded-3xl rounded-br-md border border-white/15"
                            : "rounded-3xl rounded-bl-md border border-white/10"
                          : "rounded-xl border border-white/10",
                      )}
                    >
                      {!mine && conversation?.type !== "direct" && (
                        <button
                          type="button"
                          onClick={() => {
                            setMiniTargetUserId(msg.sender_id);
                            openLayer("miniProfile");
                          }}
                          className="mb-0.5 block text-left text-[11px] font-semibold text-amber-200 hover:underline"
                        >
                          {senderName}
                        </button>
                      )}

                      {msg.image_url && (
                        <div className="mb-1.5 overflow-hidden rounded-2xl">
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

                        <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-[10px] opacity-80">
                          {msg.edited_at && <span>editado</span>}
                          {msg.status === "failed" && mine && !isCollabClosed && (
                            <button
                              type="button"
                              onClick={() => sendMessage.mutate(msg)}
                              className="font-semibold underline"
                            >
                              Reintentar
                            </button>
                          )}
                          {timeLabel && <span>{timeLabel}</span>}
                          {mine && (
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
                          )}
                        </span>
                      </div>

                      {reactionEntries.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {reactionEntries.map(([emoji, ids]) => (
                            <span
                              key={emoji}
                              className="rounded-full bg-black/35 px-1.5 py-0.5 text-[11px]"
                            >
                              {emoji} {ids.length}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Previsualización HD */}
          {previewUrl && selectedFile && !isCollabClosed && (
            <div className="relative z-20 mx-3 mb-2 shrink-0 space-y-2.5 rounded-3xl border bg-card/95 p-3 shadow-lg backdrop-blur">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-muted-foreground">
                  {selectedFile.name}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={sendUncompressedHd}
                    onClick={handleToggleHdButton}
                    className={cn(
                      "flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-all duration-200",
                      hdBounce && "scale-110",
                      sendUncompressedHd
                        ? "border-amber-300 bg-amber-400/20 text-amber-200"
                        : "border-border bg-secondary/70 text-muted-foreground",
                    )}
                  >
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

          {/* Compositor inferior */}
          <div
            className={cn(
              "relative z-20 shrink-0 px-3 py-2.5 backdrop-blur",
              isBubbles ? "mb-2" : "border-t bg-background/95",
            )}
          >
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
                <div
                  className={cn(
                    "flex flex-1 items-center gap-2 rounded-full border px-2 py-1.5",
                    isBubbles ? activeTheme.capsuleClass : "bg-secondary/75",
                  )}
                >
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
              <div className="rounded-full border bg-secondary/70 px-4 py-2.5 text-center text-xs font-medium text-muted-foreground">
                {isCollabClosed
                  ? "La actividad finalizó"
                  : conversation?.type === "notices"
                    ? "Solo los administradores pueden publicar en Avisos."
                    : "Solo los administradores pueden enviar mensajes en este grupo."}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirmación para eliminar mensaje */}
      <Dialog
        open={confirmDeleteOpen}
        onOpenChange={(o) => {
          if (!o) closeLayer("confirmDelete");
        }}
      >
        <DialogContent className="max-w-xs rounded-3xl">
          <DialogHeader>
            <DialogTitle>Eliminar este mensaje</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Esta acción eliminará el mensaje de la conversación.
          </p>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => closeLayer("confirmDelete")}
              className="rounded-full"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!selectedMessage || deleteMessage.isPending}
              onClick={() => selectedMessage && deleteMessage.mutate(selectedMessage)}
              className="rounded-full"
            >
              Eliminar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirmación para eliminar grupo */}
      <Dialog
        open={confirmDeleteGroupOpen}
        onOpenChange={(o) => {
          if (!o) closeLayer("confirmDeleteGroup");
        }}
      >
        <DialogContent className="max-w-xs rounded-3xl">
          <DialogHeader>
            <DialogTitle>Eliminar grupo</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Se eliminará permanentemente este grupo y todos sus mensajes. Asegúrate de haber descargado lo que necesites.
          </p>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => closeLayer("confirmDeleteGroup")}
              className="rounded-full"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteGroupMutation.isPending}
              onClick={() => deleteGroupMutation.mutate()}
              className="rounded-full"
            >
              {deleteGroupMutation.isPending ? "Eliminando…" : "Eliminar grupo"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Editar mensaje */}
      <Dialog
        open={editModalOpen}
        onOpenChange={(o) => {
          if (!o) closeLayer("editMessage");
        }}
      >
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>Editar mensaje</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input value={editText} onChange={(e) => setEditText(e.target.value)} />
            <Button
              type="button"
              disabled={!selectedMessage || !editText.trim() || editMessageMutation.isPending}
              onClick={() =>
                selectedMessage &&
                editMessageMutation.mutate({ msg: selectedMessage, nextBody: editText })
              }
              className="w-full rounded-full bg-dream"
            >
              Guardar cambios
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Mini-perfil */}
      <Dialog
        open={miniProfileOpen}
        onOpenChange={(o) => {
          if (!o) closeLayer("miniProfile");
        }}
      >
        <DialogContent className="max-w-sm rounded-3xl">
          <DialogHeader>
            <DialogTitle>Perfil del chat</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex flex-col items-center gap-2 text-center">
              <UserAvatar
                url={targetMember?.avatar_url}
                name={cleanDisplayName(targetMember)}
                className="size-16"
              />
              <div>
                <p className="font-bold">{cleanDisplayName(targetMember)}</p>
                <p className="text-xs text-muted-foreground">@{targetMember?.username ?? ""}</p>
              </div>
            </div>

            {targetProfileId && targetProfileId !== myId && (
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => openFullMemberProfile(targetProfileId)}
                  className="rounded-full"
                >
                  <ExternalLink className="mr-1.5 size-3.5" />
                  Perfil completo
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  disabled={friendshipStatus !== "none" || addFriendMutation.isPending}
                  onClick={() => addFriendMutation.mutate()}
                  className="rounded-full"
                >
                  {friendshipStatus === "accepted" ? (
                    <>
                      <Check className="mr-1.5 size-3.5" />
                      Amigos
                    </>
                  ) : (
                    <>
                      <UserPlus className="mr-1.5 size-3.5" />
                      {friendshipStatus === "pending" ? "Pendiente" : "Añadir"}
                    </>
                  )}
                </Button>
              </div>
            )}

            {conversation?.type === "direct" && (
              <div className="space-y-1.5">
                <Label htmlFor="chat-nickname">Apodo personalizado</Label>
                <Input
                  id="chat-nickname"
                  value={nickname}
                  onChange={(e) => {
                    const v = e.target.value;
                    setNickname(v);
                    localStorage.setItem(`dreamy_chat_nick_${conversationId}`, v);
                  }}
                  placeholder="Ej. Capi, Mini…"
                />
              </div>
            )}

            {!isCollab && (
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5">
                  <History className="size-3.5" />
                  Mensajes visibles en este chat
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {([20, 100] as const).map((limitVal) => (
                    <button
                      key={limitVal}
                      type="button"
                      onClick={() => {
                        setRetentionLimit(limitVal);
                        localStorage.setItem(
                          `dreamy_chat_retention_${conversationId}`,
                          String(limitVal),
                        );
                      }}
                      className={cn(
                        "rounded-2xl border py-2 text-xs font-semibold",
                        retentionLimit === limitVal
                          ? "border-primary bg-primary/15 text-primary"
                          : "bg-secondary/50 text-muted-foreground",
                      )}
                    >
                      Últimos {limitVal}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={() => {
                closeLayer("miniProfile");
                if (themeLockedByAdmin) {
                  toast.info("El administrador fijó el tema de este grupo.");
                  return;
                }
                openLayer("themePicker");
              }}
              className="w-full rounded-full"
            >
              <Palette className="mr-1.5 size-4" />
              {themeLockedByAdmin ? "Tema fijado por admin" : "Personalizar tema del chat"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Selector de temas desde public.themes + fondo personal */}
      <Dialog
        open={themePickerOpen}
        onOpenChange={(o) => {
          if (!o) closeLayer("themePicker");
        }}
      >
        <DialogContent className="max-w-sm rounded-3xl">
          <DialogHeader>
            <DialogTitle>Tema de este chat</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <input
                ref={personalBgInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) =>
                  e.target.files?.[0] && handlePersonalBgUpload(e.target.files[0])
                }
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadingPersonalBg || themeLockedByAdmin}
                onClick={() => personalBgInputRef.current?.click()}
                className="rounded-full"
              >
                <ImagePlus className="mr-1.5 size-3.5" />
                {uploadingPersonalBg ? "Comprimiendo…" : "Fondo personal (HD)"}
              </Button>
              {personalBgUrl && !themeLockedByAdmin && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClearPersonalBg}
                  className="rounded-full text-destructive"
                >
                  Quitar fondo
                </Button>
              )}
            </div>

            <div className="max-h-64 space-y-2 overflow-y-auto">
              {adminThemes.map((t) => {
                const active = t.id === activeTheme.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedThemeId(t.id);
                      localStorage.setItem(`dreamy_chat_theme_${conversationId}`, t.id);
                      toast.success(`Tema "${t.name}" aplicado`);
                      closeLayer("themePicker");
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-sm font-medium",
                      active ? "border-primary bg-primary/15" : "bg-secondary/40",
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        style={{ backgroundColor: t.mineBgColor }}
                        className="inline-block size-4 rounded-full border border-white/25"
                      />
                      {t.name}
                    </span>
                    {active && <Check className="size-4 text-primary" />}
                  </button>
                );
              })}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Ajustes del grupo a pantalla completa */}
      <Dialog
        open={groupSettingsOpen}
        onOpenChange={(o) => {
          if (!o) closeLayer("groupSettings");
        }}
      >
        <DialogContent className="flex h-[100dvh] w-[100vw] max-w-none flex-col overflow-y-auto rounded-none border-0 bg-background p-4 [&>button]:hidden">
          <div className="flex items-center justify-between border-b pb-3">
            <DialogTitle className="text-base font-bold">
              {isCollab ? "Ajustes de la colaboración" : "Ajustes del grupo"}
            </DialogTitle>
            <div className="flex items-center gap-1.5">
              {canManageGroup && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setMembersToAddIds([]);
                    openLayer("addMembers");
                  }}
                  className="rounded-full"
                >
                  <UserPlus className="mr-1.5 size-3.5" />
                  Añadir miembros
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Cerrar ajustes del grupo"
                onClick={() => closeLayer("groupSettings")}
              >
                <X className="size-5" />
              </Button>
            </div>
          </div>

          <div className="mx-auto w-full max-w-lg space-y-5 py-4">
            <div className="flex flex-col items-center gap-2">
              <div className="relative">
                <UserAvatar
                  url={conversation?.avatar_url}
                  name={conversation?.title || "Grupo"}
                  className="size-24 text-2xl"
                />
                {canManageGroup && (
                  <>
                    <input
                      ref={groupAvatarInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        e.target.files?.[0] && handleGroupAvatarUpload(e.target.files[0])
                      }
                    />
                    <button
                      type="button"
                      aria-label="Cambiar foto del grupo"
                      disabled={uploadingGroupAvatar}
                      onClick={() => groupAvatarInputRef.current?.click()}
                      className="absolute bottom-0 right-0 grid size-9 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-md"
                    >
                      <Camera className="size-4" />
                    </button>
                  </>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{groupMembers.length} miembros</p>
            </div>

            {isCollab && (
              <div className="space-y-1 rounded-2xl border bg-card/70 p-3.5 text-xs">
                <p className="font-semibold text-primary">Fechas de colaboración</p>
                <p className="text-muted-foreground">
                  Límite de entrega: {formatDateTimeShort(conversation?.delivery_deadline)}
                </p>
                <p className="text-muted-foreground">
                  Cierre automático: {formatDateTimeShort(conversation?.closes_at)}
                </p>
                <p className="text-muted-foreground">
                  Estado: {isCollabClosed ? "La actividad finalizó" : "Activa (conserva todo el historial)"}
                </p>
              </div>
            )}

            {canManageGroup ? (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-group-name">Nombre del grupo</Label>
                  <Input
                    id="edit-group-name"
                    value={groupNameInput}
                    onChange={(e) => setGroupNameInput(e.target.value)}
                    maxLength={80}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-group-desc">
                    {isCollab ? "Intención de la colaboración" : "Descripción del grupo"}
                  </Label>
                  <Input
                    id="edit-group-desc"
                    value={groupDescInput}
                    onChange={(e) => setGroupDescInput(e.target.value)}
                    placeholder="Descripción o reglas del grupo…"
                    maxLength={300}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="group-theme-select">Tema del grupo</Label>
                  <select
                    id="group-theme-select"
                    value={groupThemeInput}
                    onChange={(e) => setGroupThemeInput(e.target.value)}
                    className="w-full rounded-xl border bg-card px-3 py-2.5 text-sm"
                  >
                    {adminThemes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center justify-between gap-3 rounded-2xl border p-3 text-sm">
                  <span>Tema obligatorio para todos (incluye imagen del tema)</span>
                  <input
                    type="checkbox"
                    checked={lockThemeInput}
                    onChange={(e) => setLockThemeInput(e.target.checked)}
                    className="size-4 accent-primary"
                  />
                </label>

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
            ) : (
              <div className="space-y-4">
                {(conversation?.collab_intent || conversation?.description) && (
                  <div className="rounded-2xl border bg-card/70 p-3.5 text-sm">
                    <p className="mb-1 text-xs font-semibold text-muted-foreground">Descripción</p>
                    <p>{conversation.collab_intent || conversation.description}</p>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="member-group-nick">Tu apodo en este grupo</Label>
                  <Input
                    id="member-group-nick"
                    value={nickname}
                    onChange={(e) => {
                      const v = e.target.value;
                      setNickname(v);
                      localStorage.setItem(`dreamy_chat_nick_${conversationId}`, v);
                    }}
                    placeholder="Apodo personal…"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (themeLockedByAdmin) {
                        toast.info("El administrador fijó el tema de este grupo.");
                        return;
                      }
                      openLayer("themePicker");
                    }}
                    className="flex-1 rounded-full"
                  >
                    <Palette className="mr-1.5 size-4" />
                    {themeLockedByAdmin ? "Tema fijado por admin" : "Cambiar tema del chat"}
                  </Button>

                  {!themeLockedByAdmin && (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={uploadingPersonalBg}
                      onClick={() => personalBgInputRef.current?.click()}
                      className="rounded-full"
                    >
                      <ImagePlus className="mr-1.5 size-4" />
                      {uploadingPersonalBg ? "Subiendo…" : "Fondo personal"}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Lista de miembros */}
            <div className="space-y-2 rounded-2xl border bg-card/60 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  Miembros ({groupMembers.length})
                </span>
                {groupMembers.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllMembers((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary"
                  >
                    {showAllMembers ? (
                      <>
                        Mostrar menos <ChevronUp className="size-3.5" />
                      </>
                    ) : (
                      <>
                        Ver todos <ChevronDown className="size-3.5" />
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="max-h-72 space-y-1.5 overflow-y-auto">
                {visibleMembers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setMiniTargetUserId(m.id);
                      openLayer("miniProfile");
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-secondary/60"
                  >
                    <UserAvatar url={m.avatar_url} name={cleanDisplayName(m)} className="size-9" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{cleanDisplayName(m)}</p>
                      <p className="truncate text-xs text-muted-foreground">@{m.username}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Eliminar grupo */}
            {canManageGroup && (
              <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-3">
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => openLayer("confirmDeleteGroup")}
                  className="w-full rounded-full"
                >
                  <Trash2 className="mr-1.5 size-4" />
                  Eliminar grupo
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal: Añadir miembros al grupo */}
      <Dialog
        open={addMembersOpen}
        onOpenChange={(o) => {
          if (!o) closeLayer("addMembers");
        }}
      >
        <DialogContent className="max-w-sm rounded-3xl">
          <DialogHeader>
            <DialogTitle>Añadir miembros</DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            <label className="flex items-center justify-between rounded-2xl border p-3 text-sm font-medium">
              <span>Añadir todos</span>
              <input
                type="checkbox"
                checked={allAvailableSelected}
                onChange={(e) => {
                  if (e.target.checked) {
                    setMembersToAddIds(availableToAddMembers.map((m) => m.id));
                  } else {
                    setMembersToAddIds([]);
                  }
                }}
                className="size-4 accent-primary"
              />
            </label>

            <div className="max-h-60 space-y-1 overflow-y-auto rounded-2xl border p-2">
              {availableToAddMembers.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  Todos los miembros ya están en el grupo.
                </p>
              ) : (
                availableToAddMembers.map((m) => {
                  const checked = membersToAddIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setMembersToAddIds((prev) =>
                          prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                        )
                      }
                      className={cn(
                        "flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm",
                        checked ? "bg-primary/15 font-medium text-primary" : "hover:bg-secondary",
                      )}
                    >
                      <span className="truncate">{cleanDisplayName(m)}</span>
                      <span className="text-xs">{checked ? "Listo" : "Añadir"}</span>
                    </button>
                  );
                })
              )}
            </div>

            <Button
              type="button"
              disabled={membersToAddIds.length === 0 || addMembersMutation.isPending}
              onClick={() => addMembersMutation.mutate(membersToAddIds)}
              className="w-full rounded-full bg-dream"
            >
              {addMembersMutation.isPending
                ? "Añadiendo…"
                : `Añadir (${membersToAddIds.length})`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
