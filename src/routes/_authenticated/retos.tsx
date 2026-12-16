import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  FileCheck2,
  Send,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TotemIcon } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import {
  ACTIVITY_TYPES,
  STATUS_LABEL,
  TYPE_LABEL,
  formatDate,
  type Activity,
  type ActivityType,
} from "@/lib/dreamy";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/retos")({
  head: () => ({
    meta: [
      { title: "Retos — Dreamy & Artist" },
      { name: "description", content: "Participa en los retos diarios, semanales y mensuales." },
      { property: "og:title", content: "Retos — Dreamy & Artist" },
      { property: "og:description", content: "Participa en los retos diarios, semanales y mensuales." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RetosPage,
});

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

type ParticipationRow = {
  id: string;
  activity_id: string;
  user_id: string;
  status: string;
  rewarded?: boolean | null;
  submission_url?: string | null;
  created_at?: string | null;
};

function getReadableError(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === "object") {
    const obj = err as Record<string, unknown>;
    if (typeof obj.message === "string" && obj.message) return obj.message;
    if (typeof obj.error_description === "string" && obj.error_description) {
      return obj.error_description;
    }
    if (typeof obj.details === "string" && obj.details) return obj.details;
  }
  return "No se pudo subir el archivo.";
}

function RetosPage() {
  const { data: me } = useMe();
  const qc = useQueryClient();

  const [typeFilter, setTypeFilter] = useState<ActivityType | "all">("all");
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { data: activities = [], isLoading: loadingActivities } = useQuery({
    queryKey: ["activities"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("activities")
        .select("*")
        .order("deadline", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Activity[];
    },
  });

  const { data: myParticipations = [] } = useQuery({
    queryKey: ["my-participations", me?.profile.id],
    enabled: Boolean(me?.profile.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("participations")
        .select("*")
        .eq("user_id", me!.profile.id);
      if (error) throw error;
      return (data ?? []) as ParticipationRow[];
    },
  });

  const participationByActivity = new Map<string, ParticipationRow>(
    myParticipations.map((p) => [p.activity_id, p]),
  );

  const confirmParticipation = useMutation({
    mutationFn: async (activityId: string) => {
      if (!me?.profile.id) throw new Error("Inicia sesión para participar.");
      const { error } = await supabase.from("participations").insert({
        activity_id: activityId,
        user_id: me.profile.id,
        status: "confirmed",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Participación confirmada");
      qc.invalidateQueries({ queryKey: ["my-participations"] });
      qc.invalidateQueries({ queryKey: ["admin-parts"] });
    },
    onError: (err) => toast.error(getReadableError(err)),
  });

  const cancelParticipation = useMutation({
    mutationFn: async (participationId: string) => {
      const { error } = await supabase
        .from("participations")
        .delete()
        .eq("id", participationId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Participación cancelada");
      qc.invalidateQueries({ queryKey: ["my-participations"] });
      qc.invalidateQueries({ queryKey: ["admin-parts"] });
    },
    onError: (err) => toast.error(getReadableError(err)),
  });

  const submitArtwork = useMutation({
    mutationFn: async ({ activity, file }: { activity: Activity; file: File }) => {
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr) throw authErr;
      const uid = authData.user?.id ?? me?.profile.id;
      if (!uid) throw new Error("No se encontró tu sesión activa.");

      if (file.size > MAX_FILE_BYTES) {
        throw new Error("El archivo supera el límite de 25 MB.");
      }

      const rawExt = file.name.split(".").pop()?.toLowerCase() ?? "png";
      const safeExt = rawExt.replace(/[^a-z0-9]/g, "") || "png";
      const filePath = `${uid}/${activity.id}/${Date.now()}.${safeExt}`;

      // Subida directa del archivo original sin compresión ni pérdida de transparencia
      const { error: uploadError } = await supabase.storage
        .from("submissions")
        .upload(filePath, file, {
          cacheControl: "3600",
          contentType: file.type || "image/png",
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage
        .from("submissions")
        .getPublicUrl(filePath);

      const submissionUrl = publicUrlData.publicUrl;
      const existing = participationByActivity.get(activity.id);

      if (existing) {
        const { error: updateError } = await supabase
          .from("participations")
          .update({
            submission_url: submissionUrl,
            status: "submitted",
          })
          .eq("id", existing.id);

        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await supabase
          .from("participations")
          .insert({
            activity_id: activity.id,
            user_id: uid,
            submission_url: submissionUrl,
            status: "submitted",
          });

        if (insertError) throw insertError;
      }

      return submissionUrl;
    },
    onSuccess: () => {
      toast.success("¡Entrega enviada sin compresión!");
      clearSelectedFile();
      setSelectedActivity(null);
      qc.invalidateQueries({ queryKey: ["my-participations"] });
      qc.invalidateQueries({ queryKey: ["admin-parts"] });
    },
    onError: (err: unknown) => {
      console.error("submitArtwork error:", err);
      toast.error(getReadableError(err));
    },
  });

  function clearSelectedFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleOpenModal(activity: Activity) {
    clearSelectedFile();
    setSelectedActivity(activity);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error("El archivo pesa más de 25 MB.");
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  const filteredActivities =
    typeFilter === "all"
      ? activities
      : activities.filter((a) => a.type === typeFilter);

  const selectedParticipation = selectedActivity
    ? participationByActivity.get(selectedActivity.id)
    : undefined;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold sm:text-3xl">Retos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Confirma tu participación y sube tu ilustración en calidad original.
        </p>
      </div>

      {/* Filtros horizontales */}
      <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => setTypeFilter("all")}
          className={cn(
            "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
            typeFilter === "all"
              ? "border-primary bg-primary text-primary-foreground"
              : "bg-card/70 text-muted-foreground hover:text-foreground",
          )}
        >
          Todos
        </button>
        {ACTIVITY_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTypeFilter(t)}
            className={cn(
              "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
              typeFilter === t
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card/70 text-muted-foreground hover:text-foreground",
            )}
          >
            {TYPE_LABEL[t]}
          </button>
        ))}
      </div>

      {/* Listado de retos */}
      {loadingActivities ? (
        <p className="text-sm text-muted-foreground">Cargando retos…</p>
      ) : filteredActivities.length === 0 ? (
        <div className="rounded-3xl border bg-card/60 p-8 text-center text-sm text-muted-foreground">
          No hay retos disponibles en esta categoría.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filteredActivities.map((activity) => {
            const part = participationByActivity.get(activity.id);
            const hasFile = Boolean(part?.submission_url);

            return (
              <div
                key={activity.id}
                className="flex flex-col justify-between gap-4 rounded-3xl border bg-card/75 p-4 backdrop-blur"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary">{TYPE_LABEL[activity.type]}</Badge>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                      <TotemIcon /> {activity.reward}
                    </span>
                  </div>

                  <h2 className="mt-2.5 text-base font-bold sm:text-lg">{activity.title}</h2>
                  {activity.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground sm:text-sm">
                      {activity.description}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3.5" />
                      Límite: {formatDate(activity.deadline)}
                    </span>

                    {part && (
                      <Badge variant="outline" className="gap-1">
                        {hasFile ? (
                          <FileCheck2 className="size-3 text-emerald-400" />
                        ) : (
                          <CheckCircle2 className="size-3" />
                        )}
                        {part.status in STATUS_LABEL
                          ? STATUS_LABEL[part.status as keyof typeof STATUS_LABEL]
                          : part.status}
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {!part ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={confirmParticipation.isPending}
                      onClick={() => confirmParticipation.mutate(activity.id)}
                      className="rounded-full bg-dream"
                    >
                      <Sparkles className="size-3.5" />
                      Participar
                    </Button>
                  ) : (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleOpenModal(activity)}
                        className="rounded-full bg-dream"
                      >
                        <Upload className="size-3.5" />
                        {hasFile ? "Reemplazar entrega" : "Entregar"}
                      </Button>

                      {part.status === "confirmed" && !hasFile && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={cancelParticipation.isPending}
                          onClick={() => cancelParticipation.mutate(part.id)}
                          className="rounded-full text-xs text-muted-foreground hover:text-destructive"
                        >
                          Cancelar
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de entrega sin compresión */}
      <Dialog
        open={selectedActivity !== null}
        onOpenChange={(open) => {
          if (!open) {
            clearSelectedFile();
            setSelectedActivity(null);
          }
        }}
      >
        <DialogContent className="max-w-md rounded-3xl">
          <DialogHeader>
            <div className="flex items-center gap-2">
              {selectedActivity && (
                <Badge variant="secondary">{TYPE_LABEL[selectedActivity.type]}</Badge>
              )}
              <DialogTitle className="truncate">Detalle del reto</DialogTitle>
            </div>
          </DialogHeader>

          {selectedActivity && (
            <div className="space-y-4">
              <div>
                <h3 className="text-base font-bold">{selectedActivity.title}</h3>
                {selectedActivity.description && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {selectedActivity.description}
                  </p>
                )}
              </div>

              <div className="rounded-2xl border bg-secondary/40 p-4">
                <p className="text-sm font-semibold">Subir arte sin compresión</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Se sube el archivo original tal como lo elijas (conserva PNG transparente y
                  resolución completa). Máx. 25 MB.
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/heic"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-full"
                  >
                    <Upload className="size-4" />
                    {selectedFile ? "Cambiar archivo" : "Elegir archivo"}
                  </Button>

                  {selectedFile && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Quitar archivo"
                      onClick={clearSelectedFile}
                    >
                      <X className="size-4" />
                    </Button>
                  )}
                </div>

                {selectedFile && (
                  <p className="mt-2 truncate text-xs text-muted-foreground">
                    {selectedFile.name} ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
                  </p>
                )}

                {previewUrl && (
                  <div className="mt-3 overflow-hidden rounded-2xl border bg-background/60 p-2">
                    <img
                      src={previewUrl}
                      alt="Vista previa de entrega"
                      className="mx-auto max-h-60 w-auto rounded-xl object-contain"
                    />
                  </div>
                )}

                {!selectedFile && selectedParticipation?.submission_url && (
                  <div className="mt-3 space-y-1.5">
                    <p className="text-[11px] font-medium text-emerald-400">
                      Entrega actual guardada:
                    </p>
                    <div className="overflow-hidden rounded-2xl border bg-background/60 p-2">
                      <img
                        src={selectedParticipation.submission_url}
                        alt="Entrega actual"
                        className="mx-auto max-h-48 w-auto rounded-xl object-contain"
                      />
                    </div>
                  </div>
                )}

                {selectedFile && (
                  <Button
                    type="button"
                    disabled={submitArtwork.isPending}
                    onClick={() =>
                      submitArtwork.mutate({
                        activity: selectedActivity,
                        file: selectedFile,
                      })
                    }
                    className="mt-4 w-full rounded-full bg-dream"
                  >
                    <Send className="size-4" />
                    {submitArtwork.isPending ? "Subiendo archivo…" : "Enviar entrega"}
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
