import { useEffect, useState } from "react";
import { Bell, Download, KeyRound, MailCheck, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INTERNAL_EMAIL_DOMAIN } from "@/lib/dreamy";
import { useMe } from "@/lib/session";

const NOTIF_PREF_KEY = "dreamy_notifications_enabled";
const MIN_PASSWORD_LENGTH = 8;

export function ProfileSecuritySettings() {
  const { data: me } = useMe();

  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updatingPass, setUpdatingPass] = useState(false);
  const [sendingRecovery, setSendingRecovery] = useState(false);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem(NOTIF_PREF_KEY) === "true";
    const granted = typeof Notification !== "undefined" && Notification.permission === "granted";
    setNotificationsEnabled(saved && granted);
  }, []);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (!cancelled) {
        setAccountEmail(data.user?.email ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const hasRealEmail =
    Boolean(accountEmail) && !accountEmail!.toLowerCase().endsWith(`@${INTERNAL_EMAIL_DOMAIN}`);

  async function handleToggleNotifications() {
    if (notificationsEnabled) {
      localStorage.setItem(NOTIF_PREF_KEY, "false");
      setNotificationsEnabled(false);
      toast.success("Notificaciones desactivadas en este dispositivo");
      return;
    }

    if (typeof Notification === "undefined") {
      toast.error("Este navegador no soporta notificaciones push.");
      return;
    }

    const permission =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();

    if (permission === "granted") {
      localStorage.setItem(NOTIF_PREF_KEY, "true");
      setNotificationsEnabled(true);
      toast.success("¡Notificaciones activadas!");
    } else {
      localStorage.setItem(NOTIF_PREF_KEY, "false");
      setNotificationsEnabled(false);
      toast.error("Permiso de notificaciones denegado en el navegador.");
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      toast.error(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Las contraseñas no coinciden.");
      return;
    }

    setUpdatingPass(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Contraseña actualizada correctamente.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudo cambiar la contraseña.");
    } finally {
      setUpdatingPass(false);
    }
  }

  function handleDownloadBackup() {
    if (!me) return;
    const backupPayload = {
      exportedAt: new Date().toISOString(),
      app: "Dreamy & Artist",
      profile: {
        id: me.profile.id,
        username: me.profile.username,
        display_name: me.profile.display_name,
        bio: me.profile.bio,
        totems: me.profile.totems,
        socials: me.profile.socials,
      },
    };

    const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `respaldo-dreamy-${me.profile.username}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Respaldo de tu cuenta descargado.");
  }

  async function handleSendRecoveryEmail() {
    if (!hasRealEmail || !accountEmail) {
      toast.error("Aún no tienes un correo real vinculado para recuperación.");
      return;
    }

    setSendingRecovery(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(accountEmail, {
        redirectTo: `${window.location.origin}/auth`,
      });
      if (error) throw error;
      toast.success(`Enviamos un enlace de recuperación a ${accountEmail}.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudo enviar el correo.");
    } finally {
      setSendingRecovery(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Notificaciones */}
      <section className="rounded-3xl border bg-card/70 p-6 backdrop-blur">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Bell className="size-4 text-primary" />
              Notificaciones
            </h2>
            <p className="text-xs text-muted-foreground">
              Activa avisos para retos, aprobaciones y actividad de la comunidad.
            </p>
          </div>
          <Button
            type="button"
            variant={notificationsEnabled ? "default" : "outline"}
            onClick={handleToggleNotifications}
            className="rounded-full"
          >
            {notificationsEnabled ? "Activadas" : "Activar"}
          </Button>
        </div>
      </section>

      {/* Seguridad: Cambiar contraseña */}
      <section className="rounded-3xl border bg-card/70 p-6 backdrop-blur">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <ShieldCheck className="size-4 text-primary" />
          Seguridad y contraseña
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Usa una contraseña de al menos {MIN_PASSWORD_LENGTH} caracteres que no repitas en otros sitios.
        </p>

        <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="new-password">Nueva contraseña</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres`}
              minLength={MIN_PASSWORD_LENGTH}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirm-password">Confirmar nueva contraseña</Label>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repite la nueva contraseña"
              minLength={MIN_PASSWORD_LENGTH}
            />
          </div>

          <Button
            type="submit"
            disabled={updatingPass || !newPassword}
            className="rounded-full bg-dream"
          >
            <KeyRound className="mr-2 size-4" />
            {updatingPass ? "Actualizando…" : "Cambiar contraseña"}
          </Button>
        </form>
      </section>

      {/* Respaldo de cuenta */}
      <section className="rounded-3xl border bg-card/70 p-6 backdrop-blur">
        <h2 className="text-lg font-semibold">Respaldar cuenta</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {hasRealEmail
            ? "Guarda una copia local de tus datos de perfil y totems o envía un enlace de recuperación a tu correo."
            : "Guarda una copia local de tus datos de perfil y totems. Tu cuenta usa solo usuario y contraseña, por lo que no hay un correo real para enlaces de recuperación."}
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={handleDownloadBackup}
            className="rounded-full"
          >
            <Download className="mr-2 size-4" />
            Descargar respaldo (.json)
          </Button>

          {hasRealEmail && (
            <Button
              type="button"
              variant="outline"
              disabled={sendingRecovery}
              onClick={handleSendRecoveryEmail}
              className="rounded-full"
            >
              <MailCheck className="mr-2 size-4" />
              {sendingRecovery ? "Enviando…" : "Enviar enlace de recuperación"}
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}
