import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Gamepad2, HeartHandshake, Info, Instagram, ShieldCheck, Sparkles, Trophy, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo, TotemIcon } from "@/components/dreamy/brand";

export const Route = createFileRoute("/_authenticated/acerca")({
  head: () => ({
    meta: [
      { title: "Acerca de la comunidad — Dreamy & Artist" },
      { name: "description", content: "Conoce las reglas, el sistema de totems y el espíritu de Dreamy & Artist." },
      { property: "og:title", content: "Acerca de la comunidad — Dreamy & Artist" },
      { property: "og:description", content: "Conoce las reglas, el sistema de totems y el espíritu de Dreamy & Artist." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AcercaPage,
});

function AcercaPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-8">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" className="rounded-full" aria-label="Volver">
          <Link to="/principal">
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <h1 className="font-display text-2xl font-bold">Acerca de la comunidad</h1>
      </div>

      <section className="space-y-4 rounded-3xl border bg-card/80 p-6 backdrop-blur">
        <Logo className="text-2xl" />
        <p className="text-sm leading-relaxed text-muted-foreground">
          Dreamy &amp; Artist es un espacio creado para compartir arte, participar en retos creativos,
          descubrir inspiración y crecer junto a otros artistas en un ambiente amigable y seguro.
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button asChild variant="secondary" size="sm" className="rounded-full">
            <Link to="/retos">
              <Trophy className="mr-1.5 size-4" />
              Ver retos
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="rounded-full">
            <Link to="/retos" search={{ tab: "actividades" }}>
              <Gamepad2 className="mr-1.5 size-4" />
              Actividades
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="rounded-full">
            <Link to="/miembros">
              <Users className="mr-1.5 size-4" />
              Miembros
            </Link>
          </Button>
        </div>
      </section>

      <section className="space-y-3 rounded-3xl border bg-card/80 p-6 backdrop-blur">
        <div className="flex items-center gap-2 font-display text-lg font-semibold">
          <Sparkles className="size-4 text-primary" />
          <h2>¿Cómo funcionan los Dreamy totems?</h2>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Los <span className="inline-flex items-center gap-1 font-medium text-foreground"><TotemIcon /> Dreamy totems</span>{" "}
          reconocen tu constancia y participación dentro de la comunidad.
        </p>
        <ul className="space-y-2 text-sm text-muted-foreground">
          <li className="flex items-start gap-2">
            <Trophy className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>Completa retos diarios, semanales o mensuales para ganar recompensas.</span>
          </li>
          <li className="flex items-start gap-2">
            <Gamepad2 className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>Participa en actividades y minijuegos desde el menú central.</span>
          </li>
          <li className="flex items-start gap-2">
            <Info className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>Tu saldo e historial de movimientos siempre están visibles en tu Perfil.</span>
          </li>
        </ul>
      </section>

      <section className="space-y-3 rounded-3xl border bg-card/80 p-6 backdrop-blur">
        <div className="flex items-center gap-2 font-display text-lg font-semibold">
          <ShieldCheck className="size-4 text-primary" />
          <h2>Reglas de convivencia</h2>
        </div>
        <ul className="space-y-2 text-sm text-muted-foreground">
          <li>• Respeta a todos los miembros y ofrece críticas constructivas cuando se soliciten.</li>
          <li>• Comparte únicamente contenido propio o da crédito explícito al autor original.</li>
          <li>• Mantén tu usuario de Instagram real y actualizado para la seguridad del grupo.</li>
          <li>• No se permite spam, acoso ni saltarse las normas de administración.</li>
        </ul>
      </section>

      <section className="space-y-3 rounded-3xl border bg-card/80 p-6 backdrop-blur">
        <div className="flex items-center gap-2 font-display text-lg font-semibold">
          <HeartHandshake className="size-4 text-primary" />
          <h2>Contacto y administración</h2>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">
          ¿Tienes dudas, sugerencias o necesitas ayuda? Escribe al equipo de administración mediante Instagram o
          revisa el canal de Avisos en la parte superior.
        </p>
        {/* Cambia la URL por el Instagram oficial de la comunidad cuando lo desees */}
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <a href="https://www.instagram.com/" target="_blank" rel="noreferrer">
            <Instagram className="mr-1.5 size-4" />
            Instagram de la comunidad
          </a>
        </Button>
      </section>
    </div>
  );
}
