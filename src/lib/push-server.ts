import { createServerFn } from "@tanstack/react-start";

// Inicializa web-push en el servidor de forma segura
async function getWebPush() {
  const mod = await import("web-push");
  const webpush = mod.default ?? mod;

  const publicKey = (process.env["VAPID_PUBLIC_KEY"] || process.env["VITE_VAPID_PUBLIC_KEY"])?.trim();
  const privateKey = process.env["VAPID_PRIVATE_KEY"]?.trim();

  if (!publicKey || !privateKey) {
    console.error("[push-server] Faltan claves VAPID:", {
      hasPublicKey: Boolean(publicKey),
      hasPrivateKey: Boolean(privateKey),
    });
    throw new Error("Faltan VAPID_PUBLIC_KEY o VAPID_PRIVATE_KEY en el entorno del servidor.");
  }

  webpush.setVapidDetails("mailto:admin@dreamyartist.app", publicKey, privateKey);
  return webpush;
}

// 1. Enviar aviso general a TODOS los miembros
export const sendAnnouncementPushFn = createServerFn({ method: "POST" })
  .validator((data: { title: string; content: string }) => data)
  .handler(async ({ data }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const webpush = await getWebPush();

      const { data: subscriptions, error: subError } = await (supabaseAdmin.from as any)("push_subscriptions")
        .select("endpoint, p256dh, auth");

      if (subError) {
        console.error("[push-server] Error leyendo push_subscriptions:", subError);
        return { success: false, count: 0 };
      }

      if (!subscriptions || subscriptions.length === 0) {
        console.warn("[push-server] No hay suscripciones en push_subscriptions.");
        return { success: true, count: 0 };
      }

      const payload = JSON.stringify({
        title: `📢 ${data.title}`,
        body: data.content,
        url: "/retos",
      });

      let sent = 0;
      let failed = 0;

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
        }
      );

      await Promise.allSettled(promises);
      console.log("[push-server] Resumen envío aviso:", { total: subscriptions.length, sent, failed });
      return { success: sent > 0, count: sent, failed };
    } catch (error) {
      console.error("[push-server] Error al enviar push de aviso:", error);
      return { success: false, count: 0 };
    }
  });

// 2. Enviar notificación ÚNICAMENTE a los ADMINISTRADORES cuando entra una solicitud
export const notifyAdminsNewMemberFn = createServerFn({ method: "POST" })
  .validator((data: { username: string; instagram: string }) => data)
  .handler(async ({ data }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const webpush = await getWebPush();

      const { data: adminRoles, error: roleError } = await (supabaseAdmin.from as any)("user_roles")
        .select("user_id")
        .eq("role", "admin");

      if (roleError) {
        console.error("[push-server] Error leyendo user_roles:", roleError);
        return { success: false, count: 0 };
      }

      const adminUserIds = (adminRoles || []).map((r: any) => r.user_id);
      if (adminUserIds.length === 0) {
        console.warn("[push-server] No se encontraron usuarios con rol admin.");
        return { success: true, count: 0 };
      }

      const { data: subscriptions, error: subError } = await (supabaseAdmin.from as any)("push_subscriptions")
        .select("endpoint, p256dh, auth")
        .in("user_id", adminUserIds);

      if (subError) {
        console.error("[push-server] Error leyendo suscripciones de admins:", subError);
        return { success: false, count: 0 };
      }

      if (!subscriptions || subscriptions.length === 0) {
        console.warn("[push-server] Ningún admin tiene suscripción activa en push_subscriptions.");
        return { success: true, count: 0 };
      }

      const payload = JSON.stringify({
        title: "👋 Nueva solicitud de ingreso",
        body: `@${data.username} (${data.instagram}) solicitó unirse. Toca para revisar y aprobar.`,
        url: "/retos",
      });

      let sent = 0;
      let failed = 0;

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
            sent += 1;
          } catch (err: any) {
            failed += 1;
            console.error("[push-server] Falló sendNotification a admin:", {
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
        }
      );

      await Promise.allSettled(promises);
      console.log("[push-server] Resumen envío a admins:", { total: subscriptions.length, sent, failed });
      return { success: sent > 0, count: sent, failed };
    } catch (error) {
      console.error("[push-server] Error al notificar a administradores:", error);
      return { success: false, count: 0 };
    }
  });
