import { createServerFn } from "@tanstack/react-start";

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

// Inicializa web-push en el servidor de forma segura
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

// Helper reutilizable para enviar a una lista de suscripciones y limpiar endpoints muertos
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
    url: payload.url || "/",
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

        // Si el navegador dio de baja el endpoint, lo borramos de la tabla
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

// 1. Enviar aviso general a TODOS los miembros
export const sendAnnouncementPushFn = createServerFn({ method: "POST" })
  .validator((data: { title: string; content: string; url?: string }) => data)
  .handler(async ({ data }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const { data: subscriptions, error: subError } = await (
        supabaseAdmin.from as any
      )("push_subscriptions").select("endpoint, p256dh, auth");

      if (subError) {
        console.error("[push-server] Error leyendo push_subscriptions:", subError);
        return { success: false, count: 0, failed: 0 };
      }

      const result = await sendToSubscriptions(
        (subscriptions ?? []) as SubscriptionRow[],
        {
          title: `📢 ${data.title}`,
          body: data.content,
          url: data.url || "/retos",
        }
      );

      console.log("[push-server] Resumen envío aviso:", result);
      return result;
    } catch (error) {
      console.error("[push-server] Error al enviar push de aviso:", error);
      return { success: false, count: 0, failed: 0 };
    }
  });

// 2. Enviar notificación ÚNICAMENTE a los ADMINISTRADORES (ej. nueva solicitud de ingreso)
export const notifyAdminsNewMemberFn = createServerFn({ method: "POST" })
  .validator((data: { username: string; instagram: string; url?: string }) => data)
  .handler(async ({ data }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const { data: adminRoles, error: roleError } = await (
        supabaseAdmin.from as any
      )("user_roles")
        .select("user_id")
        .eq("role", "admin");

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

      const result = await sendToSubscriptions(
        (subscriptions ?? []) as SubscriptionRow[],
        {
          title: "👋 Nueva solicitud de ingreso",
          body: `@${data.username} (${data.instagram}) solicitó unirse. Toca para revisar y aprobar.`,
          url: data.url || "/retos",
        }
      );

      console.log("[push-server] Resumen envío a admins:", result);
      return result;
    } catch (error) {
      console.error("[push-server] Error al notificar a administradores:", error);
      return { success: false, count: 0, failed: 0 };
    }
  });

// 3. Enviar notificación a UN usuario específico (mensajes, likes, amistades, retos)
export const sendPushToUserFn = createServerFn({ method: "POST" })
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

      const result = await sendToSubscriptions(
        (subscriptions ?? []) as SubscriptionRow[],
        {
          title: data.title,
          body: data.body,
          url: data.url || "/",
        }
      );

      console.log("[push-server] Resumen envío a usuario:", result);
      return result;
    } catch (error) {
      console.error("[push-server] Error al enviar push a usuario:", error);
      return { success: false, count: 0, failed: 0 };
    }
  });
