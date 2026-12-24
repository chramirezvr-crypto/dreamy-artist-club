import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronDown,
  Download,
  FileCheck2,
  FolderKanban,
  HelpCircle,
  Maximize2,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { TotemIcon, Totems, UserAvatar } from "@/components/dreamy/brand";
import { BrandingAdmin } from "@/components/dreamy/branding-admin";
import {
  DEFAULT_MOD_PERMISSIONS,
  useMe,
  type ModeratorPermissions,
  type SystemRole,
} from "@/lib/session";
import {
  ACTIVITY_TYPES,
  STATUS_LABEL,
  TYPE_LABEL,
  formatDate,
  type Activity,
  type ActivityType,
  type ParticipationStatus,
  type Profile,
} from "@/lib/dreamy";
import { cn } from "@/lib/utils";

export type ActivityRepository = {
  id: string;
  label: string;
};

type ActivityEditable = Activity & {
  external_url?: string | null;
  image_url?: string | null;
  repositories?: ActivityRepository[] | null;
};

const MIN_HD_SIDE = 1080;
const REPO_STORAGE_PREFIX = "dreamy_activity_repos_";

const COLOR_SWATCHES = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#a855f7",
  "#ec4899",
  "#f43f5e",
  "#14b8a6",
  "#6366f1",
  "#e2e8f0",
];

function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lNorm - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h >= 0 && h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function IbisColorWheelPicker({
  value,
  onChange,
  label = "Rueda de color",
}: {
  value: string;
  onChange: (hex: string) => void;
  label?: string;
}) {
  const [hue, setHue] = useState(275);
  const [lightness, setLightness] = useState(55);
  const wheelRef = useRef<HTMLDivElement>(null);

  function pickFromWheel(clientX: number, clientY: number) {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    const normalizedHue = (angle + 90 + 360) % 360;
    const radius = Math.min(rect.width, rect.height) / 2;
    const dist = Math.min(radius, Math.hypot(dx, dy));
    const sat = Math.round((dist / radius) * 100);
    setHue(Math.round(normalizedHue));
    onChange(hslToHex(normalizedHue, Math.max(15, sat), lightness));
  }

  return (
    <div className="space-y-3 rounded-2xl border bg-background/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-semibold">{label}</Label>
        <div className="flex items-center gap-2">
          <span
            style={{ backgroundColor: value }}
            className="size-5 rounded-full border border-white/30 shadow-sm"
          />
          <Input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="h-8 w-24 font-mono text-xs"
            maxLength={7}
          />
        </div>
      </div>

      <div className="flex flex-col items-center gap-3 sm:flex-row">
        <div
          ref={wheelRef}
          role="slider"
          aria-label="Rueda cromática"
          aria-valuenow={hue}
          tabIndex={0}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pickFromWheel(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (e.buttons === 1) pickFromWheel(e.clientX, e.clientY);
          }}
          style={{
            background:
              "radial-gradient(circle, #ffffff 0%, transparent 68%), conic-gradient(from 0deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)",
          }}
          className="relative size-36 shrink-0 cursor-crosshair rounded-full border border-white/20 shadow-inner"
        />

        <div className="w-full flex-1 space-y-2.5">
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>Brillo</span>
              <span>{lightness}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={85}
              value={lightness}
              onChange={(e) => {
                const nextL = Number(e.target.value);
                setLightness(nextL);
                onChange(hslToHex(hue, 80, nextL));
              }}
              className="h-2 w-full cursor-pointer accent-primary"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {COLOR_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Color ${hex}`}
                onClick={() => onChange(hex)}
                style={{ backgroundColor: hex }}
                className={cn(
                  "size-6 rounded-full border transition-transform active:scale-90",
                  value.toLowerCase() === hex.toLowerCase()
                    ? "scale-110 border-white ring-2 ring-primary"
                    : "border-black/25",
                )}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function readStoredRepositories(activityId: string): ActivityRepository[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(`${REPO_STORAGE_PREFIX}${activityId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeStoredRepositories(activityId: string, repos: ActivityRepository[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`${REPO_STORAGE_PREFIX}${activityId}`, JSON.stringify(repos));
  } catch {
    // Ignorar errores de cuota
  }
}

function toSlug(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

async function resizeImageToMinHD(file: File): Promise<{ blob: Blob; ext: string; mime: string }> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecciona una imagen válida.");
  }

  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  const maxSide = Math.max(width, height);

  let targetWidth = width;
  let targetHeight = height;

  if (maxSide < MIN_HD_SIDE) {
    const scale = MIN_HD_SIDE / maxSide;
    targetWidth = Math.round(width * scale);
    targetHeight = Math.round(height * scale);
  } else if (maxSide > 1920) {
    const scale = 1920 / maxSide;
    targetWidth = Math.max(MIN_HD_SIDE, Math.round(width * scale));
    targetHeight = Math.max(MIN_HD_SIDE, Math.round(height * scale));
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("No se pudo redimensionar la imagen.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
  bitmap.close();

  const usePng = file.type === "image/png";
  const mime = usePng ? "image/png" : "image/jpeg";
  const ext = usePng ? "png" : "jpg";

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, mime, usePng ? undefined : 0.88);
  });
  if (!blob) throw new Error("No se pudo exportar la imagen.");

  return { blob, ext, mime };
}

function normalizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withProto);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("El enlace debe usar http:// o https://");
  }
  return parsed.toString();
}

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Administración — Dreamy & Artist" },
      { name: "description", content: "Panel de administración de la comunidad." },
      { property: "og:title", content: "Administración — Dreamy & Artist" },
      { property: "og:description", content: "Panel de administración de la comunidad." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
});

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) {
    return String((e as { message: unknown }).message);
  }
  return "Algo salió mal";
}

