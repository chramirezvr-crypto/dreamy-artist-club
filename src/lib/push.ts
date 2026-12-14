// src/lib/push.ts
import { supabase } from "@/integrations/supabase/client";

function urlBase64ToUint8Array(base64String: string) {
  const cleanKey = base64String.trim();
  const padding = "=".repeat((4 - (cleanKey.length % 4)) % 4);
  const base64 = (cleanKey + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeToPush(userId: string, vapidPublicKey: string) {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error("Tu navegador o dispositivo no soporta notificaciones push.");
  }

  if (!vapidPublicKey?.trim()) {
    throw new Error("Falta la clave pública VAPID en las variables de entorno.");
  }

  // 1. Pedir permiso al usuario
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Permiso de notificaciones denegado en el dispositivo.");
  }

  // 2. Registrar el Service Worker
  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;

  // 3. Limpiar suscripción anterior si existía para evitar conflictos al rotar VAPID
  const existingSub = await registration.pushManager.getSubscription();
  if (existingSub) {
    await existingSub.unsubscribe().catch(() => {});
  }

  // 4. Crear la nueva suscripción
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
  });

  const subJson = subscription.toJSON();
  const endpoint = subJson.endpoint;
  const p256dh = subJson.keys?.["p256dh"];
  const auth = subJson.keys?.["auth"];

  if (!endpoint || !p256dh || !auth) {
    throw new Error("No se pudieron obtener las claves del dispositivo.");
  }

  // 5. Guardar en la tabla push_subscriptions
  const { error } = await (supabase.from as any)("push_subscriptions").upsert(
    {
      user_id: userId,
      endpoint,
      p256dh,
      auth,
    },
    { onConflict: "endpoint" }
  );

  if (error) throw error;
  return true;
}

export async function isPushSubscribed(): Promise<boolean> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    if (!reg) return false;
    const sub = await reg.pushManager.getSubscription();
    return !!sub;
  } catch {
    return false;
  }
}
