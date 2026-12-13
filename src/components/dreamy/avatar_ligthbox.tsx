import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type AvatarLightboxProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  url?: string | null;
  name: string;
};

export function AvatarLightbox({ open, onOpenChange, url, name }: AvatarLightboxProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm border bg-card/95 p-4 backdrop-blur">
        <DialogHeader>
          <DialogTitle className="truncate text-base">@{name}</DialogTitle>
        </DialogHeader>
        <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl border bg-secondary/40">
          {url ? (
            <img src={url} alt={`Foto de perfil de @${name}`} className="h-full w-full object-cover" />
          ) : (
            <span className="text-5xl font-bold text-muted-foreground">
              {name.charAt(0).toUpperCase() || "?"}
            </span>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
