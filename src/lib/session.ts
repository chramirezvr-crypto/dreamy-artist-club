import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type SystemRole = "owner" | "admin" | "moderator" | "member";

export type ModeratorPermissions = {
  can_create_roles: boolean;
  can_assign_roles: boolean;
  can_manage_posts: boolean;
  can_send_notices: boolean;
  can_manage_challenges: boolean;
  can_moderate_members: boolean;
};

export const DEFAULT_MOD_PERMISSIONS: ModeratorPermissions = {
  can_create_roles: true,
  can_assign_roles: false,
  can_manage_posts: true,
  can_send_notices: false,
  can_manage_challenges: false,
  can_moderate_members: false,
};

export type CommunityRoleBadge = {
  id: string;
  name: string;
  slug: string;
  color_hex: string;
};

export type AquelarreSummary = {
  id: string;
  name: string;
  slug: string;
  color_hex: string;
  badge_url?: string | null;
};

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async () => {
    const { data: auth } = await supabase.auth.getUser();
    const user = auth.user;
    if (!user) return null;

    const [{ data: profile }, { data: roles }, { data: modPermsRow }, { data: extraRoleRows }] =
      await Promise.all([
        supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", user.id),
        supabase
          .from("moderator_permissions")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("profile_community_roles")
          .select("community_roles(id, name, slug, color_hex)")
          .eq("profile_id", user.id),
      ]);

    if (!profile) return null;

    const roleSet = new Set<SystemRole>(
      (roles ?? []).map((r: { role: string }) => r.role as SystemRole),
    );

    const isOwner = roleSet.has("owner");
    const isAdmin = isOwner || roleSet.has("admin");
    const isMod = !isAdmin && roleSet.has("moderator");

    const systemRole: SystemRole = isOwner
      ? "owner"
      : isAdmin
        ? "admin"
        : isMod
          ? "moderator"
          : "member";

    const modPermissions: ModeratorPermissions = {
      ...DEFAULT_MOD_PERMISSIONS,
      ...(modPermsRow ?? {}),
    };

    const communityRoles: CommunityRoleBadge[] = (extraRoleRows ?? [])
      .map((row: Record<string, unknown>) => row.community_roles as CommunityRoleBadge | null)
      .filter((r): r is CommunityRoleBadge => Boolean(r?.id));

    let aquelarre: AquelarreSummary | null = null;
    const aquelarreId = (profile as Record<string, unknown>).aquelarre_id as string | null | undefined;
    if (aquelarreId) {
      const { data: aq } = await supabase
        .from("aquelarres")
        .select("id, name, slug, color_hex, badge_url")
        .eq("id", aquelarreId)
        .maybeSingle();
      aquelarre = (aq as AquelarreSummary | null) ?? null;
    }

    return {
      profile,
      systemRole,
      roles: Array.from(roleSet),
      isOwner,
      isAdmin,
      isMod,
      modPermissions,
      canManageAquelerres: isAdmin,
      canCreateCommunityRoles: isAdmin || (isMod && modPermissions.can_create_roles),
      canSendNotices: isAdmin || (isMod && modPermissions.can_send_notices),
      canManageChallenges: isAdmin || (isMod && modPermissions.can_manage_challenges),
      aquelarre,
      communityRoles,
    };
  },
});

export function useMe() {
  return useQuery(meQuery);
}
