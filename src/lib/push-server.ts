import { createServerFn } from "@tanstack/react-start";

// Inicializa web-push en el servidor de forma segura
async function getWebPush() {
  const webpush = (await import("web-push")).default;
  const publicKey = process.env["VAPID_PUBLIC_KEY"] || process.env["VITE_VAPID_PUBLIC_KEY"];
  const privateKey = process.env["VAPID_PRIVATE_KEY"];

  if (publicKey && privateKey) {
    webpush.setVapidDetails(
      "mailto:admin@dreamyartist.app",
      publicKey,
      privateKey
    );
  }
  return webpush;
}

// 1. Enviar aviso general a TODOS los miembros
export const sendAnnouncementPushFn = createServerFn({ method: "POST" })
  .validator((data: { title: string; content: string }) => data)
  .handler(async ({ data }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const webpush = await getWebPush();

      const { data: subscriptions } = await (supabaseAdmin.from as any)("push_subscriptions")
        .select("endpoint, p256dh, auth");

      if (!subscriptions || subscriptions.length === 0) return { count: 0 };

      const payload = JSON.stringify({
        title: `📢 ${data.title}`,
        body: data.content,
        url: "/retos",
      });

      const promises = (subscriptions as Array<{ endpoint: string; p256dh: string; auth: string }>).map(
        async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              payload
            );
          } catch (err: any) {
            if (err?.statusCode === 410 || err?.statusCode === 404) {
              await (supabaseAdmin.from as any)("push_subscriptions")
                .delete()
                .eq("endpoint", sub.endpoint);
            }
          }
        }
      );

      await Promise.allSettled(promises);
      return { success: true, count: subscriptions.length };
    } catch (error) {
      console.error("Error al enviar push de aviso:", error);
      return { success: false };
    }
  });

// 2. Enviar notificación ÚNICAMENTE a los ADMINISTRADORES cuando entra una solicitud
export const notifyAdminsNewMemberFn = createServerFn({ method: "POST" })
  .validator((data: { username: string; instagram: string }) => data)
  .handler(async ({ data }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const webpush = await getWebPush();

      // Buscar quiénes tienen rol de admin
      const { data: adminRoles } = await (supabaseAdmin.from as any)("user_roles")
        .select("user_id")
        .eq("role", "admin");

      const adminUserIds = (adminRoles || []).map((r: any) => r.user_id);
      if (adminUserIds.length === 0) return { count: 0 };

      // Obtener suscripciones activas únicamente de esos administradores
      const { data: subscriptions } = await (supabaseAdmin.from as any)("push_subscriptions")
        .select("endpoint, p256dh, auth")
        .in("user_id", adminUserIds);

      if (!subscriptions || subscriptions.length === 0) return { count: 0 };

      const payload = JSON.stringify({
        title: "👋 Nueva solicitud de ingreso",
        body: `@${data.username} (${data.instagram}) solicitó unirse. Toca para revisar y aprobar.`,
        url: "/retos",
      });

      const promises = (subscriptions as Array<{ endpoint: string; p256dh: string; auth: string }>).map(
        async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              payload
            );
          } catch (err: any) {
            if (err?.statusCode === 410 || err?.statusCode === 404) {
              await (supabaseAdmin.from as any)("push_subscriptions")
                .delete()
                .eq("endpoint", sub.endpoint);
            }
          }
        }
      );

      await Promise.allSettled(promises);
      return { success: true, count: subscriptions.length };
    } catch (error) {
      console.error("Error al notificar a administradores:", error);
      return { success: false };
    }
  });
