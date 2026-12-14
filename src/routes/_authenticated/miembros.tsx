import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { LayoutGrid, LogOut, Megaphone, Shield, UserRound, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Logo, Totems } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INSTAGRAM_RULE, cleanInstagram } from "@/lib/dreamy";
import { applyTheme, useThemes } from "@/lib/branding";
import { AvisosModal } from "@/components/dreamy/avisos-modal";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
  },
  component: Layout,
});

function Layout() {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: themes } = useThemes();
  const [avisosOpen, setAvisosOpen] = useState(false);

  const themeId = me?.profile.theme_id;
  const theme = themes?.find((t) => t.id === themeId);
  useEffect(() => {
    applyTheme(theme);
    return () => applyTheme(null);
  }, [theme]);

  // Contador de solicitudes pendientes para admins
  const { data: pendingCount = 0 } = useQuery({
    queryKey: ["pending-count"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("profiles")
        .select("*", { count: "exact", head: true })
        .eq("membership_status", "pending");
      if (error) return 0;
      return count || 0;
    },
    enabled: !!me?.isAdmin,
    refetchInterval: 15000,
  });

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  // 1. Pantalla de cuenta baneada
  if (me?.profile.is_banned) {
    return (
      <div className="flex min-h-screen items-center justify-center px-5">
        <div className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/70 p-6 text-center">
          <h1 className="text-2xl font-bold">Tu cuenta ha sido suspendida</h1>
          <p className="text-muted-foreground">Motivo: {me.profile.ban_reason}</p>
          <Button onClick={signOut} className="w-full rounded-full">Cerrar sesión</Button>
        </div>
      </div>
    );
  }

  // 2. Pantalla de solicitud rechazada
  if (!me?.isAdmin && (me?.profile as any)?.membership_status === "rejected") {
    return (
      <div className="flex min-h-screen items-center justify-center px-5">
        <div className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/70 p-6 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <Megaphone className="size-6" />
          </div>
          <h1 className="text-xl font-bold">Solicitud no aprobada</h1>
          <p className="text-sm text-muted-foreground">
            Intenta de nuevo en 24 horas, por ahora ponte en contacto con los administradores mediante Instagram.
          </p>
          <Button onClick={signOut} variant="outline" className="w-full rounded-full">
            Cerrar sesión
          </Button>
        </div>
      </div>
    );
  }

  // 3. Pantalla de solicitud pendiente para nuevos miembros
  if (!me?.isAdmin && (me?.profile as any)?.membership_status === "pending") {
    return (
      <div className="flex min-h-screen items-center justify-center px-5">
        <div className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/70 p-6 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Megaphone className="size-6" />
          </div>
          <h1 className="text-xl font-bold">Solicitud en revisión</h1>
          <p className="text-sm text-muted-foreground">
            Tu solicitud de ingreso está siendo revisada por los administradores. En cuanto sea aceptada podrás acceder a la comunidad.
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

  const links = [
    { to: "/retos" as const, label: "Retos", icon: LayoutGrid },
    { to: "/miembros" as const, label: "Miembros", icon: Users },
    { to: "/perfil" as const, label: "Perfil", icon: UserRound },
  ];

  return (
    <div className="min-h-screen pb-24 sm:pb-8">
      <header className="sticky top-0 z-20 border-b bg-background/70 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/retos">
            <Logo className="text-lg" />
          </Link>
          <nav className="hidden items-center gap-1 sm:flex">
            {links.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                className="rounded-full px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
                activeProps={{ className: "bg-secondary text-foreground" }}
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            {/* Botón de megáfono para la zona de avisos */}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setAvisosOpen(true)}
              aria-label="Zona de avisos"
              className="relative"
            >
              <Megaphone className="size-4" />
              {me?.isAdmin && pendingCount > 0 && (
                <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-destructive animate-pulse" />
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
            <Button variant="ghost" size="icon" onClick={signOut} aria-label="Cerrar sesión">
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>

      <AvisosModal
        open={avisosOpen}
        onOpenChange={setAvisosOpen}
        isAdmin={me?.isAdmin}
      />

      <nav className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t bg-background/90 py-2 backdrop-blur sm:hidden">
        {links.map((l) => (
          <Link
            key={l.to}
            to={l.to}
            className="flex flex-col items-center gap-0.5 px-4 py-1 text-xs text-muted-foreground"
            activeProps={{ className: "text-primary" }}
          >
            <l.icon className="size-5" />
            {l.label}
          </Link>
        ))}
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
