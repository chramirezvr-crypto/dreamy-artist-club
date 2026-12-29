import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderKanban,
  Gamepad2,
  HelpCircle,
  MoreVertical,
  Palette,
  Send,
  SlidersHorizontal,
  Trophy,
  Upload,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Totems, UserAvatar } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import {
  ACTIVITY_TYPES,
  STATUS_LABEL,
  TYPE_LABEL,
  formatDate,
  type Activity,
  type ActivityType,
} from "@/lib/dreamy";
import { readStoredRepositories, type ActivityRepository } from "@/routes/_authenticated/admin";
import { MINIGAME_REGISTRY, type MinigameFinishPayload } from "@/minigames/registry";
import { cn } from "@/lib/utils";

type TypeFilter = ActivityType | "all";
type SectionView = "board" | "confirmed" | "completed" | "expired";
type SortBy = "default" | "date" | "name" | "totems";
type RetoLayer = "detail" | "repositories" | "delivery" | "help" | "minigame";
type MainTab = "retos" | "actividades";

type RetosSearch = {
  tipo?: TypeFilter;
  vista?: "confirmed" | "completed" | "expired";
  orden?: Exclude<SortBy, "default">;
  tab?: MainTab;
};

type ActivityWithMedia = Activity & {
  external_url?: string | null;
  image_url?: string | null;
  repositories?: ActivityRepository[] | null;
};

type ParticipationRow = {
  id: string;
  activity_id: string;
  user_id: string;
  status: string;
  submission_url?: string | null;
  repository_submissions?: Record<string, string> | null;
};

type RewardTier = {
  key: string;
  min_score: number;
  totems: number;
  label?: string;
};

type MinigameRow = {
  id: string;
  title: string;
  description?: string | null;
  game_type: string;
  config?: Record<string, unknown> | null;
  reward_tiers?: RewardTier[] | null;
  starts_at?: string | null;
  ends_at?: string | null;
  is_active: boolean;
};

type MinigameScoreRow = {
  id: string;
  minigame_id: string;
  user_id: string;
  best_score: number;
  attempts: number;
  updated_at: string;
  profiles?: {
    username?: string | null;
    display_name?: string | null;
    avatar_url?: string | null;
  } | null;
};

type RewardClaimRow = {
  tier_key: string;
  totems_granted: number;
};

const AWAITING_COMPLETION_STATUSES = new Set([
  "confirmed",
  "submitted",
  "pending_review",
  "in_review",
  "delivered",
]);

const MAX_ARTWORK_BYTES = 25 * 1024 * 1024; // 25 MB para ilustraciones sin compresión

