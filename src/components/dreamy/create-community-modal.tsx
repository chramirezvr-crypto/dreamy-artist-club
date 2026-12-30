import { Lock, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function canCreateCommunities(
  me?: {
    isOwner?: boolean;
    isAdmin?: boolean;
    profile?: Record<string, unknown> | null;
  } | null,
): boolean {
  if (!me) return false;
  if (me.isOwner || me.isAdmin) return true;
  return Boolean(me.profile?.is_beta_tester);
}

export function CreateCommunityModal({
  open,
  onOpenChange,
  allowed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allowed: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm rounded-3xl">
        <DialogHeader className="items-center text-center">
          <span className="mb-1 grid size-12 place-items-center rounded-2xl bg-primary/15 text-primary">
            {allowed ? <Sparkles className="size-6" /> : <Lock className="size-6" />}
          </span>
          <DialogTitle className="font-display text-xl">
            {allowed ? "Editor de comunidades en preparación" : "Próximamente en beta"}
          </DialogTitle>
          <DialogDescription className="text-center text-sm">
            {allowed
              ? "Tu cuenta tiene permiso para crear comunidades. El asistente de creación estará disponible en la Fase 5 (pantalla de Comunidades)."
              : "La creación de nuevas comunidades está deshabilitada por ahora. Estamos afinando los últimos detalles y pronto se habilitará para beta testers y miembros autorizados."}
          </DialogDescription>
        </DialogHeader>
        <Button onClick={() => onOpenChange(false)} className="w-full rounded-full">
          Entendido
        </Button>
      </DialogContent>
    </Dialog>
  );
}
