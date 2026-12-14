import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Eye, EyeOff } from "lucide-react";
import { Logo } from "@/components/dreamy/brand";
import { INSTAGRAM_RULE, cleanInstagram, normalizeUsername, usernameToEmail, validateUsername } from "@/lib/dreamy";
import { notifyAdminsNewMemberFn } from "@/lib/push-server";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Dreamy & Artist" },
      { name: "description", content: "Inicia sesión o crea tu cuenta con un nombre de usuario." },
      { property: "og:title", content: "Entrar — Dreamy & Artist" },
      { property: "og:description", content: "Inicia sesión o crea tu cuenta con un nombre de usuario." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [instagram, setInstagram] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const err = validateUsername(username);
    if (err) {
      toast.error(err);
      return;
    }
    if (password.length < 6) {
      toast.error("La contraseña debe tener al menos 6 caracteres.");
      return;
    }
    const ig = cleanInstagram(instagram);
    if (mode === "signup") {
      if (!ig) {
        toast.error("Tu cuenta de Instagram es obligatoria para entrar a la comunidad.");
        return;
      }
      if (!INSTAGRAM_RULE.test(ig)) {
        toast.error("Ese usuario de Instagram no es válido.");
        return;
      }
      const { data: free } = await supabase.rpc("instagram_available", { _handle: ig });
      if (free === false) {
        toast.error("Esta cuenta de Instagram ya está registrada en la comunidad.");
        return;
      }
    }
    setBusy(true);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("dreamy_remember_me", rememberMe ? "true" : "false");
    }
    const email = usernameToEmail(username);
    if (mode === "signup") {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { username: normalizeUsername(username), instagram: ig } },
      });
      if (error) {
        setBusy(false);
        toast.error(
          error.message.toLowerCase().includes("registered")
            ? "Ese nombre de usuario ya está en uso."
            : error.message.toLowerCase().includes("weak")
              ? "Esa contraseña es muy común. Elige una más segura."
              : "No pudimos crear tu cuenta. Intenta de nuevo.",
        );
        return;
      }

      toast.success("¡Bienvenida/o a Dreamy & Artist!");

      try {
        await notifyAdminsNewMemberFn({
          data: {
            username: normalizeUsername(username),
            instagram: ig,
          },
        });
      } catch (err) {
        console.error("Error push admin:", err);
      }

      setBusy(false);
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) {
        toast.error("Usuario o contraseña incorrectos.");
        return;
      }
    }
    navigate({ to: "/retos", replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5 py-10">
      <Link to="/" className="mb-8">
        <Logo />
      </Link>
      <div className="w-full max-w-sm rounded-3xl border bg-card/70 p-6 shadow-glow backdrop-blur">
        <Tabs value={mode} onValueChange={(v) => setMode(v as "login" | "signup")}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="login">Iniciar sesión</TabsTrigger>
            <TabsTrigger value="signup">Crear cuenta</TabsTrigger>
          </TabsList>
        </Tabs>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border-border accent-primary"
            />
            <span>Mantener sesión iniciada</span>
          </label>
          <div className="space-y-2">
            <Label htmlFor="username">Nombre de usuario</Label>
            <Input id="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="luna.artista" />
          </div>
          {mode === "signup" && (
            <div className="space-y-2">
              <Label htmlFor="instagram">Cuenta de Instagram</Label>
              <Input id="instagram" value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@tu_usuario" autoCapitalize="none" />
              <p className="text-xs text-muted-foreground">Obligatoria: así los admins saben quién se une a la comunidad.</p>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="password">Contraseña</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPw ? "text" : "password"}
                className="pr-11"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? "Ocultar contraseña" : "Mostrar contraseña"}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
              >
                {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>
          <Button type="submit" disabled={busy} className="w-full rounded-full bg-dream">
            {busy ? "Un momento…" : mode === "login" ? "Entrar" : "Crear mi cuenta"}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            No pedimos correo, teléfono ni datos personales. Guarda bien tu contraseña: no se puede recuperar por correo.
          </p>
        </form>
      </div>
    </div>
  );
}
