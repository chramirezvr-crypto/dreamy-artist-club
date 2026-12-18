import { Check, ExternalLink, History, Palette, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserAvatar } from "@/components/dreamy/brand";
import { cn } from "@/lib/utils";

type MemberInfo = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
};

export function ChatMiniProfileModal({
  open,
  onOpenChange,
  member,
  isDirect,
  friendshipStatus,
  onAddFriend,
  addingFriend,
  nickname,
  onNicknameChange,
  retentionLimit,
  onRetentionChange,
  onOpenFullProfile,
  onOpenThemePicker,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: MemberInfo | null;
  isDirect: boolean;
  friendshipStatus: string;
  onAddFriend: () => void;
  addingFriend: boolean;
  nickname: string;
  onNicknameChange: (val: string) => void;
  retentionLimit: 20 | 100;
  onRetentionChange: (val: 20 | 100) => void;
  onOpenFullProfile: () => void;
  onOpenThemePicker: () => void;
}) {
  const name =
    member?.display_name?.trim() || member?.username?.replace(/^@+/, "") || "Miembro";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm rounded-3xl border bg-card/95 backdrop-blur">
        <DialogHeader>
          <DialogTitle>Perfil del chat</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-col items-center gap-2 text-center">
            <UserAvatar url={member?.avatar_url} name={name} className="size-16" />
            <div>
              <p className="font-bold text-foreground">{name}</p>
              {member?.username && (
                <p className="text-xs text-muted-foreground">@{member.username}</p>
              )}
            </div>
          </div>

          {isDirect && member && (
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={onOpenFullProfile}
                className="rounded-full"
              >
                <ExternalLink className="mr-1.5 size-3.5" />
                Perfil completo
              </Button>

              <Button
                type="button"
                variant="secondary"
                disabled={friendshipStatus !== "none" || addingFriend}
                onClick={onAddFriend}
                className="rounded-full"
              >
                {friendshipStatus === "accepted" ? (
                  <>
                    <Check className="mr-1.5 size-3.5" />
                    Amigos
                  </>
                ) : (
                  <>
                    <UserPlus className="mr-1.5 size-3.5" />
                    {friendshipStatus === "pending" ? "Pendiente" : "Añadir"}
                  </>
                )}
              </Button>
            </div>
          )}

          {isDirect && (
            <div className="space-y-1.5">
              <Label htmlFor="mini-nick">Apodo personalizado</Label>
              <Input
                id="mini-nick"
                value={nickname}
                onChange={(e) => onNicknameChange(e.target.value)}
                placeholder="Ej. Capi, Mini…"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5">
              <History className="size-3.5" />
              Duración / mensajes visibles
            </Label>
            <div className="grid grid-cols-2 gap-2">
              {([20, 100] as const).map((limitVal) => (
                <button
                  key={limitVal}
                  type="button"
                  onClick={() => onRetentionChange(limitVal)}
                  className={cn(
                    "rounded-2xl border py-2 text-xs font-semibold transition-colors",
                    retentionLimit === limitVal
                      ? "border-primary bg-primary/15 text-primary"
                      : "bg-secondary/50 text-muted-foreground",
                  )}
                >
                  Últimos {limitVal}
                </button>
              ))}
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={onOpenThemePicker}
            className="w-full rounded-full"
          >
            <Palette className="mr-1.5 size-4" />
            Personalizar tema del chat
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
