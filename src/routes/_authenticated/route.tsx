import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Compass, Home, LayoutGrid, Megaphone, MessageCircle, Shield, UserRound, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Logo, Totems } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INSTAGRAM_RULE, cleanInstagram } from "@/lib/dreamy";
import { applyTheme, useThemes } from "@/lib/branding";
import { AvisosModal } from "@/components/dreamy/avisos-modal";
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

const MAIN_NAV_LINKS = [
  { to: "/principal" as const, label: "Principal", icon: Home },
  { to: "/moore" as const, label: "Moore", icon: Compass },
  { to: "/retos" as const, label: "Retos", icon: LayoutGrid },
  { to: "/miembros" as const, label: "Miembros", icon: Users },
  { to: "/mensajes" as const, label: "Mensajes", icon: MessageCircle },
  { to: "/perfil" as const, label: "Perfil", icon: UserRound },
];

function Layout() {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { data: themes } = useThemes();

  const [avisosOpen, setAvisosOpen] = useState(false);
  const [hasUnreadAvisos, setHasUnreadAvisos] = useState(false);
  const [navStyle, setNavStyle] = useState<NavStyle>(() => getStoredNavStyle());

  // Estado de transición horizontal en <main>
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [routeAnim, setRouteAnim] = useState<"idle" | "exit-left" | "exit-right" | "enter-left" | "enter-right">("idle");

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

  // Consulta ligera de solicitudes pendientes para administradores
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

  // Consulta de la fecha del aviso más reciente para detectar novedades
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

  // Detecta si hay avisos sin leer comparando con localStorage
  useEffect(() => {
    if (!latestAnnouncement) return;
    const lastSeen = Number(localStorage.getItem("dreamy_last_seen_aviso") || "0");
    if (latestAnnouncement > lastSeen) {
      setHasUnreadAvisos(true);
    }
  }, [latestAnnouncement]);

  // Suaviza la entrada al cambiar de ruta
  useEffect(() => {
    setRouteAnim((prev) => (prev === "exit-left" ? "enter-right" : prev === "exit-right" ? "enter-left" : "idle"));
    const timer = setTimeout(() => setRouteAnim("idle"), 190);
    return () => clearTimeout(timer);
  }, [pathname]);

  function handleOpenAvisos() {
    setAvisosOpen(true);
    setHasUnreadAvisos(false);
    localStorage.setItem("dreamy_last_seen_aviso", Date.now().toString());
  }

  const themeId = me?.profile.theme_id;
  const theme = themes?.find((t) => t.id === themeId);
  useEffect(() => {
    applyTheme(theme);
    return () => applyTheme(null);
  }, [theme]);

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  // Dentro de una conversación específica (/mensajes/:conversationId) se oculta el layout global y se desactiva el swipe lateral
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
    if (avisosOpen || isInsideChatRoom || e.touches.length !== 1) {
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

  // 1. Bloqueo por baneo
  if (me?.profile.is_banned) {
    return (
      <div className="flex min-h-screen items-center justify-center px-5">
        <div className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/70 p-6 text-center">
          <h1 className="text-2xl font-bold">Tu cuenta ha sido suspendida</h1>
          <p className="text-muted-foreground">Motivo: {me.profile.ban_reason || "Infracción de normas"}</p>
          <Button onClick={signOut} className="w-full rounded-full">Cerrar sesión</Button>
        </div>
      </div>
    );
  }

  // 2. Bloqueo por solicitud rechazada
  if ((me?.profile as any)?.membership_status === "rejected") {
    return (
      <div className="flex min-h-screen items-center justify-center px-5">
        <div className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/70 p-6 text-center">
          <h1 className="text-2xl font-bold">Solicitud no aprobada</h1>
          <p className="text-sm text-muted-foreground">
            Intenta de nuevo en 24 horas, por ahora ponte en contacto con los administradores mediante Instagram.
          </p>
          <Button onClick={signOut} className="w-full rounded-full">Cerrar sesión</Button>
        </div>
      </div>
    );
  }

  // 3. Bloqueo por solicitud en revisión
  if ((me?.profile as any)?.membership_status === "pending" && !me?.isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center px-5">
        <div className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/70 p-6 text-center">
          <h1 className="text-2xl font-bold">Solicitud en revisión</h1>
          <p className="text-sm text-muted-foreground">
            Tu cuenta está pendiente de aprobación por los administradores. En cuanto sea validada podrás ingresar a los retos y actividades.
          </p>
          <Button onClick={signOut} variant="outline" className="w-full rounded-full">Cerrar sesión</Button>
        </div>
      </div>
    );
  }

  // 4. Bloqueo por falta de Instagram
  if (me && !me.profile.instagram_handle) {
    return <InstagramRequired userId={me.profile.id} onSignOut={signOut} />;
  }

  // Vista dedicada sin barra superior ni barra inferior cuando se abre un chat individual/grupal/avisos
  if (isInsideChatRoom) {
    return (
      <div className="min-h-dvh bg-background text-foreground">
        <Outlet />
        <AvisosModal
          open={avisosOpen}
          onOpenChange={setAvisosOpen}
          isAdmin={me?.isAdmin}
        />
      </div>
    );
  }

  const showNotificationDot = hasUnreadAvisos || (Boolean(me?.isAdmin) && pendingCount > 0);
  const isBubble = navStyle === "bubble";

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
    <div className={cn("min-h-screen overflow-x-clip sm:pb-8", isBubble ? "pb-28" : "pb-24")}>
      <header className="sticky top-0 z-20 border-b bg-background/70 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/principal" className="shrink-0">
            <Logo className="whitespace-nowrap text-lg" />
          </Link>
          <nav className="hidden items-center gap-1 sm:flex">
            {MAIN_NAV_LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                className="rounded-full px-3.5 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
                activeProps={{ className: "bg-secondary text-foreground" }}
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            {/* Botón de Megáfono con punto rojo si hay mensajes o solicitudes nuevas */}
            <Button
              variant="ghost"
              size="icon"
              onClick={handleOpenAvisos}
              className="relative"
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
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
                activeProps={{ className: "bg-secondary text-foreground" }}
              >
                <Shield className="size-4" />
                <span className="hidden sm:inline">Admin</span>
              </Link>
            )}
            {me && <Totems value={me.profile.totems} />}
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

      <AvisosModal
        open={avisosOpen}
        onOpenChange={setAvisosOpen}
        isAdmin={me?.isAdmin}
      />

      {isBubble ? (
        <nav
          aria-label="Navegación inferior"
          className="fixed inset-x-3 bottom-4 z-20 mx-auto flex max-w-lg items-center justify-around rounded-full border bg-background/85 px-1.5 py-1.5 shadow-xl backdrop-blur-md sm:hidden"
        >
          {MAIN_NAV_LINKS.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="flex flex-1 flex-col items-center gap-0.5 rounded-full px-1.5 py-1.5 text-[10px] text-muted-foreground transition-colors"
              activeProps={{ className: "bg-secondary font-medium text-primary" }}
            >
              <l.icon className="size-4" />
              <span className="truncate">{l.label}</span>
            </Link>
          ))}
        </nav>
      ) : (
        <nav
          aria-label="Navegación inferior"
          className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t bg-background/90 py-2 backdrop-blur sm:hidden"
        >
          {MAIN_NAV_LINKS.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="flex flex-col items-center gap-0.5 px-1.5 py-1 text-[10px] text-muted-foreground"
              activeProps={{ className: "text-primary" }}
            >
              <l.icon className="size-4" />
              <span className="truncate">{l.label}</span>
            </Link>
          ))}
        </nav>
      )}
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
    const { error } = await supabase.from("profiles").update({ instagram_handle: ig }).eq("id", userId);
    setBusy(false);
    if (error) {
      toast.error(error.code === "23505" ? "Esta cuenta de Instagram ya está registrada en la comunidad." : "No pudimos guardar tu Instagram.");
      return;
    }
    toast.success("¡Listo! Gracias.");
    queryClient.invalidateQueries({ queryKey: ["me"] });
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-5">
      <form onSubmit={save} className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/70 p-6">
        <h1 className="text-2xl font-bold">Falta tu Instagram</h1>
        <p className="text-sm text-muted-foreground">Para seguir en la comunidad necesitamos tu cuenta de Instagram. Así los admins saben quién forma parte del grupo.</p>
        <div className="space-y-2">
          <Label htmlFor="ig-required">Cuenta de Instagram</Label>
          <Input id="ig-required" value={value} onChange={(e) => setValue(e.target.value)} placeholder="@tu_usuario" autoCapitalize="none" />
        </div>
        <Button type="submit" disabled={busy} className="w-full rounded-full bg-dream">Guardar</Button>
        <Button type="button" variant="ghost" className="w-full" onClick={onSignOut}>Cerrar sesión</Button>
      </form>
    </div>
  );
}
