import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Compass, Layers, Loader2, Search, UserRound, X } from "lucide-react";
import { supabase } from "@/lib/db";
import { Input } from "@/components/ui/input";
import { UserAvatar } from "@/components/dreamy/brand";
import { cn } from "@/lib/utils";

type SearchResults = {
  users: Array<{
    id: string;
    username: string;
    display_name?: string | null;
    avatar_url?: string | null;
  }>;
  boards: Array<{ id: string; name: string; slug: string }>;
  communities: Array<{ id: string; name: string; slug: string; avatar_url?: string | null }>;
};

const EMPTY_RESULTS: SearchResults = { users: [], boards: [], communities: [] };

export function GlobalSearch({ className }: { className?: string }) {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResults>(EMPTY_RESULTS);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults(EMPTY_RESULTS);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const timer = window.setTimeout(async () => {
      const pattern = `%${term.replace(/[%_,]/g, "")}%`;

      const [usersRes, boardsRes, commRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, username, display_name, avatar_url")
          .eq("is_banned", false)
          .or(`username.ilike.${pattern},display_name.ilike.${pattern}`)
          .limit(5),
        supabase
          .from("moore_boards")
          .select("id, name, slug")
          .ilike("name", pattern)
          .limit(4),
        supabase
          .from("communities")
          .select("id, name, slug, avatar_url")
          .or(`name.ilike.${pattern},slug.ilike.${pattern}`)
          .limit(4),
      ]);

      if (cancelled) return;
      setResults({
        users: usersRes.error ? [] : ((usersRes.data ?? []) as SearchResults["users"]),
        boards: boardsRes.error ? [] : ((boardsRes.data ?? []) as SearchResults["boards"]),
        communities: commRes.error ? [] : ((commRes.data ?? []) as SearchResults["communities"]),
      });
      setLoading(false);
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const hasTerm = query.trim().length >= 2;
  const total = results.users.length + results.boards.length + results.communities.length;

  function goTo(cb: () => void) {
    setOpen(false);
    setQuery("");
    cb();
  }

  return (
    <div ref={containerRef} className={cn("relative min-w-0 flex-1", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        placeholder="Buscar en Moore…"
        aria-label="Buscar usuarios, tableros o comunidades"
        className="h-9 rounded-full bg-background/70 pr-8 pl-8 text-xs sm:text-sm"
      />
      {query && (
        <button
          type="button"
          onClick={() => {
            setQuery("");
            setResults(EMPTY_RESULTS);
          }}
          aria-label="Limpiar búsqueda"
          className="absolute top-1/2 right-2 grid size-5 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      )}

      {open && hasTerm && (
        <div className="absolute top-full right-0 left-0 z-50 mt-2 max-h-80 overflow-y-auto rounded-2xl border bg-card/95 p-2 shadow-2xl backdrop-blur-md">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Buscando…
            </div>
          ) : total === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Sin resultados para «{query.trim()}».
            </p>
          ) : (
            <div className="space-y-2">
              {results.users.length > 0 && (
                <div>
                  <p className="flex items-center gap-1.5 px-2 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    <UserRound className="size-3" />
                    Artistas
                  </p>
                  {results.users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() =>
                        goTo(() =>
                          navigate({ to: "/miembros_/$userId", params: { userId: u.id } }),
                        )
                      }
                      className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-sm transition-colors hover:bg-secondary"
                    >
                      <UserAvatar
                        url={u.avatar_url ?? null}
                        name={u.display_name || u.username}
                        className="size-7 text-xs"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{u.display_name || u.username}</span>
                        <span className="ml-1.5 text-xs text-muted-foreground">@{u.username}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.communities.length > 0 && (
                <div>
                  <p className="flex items-center gap-1.5 px-2 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    <Compass className="size-3" />
                    Comunidades
                  </p>
                  {results.communities.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => goTo(() => navigate({ to: "/comunidades" }))}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-sm transition-colors hover:bg-secondary"
                    >
                      <UserAvatar
                        url={c.avatar_url ?? null}
                        name={c.name}
                        className="size-7 text-xs"
                      />
                      <span className="truncate font-medium">{c.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.boards.length > 0 && (
                <div>
                  <p className="flex items-center gap-1.5 px-2 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    <Layers className="size-3" />
                    Tableros de Moore
                  </p>
                  {results.boards.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => goTo(() => navigate({ to: "/moore" }))}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-sm transition-colors hover:bg-secondary"
                    >
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
                        <Layers className="size-3.5" />
                      </span>
                      <span className="truncate font-medium">{b.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
