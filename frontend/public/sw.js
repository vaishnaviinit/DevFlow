// The service worker. The browser runs it to show push notifications, also
// when no DevFlow tab is open.

self.addEventListener("push", (event) => {
  const message = event.data ? event.data.json() : {};
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      // you are looking at DevFlow, the bell and badges already tell you
      if (windows.some((w) => w.focused)) return;
      return self.registration.showNotification(message.title || "DevFlow", {
        body: message.body,
        icon: "/icon-192.png",
        tag: message.tag,
        renotify: Boolean(message.tag),
        data: { url: message.url },
      });
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // only pages of this website
  const url = new URL(event.notification.data?.url || "/dashboard", self.location.origin);
  if (url.origin !== self.location.origin) return;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows[0];
      if (!open) return self.clients.openWindow(url.href);
      await open.focus();
      return open.navigate(url.href).catch(() => self.clients.openWindow(url.href));
    })
  );
});
