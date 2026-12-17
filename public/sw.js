// public/sw.js

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let data = {
    title: "Dreamy & Artist",
    body: "Tienes una nueva notificación.",
    url: "/retos",
  };

  try {
    data = { ...data, ...event.data.json() };
  } catch {
    data.body = event.data.text() || data.body;
  }

  const options = {
    body: data.body,
    icon: "/favicon.ico",
    badge: "/favicon.ico",
    data: {
      url: data.url || "/retos",
    },
  };

  event.waitUntil(self.registration.showNotification(data.title, options));
});

// Al hacer clic en la notificación en la barra del celular
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/retos";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      // Si la app ya está abierta, enfocarse en ella
      for (const client of clientList) {
        if (client.url.includes(targetUrl) && "focus" in client) {
          return client.focus();
        }
      }
      // Si está cerrada, abrir una nueva ventana
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
