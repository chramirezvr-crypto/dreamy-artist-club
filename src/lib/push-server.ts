import webpush from "web-push";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

function initWebPush() {
  const publicKey = process.env["VAPID_PUBLIC_KEY"];
  const privateKey = process.env["VAPID_PRIVATE_KEY"];

  if (publicKey && privateKey) {
    webpush.setVapidDetails(
      "mailto:admin@dreamyartist.app",
      publicKey,
      privateKey
    );
  }
}

export async function broadcastPushNotification(title: string, body: string, url = "/retos") {
  initWebPush();

  // 1. Obtener todas las suscripciones activas
  const { data: subscriptions, error } = await (supabaseAdmin.from as any)("push_subscriptions")
    .select("endpoint, p256dh, auth");

  if (error || !subscriptions || subscriptions.length === 0) return;

  const payload = JSON.stringify({ title, body, url });

  // 2. Enviar a cada dispositivo en paralelo
  const promises = (subscriptions as Array<{ endpoint: string; p256dh: string; auth: string }>).map(async (sub) => {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        payload
      );
    } catch (err: any) {
      // Si el usuario desinstaló la app o revocó el permiso (410 Gone / 404 Not Found), limpiamos la suscripción
      if (err?.statusCode === 410 || err?.statusCode === 404) {
        await (supabaseAdmin.from as any)("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      }
    }
  });

  await Promise.allSettled(promises);
}
