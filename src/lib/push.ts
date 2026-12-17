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

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export async function subscribeToPush(
  userId: string,
  vapidPublicKey?: string,
  options?: { forceRenew?: boolean },
): Promise<boolean> {
  if (!isPushSupported()) {
    throw new Error("Tu navegador o dispositivo no soporta notificaciones push.");
  }

  const resolvedKey = (vapidPublicKey || import.meta.env.VITE_VAPID_PUBLIC_KEY || "").trim();
  if (!resolvedKey) {
    throw new Error("Falta la clave pública VAPID en las variables de entorno.");
  }

  // 1. Verificar o solicitar permiso del navegador
  let permission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  if (permission !== "granted") {
    throw new Error(
      permission === "denied"
        ? "Las notificaciones están bloqueadas en el navegador. Actívalas en los ajustes del sitio."
        : "Permiso de notificaciones no concedido.",
    );
  }

  // 2. Registrar y esperar a que el Service Worker esté listo
  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;

  // 3. Reutilizar suscripción existente salvo que se fuerce renovación (ej. rotación VAPID)
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && options?.forceRenew) {
    await subscription.unsubscribe().catch(() => {});
    subscription = null;
  }

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(resolvedKey),
    });
  }

  const subJson = subscription.toJSON();
  const endpoint = subJson.endpoint;
  const p256dh = subJson.keys?.["p256dh"];
  const auth = subJson.keys?.["auth"];

  if (!endpoint || !p256dh || !auth) {
    throw new Error("No se pudieron obtener las claves de suscripción del dispositivo.");
  }

  // 4. Guardar o actualizar en public.push_subscriptions
  const { error } = await (supabase.from as any)("push_subscriptions").upsert(
    {
      user_id: userId,
      endpoint,
      p256dh,
      auth,
    },
    { onConflict: "endpoint" },
  );

  if (error) throw error;
  return true;
}

export async function unsubscribeFromPush(userId?: string): Promise<boolean> {
  if (!isPushSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    const endpoint = sub?.endpoint;

    if (sub) {
      await sub.unsubscribe().catch(() => {});
    }

    if (endpoint) {
      let query = (supabase.from as any)("push_subscriptions").delete().eq("endpoint", endpoint);
      if (userId) {
        query = query.eq("user_id", userId);
      }
      await query;
    }

    return true;
  } catch {
    return false;
  }
}

export async function isPushSubscribed(): Promise<boolean> {
  if (!isPushSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    if (!reg) return false;
    const sub = await reg.pushManager.getSubscription();
    return Boolean(sub);
  } catch {
    return false;
  }
}
