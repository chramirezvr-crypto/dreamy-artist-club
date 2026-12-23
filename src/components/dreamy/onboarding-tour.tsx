import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Compass,
  MessageCircle,
  Palette,
  Trophy,
  User,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type TourStep = {
  id: string;
  title: string;
  body: string;
  icon: "welcome" | "board" | "members" | "messages" | "profile" | "customize" | "push";
  isPushStep?: boolean;
};

const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "Bienvenida a Dreamy & Artist",
    body: "Un recorrido rápido para ubicar cada sección de la comunidad antes de empezar.",
    icon: "welcome",
  },
  {
    id: "board",
    title: "Principal y Retos",
    body: "En Principal ves el pulso de la comunidad. En Retos confirmas participación, subes entregas y en Actividades juegas minijuegos para ganar totems.",
    icon: "board",
  },
  {
    id: "members",
    title: "Miembros",
    body: "Explora a las demás artistas de la comunidad, revisa sus perfiles públicos y sigue su actividad.",
    icon: "members",
  },
  {
    id: "messages",
    title: "Mensajes",
    body: "Coordina intercambios, dudas o colaboraciones directas dentro de la plataforma.",
    icon: "messages",
  },
  {
    id: "profile",
    title: "Perfil y Personalización",
    body: "Desde tu Perfil y Ajustes puedes editar tus datos, revisar tu saldo de totems y cambiar temas o acentos visuales de la app.",
    icon: "customize",
  },
  {
    id: "push",
    title: "Activar notificaciones",
    body: "Recibe avisos de nuevos retos, revisiones de entrega y novedades de la comunidad.",
    icon: "push",
    isPushStep: true,
  },
];

function StepIcon({ icon }: { icon: TourStep["icon"] }) {
  const cls = "size-5 text-primary";
  switch (icon) {
    case "board":
      return <Trophy className={cls} />;
    case "members":
      return <Users className={cls} />;
    case "messages":
      return <MessageCircle className={cls} />;
    case "profile":
      return <User className={cls} />;
    case "customize":
      return <Palette className={cls} />;
    case "push":
      return <Bell className={cls} />;
    default:
      return <Compass className={cls} />;
  }
}

export function OnboardingTourModal({
  open,
  onClose,
  onComplete,
  onEnableNotifications,
  onRemindLater,
  enablingPush = false,
}: {
  open: boolean;
  onClose: () => void;
  onComplete: () => void;
  onEnableNotifications: () => Promise<boolean> | boolean;
  onRemindLater: () => void;
  enablingPush?: boolean;
}) {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (open) setStepIndex(0);
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const step = TOUR_STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = Boolean(step.isPushStep);

  async function handleEnablePush() {
    const ok = await onEnableNotifications();
    if (ok) {
      onComplete();
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={step.title}
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2">
            <div className="grid size-9 place-items-center rounded-2xl bg-primary/15">
              <StepIcon icon={step.icon} />
            </div>
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              Paso {stepIndex + 1} de {TOUR_STEPS.length}
            </span>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Cerrar guía"
            onClick={onClose}
            className="rounded-full"
          >
            <X className="size-4" />
          </Button>
        </div>

        <div className="space-y-3 px-5 py-6">
          <h2 className="text-xl font-bold">{step.title}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">{step.body}</p>

          <div className="flex items-center gap-1.5 pt-2">
            {TOUR_STEPS.map((s, idx) => (
              <span
                key={s.id}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-colors",
                  idx <= stepIndex ? "bg-primary" : "bg-secondary",
                )}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t bg-secondary/30 px-5 py-4">
          {!isLast ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={isFirst}
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="rounded-full"
              >
                <ChevronLeft className="mr-1 size-4" />
                Atrás
              </Button>

              <Button
                type="button"
                onClick={() => setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                className="rounded-full bg-dream"
              >
                Siguiente
                <ChevronRight className="ml-1 size-4" />
              </Button>
            </>
          ) : (
            <div className="flex w-full flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                disabled={enablingPush}
                onClick={() => {
                  onRemindLater();
                  onComplete();
                }}
                className="flex-1 rounded-full"
              >
                Recordar más tarde
              </Button>
              <Button
                type="button"
                disabled={enablingPush}
                onClick={handleEnablePush}
                className="flex-1 rounded-full bg-dream"
              >
                {enablingPush ? "Activando…" : "Activar notificaciones"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function NotificationReminderModal({
  open,
  onEnableNotifications,
  onRemindLater,
  enablingPush = false,
}: {
  open: boolean;
  onEnableNotifications: () => Promise<boolean> | boolean;
  onRemindLater: () => void;
  enablingPush?: boolean;
}) {
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recordatorio de notificaciones"
      className="fixed inset-0 z-[1190] flex items-end justify-center bg-black/65 p-4 backdrop-blur-xs sm:items-center"
    >
      <div className="w-full max-w-sm space-y-4 rounded-3xl border bg-card p-5 text-card-foreground shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary/15">
            <Bell className="size-5 text-primary" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold">Activa tus notificaciones</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Aún no las tienes activas. Te avisaremos cuando haya nuevos retos, respuestas o recompensas.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            disabled={enablingPush}
            onClick={onRemindLater}
            className="flex-1 rounded-full"
          >
            Recordar más tarde
          </Button>
          <Button
            type="button"
            disabled={enablingPush}
            onClick={onEnableNotifications}
            className="flex-1 rounded-full bg-dream"
          >
            {enablingPush ? "Activando…" : "Activar notificaciones"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
