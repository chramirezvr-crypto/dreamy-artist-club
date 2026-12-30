import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Compass,
  Gamepad2,
  Home,
  Info,
  LayoutGrid,
  Lock,
  Megaphone,
  MessageCircle,
  Plus,
  Settings,
  Shield,
  Trophy,
  UserRoundCheck,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Logo, Ores, UserAvatar } from "@/components/dreamy/brand";
import { GlobalSearch } from "@/components/dreamy/global-search";
import {
  CreateCommunityModal,
  canCreateCommunities,
} from "@/components/dreamy/create-community-modal";
import { useMe } from "@/lib/session";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INSTAGRAM_RULE, cleanInstagram } from "@/lib/dreamy";
import { useThemes } from "@/lib/branding";
import {
  applyThemeEngine,
  canAdaptThemeToDay,
  installGlobalThemeListener,
  normalizeThemeVariant,
  readUserThemeSettings,
  writeUserThemeSettings,
  type CommunityTheme,
} from "@/lib/theme-engine";
import { AvisosModal } from "@/components/dreamy/avisos-modal";
import { NotificationReminderModal, OnboardingTourModal } from "@/components/dreamy/onboarding-tour";
import {
  fetchRemoteOnboarding,
  saveOnboardingCompleted,
  savePushSnooze,
  shouldShowPushReminder,
} from "@/lib/onboarding";
import { subscribeToPush } from "@/lib/push";
import {
  getStoredNavStyle,
  NAV_STYLE_CHANGE_EVENT,
  NAV_STYLE_STORAGE_KEY,
  type NavStyle,
} from "@/lib/nav-style";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
  },
  component: Layout,
});

const LEFT_NAV_LINKS = [
  { to: "/principal" as const, label: "Principal", icon: Home },
  { to: "/moore" as const, label: "Moore", icon: Compass },
];

const RIGHT_NAV_LINKS = [
  { to: "/mensajes" as const, label: "Mensajes", icon: MessageCircle },
  { to: "/comunidades" as const, label: "Comunidades", icon: Users },
];

const MAIN_NAV_LINKS = [...LEFT_NAV_LINKS, ...RIGHT_NAV_LINKS];

