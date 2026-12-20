// يخلي التطبيق يشتغل من غير إنترنت بعد أول فتح
// لو عدّلت الملف ده غيّر VERSION عشان الأجهزة تاخد النسخة الجديدة
const VERSION = 'misbaha-v2';
const SHELL = ['/', '/manifest.webmanifest', '/icons/apple-touch-icon.png', '/icons/icon-192.png', '/icons/icon-512.png'];
const PAGE = '/';
const NET_TIMEOUT = 5000;

self.addEventListener('install', e => {
  // cache: 'reload' عشان ناخد الملفات من السيرفر مش من كاش المتصفح القديم
  e.waitUntil(
    caches.open(VERSION)
      .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// fetch بحد أقصى للوقت: لو الشبكة بطيئة جداً نرجع للنسخة المحفوظة
function fetchWithTimeout(req, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(req, { cache: 'no-store' }).then(r => { clearTimeout(t); resolve(r); }, err => { clearTimeout(t); reject(err); });
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // الصفحة نفسها: من الشبكة أولاً عشان التحديثات توصل، ولو مفيش نت من آخر نسخة اتحفظت
  if (req.mode === 'navigate') {
    let saving = Promise.resolve();
    const net = fetchWithTimeout(req, NET_TIMEOUT).then(res => {
      if (res.ok) { const copy = res.clone(); saving = caches.open(VERSION).then(c => c.put(PAGE, copy)); }
      return res;
    });
    // الحفظ جوه waitUntil عشان الآيفون ما يوقفش الـ service worker قبل ما النسخة الجديدة تتحفظ
    e.waitUntil(net.then(() => saving).catch(() => {}));
    e.respondWith(net.then(res => res.ok ? res : caches.match(PAGE).then(c => c || res))
      .catch(() => caches.match(PAGE).then(c => c || Response.error())));
    return;
  }

  // باقي ملفات التطبيق والخطوط: من الكاش أولاً
  const cacheable = url.origin === location.origin ||
    url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!cacheable) return;
  e.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') {
        const copy = res.clone();
        e.waitUntil(caches.open(VERSION).then(c => c.put(req, copy)));
      }
      return res;
    }))
  );
});
