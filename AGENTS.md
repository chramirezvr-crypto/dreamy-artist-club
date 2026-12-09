<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Auth uses a synthetic email `<username>@users.dreamyartist.app` (src/lib/dreamy.ts) with auto-confirm on; why: users must sign in with username only.
- Totem balances change only via SECURITY DEFINER RPCs (`admin_adjust_totems`, `admin_set_participation`) that also write `totem_logs`; a trigger blocks direct edits of `profiles.totems`/`username`. Why: balance must stay auditable.
- Marking a participation "completed" awards the activity reward once; moving it away reverts it. Why: avoid double rewards.
- The first user to sign up becomes admin (signup trigger); admins promote others in /admin.
- Data access is browser supabase client + RLS; protected pages live under src/routes/_authenticated/.
- Avatars live in the private `avatars` bucket under `<user_id>/…`; the profile stores a 10-year signed URL in `avatar_url`. Why: the workspace blocks public buckets.
- Profile social links are stored as a `socials` jsonb map (instagram, tiktok, x, artstation, behance, web). Why: add networks without schema changes.
- Instagram handle is required, normalized by `clean_instagram()` and globally unique (banned profiles keep theirs); why: admins identify members and banned people can't re-register.
- Bans go only through `admin_ban_user`/`admin_unban_user`; banned users see a suspension screen in the `_authenticated` layout.