function Layout() {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchTab = useRouterState({
    select: (s) => (s.location.search as Record<string, unknown> | undefined)?.tab,
  });
  const { data: themes } = useThemes();

  const [avisosOpen, setAvisosOpen] = useState(false);
  const [hasUnreadAvisos, setHasUnreadAvisos] = useState(false);
  const [navStyle, setNavStyle] = useState<NavStyle>(() => getStoredNavStyle());
  const [hubOpen, setHubOpen] = useState(false);
  const [createCommunityOpen, setCreateCommunityOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [enablingPush, setEnablingPush] = useState(false);

  const myId = me?.profile?.id;
  const myOres = Number((me?.profile as Record<string, unknown> | undefined)?.ores ?? 0);
  const myName = me?.profile?.display_name || me?.profile?.username || "Perfil";
  const allowCreateCommunity = canCreateCommunities(
    me
      ? {
          isOwner: me.isOwner,
          isAdmin: me.isAdmin,
          profile: me.profile as Record<string, unknown>,
        }
      : null,
  );

  const canSeeTour =
    Boolean(myId) &&
    !me?.profile?.is_banned &&
    (me?.isAdmin || me?.profile?.membership_status === "approved");

  useEffect(() => {
    if (!myId || !canSeeTour) return;
    let cancelled = false;

    async function check() {
      const prefs = await fetchRemoteOnboarding(myId!);
      if (cancelled) return;
      if (!prefs.onboarding_completed) setTourOpen(true);
      else if (shouldShowPushReminder(prefs)) setReminderOpen(true);
    }

    check();
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(check, 30 * 60 * 1000);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [myId, canSeeTour]);

  async function finishTour() {
    setTourOpen(false);
    if (myId) await saveOnboardingCompleted(myId, true);
  }

  async function remindLater() {
    setReminderOpen(false);
    if (myId) await savePushSnooze(myId);
  }

  async function enablePush() {
    if (!myId) return false;
    setEnablingPush(true);
    try {
      const ok = await subscribeToPush(myId, import.meta.env["VITE_VAPID_PUBLIC_KEY"]);
      if (ok) {
        setReminderOpen(false);
        toast.success("Notificaciones activadas");
      }
      return ok;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudieron activar las notificaciones");
      return false;
    } finally {
      setEnablingPush(false);
    }
  }

  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [routeAnim, setRouteAnim] = useState<
    "idle" | "exit-left" | "exit-right" | "enter-left" | "enter-right"
  >("idle");

  const swipeRef = useRef<{
    startX: number;
    startY: number;
    axis: "x" | "y" | null;
    ignore: boolean;
  }>({
    startX: 0,
    startY: 0,
    axis: null,
    ignore: false,
  });

  useEffect(() => {
    return installGlobalThemeListener();
  }, []);

  useEffect(() => {
    const syncStyle = () => setNavStyle(getStoredNavStyle());
    const onCustomEvent = (e: Event) => {
      const detail = (e as CustomEvent<NavStyle>).detail;
      if (detail === "box" || detail === "bubble") {
        setNavStyle(detail);
      } else {
        syncStyle();
      }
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

  const { data: pendingCount = 0 } = useQuery({
    queryKey: ["pending-count"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("membership_status", "pending");
      if (error) return 0;
      return count || 0;
    },
    enabled: Boolean(me?.isAdmin),
    refetchInterval: 30000,
  });

  const { data: latestAnnouncement } = useQuery({
    queryKey: ["latest-announcement-date"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("announcements")
        .select("created_at")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) return null;
      return data?.created_at ? new Date(data.created_at).getTime() : null;
    },
    refetchInterval: 30000,
  });

  useEffect(() => {
    if (!latestAnnouncement) return;
    const lastSeen = Number(localStorage.getItem("dreamy_last_seen_aviso") || "0");
    if (latestAnnouncement > lastSeen) {
      setHasUnreadAvisos(true);
    }
  }, [latestAnnouncement]);

  useEffect(() => {
    setRouteAnim((prev) =>
      prev === "exit-left" ? "enter-right" : prev === "exit-right" ? "enter-left" : "idle",
    );
    const timer = setTimeout(() => setRouteAnim("idle"), 190);
    return () => clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    setHubOpen(false);
  }, [pathname]);

  function handleOpenAvisos() {
    setAvisosOpen(true);
    setHasUnreadAvisos(false);
    localStorage.setItem("dreamy_last_seen_aviso", Date.now().toString());
  }

  useEffect(() => {
    const settings = readUserThemeSettings();
    const mappedThemes: CommunityTheme[] = (themes ?? []).map((t) => {
      const row = t as Record<string, unknown>;
      return {
        id: String(row.id),
        name: String(row.name ?? "Tema"),
        supportsVariants: Boolean(row.supports_variants),
        day: normalizeThemeVariant(row.day_variant),
        night: normalizeThemeVariant(row.night_variant),
        bg: (row.background_color as string | undefined) ?? undefined,
        card:
          (row.surface_color as string | undefined) ??
          (row.background_color as string | undefined),
        primary: (row.primary_color as string | undefined) ?? undefined,
        background_url: (row.background_url as string | null | undefined) ?? null,
      };
    });

    const effectiveSettings = {
      ...settings,
      selectedThemeId: settings.selectedThemeId ?? me?.profile.theme_id ?? null,
    };

    const dayCheck = canAdaptThemeToDay(effectiveSettings, undefined, mappedThemes);
    if (effectiveSettings.mode === "light" && !dayCheck.allowed) {
      const fixed = { ...effectiveSettings, mode: "dark" as const };
      writeUserThemeSettings(fixed);
      applyThemeEngine({ settings: fixed, themes: mappedThemes });
      return;
    }

    applyThemeEngine({
      settings: effectiveSettings,
      themes: mappedThemes,
    });
  }, [themes, me?.profile.theme_id]);

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const isInsideChatRoom = /^\/mensajes\/[^/]+/.test(pathname);

  function getAdjacentRoute(direction: -1 | 1) {
    if (isInsideChatRoom) return null;
    const idx = MAIN_NAV_LINKS.findIndex((item) => pathname.startsWith(item.to));
    if (idx === -1) return null;
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= MAIN_NAV_LINKS.length) return null;
    return MAIN_NAV_LINKS[nextIdx].to;
  }

  function handleTouchStart(e: React.TouchEvent<HTMLElement>) {
    if (avisosOpen || hubOpen || createCommunityOpen || isInsideChatRoom || e.touches.length !== 1) {
      swipeRef.current.ignore = true;
      return;
    }

    const target = e.target as HTMLElement | null;
    const shouldIgnore = Boolean(
      target?.closest(
        "[data-no-swipe='true'], .overflow-x-auto, [role='dialog'], input, textarea, select, button, a",
      ),
    );

    const touch = e.touches[0];
    swipeRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      axis: null,
      ignore: shouldIgnore,
    };
    setIsDragging(false);
    setDragX(0);
  }

  function handleTouchMove(e: React.TouchEvent<HTMLElement>) {
    if (swipeRef.current.ignore || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const dx = touch.clientX - swipeRef.current.startX;
    const dy = touch.clientY - swipeRef.current.startY;

    if (!swipeRef.current.axis) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.45) {
        swipeRef.current.axis = "x";
        setIsDragging(true);
      } else {
        swipeRef.current.axis = "y";
        swipeRef.current.ignore = true;
        return;
      }
    }

    if (swipeRef.current.axis === "x") {
      const dir: -1 | 1 = dx < 0 ? 1 : -1;
      const targetRoute = getAdjacentRoute(dir);
      if (!targetRoute) {
        setDragX(dx * 0.15);
        return;
      }
      setDragX(Math.max(-90, Math.min(90, dx * 0.35)));
    }
  }

  function handleTouchEnd(e: React.TouchEvent<HTMLElement>) {
    if (swipeRef.current.ignore || swipeRef.current.axis !== "x") {
      setIsDragging(false);
      setDragX(0);
      return;
    }

    const touch = e.changedTouches[0];
    const dx = touch.clientX - swipeRef.current.startX;
    setIsDragging(false);
    setDragX(0);

    if (Math.abs(dx) >= 85) {
      const dir: -1 | 1 = dx < 0 ? 1 : -1;
      const targetRoute = getAdjacentRoute(dir);
      if (targetRoute) {
        setRouteAnim(dir === 1 ? "exit-left" : "exit-right");
        navigate({ to: targetRoute });
      }
    }
  }

  if (me?.profile.is_banned) {
    return (
      <div className="flex min-h-screen items-center justify-center px-5">
        <div className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/70 p-6 text-center">
          <h1 className="text-2xl font-bold">Tu cuenta ha sido suspendida</h1>
          <p className="text-muted-foreground">
            Motivo: {me.profile.ban_reason || "Infracción de normas"}
          </p>
          <Button onClick={signOut} className="w-full rounded-full">
            Cerrar sesión
          </Button>
        </div>
      </div>
    );
  }

  if ((me?.profile as any)?.membership_status === "rejected") {
    return (
      <div className="flex min-h-screen items-center justify-center px-5">
        <div className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/70 p-6 text-center">
          <h1 className="text-2xl font-bold">Solicitud no aprobada</h1>
          <p className="text-sm text-muted-foreground">
            Intenta de nuevo en 24 horas, por ahora ponte en contacto con los administradores mediante Instagram.
          </p>
          <Button onClick={signOut} className="w-full rounded-full">
            Cerrar sesión
          </Button>
        </div>
      </div>
    );
  }

  if ((me?.profile as any)?.membership_status === "pending" && !me?.isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center px-5">
        <div className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/70 p-6 text-center">
          <h1 className="text-2xl font-bold">Solicitud en revisión</h1>
          <p className="text-sm text-muted-foreground">
            Tu cuenta está pendiente de aprobación por los administradores. En cuanto sea validada podrás ingresar a los retos y actividades.
          </p>
          <Button onClick={signOut} variant="outline" className="w-full rounded-full">
            Cerrar sesión
          </Button>
        </div>
      </div>
    );
  }

  if (me && !me.profile.instagram_handle) {
    return <InstagramRequired userId={me.profile.id} onSignOut={signOut} />;
  }

  const showNotificationDot = hasUnreadAvisos || (Boolean(me?.isAdmin) && pendingCount > 0);
  const isBubble = navStyle === "bubble";
  const isHubActive =
    pathname.startsWith("/retos") ||
    pathname.startsWith("/miembros") ||
    pathname.startsWith("/acerca");
  const isActividadesActive = pathname.startsWith("/retos") && searchTab === "actividades";
  const isRetosActive = pathname.startsWith("/retos") && searchTab !== "actividades";

  const railItemClass = (active: boolean) =>
    cn(
      "relative grid size-11 place-items-center transition-all",
      isBubble ? "rounded-2xl" : "rounded-xl",
      active
        ? "bg-primary text-primary-foreground shadow-sm"
        : "text-muted-foreground hover:bg-secondary hover:text-foreground",
    );

  const mainStyle = {
    transform:
      dragX !== 0
        ? `translateX(${dragX}px)`
        : routeAnim === "enter-right"
          ? "translateX(14px)"
          : routeAnim === "enter-left"
            ? "translateX(-14px)"
            : "translateX(0px)",
    opacity: routeAnim === "exit-left" || routeAnim === "exit-right" ? 0.65 : 1,
    transition: isDragging ? "none" : "transform 180ms ease-out, opacity 180ms ease-out",
  };

  return (
    <div
      className={cn(
        "min-h-screen overflow-x-clip sm:pb-8",
        isBubble ? "pb-28 sm:pl-[92px]" : "pb-24 sm:pl-[68px]",
      )}
    >
      {/* Columna vertical izquierda en PC (estilo Pinterest, adaptable a Burbuja y Caja) */}
      <aside
        aria-label="Barra de acciones"
        className={cn(
          "fixed z-30 hidden w-[68px] flex-col items-center py-3 transition-all duration-200 sm:flex",
          isBubble
            ? "top-3 bottom-3 left-3 rounded-3xl border bg-card/90 shadow-xl backdrop-blur-md"
            : "inset-y-0 left-0 border-r bg-card/90 backdrop-blur",
        )}
      >
        <Link
          to="/principal"
          title="Principal"
          aria-label="Ir a Principal"
          className="mb-4 grid size-11 place-items-center rounded-2xl transition-transform hover:scale-105"
        >
          <Logo compact />
        </Link>

        <nav className="flex flex-1 flex-col items-center gap-1.5">
          <Link
            to="/principal"
            title="Principal"
            aria-label="Principal"
            className={railItemClass(pathname.startsWith("/principal"))}
          >
            <Home className="size-5" />
          </Link>

          <Link
            to="/moore"
            title="Moore"
            aria-label="Moore"
            className={railItemClass(pathname.startsWith("/moore"))}
          >
            <Compass className="size-5" />
          </Link>

          <Link
            to="/comunidades"
            title="Comunidades"
            aria-label="Comunidades"
            className={railItemClass(pathname.startsWith("/comunidades"))}
          >
            <Users className="size-5" />
          </Link>

          <Link
            to="/retos"
            search={{}}
            title="Retos"
            aria-label="Retos"
            className={railItemClass(isRetosActive)}
          >
            <Trophy className="size-5" />
          </Link>

          <Link
            to="/retos"
            search={{ tab: "actividades" }}
            title="Actividades"
            aria-label="Actividades"
            className={railItemClass(isActividadesActive)}
          >
            <Gamepad2 className="size-5" />
          </Link>

          <Link
            to="/miembros"
            title="Amigos"
            aria-label="Amigos"
            className={railItemClass(pathname.startsWith("/miembros"))}
          >
            <UserRoundCheck className="size-5" />
          </Link>

          <button
            type="button"
            onClick={() => setCreateCommunityOpen(true)}
            title="Crear comunidad"
            aria-label="Crear comunidad"
            className={railItemClass(false)}
          >
            {allowCreateCommunity ? <Plus className="size-5" /> : <Lock className="size-5" />}
          </button>

          <button
            type="button"
            onClick={handleOpenAvisos}
            title="Avisos"
            aria-label="Avisos"
            className={railItemClass(avisosOpen)}
          >
            <Megaphone className="size-5" />
            {showNotificationDot && (
              <span className="absolute top-1.5 right-1.5 flex size-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                <span className="relative inline-flex size-2.5 rounded-full bg-rose-500" />
              </span>
            )}
          </button>

          <Link
            to="/mensajes"
            title="Mensajes"
            aria-label="Mensajes"
            className={railItemClass(pathname.startsWith("/mensajes"))}
          >
            <MessageCircle className="size-5" />
          </Link>
        </nav>

        <div className="mt-auto flex flex-col items-center gap-1.5 pt-3">
          {me?.isAdmin && (
            <Link
              to="/admin"
              title="Administración"
              aria-label="Administración"
              className={railItemClass(pathname.startsWith("/admin"))}
            >
              <Shield className="size-5" />
            </Link>
          )}

          <Link
            to="/acerca"
            title="Acerca de la comunidad"
            aria-label="Acerca de la comunidad"
            className={railItemClass(pathname.startsWith("/acerca"))}
          >
            <Info className="size-5" />
          </Link>

          <Link
            to="/ajustes"
            title="Ajustes"
            aria-label="Ajustes"
            className={railItemClass(pathname.startsWith("/ajustes"))}
          >
            <Settings className="size-5" />
          </Link>
        </div>
      </aside>

      <header
        className={cn(
          "sticky z-20 transition-all duration-200",
          isBubble
            ? "top-3 mx-3 rounded-full border bg-card/90 shadow-xl backdrop-blur-md sm:mr-3 sm:ml-0"
            : "top-0 border-b bg-card/85 backdrop-blur",
        )}
      >
        <div
          className={cn(
            "mx-auto flex max-w-5xl items-center justify-between gap-2",
            isBubble ? "px-2.5 py-2 sm:px-4 sm:py-2.5" : "px-3 py-2 sm:px-4 sm:py-2.5",
          )}
        >
          {/* Izquierda: Acceso a Perfil + saldo global de Ores */}
          <Link
            to="/perfil"
            aria-label="Ir a mi perfil"
            className="flex shrink-0 items-center gap-1.5 rounded-full py-0.5 pr-1.5 transition-colors hover:bg-secondary/70"
          >
            <UserAvatar
              url={me?.profile.avatar_url ?? null}
              name={myName}
              className="size-8 text-xs ring-2 ring-primary/30 sm:size-9"
            />
            {me && (
              <Ores value={myOres} className="px-2 py-0.5 text-xs sm:px-2.5 sm:text-sm" />
            )}
          </Link>

          {/* Centro: Barra de búsqueda global */}
          <GlobalSearch className="max-w-xl flex-1" />

          {/* Derecha: Solo visible en móvil (en PC viven en la columna izquierda) */}
          <div className="flex shrink-0 items-center gap-1 sm:hidden">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleOpenAvisos}
              className="relative size-8 rounded-full"
              aria-label="Avisos"
            >
              <Megaphone className="size-4" />
              {showNotificationDot && (
                <span className="absolute -top-0.5 -right-0.5 flex size-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                  <span className="relative inline-flex size-2.5 rounded-full bg-rose-500" />
                </span>
              )}
            </Button>

            {me?.isAdmin && (
              <Link
                to="/admin"
                aria-label="Administración"
                className="inline-flex size-8 items-center justify-center rounded-full text-sm text-muted-foreground transition-colors hover:text-foreground"
                activeProps={{ className: "bg-secondary text-foreground" }}
              >
                <Shield className="size-4" />
              </Link>
            )}
          </div>
        </div>
      </header>

      <main
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={mainStyle}
        className="mx-auto max-w-5xl px-4 py-6 will-change-transform"
      >
        <Outlet />
      </main>

      <AvisosModal open={avisosOpen} onOpenChange={setAvisosOpen} isAdmin={me?.isAdmin} />
      <CreateCommunityModal
        open={createCommunityOpen}
        onOpenChange={setCreateCommunityOpen}
        allowed={allowCreateCommunity}
      />
      <OnboardingTourModal
        open={tourOpen}
        enablingPush={enablingPush}
        onClose={finishTour}
        onComplete={finishTour}
        onRemindLater={remindLater}
        onEnableNotifications={enablePush}
      />
      <NotificationReminderModal
        open={reminderOpen && !tourOpen}
        enablingPush={enablingPush}
        onRemindLater={remindLater}
        onEnableNotifications={enablePush}
      />

      {hubOpen && (
        <div
          className="fixed inset-0 z-30 flex items-end justify-center bg-background/40 px-4 pb-24 backdrop-blur-[2px] sm:hidden"
          onClick={() => setHubOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Menú de exploración"
        >
          <div
            className="w-full max-w-sm rounded-3xl border bg-card/95 p-3 shadow-2xl backdrop-blur-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-2 pt-1">
              <span className="font-display text-sm font-semibold text-muted-foreground">
                Explorar
              </span>
              <button
                type="button"
                onClick={() => setHubOpen(false)}
                aria-label="Cerrar menú"
                className="grid size-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Link
                to="/retos"
                search={{}}
                onClick={() => setHubOpen(false)}
                className="flex items-center gap-2.5 rounded-2xl border bg-background/60 px-3 py-3 text-sm font-medium transition-colors hover:bg-secondary"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                  <Trophy className="size-4" />
                </span>
                <span className="truncate">Retos</span>
              </Link>

              <Link
                to="/retos"
                search={{ tab: "actividades" }}
                onClick={() => setHubOpen(false)}
                className="flex items-center gap-2.5 rounded-2xl border bg-background/60 px-3 py-3 text-sm font-medium transition-colors hover:bg-secondary"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                  <Gamepad2 className="size-4" />
                </span>
                <span className="truncate">Actividades</span>
              </Link>

              <Link
                to="/miembros"
                onClick={() => setHubOpen(false)}
                className="flex items-center gap-2.5 rounded-2xl border bg-background/60 px-3 py-3 text-sm font-medium transition-colors hover:bg-secondary"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                  <Users className="size-4" />
                </span>
                <span className="truncate">Amigos</span>
              </Link>

              <Link
                to="/acerca"
                onClick={() => setHubOpen(false)}
                className="flex items-center gap-2.5 rounded-2xl border bg-background/60 px-3 py-3 text-sm font-medium transition-colors hover:bg-secondary"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                  <Info className="size-4" />
                </span>
                <span className="truncate">Acerca</span>
              </Link>

              <button
                type="button"
                onClick={() => {
                  setHubOpen(false);
                  setCreateCommunityOpen(true);
                }}
                className="col-span-2 flex items-center justify-center gap-2 rounded-2xl border border-dashed bg-background/40 px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                {allowCreateCommunity ? (
                  <Plus className="size-4 text-primary" />
                ) : (
                  <Lock className="size-4" />
                )}
                <span>Crear comunidad</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Navegación inferior"
        className={cn(
          "fixed z-40 flex items-center justify-between sm:hidden",
          isBubble
            ? "inset-x-3 bottom-3.5 mx-auto max-w-lg rounded-full border bg-card/90 px-2 py-1.5 shadow-xl backdrop-blur-md"
            : "inset-x-0 bottom-0 border-t bg-card/95 px-2 py-1.5 backdrop-blur",
        )}
      >
        <div className="flex flex-1 items-center justify-around gap-1">
          {LEFT_NAV_LINKS.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-full px-1.5 py-1.5 text-[10px] text-muted-foreground transition-colors"
              activeProps={{
                className: "bg-primary font-semibold text-primary-foreground shadow-sm",
              }}
            >
              <l.icon className="size-4 shrink-0" />
              <span className="truncate">{l.label}</span>
            </Link>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setHubOpen((v) => !v)}
          aria-expanded={hubOpen}
          aria-label="Abrir menú"
          className={cn(
            "relative mx-1.5 -mt-6 grid size-14 shrink-0 place-items-center rounded-full border-4 border-background shadow-xl transition-transform active:scale-95",
            hubOpen || isHubActive
              ? "bg-primary text-primary-foreground ring-2 ring-primary/40"
              : "bg-card text-foreground hover:bg-secondary",
          )}
        >
          {hubOpen ? <X className="size-5" /> : <LayoutGrid className="size-5" />}
        </button>

        <div className="flex flex-1 items-center justify-around gap-1">
          {RIGHT_NAV_LINKS.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-full px-1.5 py-1.5 text-[10px] text-muted-foreground transition-colors"
              activeProps={{
                className: "bg-primary font-semibold text-primary-foreground shadow-sm",
              }}
            >
              <l.icon className="size-4 shrink-0" />
              <span className="truncate">{l.label}</span>
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}

function InstagramRequired({ userId, onSignOut }: { userId: string; onSignOut: () => void }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const ig = cleanInstagram(value);
    if (!ig || !INSTAGRAM_RULE.test(ig)) {
      toast.error("Escribe un usuario de Instagram válido.");
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ instagram_handle: ig })
      .eq("id", userId);
    setBusy(false);
    if (error) {
      toast.error(
        error.code === "23505"
          ? "Esta cuenta de Instagram ya está registrada en la comunidad."
          : "No pudimos guardar tu Instagram.",
      );
      return;
    }
    toast.success("¡Listo! Gracias.");
    queryClient.invalidateQueries({ queryKey: ["me"] });
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-5">
      <form onSubmit={save} className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/70 p-6">
        <h1 className="text-2xl font-bold">Falta tu Instagram</h1>
        <p className="text-sm text-muted-foreground">
          Para seguir en la comunidad necesitamos tu cuenta de Instagram. Así los admins saben quién forma parte del grupo.
        </p>
        <div className="space-y-2">
          <Label htmlFor="ig-required">Cuenta de Instagram</Label>
          <Input
            id="ig-required"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="@tu_usuario"
            autoCapitalize="none"
          />
        </div>
        <Button type="submit" disabled={busy} className="w-full rounded-full bg-dream">
          Guardar
        </Button>
        <Button type="button" variant="ghost" className="w-full" onClick={onSignOut}>
          Cerrar sesión
        </Button>
      </form>
    </div>
  );
}
