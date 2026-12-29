import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type PushPayload = {
  title: string;
  body: string;
  url?: string;
};

type SubscriptionRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

function safeInternalPath(raw?: string, fallback = "/"): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return fallback;
  return trimmed;
}

async function assertAdminOrOwner(supabase: any, userId: string): Promise<void> {
  const { data: roles, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin", "owner"]);

  if (error || !roles || roles.length === 0) {
    throw new Error("No tienes permisos de administrador para realizar esta acción.");
  }
}

async function getWebPush() {
  const mod = await import("web-push");
  const webpush = mod.default ?? mod;

  const publicKey = (
    process.env["VAPID_PUBLIC_KEY"] || process.env["VITE_VAPID_PUBLIC_KEY"]
  )?.trim();
  const privateKey = process.env["VAPID_PRIVATE_KEY"]?.trim();

  if (!publicKey || !privateKey) {
    console.error("[push-server] Faltan claves VAPID:", {
      hasPublicKey: Boolean(publicKey),
      hasPrivateKey: Boolean(privateKey),
    });
    throw new Error(
      "Faltan VAPID_PUBLIC_KEY o VAPID_PRIVATE_KEY en el entorno del servidor."
    );
  }

  webpush.setVapidDetails("mailto:admin@dreamyartist.app", publicKey, privateKey);
  return webpush;
}

async function sendToSubscriptions(
  subscriptions: SubscriptionRow[],
  payload: PushPayload
) {
  if (!subscriptions.length) {
    return { success: true, count: 0, failed: 0 };
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const webpush = await getWebPush();
  const jsonPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: safeInternalPath(payload.url, "/"),
  });

  let sent = 0;
  let failed = 0;

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          jsonPayload
        );
        sent += 1;
      } catch (err: any) {
        failed += 1;
        console.error("[push-server] Falló sendNotification:", {
          statusCode: err?.statusCode,
          body: err?.body,
          message: err?.message,
          endpoint: sub.endpoint?.slice(0, 60),
        });

        if (err?.statusCode === 410 || err?.statusCode === 404) {
          await (supabaseAdmin.from as any)("push_subscriptions")
            .delete()
            .eq("endpoint", sub.endpoint);
        }
      }
    })
  );

  return { success: sent > 0, count: sent, failed };
}

export const sendAnnouncementPushFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { title: string; content: string; url?: string }) => data)
  .handler(async ({ data, context }) => {
    await assertAdminOrOwner(context.supabase, context.userId);

    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const { data: subscriptions, error: subError } = await (
        supabaseAdmin.from as any
      )("push_subscriptions").select("endpoint, p256dh, auth");

      if (subError) {
        console.error("[push-server] Error leyendo push_subscriptions:", subError);
        return { success: false, count: 0, failed: 0 };
      }

      return await sendToSubscriptions((subscriptions ?? []) as SubscriptionRow[], {
        title: `📢 ${data.title}`,
        body: data.content,
        url: safeInternalPath(data.url, "/principal"),
      });
    } catch (error) {
      console.error("[push-server] Error al enviar push de aviso:", error);
      return { success: false, count: 0, failed: 0 };
    }
  });

export const notifyAdminsNewMemberFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { username: string; instagram: string; url?: string }) => data)
  .handler(async ({ data }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const { data: adminRoles, error: roleError } = await (
        supabaseAdmin.from as any
      )("user_roles")
        .select("user_id")
        .in("role", ["admin", "owner"]);

      if (roleError) {
        console.error("[push-server] Error leyendo user_roles:", roleError);
        return { success: false, count: 0, failed: 0 };
      }

      const adminUserIds = (adminRoles || []).map((r: any) => r.user_id);
      if (adminUserIds.length === 0) {
        return { success: true, count: 0, failed: 0 };
      }

      const { data: subscriptions, error: subError } = await (
        supabaseAdmin.from as any
      )("push_subscriptions")
        .select("endpoint, p256dh, auth")
        .in("user_id", adminUserIds);

      if (subError) {
        console.error("[push-server] Error leyendo suscripciones de admins:", subError);
        return { success: false, count: 0, failed: 0 };
      }

      return await sendToSubscriptions((subscriptions ?? []) as SubscriptionRow[], {
        title: "👋 Nueva solicitud de ingreso",
        body: `@${data.username} (${data.instagram}) solicitó unirse. Toca para revisar y aprobar.`,
        url: safeInternalPath(data.url, "/principal"),
      });
    } catch (error) {
      console.error("[push-server] Error al notificar a administradores:", error);
      return { success: false, count: 0, failed: 0 };
    }
  });

export const sendPushToUserFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: { userId: string; title: string; body: string; url?: string }) => data
  )
  .handler(async ({ data }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const { data: subscriptions, error: subError } = await (
        supabaseAdmin.from as any
      )("push_subscriptions")
        .select("endpoint, p256dh, auth")
        .eq("user_id", data.userId);

      if (subError) {
        console.error("[push-server] Error leyendo suscripciones del usuario:", subError);
        return { success: false, count: 0, failed: 0 };
      }

      return await sendToSubscriptions((subscriptions ?? []) as SubscriptionRow[], {
        title: data.title,
        body: data.body,
        url: safeInternalPath(data.url, "/"),
      });
    } catch (error) {
      console.error("[push-server] Error al enviar push a usuario:", error);
      return { success: false, count: 0, failed: 0 };
    }
  });

export const reviewMembershipFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      adminUserId?: string;
      targetUserId: string;
      nextStatus: "approved" | "rejected";
    }) => data
  )
  .handler(async ({ data, context }) => {
    // Verificar rol real usando la sesión autenticada del servidor (nunca confiar en adminUserId)
    await assertAdminOrOwner(context.supabase, context.userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: updated, error: updError } = await (supabaseAdmin.from as any)("profiles")
      .update({ membership_status: data.nextStatus })
      .eq("id", data.targetUserId)
      .select("id, membership_status")
      .maybeSingle();

    if (updError) {
      throw new Error(updError.message || "Error al actualizar el perfil.");
    }
    if (!updated) {
      throw new Error("No se encontró el perfil para actualizar.");
    }

    const approved = data.nextStatus === "approved";
    try {
      const { data: subs } = await (supabaseAdmin.from as any)("push_subscriptions")
        .select("endpoint, p256dh, auth")
        .eq("user_id", data.targetUserId);

      if (subs?.length) {
        await sendToSubscriptions(subs as SubscriptionRow[], {
          title: approved ? "¡Solicitud aprobada!" : "Actualización de solicitud",
          body: approved
            ? "Tu solicitud de ingreso a la comunidad fue aprobada."
            : "Tu solicitud de ingreso no fue aprobada.",
          url: approved ? "/principal" : "/auth",
        });
      }
    } catch (pushErr) {
      console.warn("[push-server] Error enviando push de membresía:", pushErr);
    }

    return { ok: true, status: updated.membership_status };
  });
