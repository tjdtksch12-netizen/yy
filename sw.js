/* 📓 일기앱: 앱 파일을 폰에 저장해 두고 바로 열기
   index.html 과 같은 폴더에 올리세요. 일기 데이터는 여기서 저장하지 않습니다. */
const CACHE = "diary-shell-v1";
const HOME = new URL("./", self.location).href;
const PAGE = HOME + "index.html";
const SDK = "https://www.gstatic.com/firebasejs/";
const FONT_CSS = "https://fonts.googleapis.com/css2";
const FONT_FILE = "https://fonts.gstatic.com/";
const SDK_FILES = ["firebase-app.js", "firebase-database.js", "firebase-auth.js"].map((f) => SDK + "13.4.0/" + f);

let changed = false;

async function fetchPage() {
  const res = await fetch(PAGE, { cache: "no-cache" });
  if (!res.ok || res.redirected) throw new Error("page " + res.status);
  return res;
}

// 서버의 새 index.html 을 받아 두고, 바뀌었으면 화면에 알려 줌
async function refreshPage() {
  const res = await fetchPage();
  const cache = await caches.open(CACHE);
  const old = await cache.match(PAGE);
  const before = old ? await old.text() : null;
  const after = await res.clone().text();
  await cache.put(PAGE, res);
  if (before !== null && before !== after) {
    changed = true;
    (await self.clients.matchAll({ type: "window" })).forEach((c) => c.postMessage("diary-updated"));
  }
}

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.put(PAGE, await fetchPage());
    await Promise.allSettled(SDK_FILES.map((u) => cache.add(u)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("diary-shell-") && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (e) => {
  if (e.data === "diary-hello" && changed && e.source) e.source.postMessage("diary-updated");
});

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request.url);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request.url, res.clone()).catch(() => {});
  return res;
}

async function fontCss(e) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(e.request.url);
  const fresh = fetch(e.request.url).then(async (res) => {
    if (res.ok) await cache.put(e.request.url, res.clone());
    return res;
  });
  if (!hit) return fresh.catch(() => fetch(e.request));
  e.waitUntil(fresh.catch(() => {}));
  return hit;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (req.mode === "navigate") {
    const bare = req.url.split("#")[0].split("?")[0];
    if (bare !== HOME && bare !== PAGE) return; // 같은 저장소의 다른 페이지는 건드리지 않음
    const cached = caches.open(CACHE).then((c) => c.match(PAGE));
    e.respondWith(cached.then((hit) => hit || fetch(req)));
    changed = false;
    // 저장해 둔 화면을 먼저 보여 주고, 새 버전은 뒤에서 확인
    e.waitUntil(cached.then((hit) => hit && new Promise((r) => setTimeout(r, 300))).then(refreshPage).catch(() => {}));
  } else if (req.url.startsWith(SDK) || req.url.startsWith(FONT_FILE)) {
    e.respondWith(cacheFirst(req));
  } else if (req.url.startsWith(FONT_CSS)) {
    e.respondWith(fontCss(e));
  }
});