function AdminPage() {
  const { data: me, isLoading } = useMe();
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  if (isLoading) return <p className="text-muted-foreground">Cargando…</p>;
  if (!me?.isAdmin && !me?.isMod)
    return (
      <p className="rounded-2xl border p-10 text-center text-muted-foreground">
        Esta sección es solo para Owner, Administradores o Moderadores.
      </p>
    );

  return (
    <div>
      <div className="relative flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold sm:text-3xl sm:font-bold">Administración</h1>

        <div className="relative">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Opciones de Administración"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <MoreVertical className="size-5" />
          </Button>

          {menuOpen && (
            <div className="absolute right-0 z-30 mt-1.5 w-44 rounded-2xl border bg-card p-1.5 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setHelpOpen((prev) => !prev);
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
          <p>
            Gestiona retos, equipos, roles con @menciones, permisos de moderadores, miembros e identidad.
          </p>
          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            className="shrink-0 text-xs text-foreground underline-offset-2 hover:underline"
          >
            Cerrar
          </button>
        </div>
      )}

      <Tabs defaultValue="activities" className="mt-4">
        <TabsList className="flex w-full flex-nowrap justify-start overflow-x-auto pb-1 no-scrollbar">
          <TabsTrigger value="activities" className="shrink-0 whitespace-nowrap">
            Retos
          </TabsTrigger>
          <TabsTrigger value="teams" className="shrink-0 whitespace-nowrap">
            Equipos
          </TabsTrigger>
          <TabsTrigger value="roles" className="shrink-0 whitespace-nowrap">
            Roles
          </TabsTrigger>
          {me.isAdmin && (
            <>
              <TabsTrigger value="requests" className="shrink-0 whitespace-nowrap">
                Solicitudes
              </TabsTrigger>
              <TabsTrigger value="members" className="shrink-0 whitespace-nowrap">
                Miembros
              </TabsTrigger>
              <TabsTrigger value="bans" className="shrink-0 whitespace-nowrap">
                Banneos
              </TabsTrigger>
              <TabsTrigger value="brand" className="shrink-0 whitespace-nowrap">
                Identidad
              </TabsTrigger>
            </>
          )}
        </TabsList>

        <TabsContent value="activities">
          <ActivitiesAdmin />
        </TabsContent>
        <TabsContent value="teams">
          <TeamsAdmin myId={me.profile.id} canCreate={me.canManageAquelerres} />
        </TabsContent>
        <TabsContent value="roles">
          <CommunityRolesAdmin myId={me.profile.id} canCreate={me.canCreateCommunityRoles} />
        </TabsContent>
        {me.isAdmin && (
          <>
            <TabsContent value="requests">
              <RequestsAdmin />
            </TabsContent>
            <TabsContent value="members">
              <MembersAdmin myId={me.profile.id} banned={false} />
            </TabsContent>
            <TabsContent value="bans">
              <MembersAdmin myId={me.profile.id} banned />
            </TabsContent>
            <TabsContent value="brand">
              <BrandingAdmin />
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}

const card = "rounded-2xl border bg-card/70 p-4 backdrop-blur";

function TeamsAdmin({ myId, canCreate }: { myId: string; canCreate: boolean }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [colorHex, setColorHex] = useState("#22c55e");
  const [badgeUrl, setBadgeUrl] = useState("");
  const [description, setDescription] = useState("");

  const { data: list = [], isLoading } = useQuery({
    queryKey: ["admin-aquelarres"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("aquelarres")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const createTeam = useMutation({
    mutationFn: async () => {
      const cleanName = name.trim();
      if (!cleanName) throw new Error("Escribe el nombre del equipo.");
      const slug = toSlug(cleanName) || `equipo-${Date.now().toString(36)}`;
      const { error } = await supabase.from("aquelarres").insert({
        name: cleanName,
        slug,
        color_hex: colorHex || "#22c55e",
        badge_url: badgeUrl.trim() || null,
        description: description.trim() || null,
        owner_id: myId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Equipo creado");
      setName("");
      setBadgeUrl("");
      setDescription("");
      qc.invalidateQueries({ queryKey: ["admin-aquelarres"] });
      qc.invalidateQueries({ queryKey: ["aquelarres-list"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const deleteTeam = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("aquelarres").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Equipo eliminado");
      qc.invalidateQueries({ queryKey: ["admin-aquelarres"] });
      qc.invalidateQueries({ queryKey: ["aquelarres-list"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <div className="space-y-4">
      {canCreate ? (
        <form
          className={`${card} space-y-3`}
          onSubmit={(e) => {
            e.preventDefault();
            createTeam.mutate();
          }}
        >
          <p className="text-sm font-semibold">Crear nuevo equipo</p>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. GreenWolff"
          />
          <IbisColorWheelPicker
            value={colorHex}
            onChange={setColorHex}
            label="Color del equipo (ibis wheel)"
          />
          <Input
            value={badgeUrl}
            onChange={(e) => setBadgeUrl(e.target.value)}
            placeholder="URL de bandera / logo (opcional)"
          />
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descripción corta del equipo…"
            rows={2}
          />
          <Button type="submit" disabled={createTeam.isPending} className="rounded-full bg-dream">
            <Plus className="mr-1.5 size-4" />
            {createTeam.isPending ? "Creando…" : "Crear equipo"}
          </Button>
        </form>
      ) : (
        <p className="rounded-2xl border p-4 text-xs text-muted-foreground">
          Solo Owner y Administradores pueden crear equipos.
        </p>
      )}

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Cargando equipos…</p>
      ) : (
        <div className="space-y-2.5">
          {list.map((aq: Record<string, string>) => (
            <div key={aq.id} className={`${card} flex items-center justify-between gap-3`}>
              <div className="flex min-w-0 items-center gap-3">
                <span
                  style={{ backgroundColor: aq.color_hex || "#a855f7" }}
                  className="size-4 shrink-0 rounded-full"
                />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{aq.name}</p>
                  <p className="truncate text-xs text-muted-foreground">@{aq.slug}</p>
                </div>
              </div>
              {canCreate && (
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Eliminar equipo"
                  onClick={() => deleteTeam.mutate(aq.id)}
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CommunityRolesAdmin({ myId, canCreate }: { myId: string; canCreate: boolean }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [colorHex, setColorHex] = useState("#ec4899");

  const { data: roles = [], isLoading } = useQuery({
    queryKey: ["admin-community-roles"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("community_roles")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const createRole = useMutation({
    mutationFn: async () => {
      const cleanName = name.trim();
      if (!cleanName) throw new Error("Escribe el nombre del rol.");
      const slug = toSlug(cleanName) || `rol-${Date.now().toString(36)}`;
      const { error } = await supabase.from("community_roles").insert({
        name: cleanName,
        slug,
        color_hex: colorHex || "#ec4899",
        created_by: myId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Rol extra creado");
      setName("");
      qc.invalidateQueries({ queryKey: ["admin-community-roles"] });
      qc.invalidateQueries({ queryKey: ["community-roles-catalog"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const deleteRole = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("community_roles").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Rol eliminado");
      qc.invalidateQueries({ queryKey: ["admin-community-roles"] });
      qc.invalidateQueries({ queryKey: ["community-roles-catalog"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <div className="space-y-4">
      {canCreate ? (
        <form
          className={`${card} space-y-3`}
          onSubmit={(e) => {
            e.preventDefault();
            createRole.mutate();
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Concept Art, Animador"
          />
          <IbisColorWheelPicker
            value={colorHex}
            onChange={setColorHex}
            label="Color del rol (ibis wheel)"
          />
          <Button type="submit" disabled={createRole.isPending} className="rounded-full bg-dream">
            <Plus className="mr-1 size-4" /> Crear rol
          </Button>
        </form>
      ) : (
        <p className="rounded-2xl border p-4 text-xs text-muted-foreground">
          No tienes permiso activo para crear roles extra.
        </p>
      )}

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Cargando roles…</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {roles.map((r: Record<string, string>) => (
            <div
              key={r.id}
              style={{ borderColor: r.color_hex, color: r.color_hex }}
              className="inline-flex items-center gap-2 rounded-full border bg-card/80 px-3.5 py-1.5 text-xs font-medium"
            >
              <span>@{r.slug}</span>
              {canCreate && (
                <button
                  type="button"
                  aria-label={`Eliminar ${r.name}`}
                  onClick={() => deleteRole.mutate(r.id)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type RequestRow = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  instagram_handle?: string | null;
  membership_status?: string | null;
};

function RequestsAdmin() {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<"approved" | "rejected">("approved");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["admin-requests", subTab],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url, instagram_handle, membership_status")
        .eq("membership_status", subTab)
        .order("username", { ascending: true });
      if (error) throw error;
      return (data ?? []) as RequestRow[];
    },
  });

  const purgeUser = useMutation({
    mutationFn: async (targetUserId: string) => {
      const { error: fnErr } = await supabase.functions.invoke("delete-user-completely", {
        body: { targetUserId },
      });
      if (fnErr) {
        const { error: rpcErr } = await supabase.rpc("admin_purge_user_data", {
          target_user_id: targetUserId,
        });
        if (rpcErr) throw rpcErr;
      }
    },
    onSuccess: () => {
      toast.success("Cuenta y datos eliminados por completo. Ya puede volver a registrarse.");
      setConfirmDeleteId(null);
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => {
            setSubTab("approved");
            setConfirmDeleteId(null);
          }}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors",
            subTab === "approved"
              ? "border-primary bg-primary text-primary-foreground"
              : "bg-secondary/40 text-muted-foreground hover:text-foreground",
          )}
        >
          <CheckCircle2 className="size-3.5" />
          Aceptadas
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab("rejected");
            setConfirmDeleteId(null);
          }}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors",
            subTab === "rejected"
              ? "border-primary bg-primary text-primary-foreground"
              : "bg-secondary/40 text-muted-foreground hover:text-foreground",
          )}
        >
          <XCircle className="size-3.5" />
          Rechazadas
        </button>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Cargando solicitudes…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border p-8 text-center text-sm text-muted-foreground">
          No hay solicitudes {subTab === "approved" ? "aceptadas" : "rechazadas"}.
        </p>
      ) : (
        <div className="space-y-3">
          {rows.map((u) => {
            const label = u.display_name?.trim() || u.username;
            const confirming = confirmDeleteId === u.id;

            return (
              <div
                key={u.id}
                className={`${card} flex flex-wrap items-center justify-between gap-3`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar url={u.avatar_url} name={label} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-semibold">{label}</p>
                      <Badge variant="secondary">
                        {subTab === "approved" ? "Aceptada" : "Rechazada"}
                      </Badge>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      @{u.username}
                      {u.instagram_handle ? ` · IG: @${u.instagram_handle}` : ""}
                    </p>
                  </div>
                </div>

                {!confirming ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => setConfirmDeleteId(u.id)}
                    className="rounded-full"
                  >
                    <Trash2 className="mr-1.5 size-3.5" />
                    Eliminar cuenta
                  </Button>
                ) : (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={purgeUser.isPending}
                      onClick={() => purgeUser.mutate(u.id)}
                      className="rounded-full"
                    >
                      {purgeUser.isPending ? "Eliminando…" : "Confirmar borrado"}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function toLocalInput(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

type RetosSubTab = "active" | "expired" | "participations";

function ActivitiesAdmin() {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<RetosSubTab>("active");
  const [editing, setEditing] = useState<ActivityEditable | "new" | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ActivityEditable | null>(null);

  const { data: activities = [] } = useQuery({
    queryKey: ["admin-activities"],
    queryFn: async () => {
      const rows = ((await supabase.from("activities").select("*").order("deadline")).data ??
        []) as ActivityEditable[];
      return rows.map((a) => ({
        ...a,
        repositories:
          Array.isArray(a.repositories) && a.repositories.length > 0
            ? a.repositories
            : readStoredRepositories(a.id),
      }));
    },
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("activities").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Reto eliminado");
      setPendingDelete(null);
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const nowMs = Date.now();
  const activeActivities = activities.filter((a) => new Date(a.deadline).getTime() >= nowMs);
  const expiredActivities = activities.filter((a) => new Date(a.deadline).getTime() < nowMs);
  const listToShow = subTab === "active" ? activeActivities : expiredActivities;

  return (
    <div className="space-y-4">
      <div className="flex w-full flex-nowrap items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <Button
          type="button"
          onClick={() => setEditing("new")}
          className="shrink-0 whitespace-nowrap rounded-full bg-dream px-4"
        >
          <Plus className="size-4" /> Nuevo
        </Button>

        <button
          type="button"
          onClick={() => setSubTab("active")}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold transition-colors",
            subTab === "active"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground",
          )}
        >
          Activos ({activeActivities.length})
        </button>

        <button
          type="button"
          onClick={() => setSubTab("expired")}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold transition-colors",
            subTab === "expired"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground",
          )}
        >
          Caducados ({expiredActivities.length})
        </button>

        <button
          type="button"
          onClick={() => setSubTab("participations")}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold transition-colors",
            subTab === "participations"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground",
          )}
        >
          Participaciones
        </button>
      </div>

      {subTab === "participations" ? (
        <ParticipationsAdmin />
      ) : (
        <div className="space-y-3">
          {listToShow.length === 0 ? (
            <p className="rounded-2xl border p-8 text-center text-sm text-muted-foreground">
              {subTab === "active"
                ? "No hay retos activos en este momento."
                : "No hay retos caducados."}
            </p>
          ) : (
            listToShow.map((a) => {
              const repoCount = a.repositories?.length ?? 0;
              return (
                <div
                  key={a.id}
                  className={`${card} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-semibold">{a.title}</p>
                      {repoCount > 0 && (
                        <Badge variant="secondary" className="shrink-0 text-[10px]">
                          {repoCount} repositorios
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {TYPE_LABEL[a.type]} · {formatDate(a.deadline)} · <TotemIcon /> {a.reward}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" onClick={() => setEditing(a)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => setPendingDelete(a)}>
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[86dvh] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto rounded-3xl">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Nuevo reto" : "Editar reto"}</DialogTitle>
          </DialogHeader>
          {editing !== null && (
            <ActivityForm
              activity={editing === "new" ? null : editing}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={pendingDelete !== null} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-sm rounded-3xl">
          <DialogHeader>
            <DialogTitle>Eliminar reto</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            ¿Eliminar “{pendingDelete?.title}”? Esta acción no se puede deshacer.
          </p>
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setPendingDelete(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={del.isPending}
              onClick={() => pendingDelete && del.mutate(pendingDelete.id)}
            >
              {del.isPending ? "Eliminando…" : "Eliminar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ActivityForm({
  activity,
  onDone,
}: {
  activity: ActivityEditable | null;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(activity?.title ?? "");
  const [description, setDescription] = useState(activity?.description ?? "");
  const [type, setType] = useState<ActivityType>(activity?.type ?? "daily");
  const [deadline, setDeadline] = useState(
    activity
      ? toLocalInput(activity.deadline)
      : toLocalInput(new Date(Date.now() + 86400000).toISOString()),
  );
  const [reward, setReward] = useState(String(activity?.reward ?? 10));
  const [externalUrl, setExternalUrl] = useState(activity?.external_url ?? "");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(activity?.image_url ?? null);
  const [uploadingImg, setUploadingImg] = useState(false);

  const initialRepos = activity
    ? Array.isArray(activity.repositories) && activity.repositories.length > 0
      ? activity.repositories
      : readStoredRepositories(activity.id)
    : [];
  const [repositories, setRepositories] = useState<ActivityRepository[]>(initialRepos);
  const [repoName, setRepoName] = useState("");
  const [batchPrefix, setBatchPrefix] = useState("Día");
  const [batchCount, setBatchCount] = useState("30");

  function addSingleRepo() {
    const clean = repoName.trim();
    if (!clean) return;
    const id = `${toSlug(clean) || "repo"}-${Date.now().toString(36)}`;
    setRepositories((prev) => [...prev, { id, label: clean }]);
    setRepoName("");
  }

  function generateBatchRepos() {
    const total = Math.max(1, Math.min(100, Number(batchCount) || 0));
    const prefix = batchPrefix.trim() || "Día";
    const generated: ActivityRepository[] = Array.from({ length: total }, (_, idx) => {
      const n = idx + 1;
      return { id: `${toSlug(prefix) || "dia"}-${n}`, label: `${prefix} ${n}` };
    });
    setRepositories(generated);
    toast.success(`Se generaron ${generated.length} repositorios.`);
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error("El título es obligatorio");
      const cleanExternalUrl = externalUrl.trim() ? normalizeExternalUrl(externalUrl) : null;

      let finalImageUrl = imageUrl;
      if (imageFile) {
        setUploadingImg(true);
        try {
          const hd = await resizeImageToMinHD(imageFile);
          const path = `activities/${Date.now()}.${hd.ext}`;
          const { error: upErr } = await supabase.storage
            .from("branding")
            .upload(path, hd.blob, { contentType: hd.mime, upsert: false });
          if (upErr) throw upErr;
          const { data: pub } = supabase.storage.from("branding").getPublicUrl(path);
          finalImageUrl = pub.publicUrl;
        } finally {
          setUploadingImg(false);
        }
      }

      const baseRow = {
        title: title.trim(),
        description: description.trim(),
        type,
        deadline: new Date(deadline).toISOString(),
        reward: Number(reward) || 0,
        external_url: cleanExternalUrl,
        image_url: finalImageUrl,
      };

      let savedId = activity?.id ?? null;

      const { data: upserted, error } = activity
        ? await supabase
            .from("activities")
            .update({ ...baseRow, repositories })
            .eq("id", activity.id)
            .select("id")
            .maybeSingle()
        : await supabase
            .from("activities")
            .insert({ ...baseRow, repositories })
            .select("id")
            .maybeSingle();

      if (error && /repositories/i.test(error.message)) {
        const { data: fallbackData, error: fallbackErr } = activity
          ? await supabase
              .from("activities")
              .update(baseRow)
              .eq("id", activity.id)
              .select("id")
              .maybeSingle()
          : await supabase.from("activities").insert(baseRow).select("id").maybeSingle();
        if (fallbackErr) throw fallbackErr;
        savedId = fallbackData?.id ?? savedId;
      } else if (error) {
        throw error;
      } else {
        savedId = upserted?.id ?? savedId;
      }

      if (savedId) {
        writeStoredRepositories(savedId, repositories);
      }
    },
    onSuccess: () => {
      toast.success("Reto guardado");
      qc.invalidateQueries();
      onDone();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="t">Título</Label>
        <Input id="t" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="d">Descripción</Label>
        <Textarea id="d" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Tipo</Label>
          <Select value={type} onValueChange={(v) => setType(v as ActivityType)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ACTIVITY_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {TYPE_LABEL[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="r">Recompensa (totems)</Label>
          <Input id="r" type="number" value={reward} onChange={(e) => setReward(e.target.value)} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="dl">Fecha límite</Label>
        <Input
          id="dl"
          type="datetime-local"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="ext-url">Importar enlace (opcional)</Label>
        <Input
          id="ext-url"
          type="url"
          value={externalUrl}
          onChange={(e) => setExternalUrl(e.target.value)}
          placeholder="https://tu-calendario.netlify.app"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="act-img">Insertar imagen (opcional, mínimo HD)</Label>
        <Input
          id="act-img"
          type="file"
          accept="image/*"
          onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
        />
        {imageUrl && !imageFile && (
          <div className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs">
            <span className="truncate text-muted-foreground">Imagen actual guardada</span>
            <button
              type="button"
              onClick={() => setImageUrl(null)}
              className="text-destructive hover:underline"
            >
              Quitar
            </button>
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-2xl border bg-background/60 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderKanban className="size-4 text-primary" />
            <Label className="text-sm font-semibold">Repositorios (opcional)</Label>
          </div>
          {repositories.length > 0 && (
            <button
              type="button"
              onClick={() => setRepositories([])}
              className="text-xs text-destructive hover:underline"
            >
              Limpiar ({repositories.length})
            </button>
          )}
        </div>

        <div className="flex gap-2">
          <Input
            value={repoName}
            onChange={(e) => setRepoName(e.target.value)}
            placeholder="Ej. Pose 1 / Día 1"
          />
          <Button type="button" variant="outline" onClick={addSingleRepo} className="shrink-0">
            Agregar
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Input
            value={batchPrefix}
            onChange={(e) => setBatchPrefix(e.target.value)}
            placeholder="Prefijo (Día)"
            className="h-9 text-xs"
          />
          <Input
            type="number"
            min={1}
            max={100}
            value={batchCount}
            onChange={(e) => setBatchCount(e.target.value)}
            className="h-9 w-20 text-xs"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={generateBatchRepos}
            className="shrink-0 rounded-full text-xs"
          >
            Generar lote
          </Button>
        </div>
      </div>

      <Button
        type="submit"
        disabled={save.isPending || uploadingImg}
        className="w-full rounded-full bg-dream"
      >
        {uploadingImg ? "Optimizando a HD…" : save.isPending ? "Guardando…" : "Guardar"}
      </Button>
    </form>
  );
}

type MemberSubFilter = "confirmed" | "submitted";

type AdminParticipationItem = {
  id: string;
  status: string;
  rewarded?: boolean | null;
  created_at?: string | null;
  submission_url?: string | null;
  activity_id: string;
  activities?: {
    id?: string;
    title?: string | null;
    reward?: number | null;
    deadline?: string | null;
  } | null;
  profiles?: {
    username?: string | null;
    avatar_url?: string | null;
  } | null;
};

type ReviewStatusOption = {
  key: "confirmed" | "attended" | "completed" | "absent";
  label: string;
  rpcStatus: ParticipationStatus;
};

const REVIEW_STATUS_OPTIONS: ReviewStatusOption[] = [
  { key: "confirmed", label: "Confirmado", rpcStatus: "confirmed" as ParticipationStatus },
  { key: "attended", label: "Asistió", rpcStatus: "submitted" as ParticipationStatus },
  { key: "completed", label: "Completo", rpcStatus: "completed" as ParticipationStatus },
  { key: "absent", label: "Ausente", rpcStatus: "confirmed" as ParticipationStatus },
];

function formatStatusLabel(status: string): string {
  if (status === "confirmed") return "Confirmado";
  if (status === "submitted") return "Asistió";
  if (status === "completed") return "Completo";
  if (status === "absent") return "Ausente";
  return status in STATUS_LABEL ? STATUS_LABEL[status as keyof typeof STATUS_LABEL] : status;
}

function hasUploadedFile(p: AdminParticipationItem): boolean {
  return Boolean(p.submission_url && p.submission_url.trim().length > 0);
}

function isDeliveredStatus(p: AdminParticipationItem): boolean {
  return (
    hasUploadedFile(p) ||
    ["submitted", "pending_review", "in_review", "delivered", "completed"].includes(p.status)
  );
}

function ParticipationsAdmin() {
  const qc = useQueryClient();

  const [expandedActivityId, setExpandedActivityId] = useState<string | null>(null);
  const [subFilterByActivity, setSubFilterByActivity] = useState<Record<string, MemberSubFilter>>({});
  const [selectedParticipationId, setSelectedParticipationId] = useState<string | null>(null);
  const [selectedStatusKey, setSelectedStatusKey] = useState<string | null>(null);
  const [fullscreenUrl, setFullscreenUrl] = useState<string | null>(null);

  const historyStackRef = useRef<Array<"review" | "fullscreen">>([]);
  const ignoringPopRef = useRef(false);

  const closeLayerLocal = useCallback((layer: "review" | "fullscreen") => {
    if (layer === "fullscreen") setFullscreenUrl(null);
    if (layer === "review") setSelectedParticipationId(null);
  }, []);

  const openLayer = useCallback((layer: "review" | "fullscreen") => {
    const stack = historyStackRef.current;
    if (stack[stack.length - 1] !== layer) {
      stack.push(layer);
      if (typeof window !== "undefined") {
        window.history.pushState({ dreamyAdminLayer: layer }, "");
      }
    }
  }, []);

  const closeLayer = useCallback(
    (layer: "review" | "fullscreen") => {
      closeLayerLocal(layer);
      const stack = historyStackRef.current;
      const idx = stack.lastIndexOf(layer);
      if (idx !== -1) {
        stack.splice(idx, 1);
        if (typeof window !== "undefined" && window.history.state?.dreamyAdminLayer) {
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
      const top = historyStackRef.current.pop();
      if (top) closeLayerLocal(top);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [closeLayerLocal]);

  const { data: activities = [] } = useQuery({
    queryKey: ["admin-activities-for-parts"],
    queryFn: async () =>
      (
        await supabase
          .from("activities")
          .select("id, title, reward, deadline")
          .order("deadline", { ascending: true })
      ).data ?? [],
  });

  const { data: participations = [], isLoading } = useQuery({
    queryKey: ["admin-parts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("participations")
        .select("*, activities(id, title, reward, deadline), profiles(username, avatar_url)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as AdminParticipationItem[];
    },
  });

  const setStatus = useMutation({
    mutationFn: async (v: { id: string; status: ParticipationStatus }) => {
      const { error } = await supabase.rpc("admin_set_participation", {
        _participation_id: v.id,
        _status: v.status,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Estado actualizado");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  function openParticipationModal(p: AdminParticipationItem) {
    setSelectedParticipationId(p.id);
    setSelectedStatusKey(p.status);
    openLayer("review");
  }

  function handleDownload(url: string, username: string) {
    const cleanName = username.replace(/[^a-zA-Z0-9_-]/g, "_") || "entrega";
    const a = document.createElement("a");
    a.href = url;
    a.download = `${cleanName}-reto`;
    a.target = "_blank";
    a.rel = "noreferrer";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  const groupedActivities = activities.map((act) => {
    const items = participations.filter((p) => p.activity_id === act.id);
    const confirmedItems = items.filter((p) => p.status === "confirmed");
    const submittedItems = items.filter((p) => isDeliveredStatus(p));
    return { activity: act, confirmedItems, submittedItems };
  });

  const selectedItem = participations.find((p) => p.id === selectedParticipationId) ?? null;

  if (isLoading) return <p className="text-muted-foreground">Cargando participaciones…</p>;
  if (!groupedActivities.length) return <p className="text-muted-foreground">Aún no hay retos registrados.</p>;

  const reviewPortal =
    selectedItem && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => closeLayer("review")}
            className="fixed inset-0 z-[1050] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-2xl"
            >
              <div className="flex shrink-0 items-start justify-between gap-3 border-b bg-card/95 px-4 py-3.5">
                <div className="min-w-0">
                  <p className="truncate text-base font-bold">
                    @{selectedItem.profiles?.username ?? "miembro"}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {selectedItem.activities?.title ?? "Reto"} · <TotemIcon />{" "}
                    {selectedItem.activities?.reward ?? 0}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => closeLayer("review")}
                  className="shrink-0 rounded-full"
                >
                  <X className="size-5" />
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto bg-background/60 p-3">
                {selectedItem.submission_url ? (
                  <div className="relative overflow-hidden rounded-2xl border bg-black/40">
                    <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFullscreenUrl(selectedItem.submission_url!);
                          openLayer("fullscreen");
                        }}
                        className="grid size-10 place-items-center rounded-full border border-white/15 bg-black/65 text-white"
                      >
                        <Maximize2 className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleDownload(
                            selectedItem.submission_url!,
                            selectedItem.profiles?.username ?? "entrega",
                          )
                        }
                        className="grid size-10 place-items-center rounded-full bg-dream text-white"
                      >
                        <Download className="size-4" />
                      </button>
                    </div>
                    <img
                      src={selectedItem.submission_url}
                      alt="Entrega"
                      className="mx-auto max-h-[45dvh] w-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex h-44 items-center justify-center rounded-2xl border border-dashed text-xs text-muted-foreground">
                    Este miembro aún no ha subido archivo.
                  </div>
                )}
              </div>

              <div className="shrink-0 space-y-3 border-t bg-secondary/35 px-4 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  {REVIEW_STATUS_OPTIONS.map((opt) => {
                    const isActive = (selectedStatusKey ?? selectedItem.status) === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={setStatus.isPending}
                        onClick={() => {
                          setSelectedStatusKey(opt.key);
                          setStatus.mutate({ id: selectedItem.id, status: opt.rpcStatus });
                        }}
                        className={cn(
                          "rounded-full border px-3.5 py-1.5 text-xs font-medium",
                          isActive
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-card/80 text-foreground hover:bg-secondary",
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  const fullscreenPortal =
    fullscreenUrl && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => closeLayer("fullscreen")}
            className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/95 p-3"
          >
            <img
              src={fullscreenUrl}
              alt="Entrega en pantalla completa"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90dvh] max-w-full object-contain"
            />
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="space-y-4">
      {reviewPortal}
      <div className="space-y-3">
        {groupedActivities.map(({ activity, confirmedItems, submittedItems }) => {
          const isExpanded = expandedActivityId === activity.id;
          const activeSub: MemberSubFilter = subFilterByActivity[activity.id] ?? "confirmed";
          const membersToShow = activeSub === "confirmed" ? confirmedItems : submittedItems;

          return (
            <div key={activity.id} className="rounded-3xl border bg-card/70 p-4 backdrop-blur">
              <div className="rounded-2xl border bg-secondary/50 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-base font-bold sm:text-lg">{activity.title}</p>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    <TotemIcon /> {activity.reward}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Límite: {formatDate(activity.deadline)}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 px-1">
                <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar">
                  <Users className="size-4 text-foreground" />
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedActivityId(isExpanded && activeSub === "confirmed" ? null : activity.id);
                      setSubFilterByActivity((s) => ({ ...s, [activity.id]: "confirmed" }));
                    }}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium",
                      isExpanded && activeSub === "confirmed"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card/60 text-muted-foreground",
                    )}
                  >
                    Confirmados ({confirmedItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedActivityId(isExpanded && activeSub === "submitted" ? null : activity.id);
                      setSubFilterByActivity((s) => ({ ...s, [activity.id]: "submitted" }));
                    }}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium",
                      isExpanded && activeSub === "submitted"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card/60 text-muted-foreground",
                    )}
                  >
                    Entregados ({submittedItems.length})
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedActivityId(isExpanded ? null : activity.id)}
                  className="grid size-9 place-items-center rounded-full hover:bg-secondary"
                >
                  <ChevronDown className={cn("size-5 transition-transform", isExpanded && "rotate-180")} />
                </button>
              </div>

              {isExpanded && (
                <div className="mt-3 space-y-2 border-t pt-3">
                  {membersToShow.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => openParticipationModal(p)}
                      className="flex w-full items-center justify-between gap-3 rounded-2xl border bg-card/50 px-3.5 py-2.5 text-left hover:bg-secondary/60"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <UserAvatar
                          url={p.profiles?.avatar_url}
                          name={p.profiles?.username ?? "u"}
                          className="size-8"
                        />
                        <p className="truncate text-sm font-medium">@{p.profiles?.username ?? "miembro"}</p>
                      </div>
                      <Badge variant="secondary">{formatStatusLabel(p.status)}</Badge>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {fullscreenPortal}
    </div>
  );
}

function MembersAdmin({ myId, banned }: { myId: string; banned: boolean }) {
  const qc = useQueryClient();
  const [target, setTarget] = useState<Profile | null>(null);
  const [banTarget, setBanTarget] = useState<Profile | null>(null);
  const [banReason, setBanReason] = useState("");
  const [permsTarget, setPermsTarget] = useState<{
    id: string;
    username: string;
    perms: ModeratorPermissions;
  } | null>(null);

  const ban = useMutation({
    mutationFn: async (v: { id: string; reason: string }) => {
      const { error } = await supabase.rpc("admin_ban_user", {
        _user_id: v.id,
        _reason: v.reason,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Miembro baneado");
      setBanTarget(null);
      setBanReason("");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const unban = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("admin_unban_user", { _user_id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Miembro readmitido");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const { data } = useQuery({
    queryKey: ["admin-members"],
    queryFn: async () => {
      const [{ data: profiles }, { data: roles }, { data: permsRows }] = await Promise.all([
        supabase.from("profiles").select("*").order("totems", { ascending: false }),
        supabase.from("user_roles").select("user_id, role"),
        supabase.from("moderator_permissions").select("*"),
      ]);

      const roleMap = new Map<string, SystemRole>();
      for (const r of roles ?? []) {
        const current = roleMap.get(r.user_id);
        if (r.role === "owner") roleMap.set(r.user_id, "owner");
        else if (r.role === "admin" && current !== "owner") roleMap.set(r.user_id, "admin");
        else if (r.role === "moderator" && !current) roleMap.set(r.user_id, "moderator");
      }

      const permsMap = new Map<string, ModeratorPermissions>();
      for (const row of permsRows ?? []) {
        permsMap.set(row.user_id, { ...DEFAULT_MOD_PERMISSIONS, ...row });
      }

      return (profiles ?? []).map((p) => {
        const sysRole: SystemRole = roleMap.get(p.id) ?? "member";
        return {
          ...p,
          sysRole,
          isAdmin: sysRole === "owner" || sysRole === "admin",
          modPerms: permsMap.get(p.id) ?? { ...DEFAULT_MOD_PERMISSIONS },
        };
      });
    },
  });

  const setSystemRole = useMutation({
    mutationFn: async (v: { id: string; nextRole: SystemRole }) => {
      await supabase.from("user_roles").delete().eq("user_id", v.id);
      if (v.nextRole !== "member") {
        const { error } = await supabase
          .from("user_roles")
          .insert({ user_id: v.id, role: v.nextRole });
        if (error) throw error;
      }
      if (v.nextRole === "moderator") {
        await supabase
          .from("moderator_permissions")
          .upsert({ user_id: v.id, ...DEFAULT_MOD_PERMISSIONS });
      }
    },
    onSuccess: () => {
      toast.success("Rol actualizado");
      qc.invalidateQueries({ queryKey: ["admin-members"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const saveModPerms = useMutation({
    mutationFn: async (v: { id: string; perms: ModeratorPermissions }) => {
      const { error } = await supabase
        .from("moderator_permissions")
        .upsert({ user_id: v.id, ...v.perms, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Permisos de moderador guardados");
      setPermsTarget(null);
      qc.invalidateQueries({ queryKey: ["admin-members"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const list = (data ?? []).filter((p) => p.is_banned === banned);

  return (
    <div className="space-y-3">
      {list.length === 0 && (
        <p className="rounded-2xl border p-8 text-center text-muted-foreground">
          {banned ? "No hay miembros baneados." : "No hay miembros activos."}
        </p>
      )}
      {list.map((p) => (
        <div
          key={p.id}
          className={`${card} grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 sm:flex`}
        >
          <UserAvatar url={p.avatar_url} name={p.username} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">@{p.username}</p>
            <Badge variant="secondary">
              {p.sysRole === "owner"
                ? "Owner"
                : p.sysRole === "admin"
                  ? "Admin"
                  : p.sysRole === "moderator"
                    ? "Moderador"
                    : banned
                      ? "Baneado"
                      : "Miembro"}
            </Badge>
            {banned && (
              <p className="mt-1 text-sm text-muted-foreground">
                Motivo: {p.ban_reason} · {p.banned_at ? formatDate(p.banned_at) : ""}
              </p>
            )}
          </div>
          <div className="col-span-2 flex flex-wrap items-center gap-2">
            <Totems value={p.totems} />
            {banned ? (
              <Button
                size="sm"
                variant="outline"
                disabled={unban.isPending}
                onClick={() => unban.mutate(p.id)}
              >
                Readmitir
              </Button>
            ) : (
              p.id !== myId &&
              !p.isAdmin && (
                <Button size="sm" variant="destructive" onClick={() => setBanTarget(p)}>
                  Banear miembro
                </Button>
              )
            )}
            <Button size="sm" variant="outline" onClick={() => setTarget(p)}>
              Ajustar totems
            </Button>
            {p.sysRole === "moderator" && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setPermsTarget({ id: p.id, username: p.username, perms: { ...p.modPerms } })
                }
              >
                Permisos mod
              </Button>
            )}
            {p.id !== myId && (
              <Select
                value={p.sysRole}
                onValueChange={(nextRole) =>
                  setSystemRole.mutate({ id: p.id, nextRole: nextRole as SystemRole })
                }
              >
                <SelectTrigger className="h-8 w-32 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="owner">Owner</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="moderator">Moderador</SelectItem>
                  <SelectItem value="member">Miembro</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
        </div>
      ))}

      <Dialog open={target !== null} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle>Ajustar totems de @{target?.username}</DialogTitle>
          </DialogHeader>
          {target && <AdjustForm userId={target.id} onDone={() => setTarget(null)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={banTarget !== null} onOpenChange={(o) => !o && setBanTarget(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle>Banear a @{banTarget?.username}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="ban-reason">Motivo</Label>
              <Textarea
                id="ban-reason"
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="Ej. Rompió las reglas de la comunidad"
              />
            </div>
            <Button
              variant="destructive"
              className="w-full"
              disabled={ban.isPending || !banReason.trim()}
              onClick={() => banTarget && ban.mutate({ id: banTarget.id, reason: banReason })}
            >
              Confirmar baneo
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={permsTarget !== null} onOpenChange={(o) => !o && setPermsTarget(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle>Permisos de moderador · @{permsTarget?.username}</DialogTitle>
          </DialogHeader>
          {permsTarget && (
            <div className="space-y-3">
              {(
                [
                  ["can_create_roles", "Crear roles extra"],
                  ["can_assign_roles", "Asignar roles a miembros"],
                  ["can_manage_posts", "Gestionar publicaciones"],
                  ["can_send_notices", "Enviar avisos y @menciones"],
                  ["can_manage_challenges", "Gestionar retos"],
                  ["can_moderate_members", "Moderar miembros"],
                ] as Array<[keyof ModeratorPermissions, string]>
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between rounded-xl border px-3 py-2 text-sm"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={permsTarget.perms[key]}
                    onChange={(e) =>
                      setPermsTarget({
                        ...permsTarget,
                        perms: { ...permsTarget.perms, [key]: e.target.checked },
                      })
                    }
                    className="size-4 accent-primary"
                  />
                </label>
              ))}
              <Button
                className="w-full rounded-full bg-dream"
                disabled={saveModPerms.isPending}
                onClick={() =>
                  saveModPerms.mutate({ id: permsTarget.id, perms: permsTarget.perms })
                }
              >
                Guardar permisos
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AdjustForm({ userId, onDone }: { userId: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState("10");
  const [reason, setReason] = useState("");
  const adjust = useMutation({
    mutationFn: async (sign: 1 | -1) => {
      const n = Math.abs(Math.trunc(Number(amount)));
      if (!n) throw new Error("Indica una cantidad válida");
      const { error } = await supabase.rpc("admin_adjust_totems", {
        _user_id: userId,
        _amount: n * sign,
        _reason: reason,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Saldo actualizado");
      qc.invalidateQueries();
      onDone();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="amt">Cantidad</Label>
        <Input
          id="amt"
          type="number"
          min={1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="rsn">Motivo</Label>
        <Input
          id="rsn"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ej. Ganó el concurso de ilustración"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={adjust.isPending} onClick={() => adjust.mutate(1)} className="bg-dream">
          Sumar
        </Button>
        <Button
          disabled={adjust.isPending}
          variant="destructive"
          onClick={() => adjust.mutate(-1)}
        >
          Descontar
        </Button>
      </div>
    </div>
  );
}
