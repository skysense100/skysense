"use strict";

const SW_VERSION = "skysense-v5";
const CACHE_PREFIX = "skysense-";
const STATIC_CACHE = `${SW_VERSION}-static`;
const PAGE_CACHE = `${SW_VERSION}-pages`;
const OFFLINE_FALLBACK_URL = "/offline.html";

const PRECACHE_STATIC_ASSETS = [
    "/css/style.css",
    "/js/common.js",
    "/js/shell.js",
    "/js/intro.js",
    "/js/app.js",
    "/js/grafik.js",
    "/js/history.js",
    "/js/status.js",
    "/js/prediksi.js",
    "/manifest.webmanifest",
    "/icons/icon-192.png",
    "/icons/icon-512.png",
    "/icons/icon-192-maskable.png",
    "/icons/icon-512-maskable.png",
    "/assets/brand/skysense-favicon.png",
    "/assets/brand/skysense-logo-horizontal-darkbg.png",
    "/assets/brand/skysense-symbol-darkbg.png",
    "/assets/brand/skysense-logo-vertical.png"
];

const PRECACHE_CORE_PAGES = [
    "/",
    OFFLINE_FALLBACK_URL
];

function isNetworkOnlyPath(pathname) {
    return (
        pathname.startsWith("/api/") ||
        pathname.startsWith("/socket.io/") ||
        pathname === "/avgdata"
    );
}

function isLocalStaticAsset(pathname) {
    return (
        pathname.startsWith("/css/") ||
        pathname.startsWith("/js/") ||
        pathname.startsWith("/icons/") ||
        pathname.startsWith("/assets/") ||
        pathname === "/manifest.webmanifest"
    );
}

function normalizePageKey(url) {
    const pathname = url.pathname;
    if (pathname === "/" || pathname === "/index.html") {
        return "/";
    }
    if (pathname === "/grafik.html" || pathname === "/grafik/") {
        return "/grafik";
    }
    if (pathname === "/riwayat.html" || pathname === "/riwayat/") {
        return "/riwayat";
    }
    if (pathname === "/status.html" || pathname === "/status/") {
        return "/status";
    }
    if (pathname === "/camera.html" || pathname === "/camera" || pathname === "/tentang/") {
        return "/tentang";
    }
    return pathname;
}

async function precacheGroup(cacheName, urls) {
    const cache = await caches.open(cacheName);
    await Promise.all(
        urls.map(async url => {
            try {
                const request = new Request(url, { cache: "reload" });
                const response = await fetch(request);
                if (response && response.ok) {
                    await cache.put(url, response);
                }
            } catch (error) {
                // Abaikan aset individual gagal saat instalasi agar tidak menggagalkan halaman offline inti.
            }
        })
    );
}

self.addEventListener("install", event => {
    event.waitUntil(
        Promise.all([
            precacheGroup(STATIC_CACHE, PRECACHE_STATIC_ASSETS),
            precacheGroup(PAGE_CACHE, PRECACHE_CORE_PAGES)
        ])
    );
});

self.addEventListener("message", event => {
    if (event.data && event.data.type === "SKYSENSE_SKIP_WAITING") {
        self.skipWaiting();
    }
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
            .then(keys =>
                Promise.all(
                    keys
                        .filter(key => key.startsWith(CACHE_PREFIX) && key !== STATIC_CACHE && key !== PAGE_CACHE)
                        .map(oldKey => caches.delete(oldKey))
                )
            )
            .then(() => self.clients.claim())
    );
});

async function handleNavigationRequest(request, url) {
    const pageCache = await caches.open(PAGE_CACHE);
    const cacheKey = normalizePageKey(url);

    try {
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok && networkResponse.type === "basic" && !networkResponse.redirected) {
            await pageCache.put(cacheKey, networkResponse.clone());
        }
        return networkResponse;
    } catch (error) {
        const cachedPage = await pageCache.match(cacheKey);
        if (cachedPage) {
            return cachedPage;
        }

        const offlineFallback = await pageCache.match(OFFLINE_FALLBACK_URL);
        if (offlineFallback) {
            return offlineFallback;
        }

        return new Response("SkySense sedang offline dan halaman tidak tersedia di cache.", {
            status: 503,
            statusText: "Service Unavailable",
            headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
    }
}

async function handleStaticAssetRequest(request, url) {
    const staticCache = await caches.open(STATIC_CACHE);
    const isCodeAsset = url.pathname.startsWith("/js/") || url.pathname.startsWith("/css/");

    if (isCodeAsset) {
        try {
            const networkResponse = await fetch(request);
            if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
                await staticCache.put(url.pathname, networkResponse.clone());
            }
            return networkResponse;
        } catch (error) {
            const cachedCode = await staticCache.match(url.pathname) || await staticCache.match(request);
            if (cachedCode) {
                return cachedCode;
            }
            throw error;
        }
    }

    const cachedAsset = await staticCache.match(url.pathname) || await staticCache.match(request);
    if (cachedAsset) {
        return cachedAsset;
    }

    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
        await staticCache.put(url.pathname, networkResponse.clone());
    }
    return networkResponse;
}

self.addEventListener("fetch", event => {
    const { request } = event;

    if (request.method !== "GET") {
        return;
    }

    const url = new URL(request.url);

    if (url.origin !== self.location.origin) {
        return;
    }

    if (isNetworkOnlyPath(url.pathname)) {
        return;
    }

    if (request.mode === "navigate") {
        event.respondWith(handleNavigationRequest(request, url));
        return;
    }

    if (isLocalStaticAsset(url.pathname)) {
        event.respondWith(handleStaticAssetRequest(request, url));
    }
});
