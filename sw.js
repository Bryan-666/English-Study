/* 看图学英语 · 离线缓存
   - 页面本体、图标：预缓存（改版本号即可强制更新）
   - 单词图片 / 英文音频 / 中文音频（远程 CDN）：第一次播放后自动缓存，之后离线可用
*/
const VERSION = "v1";
const CORE_CACHE = "core-" + VERSION;
const MEDIA_CACHE = "media-" + VERSION;
const CORE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./apple-touch-icon.png",
  "./favicon-32.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CORE_CACHE).then((c) =>
      Promise.all(CORE.map((u) => fetch(u, { cache: "reload" })
        .then((r) => (r.ok ? c.put(u, r) : null))
        .catch(() => null)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CORE_CACHE && k !== MEDIA_CACHE).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // 页面跳转：网络优先，断网用缓存
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CORE_CACHE).then((c) => c.put("./index.html", copy));
        return res;
      }).catch(() => caches.match("./index.html").then((r) => r || caches.match("./")))
    );
    return;
  }

  // 站内静态资源：缓存优先
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.match(req).then((hit) =>
        hit || fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CORE_CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
      )
    );
    return;
  }

  // 远程图片 / 音频：缓存优先。
  // 音频元素会发 Range 请求（服务器回 206，无法整段缓存），所以统一按「普通 URL」取整段再缓存，
  // 命中缓存时直接回整段 200，浏览器照样能播。
  if (/media\.doubao\.com|aka\.doubaocdn\.com|dict\.youdao\.com/.test(url.hostname)) {
    const key = url.origin + url.pathname + (url.search || "");
    e.respondWith(
      caches.match(key).then((hit) => {
        if (hit) return hit;
        return fetch(key, { credentials: "omit" }).then((res) => {
          if (res.status === 200) {
            const copy = res.clone();
            caches.open(MEDIA_CACHE).then((c) => c.put(key, copy));
          }
          return res;
        });
      })
    );
  }
});
