// Service Worker PWA — Truco Uruguayo v2.10.0
const CACHE_NAME = 'truco-uy-v2.10.0';
const V = '2.10.0';
const VOICES = ['truco', 'retruco', 'vale_4', 'envido', 'real_envido', 'falta_envido', 'flor', 'contra_flor', 'contra_flor_al_resto', 'con_flor_me_achico', 'quiero', 'no_quiero', 'son_buenas', 'me_voy_al_mazo'];
const PRECACHE_ASSETS = [
    '/', '/index.html', '/guia-truco-uruguayo.html', '/llms.txt', '/manifest.json',
    `/css/style.css?v=${V}`, `/js/soundmanager.js?v=${V}`, `/js/statsmanager.js?v=${V}`, `/js/uimanager.js?v=${V}`,
    `/js/gamestatemanager.js?v=${V}`, `/js/firebasemanager.js?v=${V}`, `/js/chatmanager.js?v=${V}`, `/js/app.js?v=${V}`,
    '/assets/icons/favicon-64.png', '/assets/icons/icon-192.png', '/assets/icons/icon-512.png',
    '/assets/thumb.jpg', '/assets/cards_tatu/carta_reverso.png',
    '/assets/cards/back_blue.png', '/assets/cards/back_red.png',
    ...VOICES.map(v => `/assets/audio_voices/${v}.mp3`)
];

const saveCache = (req, res) => {
    if (res && res.status === 200) {
        const clone = res.clone();
        caches.open(CACHE_NAME).then(c => c.put(req, clone));
    }
    return res;
};

self.addEventListener('install', (e) => {
    e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(PRECACHE_ASSETS).catch(() => {})).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
    e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
    const { request } = e;
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.hostname.includes('firebaseio.com') || url.hostname.includes('googleapis.com')) return;

    if (request.mode === 'navigate') {
        e.respondWith(fetch(request).catch(() => caches.match('/index.html') || caches.match('/')));
        return;
    }
    if (url.origin === self.location.origin && /\.(css|js)$/.test(url.pathname)) {
        e.respondWith(fetch(request).then(r => saveCache(request, r)).catch(() => caches.match(request) || caches.match(url.pathname)));
        return;
    }
    if (url.origin === self.location.origin) {
        e.respondWith(caches.match(request).then(c => c || fetch(request).then(r => saveCache(request, r)).catch(() => request.destination === 'image' ? caches.match('/assets/cards_tatu/carta_reverso.png') : undefined)));
        return;
    }
    e.respondWith(caches.match(request).then(c => {
        const net = fetch(request).then(r => saveCache(request, r)).catch(() => c);
        return c || net;
    }));
});
