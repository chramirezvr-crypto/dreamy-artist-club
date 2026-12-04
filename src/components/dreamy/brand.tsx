import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-display text-xl font-bold", className)}>
      <span className="grid size-8 place-items-center rounded-full bg-dream text-primary-foreground shadow-glow">
        <Sparkles className="size-4" />
      </span>
      <span>
        Dreamy <span className="italic text-primary">&amp;</span> Artist
      </span>
    </span>
  );
}

export function Totems({ value, className }: { value: number; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-0.5 text-sm font-semibold text-accent",
        className,
      )}
    >
      <span aria-hidden>🪬</span>
      {value}
    </span>
  );
}

export function UserAvatar({
  url,
  name,
  className,
}: {
  url: string | null;
  name: string;
  className?: string;
}) {
  return url ? (
    <img src={url} alt={name} className={cn("size-10 shrink-0 rounded-full object-cover", className)} />
  ) : (
    <span
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-full bg-dream font-display font-bold uppercase text-primary-foreground",
        className,
      )}
    >
      {name.slice(0, 1)}
    </span>
  );
}
