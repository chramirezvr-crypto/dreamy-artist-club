// public/sw.js

self.addEventListener("push", (event) => {
  if (!event.data) return;

  try {
    const data = event.data.json();
    const title = data.title || "Dreamy & Artist";
    const options = {
      body: data.body || "Tienes una nueva notificación.",
      icon: "/favicon.ico", // O el icono de tu app
      badge: "/favicon.ico",
      data: {
        url: data.url || "/retos",
      },
    };

    event.waitUntil(self.registration.showNotification(title, options));
  } catch (err) {
    console.error("Error al procesar notificación push:", err);
  }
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
