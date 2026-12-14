import webpush from "web-push";

webpush.setVapidDetails(
  "mailto:admin@dreamyartist.app",
  process.env.VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!
);

export async function broadcastPushNotification(title: string, body: string, url: string) {
  // 1. Obtener todas las suscripciones activas
  const { data: subscriptions } = await supabaseAdmin
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth");

  if (!subscriptions || subscriptions.length === 0) return;

  const payload = JSON.stringify({ title, body, url });

  // 2. Enviar a cada dispositivo en paralelo
  const promises = subscriptions.map(async (sub) => {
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
      // Si el usuario desinstaló la app o revocó el permiso, se elimina la suscripción caducada (código 410 o 404)
      if (err.statusCode === 410 || err.statusCode === 404) {
        await supabaseAdmin.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      }
    }
  });

  await Promise.allSettled(promises);
}
