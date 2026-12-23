import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  MessageCirclePlus,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  is_collab?: boolean;
  collab_intent?: string | null;
  delivery_deadline?: string | null;
  closes_at?: string | null;
  trusted_admin_id?: string | null;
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

type ListLayer = "newChat" | "newGroup" | "newCollab" | "settings";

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
  const navigate = useNavigate();
  const isAdmin = Boolean(me?.isAdmin);
  const myId = me?.profile.id;

  const [chatStyle, setChatStyle] = useState<"drawers" | "bubbles">(() => {
    if (typeof window === "undefined") return "bubbles";
    return localStorage.getItem("dreamy_chat_style") === "drawers" ? "drawers" : "bubbles";
  });

  const [fabOpen, setFabOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [newCollabOpen, setNewCollabOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [contactSearch, setContactSearch] = useState("");
  const [groupTitle, setGroupTitle] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [groupOnlyAdmins, setGroupOnlyAdmins] = useState(false);
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([]);
  const [retentionLimit, setRetentionLimit] = useState<number>(80);

  // Estado para Colaboración
  const [collabTitle, setCollabTitle] = useState("");
  const [collabIntent, setCollabIntent] = useState("");
  const [collabDeliveryDeadline, setCollabDeliveryDeadline] = useState("");
  const [collabClosesAt, setCollabClosesAt] = useState("");
  const [selectedTrustedAdminId, setSelectedTrustedAdminId] = useState<string>("");
  const [selectedCollabMemberIds, setSelectedCollabMemberIds] = useState<string[]>([]);

  const layerStackRef = useRef<ListLayer[]>([]);
  const ignoringPopRef = useRef(false);

  const closeLayerLocal = useCallback((layer: ListLayer) => {
    if (layer === "newChat") setNewChatOpen(false);
    if (layer === "newGroup") setNewGroupOpen(false);
    if (layer === "newCollab") setNewCollabOpen(false);
    if (layer === "settings") setSettingsOpen(false);
  }, []);

  const openLayer = useCallback((layer: ListLayer) => {
    if (layerStackRef.current[layerStackRef.current.length - 1] !== layer) {
      layerStackRef.current.push(layer);
      if (typeof window !== "undefined") {
        window.history.pushState({ dreamyMsgLayer: layer }, "");
      }
    }
    if (layer === "newChat") setNewChatOpen(true);
    if (layer === "newGroup") setNewGroupOpen(true);
    if (layer === "newCollab") setNewCollabOpen(true);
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

  useEffect(() => {
    const syncStyle = () => {
      const next = localStorage.getItem("dreamy_chat_style") === "drawers" ? "drawers" : "bubbles";
      setChatStyle(next);
    };
    window.addEventListener("storage", syncStyle);
    return () => window.removeEventListener("storage", syncStyle);
  }, []);

  const goToConversation = useCallback(
    (convId: string) => {
      layerStackRef.current = [];
      navigate({ to: "/mensajes/$conversationId", params: { conversationId: convId } });
    },
    [navigate],
  );

  const hasOpenModal = newChatOpen || newGroupOpen || newCollabOpen || settingsOpen;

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

  const { data: adminContacts = [] } = useQuery({
    queryKey: ["collab-admin-contacts"],
    enabled: Boolean(myId),
    queryFn: async () => {
      const { data: rpcData, error: rpcErr } = await supabase.rpc("get_admin_contacts");
      if (!rpcErr && Array.isArray(rpcData)) {
        return rpcData as MemberSummary[];
      }
      const { data: roles } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "admin");
      const adminIds = new Set((roles ?? []).map((r) => r.user_id));
      return members.filter((m) => adminIds.has(m.id));
    },
  });

  const {
    data: conversations = [],
    isLoading,
    refetch: refetchConversations,
  } = useQuery({
    queryKey: ["conversations", myId],
    enabled: Boolean(myId),
    refetchInterval: hasOpenModal ? false : 1500,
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
    refetchInterval: hasOpenModal ? false : 1500,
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
      goToConversation(convId);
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

      const basePayload = {
        type: "group" as const,
        title: cleanName,
        only_admins_can_send: groupOnlyAdmins,
        max_messages_keep: 80,
        created_by: myId,
      };

      const attempt = await supabase
        .from("conversations")
        .insert({
          ...basePayload,
          description: groupDescription.trim() || null,
        })
        .select("id")
        .single();

      let created = attempt.data;
      if (attempt.error) {
        const fallback = await supabase.from("conversations").insert(basePayload).select("id").single();
        if (fallback.error || !fallback.data) {
          throw fallback.error ?? new Error("No se pudo crear el registro del grupo.");
        }
        created = fallback.data;
      }

      const uniqueIds = Array.from(new Set([myId, ...selectedGroupMemberIds]));
      const rows = uniqueIds.map((uid) => ({
        conversation_id: created!.id,
        user_id: uid,
        role: uid === myId ? "admin" : "member",
      }));

      const { error: memErr } = await supabase.from("conversation_members").insert(rows);
      if (memErr) throw memErr;

      return created!.id;
    },
    onSuccess: (convId) => {
      toast.success("Grupo creado");
      setGroupTitle("");
      setGroupDescription("");
      setGroupOnlyAdmins(false);
      setSelectedGroupMemberIds([]);
      closeLayer("newGroup");
      qc.invalidateQueries({ queryKey: ["conversations", myId] });
      qc.invalidateQueries({ queryKey: ["all-direct-member-pairs"] });
      goToConversation(convId);
    },
    onError: (err: unknown) => {
      console.error("[createGroup]", err);
      toast.error(formatSupabaseError(err, "No se pudo crear el grupo."));
    },
  });

  const createCollab = useMutation({
    mutationFn: async () => {
      if (!myId) throw new Error("Sesión no disponible.");
      const cleanTitle = collabTitle.trim();
      const cleanIntent = collabIntent.trim();
      if (!cleanTitle) throw new Error("Escribe el título de la colaboración.");
      if (!cleanIntent) throw new Error("Escribe la intención de la colaboración.");
      if (!collabDeliveryDeadline) throw new Error("Selecciona la fecha límite de entrega.");
      if (!collabClosesAt) throw new Error("Selecciona la fecha de cierre de la colaboración.");
      if (!selectedTrustedAdminId) {
        throw new Error("Debes añadir un administrador de confianza.");
      }

      const deliveryIso = new Date(collabDeliveryDeadline).toISOString();
      const closeIso = new Date(collabClosesAt).toISOString();
      if (new Date(closeIso).getTime() < new Date(deliveryIso).getTime()) {
        throw new Error("La fecha de cierre no puede ser anterior a la de entrega.");
      }

      const { data: created, error: convErr } = await supabase
        .from("conversations")
        .insert({
          type: "group",
          title: cleanTitle,
          description: cleanIntent,
          collab_intent: cleanIntent,
          is_collab: true,
          delivery_deadline: deliveryIso,
          closes_at: closeIso,
          trusted_admin_id: selectedTrustedAdminId,
          only_admins_can_send: false,
          max_messages_keep: 999999,
          created_by: myId,
        })
        .select("id")
        .single();
      if (convErr || !created) {
        throw convErr ?? new Error("No se pudo crear la colaboración.");
      }

      const uniqueIds = Array.from(
        new Set([myId, selectedTrustedAdminId, ...selectedCollabMemberIds]),
      );
      const memberRows = uniqueIds.map((uid) => ({
        conversation_id: created.id,
        user_id: uid,
        role: uid === myId || uid === selectedTrustedAdminId ? "admin" : "member",
      }));

      const { error: memErr } = await supabase.from("conversation_members").insert(memberRows);
      if (memErr) throw memErr;

      // Aviso a administradores en el chat de Avisos (si existe)
      const noticesRow = conversations.find((c) => c.type === "notices");
      if (noticesRow) {
        const creatorLabel = cleanMemberName(me?.profile);
        const trustedAdminLabel = cleanMemberName(
          adminContacts.find((a) => a.id === selectedTrustedAdminId),
        );
        await supabase.from("messages").insert({
          conversation_id: noticesRow.id,
          sender_id: myId,
          body: `Nueva colaboración creada por @${creatorLabel}: "${cleanTitle}" · Admin de confianza: @${trustedAdminLabel}.`,
          is_hd_original: false,
        });
      }

      return created.id;
    },
    onSuccess: (convId) => {
      toast.success("Colaboración creada y aviso enviado a administradores.");
      setCollabTitle("");
      setCollabIntent("");
      setCollabDeliveryDeadline("");
      setCollabClosesAt("");
      setSelectedTrustedAdminId("");
      setSelectedCollabMemberIds([]);
      closeLayer("newCollab");
      qc.invalidateQueries({ queryKey: ["conversations", myId] });
      qc.invalidateQueries({ queryKey: ["all-direct-member-pairs"] });
      goToConversation(convId);
    },
    onError: (err: unknown) => {
      console.error("[createCollab]", err);
      toast.error(formatSupabaseError(err, "No se pudo crear la colaboración."));
    },
  });

  const saveRetentionSettings = useMutation({
    mutationFn: async () => {
      if (!isAdmin) throw new Error("Solo los administradores pueden cambiar estos ajustes.");
      const safeLimit = Math.min(100, Math.max(1, Number(retentionLimit) || 80));

      const { error } = await supabase
        .from("conversations")
        .update({ max_messages_keep: safeLimit })
        .neq("type", "notices")
        .eq("is_collab", false);
      if (error) throw error;
      return safeLimit;
    },
    onSuccess: (safeLimit) => {
      toast.success(
        `Límite actualizado a ${safeLimit} mensajes (máx. 100). Avisos y colaboraciones no se borran.`,
      );
      closeLayer("settings");
      qc.invalidateQueries({ queryKey: ["conversations", myId] });
    },
    onError: (err: unknown) => {
      console.error("[saveRetentionSettings]", err);
      toast.error(formatSupabaseError(err, "No se pudo guardar el límite."));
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

  function toggleCollabMember(uid: string) {
    setSelectedCollabMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid],
    );
  }

  const isBubbles = chatStyle === "bubbles";

  const fabPortal =
    typeof document !== "undefined" && !hasOpenModal
      ? createPortal(
          <div
            className="pointer-events-none fixed bottom-24 right-4 z-[60] flex flex-col items-end gap-2.5 sm:bottom-8"
            data-no-swipe="true"
          >
            {fabOpen && (
              <div className="pointer-events-auto flex flex-col items-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFabOpen(false);
                    void Promise.all([refetchConversations(), refetchLatestMessages()]);
                    toast.success("Chats actualizados");
                  }}
                  className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2.5 text-sm font-semibold shadow-lg transition-transform active:scale-95"
                >
                  <RotateCcw className="size-4 text-primary" />
                  Actualizar
                </button>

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

                <button
                  type="button"
                  onClick={() => {
                    setFabOpen(false);
                    openLayer("newCollab");
                  }}
                  className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2.5 text-sm font-semibold shadow-lg transition-transform active:scale-95"
                >
                  <Sparkles className="size-4 text-primary" />
                  Colaboración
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
                          otherConvs.find((c) => !c.is_collab)?.max_messages_keep ??
                          noticesConv?.max_messages_keep ??
                          80;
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
                "pointer-events-auto grid size-14 place-items-center rounded-full bg-dream text-primary-foreground shadow-xl transition-transform active:scale-95",
                fabOpen && "rotate-45",
              )}
            >
              {fabOpen ? <X className="size-6" /> : <Plus className="size-6" />}
            </button>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="relative min-h-[70vh] space-y-4 pb-24">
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

      {/* Lista de chats */}
      {isLoading ? (
        <p className="py-8 text-sm text-muted-foreground">Cargando chats…</p>
      ) : (
        <div className={cn(isBubbles ? "space-y-2" : "space-y-1")}>
          {noticesConv && (() => {
            const lastMsg = getLastMessageFor(noticesConv.id);
            return (
              <button
                type="button"
                onClick={() => goToConversation(noticesConv.id)}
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
            const isClosedCollab =
              Boolean(conv.is_collab) &&
              Boolean(conv.closes_at) &&
              new Date(conv.closes_at!).getTime() <= Date.now();
            const previewText = isClosedCollab
              ? "La actividad finalizó"
              : lastMsg?.image_url
                ? lastMsg.is_hd_original
                  ? "Foto en HD (sin compresión)"
                  : "Foto"
                : lastMsg?.body || conv.collab_intent || "Sin mensajes aún";

            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => goToConversation(conv.id)}
                className={cn(
                  "flex w-full items-center gap-3.5 px-3 py-3 text-left transition-colors active:scale-[0.99]",
                  isBubbles
                    ? "rounded-3xl border bg-card/75 hover:bg-card"
                    : "rounded-xl border bg-secondary/35 hover:bg-secondary/55",
                )}
              >
                <UserAvatar url={meta.avatarUrl} name={meta.title} className="size-12 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-semibold text-foreground">{meta.title}</p>
                    {conv.is_collab && (
                      <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                        Colab
                      </span>
                    )}
                    {isClosedCollab && (
                      <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                        Finalizada
                      </span>
                    )}
                  </div>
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

      {fabPortal}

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

      {/* Modal: Nueva colaboración (miembros y admins) */}
      <Dialog
        open={newCollabOpen}
        onOpenChange={(o) => {
          if (!o) closeLayer("newCollab");
        }}
      >
        <DialogContent className="max-h-[88dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" /> Nueva colaboración
            </DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createCollab.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="collab-title">Título de la colaboración</Label>
              <Input
                id="collab-title"
                value={collabTitle}
                onChange={(e) => setCollabTitle(e.target.value)}
                placeholder="Ej. Zine de personajes de invierno"
                maxLength={80}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="collab-intent">Intención de la colaboración</Label>
              <Textarea
                id="collab-intent"
                value={collabIntent}
                onChange={(e) => setCollabIntent(e.target.value)}
                placeholder="Describe de qué tratará, formato o temática…"
                rows={3}
                maxLength={300}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="collab-delivery">Fecha límite de entrega</Label>
                <Input
                  id="collab-delivery"
                  type="datetime-local"
                  value={collabDeliveryDeadline}
                  onChange={(e) => setCollabDeliveryDeadline(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="collab-close">Fecha de cierre</Label>
                <Input
                  id="collab-close"
                  type="datetime-local"
                  value={collabClosesAt}
                  onChange={(e) => setCollabClosesAt(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="flex items-center gap-1.5">
                <ShieldCheck className="size-4 text-primary" />
                Administrador de confianza (obligatorio)
              </Label>
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-2xl border p-2">
                {adminContacts.length === 0 ? (
                  <p className="px-2 py-1 text-xs text-muted-foreground">
                    No hay administradores disponibles.
                  </p>
                ) : (
                  adminContacts.map((adm) => {
                    const label = cleanMemberName(adm);
                    const picked = selectedTrustedAdminId === adm.id;
                    return (
                      <button
                        key={adm.id}
                        type="button"
                        onClick={() => setSelectedTrustedAdminId(adm.id)}
                        className={cn(
                          "flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-sm transition-colors",
                          picked ? "bg-primary/15 font-medium text-primary" : "hover:bg-secondary",
                        )}
                      >
                        <span className="truncate">{label}</span>
                        <span className="text-xs">{picked ? "Asignado" : "Elegir"}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Miembros participantes</Label>
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-2xl border p-2">
                {members
                  .filter((m) => m.id !== myId)
                  .map((m) => {
                    const label = cleanMemberName(m);
                    const checked = selectedCollabMemberIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleCollabMember(m.id)}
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

            <p className="text-xs text-muted-foreground">
              Conserva todos los mensajes (sin purga de 100). Al pasar la fecha de cierre se bloqueará el envío con &ldquo;La actividad finalizó&rdquo; para poder descargar todo antes de eliminarla.
            </p>

            <Button type="submit" disabled={createCollab.isPending} className="w-full rounded-full bg-dream">
              {createCollab.isPending ? "Creando colaboración…" : "Crear colaboración"}
            </Button>
          </form>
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

            <div className="space-y-2">
              <Label htmlFor="group-desc">Descripción del grupo</Label>
              <Input
                id="group-desc"
                value={groupDescription}
                onChange={(e) => setGroupDescription(e.target.value)}
                placeholder="De qué trata este grupo…"
                maxLength={180}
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
                Aplica a chats directos y grupos normales. Avisos y colaboraciones no se borran por este límite.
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
