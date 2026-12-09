import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CalendarHeart, ShieldCheck, Trophy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/dreamy/brand";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dreamy & Artist — Comunidad artística" },
      { name: "description", content: "Únete a retos diarios, semanales y mensuales y gana Dreamy totems." },
      { property: "og:title", content: "Dreamy & Artist" },
      { property: "og:description", content: "Retos artísticos y Dreamy totems para nuestra comunidad." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const features = [
  { icon: CalendarHeart, title: "Retos que inspiran", text: "Actividades diarias, semanales y mensuales para crear sin parar." },
  { icon: Trophy, title: "Dreamy totems", text: "Gana totems al participar y mira cada movimiento en tu historial." },
  { icon: ShieldCheck, title: "Privacidad primero", text: "Solo un nombre de usuario y contraseña. Sin correo ni teléfono." },
];

function Index() {
  const navigate = useNavigate();
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;

    async function checkAuth() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!active) return;

      if (session) {
        navigate({ to: "/retos", replace: true });
        return;
      }

      setCheckingSession(false);
    }

    checkAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session) {
        navigate({ to: "/retos", replace: true });
      } else {
        setCheckingSession(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [navigate]);

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center px-5 text-sm text-muted-foreground">
        Cargando tu sesión…
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-5">
      <header className="flex items-center justify-between py-6">
        <Logo />
        <Button asChild variant="ghost">
          <Link to="/auth">Entrar</Link>
        </Button>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center py-16 text-center">
        <p className="mb-4 rounded-full border px-4 py-1 text-sm text-muted-foreground">✦ Comunidad artística ✦</p>
        <h1 className="max-w-3xl text-5xl font-bold leading-tight sm:text-7xl">
          Donde los sueños <em className="text-primary">se dibujan</em>
        </h1>
        <p className="mt-6 max-w-xl text-lg text-muted-foreground">
          Participa en retos, confirma tu asistencia a actividades y colecciona Dreamy totems junto a otros artistas.
        </p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg" className="rounded-full bg-dream shadow-glow">
            <Link to="/auth">Unirme a la comunidad</Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="rounded-full">
            <Link to="/retos">Ver retos</Link>
          </Button>
        </div>
        <div className="mt-20 grid w-full gap-4 sm:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="rounded-2xl border bg-card/60 p-6 text-left backdrop-blur">
              <f.icon className="mb-3 size-6 text-primary" />
              <h3 className="text-lg font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