export const Route = createFileRoute("/_authenticated/retos")({
  validateSearch: (s: Record<string, unknown>): RetosSearch => {
    const tipo = s["tipo"];
    const vista = s["vista"];
    const orden = s["orden"];
    const tab = s["tab"];
    return {
      ...(tipo === "daily" || tipo === "weekly" || tipo === "monthly" ? { tipo } : {}),
      ...(vista === "confirmed" || vista === "completed" || vista === "expired" ? { vista } : {}),
      ...(orden === "date" || orden === "name" || orden === "totems" ? { orden } : {}),
      ...(tab === "actividades" ? { tab: "actividades" } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Retos — Dreamy & Artist" },
      { name: "description", content: "Tablero de actividades y retos de la comunidad." },
      { property: "og:title", content: "Retos — Dreamy & Artist" },
      { property: "og:description", content: "Tablero de actividades y retos de la comunidad." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Board,
});

export const boardQuery = {
  queryKey: ["board"],
  queryFn: async () => {
    const [{ data: activities, error }, { data: parts }] = await Promise.all([
      supabase.from("activities").select("*").order("deadline", { ascending: true }),
      supabase.from("participations").select("*"),
    ]);
    if (error) throw error;
    const hydratedActivities = ((activities ?? []) as ActivityWithMedia[]).map((a) => ({
      ...a,
      repositories:
        Array.isArray(a.repositories) && a.repositories.length > 0
          ? a.repositories
          : readStoredRepositories(a.id),
    }));
    return {
      activities: hydratedActivities,
      parts: (parts ?? []) as ParticipationRow[],
    };
  },
};

function getCompactBadgeLabel(typeFilter: TypeFilter, sortBy: SortBy): string {
  if (sortBy === "name") return "A→Z";
  if (sortBy === "date") return "Fecha";
  if (sortBy === "totems") return "Totems";
  if (typeFilter !== "all") return TYPE_LABEL[typeFilter];
  return "Todos";
}

function getParticipationBadgeText(status: string): string {
  if (status in STATUS_LABEL) {
    return STATUS_LABEL[status as keyof typeof STATUS_LABEL];
  }
  if (
    status === "submitted" ||
    status === "pending_review" ||
    status === "in_review" ||
    status === "delivered"
  ) {
    return "Entregado · En revisión";
  }
  return status;
}

function cleanPlayerName(p?: { display_name?: string | null; username?: string | null } | null) {
  const display = p?.display_name?.trim();
  if (display) return display.replace(/^@+/, "");
  return (p?.username ?? "Artista").replace(/^@+/, "");
}

function MinigamePreviewArtwork({ gameType, title }: { gameType: string; title: string }) {
  if (gameType === "color_match" || gameType === "color_mixing_match") {
    return (
      <div className="relative flex h-36 w-full items-end overflow-hidden rounded-2xl border bg-gradient-to-br from-rose-500/80 via-amber-400/75 to-sky-500/80 p-3.5">
        <div className="grid w-full grid-cols-2 gap-2">
          <div className="rounded-xl border border-white/25 bg-fuchsia-500/80 px-2.5 py-1.5 text-[11px] font-semibold text-white backdrop-blur">
            Objetivo RGB
          </div>
          <div className="rounded-xl border border-white/25 bg-cyan-400/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 backdrop-blur">
            Mezcla
          </div>
        </div>
        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur">
          <Palette className="size-3.5" />
          Vista previa
        </span>
      </div>
    );
  }

  return (
    <div className="relative flex h-36 w-full items-end overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/35 via-card to-secondary/70 p-3.5">
      <span className="text-xs font-medium text-muted-foreground">{title}</span>
      <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur">
        <Gamepad2 className="size-3.5" />
        Minijuego
      </span>
    </div>
  );
}

function Board() {
  const { tipo, vista, orden, tab } = Route.useSearch();
  const navigate = Route.useNavigate();

  const mainTab: MainTab = tab === "actividades" ? "actividades" : "retos";
  const typeFilter: TypeFilter = tipo ?? "all";
  const section: SectionView =
    vista === "confirmed" || vista === "completed" || vista === "expired" ? vista : "board";
  const sortBy: SortBy = orden ?? "default";

  const { data: me } = useMe();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery(boardQuery);

  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState<ActivityWithMedia | null>(null);
  const [repoDrawerOpen, setRepoDrawerOpen] = useState(false);
  const [activeRepo, setActiveRepo] = useState<ActivityRepository | null>(null);
  const [deliveryComposerOpen, setDeliveryComposerOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Estado para pestaña Actividades / Minijuegos (vista previa + ventana flotante)
  const [activeMinigame, setActiveMinigame] = useState<MinigameRow | null>(null);
  const [minigameModalOpen, setMinigameModalOpen] = useState(false);
  const [playingMinigame, setPlayingMinigame] = useState(false);
  const [lastScoreResult, setLastScoreResult] = useState<MinigameFinishPayload | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const layerStackRef = useRef<RetoLayer[]>([]);
  const ignoringPopRef = useRef(false);

  const myId = me?.profile.id;

  const registeredGameTypes = Object.keys(MINIGAME_REGISTRY);

  const { data: minigames = [], isLoading: loadingMinigames } = useQuery({
    queryKey: ["minigames", registeredGameTypes.join(",")],
    enabled: mainTab === "actividades",
    queryFn: async () => {
      if (registeredGameTypes.length === 0) return [];
      const { data: rows, error } = await supabase
        .from("minigames")
        .select("*")
        .eq("is_active", true)
        .in("game_type", registeredGameTypes)
        .order("created_at", { ascending: false });
      if (error) return [];
      return ((rows ?? []) as MinigameRow[]).map((r) => ({
        ...r,
        reward_tiers: Array.isArray(r.reward_tiers) ? r.reward_tiers : [],
      }));
    },
  });

  const { data: allMyScores = [] } = useQuery({
    queryKey: ["minigames-my-scores", myId],
    enabled: mainTab === "actividades" && Boolean(myId),
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("minigame_scores")
        .select("minigame_id, best_score, attempts")
        .eq("user_id", myId!);
      if (error) return [];
      return (rows ?? []) as Array<{ minigame_id: string; best_score: number; attempts: number }>;
    },
  });

  const myScoresByMinigame = new Map(allMyScores.map((s) => [s.minigame_id, s]));

  const selectedMinigameId = activeMinigame?.id ?? null;

  const { data: leaderboard = [] } = useQuery({
    queryKey: ["minigame-leaderboard", selectedMinigameId],
    enabled: mainTab === "actividades" && minigameModalOpen && Boolean(selectedMinigameId),
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("minigame_scores")
        .select("*, profiles(username, display_name, avatar_url)")
        .eq("minigame_id", selectedMinigameId!)
        .order("best_score", { ascending: false })
        .order("updated_at", { ascending: true })
        .limit(15);
      if (error) return [];
      return (rows ?? []) as MinigameScoreRow[];
    },
  });

  const { data: myClaims = [] } = useQuery({
    queryKey: ["minigame-claims", selectedMinigameId, myId],
    enabled: mainTab === "actividades" && minigameModalOpen && Boolean(selectedMinigameId && myId),
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("minigame_reward_claims")
        .select("tier_key, totems_granted")
        .eq("minigame_id", selectedMinigameId!)
        .eq("user_id", myId!);
      if (error) return [];
      return (rows ?? []) as RewardClaimRow[];
    },
  });

  const myBestScore =
    (selectedMinigameId ? myScoresByMinigame.get(selectedMinigameId)?.best_score : undefined) ??
    leaderboard.find((r) => r.user_id === myId)?.best_score ??
    0;
  const claimedTierKeys = new Set(myClaims.map((c) => c.tier_key));

  const submitScoreMutation = useMutation({
    mutationFn: async (payload: MinigameFinishPayload) => {
      if (!selectedMinigameId) throw new Error("Minijuego no disponible");
      const { error } = await supabase.rpc("submit_minigame_score", {
        p_minigame_id: selectedMinigameId,
        p_score: Math.round(payload.score),
        p_duration_ms: Math.round(payload.durationMs),
      });
      if (error) throw error;
      return payload;
    },
    onSuccess: (payload) => {
      setLastScoreResult(payload);
      setPlayingMinigame(false);
      toast.success(`Puntaje registrado: ${Math.round(payload.score)} pts`);
      qc.invalidateQueries({ queryKey: ["minigame-leaderboard", selectedMinigameId] });
      qc.invalidateQueries({ queryKey: ["minigames-my-scores", myId] });
    },
    onError: (err: unknown) => {
      setPlayingMinigame(false);
      toast.error(err instanceof Error ? err.message : "No se pudo guardar el puntaje.");
    },
  });

  const claimRewardMutation = useMutation({
    mutationFn: async (tierKey: string) => {
      if (!selectedMinigameId) throw new Error("Minijuego no disponible");
      const { data: granted, error } = await supabase.rpc("claim_minigame_reward", {
        p_minigame_id: selectedMinigameId,
        p_tier_key: tierKey,
      });
      if (error) throw error;
      return Number(granted ?? 0);
    },
    onSuccess: (granted) => {
      toast.success(`¡Reclamaste ${granted} Dreamy totems!`);
      qc.invalidateQueries({ queryKey: ["minigame-claims", selectedMinigameId, myId] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo reclamar el tramo.");
    },
  });

  const closeLayerLocal = useCallback((layer: RetoLayer) => {
    if (layer === "delivery") {
      setDeliveryComposerOpen(false);
      setSelectedFile(null);
      setActiveRepo(null);
    }
    if (layer === "repositories") {
      setRepoDrawerOpen(false);
      setActiveRepo(null);
    }
    if (layer === "detail") {
      setDeliveryComposerOpen(false);
      setRepoDrawerOpen(false);
      setActiveRepo(null);
      setSelectedFile(null);
      setSelectedActivity(null);
    }
    if (layer === "minigame") {
      setPlayingMinigame(false);
      setMinigameModalOpen(false);
      setActiveMinigame(null);
    }
    if (layer === "help") {
      setHelpOpen(false);
    }
  }, []);

  const openLayer = useCallback((layer: RetoLayer) => {
    const stack = layerStackRef.current;
    if (stack[stack.length - 1] !== layer) {
      stack.push(layer);
      if (typeof window !== "undefined") {
        window.history.pushState({ dreamyRetosLayer: layer }, "");
      }
    }
    if (layer === "repositories") setRepoDrawerOpen(true);
    if (layer === "delivery") setDeliveryComposerOpen(true);
    if (layer === "minigame") setMinigameModalOpen(true);
    if (layer === "help") setHelpOpen(true);
  }, []);

  const closeLayer = useCallback(
    (layer: RetoLayer) => {
      closeLayerLocal(layer);
      const stack = layerStackRef.current;
      const idx = stack.lastIndexOf(layer);
      if (idx !== -1) {
        stack.splice(idx, 1);
        if (typeof window !== "undefined" && window.history.state?.dreamyRetosLayer) {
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
      if (top) {
        closeLayerLocal(top);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [closeLayerLocal]);

  useEffect(() => {
    if (!selectedActivity && !minigameModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (minigameModalOpen) closeLayer("minigame");
        else if (deliveryComposerOpen) closeLayer("delivery");
        else if (repoDrawerOpen) closeLayer("repositories");
        else closeLayer("detail");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selectedActivity, minigameModalOpen, deliveryComposerOpen, repoDrawerOpen, closeLayer]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

    useEffect(() => {
    const extUrl = selectedActivity?.external_url?.trim();
    if (!selectedActivity || !extUrl || !myId) return;

    let expectedOrigin: string;
    try {
      expectedOrigin = new URL(extUrl).origin;
    } catch {
      return;
    }

    let cancelled = false;

    (async () => {
      const { data: saved } = await supabase
        .from("activity_web_progress")
        .select("progress")
        .eq("activity_id", selectedActivity.id)
        .eq("user_id", myId)
        .maybeSingle();

      if (cancelled || !saved?.progress) return;
      iframeRef.current?.contentWindow?.postMessage(
        {
          type: "DREAMY_WEB_PROGRESS_HYDRATE",
          activityId: selectedActivity.id,
          payload: saved.progress,
        },
        expectedOrigin,
      );
    })();

    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== expectedOrigin) return;
      const payloadMsg = event.data;
      if (!payloadMsg || payloadMsg.type !== "DREAMY_WEB_PROGRESS") return;
      await supabase.from("activity_web_progress").upsert(
        {
          activity_id: selectedActivity.id,
          user_id: myId,
          progress: payloadMsg.payload ?? {},
          updated_at: new Date().toISOString(),
        },
        { onConflict: "activity_id,user_id" },
      );
    };

    window.addEventListener("message", onMessage);
    return () => {
      cancelled = true;
      window.removeEventListener("message", onMessage);
    };
  }, [selectedActivity, myId]);

  function openMinigameModal(game: MinigameRow) {
    setMenuOpen(false);
    setFilterMenuOpen(false);
    setPlayingMinigame(false);
    setLastScoreResult(null);
    setActiveMinigame(game);
    openLayer("minigame");
  }

  function openChallengeModal(activity: ActivityWithMedia) {
    setMenuOpen(false);
    setFilterMenuOpen(false);
    setDeliveryComposerOpen(false);
    setRepoDrawerOpen(false);
    setActiveRepo(null);
    setSelectedFile(null);
    setSelectedActivity(activity);
    if (layerStackRef.current[layerStackRef.current.length - 1] !== "detail") {
      layerStackRef.current.push("detail");
      if (typeof window !== "undefined") {
        window.history.pushState({ dreamyRetosLayer: "detail" }, "");
      }
    }
  }

  function closeChallengeModal() {
    layerStackRef.current = layerStackRef.current.filter(
      (l) => l !== "delivery" && l !== "repositories",
    );
    closeLayer("detail");
  }

  function startDeliveryFlow(activity: ActivityWithMedia) {
    const repos = activity.repositories ?? [];
    if (repos.length > 0) {
      openLayer("repositories");
      return;
    }
    setActiveRepo(null);
    openLayer("delivery");
    if (!selectedFile) {
      setTimeout(() => fileInputRef.current?.click(), 50);
    }
  }

  const join = useMutation({
    mutationFn: async (activityId: string) => {
      if (!me) throw new Error("Sesión no disponible");
      const { error } = await supabase
        .from("participations")
        .insert({ activity_id: activityId, user_id: me.profile.id, status: "confirmed" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("¡Participación confirmada!");
      qc.invalidateQueries({ queryKey: ["board"] });
    },
    onError: () => toast.error("No se pudo confirmar."),
  });

  const leave = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("participations").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Participación cancelada");
      qc.invalidateQueries({ queryKey: ["board"] });
    },
    onError: () => toast.error("No se pudo cancelar."),
  });

  const submitArtwork = useMutation({
    mutationFn: async ({
      activity,
      file,
      repo,
    }: {
      activity: ActivityWithMedia;
      file: File;
      repo: ActivityRepository | null;
    }) => {
      if (!me) throw new Error("Sesión no disponible");
      if (file.size > MAX_ARTWORK_BYTES) {
        throw new Error("El archivo supera el límite de 25 MB.");
      }

      const safeExt = (file.name.split(".").pop() || "png")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      const repoSegment = repo ? `${repo.id}/` : "";
      const filePath = `${me.profile.id}/${activity.id}/${repoSegment}${Date.now()}.${safeExt || "png"}`;

      const { error: uploadError } = await supabase.storage
        .from("submissions")
        .upload(filePath, file, {
          contentType: file.type || "image/png",
          upsert: false,
        });
      if (uploadError) throw uploadError;

      const { data: pubData } = supabase.storage.from("submissions").getPublicUrl(filePath);
      const submissionUrl = pubData.publicUrl || filePath;

      const existing = (data?.parts ?? []).find(
        (p) => p.activity_id === activity.id && p.user_id === me.profile.id,
      );

      const nextRepoSubmissions = {
        ...(existing?.repository_submissions ?? {}),
        ...(repo ? { [repo.id]: submissionUrl } : {}),
      };

      if (existing) {
        const updatePayload: Record<string, unknown> = {
          status: existing.status === "completed" ? "completed" : "submitted",
          submission_url: submissionUrl,
        };
        if (repo) {
          updatePayload.repository_id = repo.id;
          updatePayload.repository_submissions = nextRepoSubmissions;
        }
        const { error: updateErr } = await supabase
          .from("participations")
          .update(updatePayload)
          .eq("id", existing.id);
        if (updateErr) throw updateErr;
      } else {
        const insertPayload: Record<string, unknown> = {
          activity_id: activity.id,
          user_id: me.profile.id,
          status: "submitted",
          submission_url: submissionUrl,
        };
        if (repo) {
          insertPayload.repository_id = repo.id;
          insertPayload.repository_submissions = nextRepoSubmissions;
        }
        const { error: insertErr } = await supabase.from("participations").insert(insertPayload);
        if (insertErr) throw insertErr;
      }
    },
    onSuccess: (_, vars) => {
      toast.success(
        vars.repo
          ? `¡Entrega enviada en "${vars.repo.label}" sin compresión!`
          : "¡Entrega enviada sin compresión! En espera de revisión.",
      );
      qc.invalidateQueries({ queryKey: ["board"] });
      setSelectedFile(null);
      closeLayer("delivery");
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo subir el archivo.");
    },
  });

  function updateSearch(next: {
    tipo?: TypeFilter;
    vista?: "confirmed" | "completed" | "expired" | null;
    orden?: SortBy;
    tab?: MainTab;
  }) {
    const mergedTab = next.tab !== undefined ? next.tab : mainTab;
    const mergedTipo = next.tipo !== undefined ? next.tipo : typeFilter;
    const mergedVista = next.vista !== undefined ? next.vista : section === "board" ? null : section;
    const mergedOrden = next.orden !== undefined ? next.orden : sortBy;

    const search: RetosSearch = {};
    if (mergedTab === "actividades") search.tab = "actividades";
    if (mergedTipo !== "all") search.tipo = mergedTipo;
    if (mergedVista) search.vista = mergedVista;
    if (mergedOrden !== "default") search.orden = mergedOrden;

    navigate({ to: ".", search });
  }

  function switchMainTab(nextTab: MainTab) {
    setMenuOpen(false);
    setFilterMenuOpen(false);
    setPlayingMinigame(false);
    setMinigameModalOpen(false);
    setLastScoreResult(null);
    updateSearch({ tab: nextTab });
  }

  function applyTypeFilter(nextType: TypeFilter) {
    setFilterMenuOpen(false);
    updateSearch({ tipo: nextType, vista: null });
  }

  function applySort(nextSort: SortBy) {
    setFilterMenuOpen(false);
    updateSearch({ orden: nextSort === sortBy ? "default" : nextSort });
  }

  function openSection(nextSection: "confirmed" | "completed" | "expired") {
    setFilterMenuOpen(false);
    setMenuOpen(false);
    updateSearch({ vista: section === nextSection ? null : nextSection });
  }

  const now = new Date();
  const allActivities = data?.activities ?? [];
  const allParts = data?.parts ?? [];

  const confirmedActivityIds = new Set(
    allParts
      .filter((p) => p.user_id === myId && AWAITING_COMPLETION_STATUSES.has(p.status))
      .map((p) => p.activity_id),
  );

  const completedActivityIds = new Set(
    allParts
      .filter((p) => p.user_id === myId && p.status === "completed")
      .map((p) => p.activity_id),
  );

  const confirmedActivities = allActivities.filter((a) => confirmedActivityIds.has(a.id));
  const completedActivities = allActivities.filter((a) => completedActivityIds.has(a.id));
  const expiredActivities = allActivities
    .filter((a) => new Date(a.deadline) < now)
    .sort((a, b) => new Date(b.deadline).getTime() - new Date(a.deadline).getTime());

  const activeActivities = allActivities
    .filter((a) => {
      if (new Date(a.deadline) < now) return false;
      if (typeFilter !== "all" && a.type !== typeFilter) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortBy === "date") {
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      }
      if (sortBy === "name") {
        return a.title.localeCompare(b.title, "es", { sensitivity: "base" });
      }
      if (sortBy === "totems") {
        return (b.reward ?? 0) - (a.reward ?? 0);
      }
      return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
    });

  const visibleList =
    section === "expired"
      ? expiredActivities
      : section === "completed"
        ? completedActivities
        : section === "confirmed"
          ? confirmedActivities
          : activeActivities;

  const retosLabel =
    section === "expired"
      ? "Retos caducados"
      : section === "completed"
        ? "Retos completados"
        : section === "confirmed"
          ? "Retos confirmados"
          : "Retos";

  const helpText =
    "Participa en actividades, gana puntos y totems. En Retos puedes confirmar participación y subir tu arte sin compresión; en Actividades toca la vista previa de un minijuego para abrirlo en ventana flotante, subir en el ranking y reclamar Dreamy totems por tramo.";

  const dynamicCapsuleLabel = getCompactBadgeLabel(typeFilter, sortBy);
  const modalParticipation = selectedActivity
    ? allParts.find((p) => p.activity_id === selectedActivity.id && p.user_id === myId)
    : undefined;
  const modalExpired = selectedActivity ? new Date(selectedActivity.deadline) < now : false;
  const hasExternalUrl = Boolean(selectedActivity?.external_url?.trim());
  const hasImage = Boolean(selectedActivity?.image_url?.trim());
  const activityRepos = selectedActivity?.repositories ?? [];
  const hasRepositories = activityRepos.length > 0;

  const selectedMinigameDef = activeMinigame
    ? MINIGAME_REGISTRY[activeMinigame.game_type]
    : undefined;
  const MinigameComponent = selectedMinigameDef?.component;

  const minigameModalPortal =
    activeMinigame && minigameModalOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={activeMinigame.title}
            onClick={() => closeLayer("minigame")}
            className="fixed inset-0 z-[1060] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-2xl"
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b bg-card/95 px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Badge variant="secondary">
                    {selectedMinigameDef?.title ?? activeMinigame.game_type}
                  </Badge>
                  <h2 className="truncate text-base font-bold sm:text-lg">
                    {activeMinigame.title}
                  </h2>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Cerrar minijuego"
                  onClick={() => closeLayer("minigame")}
                >
                  <X className="size-5" />
                </Button>
              </div>

              <div className="grid flex-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[1.35fr_1fr]">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    {activeMinigame.description && (
                      <p className="text-sm text-muted-foreground">
                        {activeMinigame.description}
                      </p>
                    )}
                    <div className="shrink-0 rounded-2xl border bg-background/60 px-3 py-2 text-right">
                      <p className="text-[11px] text-muted-foreground">Tu récord</p>
                      <p className="text-lg font-bold text-primary tabular-nums">
                        {myBestScore} pts
                      </p>
                    </div>
                  </div>

                  {playingMinigame && MinigameComponent ? (
                    <Suspense
                      fallback={
                        <p className="py-10 text-center text-sm text-muted-foreground">
                          Cargando minijuego…
                        </p>
                      }
                    >
                      <MinigameComponent
                        activityId={activeMinigame.id}
                        config={activeMinigame.config ?? selectedMinigameDef?.defaultConfig}
                        onFinish={(payload) => submitScoreMutation.mutate(payload)}
                      />
                    </Suspense>
                  ) : (
                    <div className="space-y-3 rounded-2xl border bg-background/50 p-4">
                      <MinigamePreviewArtwork
                        gameType={activeMinigame.game_type}
                        title={activeMinigame.title}
                      />
                      {lastScoreResult && (
                        <p className="text-sm font-medium text-emerald-400">
                          Última partida: {Math.round(lastScoreResult.score)} pts
                        </p>
                      )}
                      <Button
                        type="button"
                        disabled={!MinigameComponent || submitScoreMutation.isPending}
                        onClick={() => setPlayingMinigame(true)}
                        className="w-full rounded-full bg-dream"
                      >
                        {submitScoreMutation.isPending
                          ? "Guardando puntaje…"
                          : MinigameComponent
                            ? myBestScore > 0
                              ? "Jugar de nuevo"
                              : "Empezar partida"
                            : "Minijuego no registrado"}
                      </Button>
                    </div>
                  )}

                  {(activeMinigame.reward_tiers?.length ?? 0) > 0 && (
                    <div className="space-y-2 border-t pt-4">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Recompensas por puntaje
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {activeMinigame.reward_tiers!.map((tier) => {
                          const claimed = claimedTierKeys.has(tier.key);
                          const unlocked = myBestScore >= tier.min_score;
                          return (
                            <div
                              key={tier.key}
                              className="flex items-center justify-between gap-2 rounded-2xl border bg-background/60 p-3"
                            >
                              <div>
                                <p className="text-sm font-semibold">
                                  {tier.label ?? `${tier.min_score} pts`}
                                </p>
                                <Totems value={tier.totems} />
                              </div>
                              <Button
                                size="sm"
                                disabled={claimed || !unlocked || claimRewardMutation.isPending}
                                onClick={() => claimRewardMutation.mutate(tier.key)}
                                className="rounded-full"
                              >
                                {claimed ? "Reclamado" : unlocked ? "Reclamar" : "Bloqueado"}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Ranking */}
                <div className="space-y-3 rounded-3xl border bg-background/45 p-4">
                  <div className="flex items-center gap-2">
                    <Trophy className="size-4 text-amber-400" />
                    <h3 className="text-base font-bold">Ranking</h3>
                  </div>

                  {leaderboard.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">
                      Aún no hay puntajes registrados en este minijuego.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {leaderboard.map((row, idx) => {
                        const name = cleanPlayerName(row.profiles);
                        return (
                          <div
                            key={row.id}
                            className="flex items-center justify-between gap-3 rounded-2xl border bg-card/70 px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="w-5 text-center text-xs font-bold text-muted-foreground">
                                #{idx + 1}
                              </span>
                              <UserAvatar
                                url={row.profiles?.avatar_url}
                                name={name}
                                className="size-8"
                              />
                              <span className="truncate text-sm font-medium">{name}</span>
                            </div>
                            <span className="shrink-0 text-sm font-bold text-primary tabular-nums">
                              {row.best_score} pts
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  const deliveryComposerNode = selectedActivity && deliveryComposerOpen && (
    <div className="space-y-4 rounded-2xl border bg-background/80 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1">
          <p className="text-sm font-semibold">
            Subir arte sin compresión
            {activeRepo ? ` · ${activeRepo.label}` : ""}
          </p>
          <p className="text-xs text-muted-foreground">
            Conserva PNG transparente y resolución completa. Máx. 25 MB.
          </p>
        </div>
        {hasRepositories && (
          <button
            type="button"
            onClick={() => {
              closeLayer("delivery");
              openLayer("repositories");
            }}
            className="shrink-0 text-xs font-medium text-primary hover:underline"
          >
            Cambiar repositorio
          </button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/heic,.png,.jpg,.jpeg,.webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          setSelectedFile(f);
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => fileInputRef.current?.click()}
          className="rounded-full"
        >
          <Upload className="mr-2 size-4" />
          {selectedFile ? "Cambiar archivo" : "Elegir imagen"}
        </Button>

        {selectedFile && (
          <span className="truncate text-xs text-muted-foreground">
            {selectedFile.name} ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
          </span>
        )}
      </div>

      {previewUrl && (
        <div className="overflow-hidden rounded-2xl border bg-secondary/30 p-2">
          <img
            src={previewUrl}
            alt="Vista previa de tu entrega"
            className="mx-auto max-h-56 object-contain"
          />
        </div>
      )}

      {selectedFile && (
        <Button
          type="button"
          disabled={submitArtwork.isPending}
          onClick={() =>
            submitArtwork.mutate({
              activity: selectedActivity,
              file: selectedFile,
              repo: activeRepo,
            })
          }
          className="w-full rounded-full bg-dream"
        >
          <Send className="mr-2 size-4" />
          {submitArtwork.isPending ? "Enviando sin compresión…" : "Enviar entrega"}
        </Button>
      )}
    </div>
  );

  const repositoriesPortal =
    selectedActivity && repoDrawerOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Repositorios de ${selectedActivity.title}`}
            onClick={() => closeLayer("repositories")}
            className="fixed inset-0 z-[1120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[80dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-2xl"
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-2">
                  <FolderKanban className="size-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">Repositorios</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {selectedActivity.title}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Cerrar repositorios"
                  onClick={() => closeLayer("repositories")}
                >
                  <X className="size-5" />
                </Button>
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto p-4">
                {activityRepos.map((repo) => {
                  const submittedUrl = modalParticipation?.repository_submissions?.[repo.id];
                  return (
                    <div
                      key={repo.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border bg-background/60 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{repo.label}</p>
                        {submittedUrl && (
                          <a
                            href={submittedUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:underline"
                          >
                            <Check className="size-3" />
                            Entregado · Ver archivo
                          </a>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="shrink-0 rounded-full bg-dream px-4 text-xs font-semibold"
                        onClick={() => {
                          setActiveRepo(repo);
                          closeLayer("repositories");
                          openLayer("delivery");
                          if (!selectedFile) {
                            setTimeout(() => fileInputRef.current?.click(), 50);
                          }
                        }}
                      >
                        <Upload className="mr-1.5 size-3.5" />
                        Entregar
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  const externalDeliveryPortal =
    selectedActivity && hasExternalUrl && deliveryComposerOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => closeLayer("delivery")}
            className="fixed inset-0 z-[1130] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-3xl border bg-card p-5 text-card-foreground shadow-2xl"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="truncate text-base font-bold">{selectedActivity.title}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Cerrar entrega"
                  onClick={() => closeLayer("delivery")}
                >
                  <X className="size-5" />
                </Button>
              </div>
              {deliveryComposerNode}
            </div>
          </div>,
          document.body,
        )
      : null;

  const modalPortal =
    selectedActivity && typeof document !== "undefined"
      ? createPortal(
          hasExternalUrl ? (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={selectedActivity.title}
              className="fixed inset-0 z-[1050] flex h-dvh w-screen flex-col bg-background text-foreground"
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-card/95 px-3 py-2.5 backdrop-blur">
                <div className="flex min-w-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Cerrar pantalla completa"
                    onClick={closeChallengeModal}
                  >
                    <ArrowLeft className="size-5" />
                  </Button>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{selectedActivity.title}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {TYPE_LABEL[selectedActivity.type]} · <Totems value={selectedActivity.reward} />
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <a
                    href={selectedActivity.external_url!}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Abrir en grande"
                    title="Abrir en grande"
                    className="grid size-9 place-items-center rounded-full border bg-secondary/70 text-foreground hover:bg-secondary"
                  >
                    <ExternalLink className="size-4" />
                  </a>

                  {!modalExpired && modalParticipation?.status !== "completed" && (
                    <button
                      type="button"
                      onClick={() => startDeliveryFlow(selectedActivity)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-dream px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-glow"
                    >
                      <Upload className="size-3.5" />
                      Entregar
                    </button>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Cerrar ventana"
                    onClick={closeChallengeModal}
                  >
                    <X className="size-5" />
                  </Button>
                </div>
              </div>

              <iframe
                ref={iframeRef}
                src={selectedActivity.external_url!}
                title={selectedActivity.title}
                className="h-full w-full flex-1 border-0 bg-background"
                allow="clipboard-write; encrypted-media; fullscreen"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
              />
            </div>
          ) : (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={selectedActivity.title}
              onClick={closeChallengeModal}
              className="fixed inset-0 z-[999] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[82dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-2xl"
              >
                <div className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-3.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <Badge variant="secondary">{TYPE_LABEL[selectedActivity.type]}</Badge>
                    <span className="truncate text-sm font-medium text-muted-foreground">
                      Detalle del reto
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Cerrar ventana"
                    onClick={closeChallengeModal}
                  >
                    <X className="size-5" />
                  </Button>
                </div>

                <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
                  {hasImage && (
                    <div className="overflow-hidden rounded-2xl border bg-black/30">
                      <img
                        src={selectedActivity.image_url!}
                        alt={selectedActivity.title}
                        className="max-h-72 w-full object-contain"
                      />
                    </div>
                  )}

                  <div className="flex items-start justify-between gap-4">
                    <h2 className="text-xl font-bold sm:text-2xl">{selectedActivity.title}</h2>
                    <Totems value={selectedActivity.reward} />
                  </div>

                  <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                    {selectedActivity.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border bg-background/50 p-3.5 text-xs text-muted-foreground sm:text-sm">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5",
                        modalExpired && "text-destructive",
                      )}
                    >
                      <CalendarClock className="size-4" />
                      {modalExpired ? "Cerró" : "Límite"}: {formatDate(selectedActivity.deadline)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="size-4" />
                      {allParts.filter((p) => p.activity_id === selectedActivity.id).length} participantes
                    </span>
                    {modalParticipation && (
                      <Badge className="bg-primary/20 text-primary hover:bg-primary/20">
                        <Check className="mr-1 size-3.5" />
                        {getParticipationBadgeText(modalParticipation.status)}
                      </Badge>
                    )}
                  </div>

                  {modalParticipation?.submission_url && (
                    <div className="space-y-1.5 rounded-2xl border bg-background/50 p-4">
                      <p className="text-xs font-medium text-muted-foreground">
                        Archivo enviado actualmente
                      </p>
                      <a
                        href={modalParticipation.submission_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block text-sm font-medium text-primary underline-offset-2 hover:underline"
                      >
                        Ver archivo original sin compresión
                      </a>
                    </div>
                  )}

                  {deliveryComposerNode}

                  <div className="pt-1">
                    {!modalExpired && modalParticipation?.status !== "completed" ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (deliveryComposerOpen) {
                            closeLayer("delivery");
                          } else {
                            startDeliveryFlow(selectedActivity);
                          }
                        }}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-dream px-5 py-3 text-sm font-semibold text-primary-foreground shadow-glow transition-transform active:scale-[0.99]"
                      >
                        <Upload className="size-4" />
                        {deliveryComposerOpen
                          ? "Ocultar entrega"
                          : hasRepositories
                            ? `Entregar (${activityRepos.length} repositorios)`
                            : "Entregar"}
                      </button>
                    ) : (
                      <p className="text-center text-xs text-muted-foreground">
                        {modalParticipation?.status === "completed"
                          ? "Este reto ya fue marcado como Completado."
                          : "Este reto ya cerró su fecha límite."}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ),
          document.body,
        )
      : null;

  return (
    <div>
      {/* Encabezado: Retos y Actividades lado a lado; activa en blanco y desactivada en gris */}
      <div className="relative flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {mainTab === "retos" && section !== "board" && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Volver a retos activos"
              onClick={() => updateSearch({ vista: null })}
              className="size-8 shrink-0"
            >
              <ArrowLeft className="size-4" />
            </Button>
          )}

          <nav aria-label="Sección de Retos y Actividades" className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => switchMainTab("retos")}
              className={cn(
                "px-1.5 py-1 text-lg font-semibold transition-colors sm:text-2xl sm:font-bold",
                mainTab === "retos"
                  ? "text-white"
                  : "text-muted-foreground/65 hover:text-white/85",
              )}
            >
              {retosLabel}
            </button>

            <button
              type="button"
              onClick={() => switchMainTab("actividades")}
              className={cn(
                "px-1.5 py-1 text-lg font-semibold transition-colors sm:text-2xl sm:font-bold",
                mainTab === "actividades"
                  ? "text-white"
                  : "text-muted-foreground/65 hover:text-white/85",
              )}
            >
              Actividades
            </button>
          </nav>
        </div>

        <div className="relative shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Opciones de Retos"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <MoreVertical className="size-5" />
          </Button>

          {menuOpen && (
            <div className="absolute right-0 z-30 mt-1.5 w-48 rounded-2xl border bg-card p-1.5 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  if (helpOpen) closeLayer("help");
                  else openLayer("help");
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-secondary"
              >
                <HelpCircle className="size-4 text-muted-foreground" />
                Ayuda
              </button>
            </div>
          )}
        </div>
      </div>

      {helpOpen && (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-2xl border bg-card/60 px-4 py-3 text-sm text-muted-foreground">
          <p>{helpText}</p>
          <button
            type="button"
            onClick={() => closeLayer("help")}
            className="shrink-0 text-xs text-foreground underline-offset-2 hover:underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {mainTab === "actividades" ? (
        <div className="mt-6">
          {loadingMinigames ? (
            <p className="text-muted-foreground">Cargando minijuegos…</p>
          ) : minigames.length === 0 ? (
            <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              Aún no hay minijuegos activos registrados en <code className="text-foreground">minigames</code>.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {minigames.map((game) => {
                const def = MINIGAME_REGISTRY[game.game_type];
                const best = myScoresByMinigame.get(game.id)?.best_score ?? 0;
                const maxTotems = (game.reward_tiers ?? []).reduce(
                  (acc, t) => Math.max(acc, t.totems ?? 0),
                  0,
                );

                return (
                  <article
                    key={game.id}
                    onClick={() => openMinigameModal(game)}
                    className="flex cursor-pointer flex-col rounded-2xl border bg-card/70 p-5 backdrop-blur transition-all hover:border-primary/50 hover:bg-card/90 active:scale-[0.99]"
                    data-testid="minigame-card"
                  >
                    <MinigamePreviewArtwork gameType={game.game_type} title={game.title} />

                    <div className="mt-3.5 flex items-start justify-between gap-3">
                      <Badge variant="secondary">{def?.title ?? game.game_type}</Badge>
                      <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-bold tabular-nums text-foreground">
                        Récord: {best} pts
                      </span>
                    </div>

                    <h2 className="mt-2.5 text-xl font-semibold">{game.title}</h2>
                    {game.description && (
                      <p className="mt-1 flex-1 text-sm text-muted-foreground">
                        {game.description}
                      </p>
                    )}

                    <div className="mt-4 flex items-center justify-between gap-3">
                      {maxTotems > 0 ? <Totems value={maxTotems} /> : <span />}
                      <Button
                        type="button"
                        size="sm"
                        className="rounded-full bg-dream"
                        onClick={(e) => {
                          e.stopPropagation();
                          openMinigameModal(game);
                        }}
                      >
                        Abrir juego
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="relative mt-4">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setFilterMenuOpen((prev) => !prev)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                  filterMenuOpen
                    ? "border-primary bg-primary/15 text-primary"
                    : "bg-card/70 hover:bg-secondary",
                )}
              >
                <SlidersHorizontal className="size-3.5" />
                Filtrar
              </button>

              <button
                type="button"
                onClick={() => updateSearch({ tipo: "all", vista: null, orden: "default" })}
                title="Restablecer a Todos"
                className={cn(
                  "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                  section === "board"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {dynamicCapsuleLabel}
              </button>

              <button
                type="button"
                onClick={() => openSection("confirmed")}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                  section === "confirmed"
                    ? "border-primary bg-primary font-medium text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Clock className="size-3.5" />
                Confirmado ({confirmedActivities.length})
              </button>

              <button
                type="button"
                onClick={() => openSection("completed")}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                  section === "completed"
                    ? "border-primary bg-primary font-medium text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <CheckCircle2 className="size-3.5" />
                Completado ({completedActivities.length})
              </button>

              <button
                type="button"
                onClick={() => openSection("expired")}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                  section === "expired"
                    ? "border-primary bg-primary font-medium text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Archive className="size-3.5" />
                Caducados ({expiredActivities.length})
              </button>
            </div>

            {filterMenuOpen && (
              <div className="mt-2 w-64 rounded-2xl border bg-card p-2 shadow-lg">
                <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Tipo de reto
                </p>
                {(["all", ...ACTIVITY_TYPES] as TypeFilter[]).map((f) => {
                  const label = f === "all" ? "Todos" : TYPE_LABEL[f];
                  const isSelected = section === "board" && typeFilter === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => applyTypeFilter(f)}
                      className={cn(
                        "flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm transition-colors",
                        isSelected
                          ? "bg-primary/15 font-medium text-primary"
                          : "hover:bg-secondary",
                      )}
                    >
                      <span>{label}</span>
                      {isSelected && <Check className="size-4" />}
                    </button>
                  );
                })}

                <div className="my-1.5 border-t" />

                <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Ordenar por
                </p>
                {(
                  [
                    { id: "date", label: "Fecha" },
                    { id: "name", label: "Nombre (A→Z)" },
                    { id: "totems", label: "Cantidad de totems" },
                  ] as const
                ).map((opt) => {
                  const isSelected = sortBy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => applySort(opt.id)}
                      className={cn(
                        "flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm transition-colors",
                        isSelected
                          ? "bg-primary/15 font-medium text-primary"
                          : "hover:bg-secondary",
                      )}
                    >
                      <span>{opt.label}</span>
                      {isSelected && <Check className="size-4" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {isLoading && <p className="mt-10 text-muted-foreground">Cargando retos…</p>}

          {!isLoading && visibleList.length === 0 && (
            <p className="mt-10 rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
              {section === "expired"
                ? "No hay retos caducados por ahora."
                : section === "completed"
                  ? "Aún no tienes retos completados."
                  : section === "confirmed"
                    ? "No tienes retos confirmados ni entregas pendientes de revisión."
                    : "No hay retos activos de este tipo por ahora."}
            </p>
          )}

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {visibleList.map((a) => {
              const mine = allParts.find((p) => p.activity_id === a.id && p.user_id === myId);
              const count = allParts.filter((p) => p.activity_id === a.id).length;
              const expired = new Date(a.deadline) < now;

              return (
                <article
                  key={a.id}
                  onClick={() => openChallengeModal(a)}
                  className="flex cursor-pointer flex-col rounded-2xl border bg-card/70 p-5 backdrop-blur transition-all hover:border-primary/50 hover:bg-card/90 active:scale-[0.99]"
                  data-testid="activity-card"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary">{TYPE_LABEL[a.type]}</Badge>
                      {(a.repositories?.length ?? 0) > 0 && (
                        <Badge variant="outline">{a.repositories!.length} repositorios</Badge>
                      )}
                      {expired && <Badge variant="outline">Caducado</Badge>}
                    </div>
                    <Totems value={a.reward} />
                  </div>
                  {a.image_url && (
                    <div className="mt-3 overflow-hidden rounded-xl border bg-black/25">
                      <img
                        src={a.image_url}
                        alt={a.title}
                        loading="lazy"
                        className="h-40 w-full object-cover"
                      />
                    </div>
                  )}
                  <h2 className="mt-3 text-xl font-semibold">{a.title}</h2>
                  <p className="mt-1 flex-1 text-sm text-muted-foreground">{a.description}</p>
                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span
                      className={cn("inline-flex items-center gap-1", expired && "text-destructive")}
                    >
                      <CalendarClock className="size-3.5" /> {expired ? "Cerró" : "Límite"}:{" "}
                      {formatDate(a.deadline)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="size-3.5" /> {count} participantes
                    </span>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    {mine ? (
                      <>
                        <Badge className="bg-primary/20 text-primary hover:bg-primary/20">
                          <Check className="mr-1 size-3" /> {getParticipationBadgeText(mine.status)}
                        </Badge>
                        {mine.status === "confirmed" && !expired && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              leave.mutate(mine.id);
                            }}
                          >
                            Cancelar
                          </Button>
                        )}
                      </>
                    ) : (
                      <Button
                        size="sm"
                        className="rounded-full bg-dream"
                        disabled={expired || join.isPending}
                        onClick={(e) => {
                          e.stopPropagation();
                          join.mutate(a.id);
                        }}
                      >
                        {expired ? "Reto cerrado" : "Confirmar participación"}
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {minigameModalPortal}
      {modalPortal}
      {repositoriesPortal}
      {externalDeliveryPortal}
    </div>
  );
}
