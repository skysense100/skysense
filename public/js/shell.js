"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const utils = window.SkySenseUtils || {};
    const body = document.body;
    const DESKTOP_BREAKPOINT = 1120;
    const COLLAPSE_STORAGE_KEY = "skysense.sidebarCollapsed";
    const STATUS_POLL_INTERVAL_MS = 15000;

    const sidebar = document.getElementById("appSidebar");
    const toggle = document.getElementById("navToggle");
    const close = document.getElementById("navClose");
    const overlay = document.getElementById("navOverlay");
    const collapseButton = document.getElementById("sidebarCollapse");

    const globalStatusChip = document.getElementById("globalStatusChip");
    const globalStatusBadge = document.getElementById("globalStatusBadge");
    const globalStatusMeta = document.getElementById("globalStatusMeta");

    let lastFocusedElement = null;
    let resizeTimerId = null;
    let inFlightStatusPromise = null;
    let lastStatusDetail = null;
    let lastStatusFetchedAt = 0;

    function readCollapsedPreference() {
        try {
            return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "true";
        } catch (error) {
            return false;
        }
    }

    function writeCollapsedPreference(collapsed) {
        try {
            window.localStorage.setItem(COLLAPSE_STORAGE_KEY, String(collapsed));
        } catch (error) {
            // Abaikan bila penyimpanan browser dibatasi.
        }
    }

    function scheduleChartResize() {
        if (typeof utils.triggerChartResize === "function") {
            utils.triggerChartResize();
        }

        window.clearTimeout(resizeTimerId);
        resizeTimerId = window.setTimeout(() => {
            if (typeof utils.triggerChartResize === "function") {
                utils.triggerChartResize();
            }
        }, 220);
    }

    function applyDesktopCollapse(collapsed, persist = false) {
        document.documentElement.classList.toggle("sidebar-collapsed", collapsed);
        body.classList.toggle("sidebar-collapsed", collapsed);

        if (collapseButton) {
            collapseButton.setAttribute("aria-expanded", String(!collapsed));
            collapseButton.setAttribute(
                "aria-label",
                collapsed ? "Perluas sidebar navigasi" : "Ciutkan sidebar navigasi"
            );
            collapseButton.setAttribute(
                "title",
                collapsed ? "Perluas sidebar" : "Ciutkan sidebar"
            );
        }

        if (persist) {
            writeCollapsedPreference(collapsed);
        }

        if (window.innerWidth >= DESKTOP_BREAKPOINT) {
            scheduleChartResize();
        }
    }

    function getSidebarFocusableElements() {
        if (!sidebar) {
            return [];
        }

        const selector = [
            'a[href]',
            'button:not([disabled])',
            'input:not([disabled])',
            'select:not([disabled])',
            'textarea:not([disabled])',
            '[tabindex]:not([tabindex="-1"])'
        ].join(", ");

        return Array.from(sidebar.querySelectorAll(selector)).filter(element => {
            const style = window.getComputedStyle(element);
            return style.display !== "none" && style.visibility !== "hidden";
        });
    }

    function setNavigationOpen(open, restoreFocus = true) {
        const isCurrentlyOpen = body.classList.contains("nav-open");
        if (open === isCurrentlyOpen) {
            return;
        }

        document.documentElement.classList.toggle("nav-open", open);
        body.classList.toggle("nav-open", open);

        if (toggle) {
            toggle.setAttribute("aria-expanded", String(open));
        }

        if (sidebar && window.innerWidth < DESKTOP_BREAKPOINT) {
            sidebar.setAttribute("aria-hidden", String(!open));
        }

        if (open) {
            lastFocusedElement = document.activeElement instanceof HTMLElement
                ? document.activeElement
                : toggle;

            window.requestAnimationFrame(() => {
                if (close && window.getComputedStyle(close).display !== "none") {
                    close.focus();
                    return;
                }

                const focusables = getSidebarFocusableElements();
                if (focusables.length > 0) {
                    focusables[0].focus();
                }
            });
        } else if (restoreFocus && lastFocusedElement && typeof lastFocusedElement.focus === "function") {
            lastFocusedElement.focus();
            lastFocusedElement = null;
        }
    }

    function syncSidebarAriaForViewport() {
        if (!sidebar) {
            return;
        }

        if (window.innerWidth >= DESKTOP_BREAKPOINT) {
            sidebar.removeAttribute("aria-hidden");
            if (body.classList.contains("nav-open")) {
                setNavigationOpen(false, false);
            }
        } else {
            const isOpen = body.classList.contains("nav-open");
            sidebar.setAttribute("aria-hidden", String(!isOpen));
        }
    }

    function renderGlobalStatus(statusData, failed = false) {
        if (!globalStatusChip || !globalStatusBadge || !globalStatusMeta) {
            return;
        }

        const normalizedStatus = typeof utils.normalizeDeviceStatus === "function"
            ? utils.normalizeDeviceStatus(statusData && statusData.status)
            : String((statusData && statusData.status) || "unknown").toLowerCase();

        const meta = typeof utils.getStatusMeta === "function"
            ? utils.getStatusMeta(normalizedStatus)
            : {
                status: normalizedStatus,
                label: normalizedStatus.toUpperCase(),
                className: `status-${normalizedStatus}`
            };

        globalStatusChip.dataset.status = meta.status;
        globalStatusBadge.className = `status-badge topbar-status-badge ${meta.className}`;
        globalStatusBadge.textContent = meta.label;

        if (failed) {
            globalStatusMeta.textContent = "Backend tidak terjangkau";
            return;
        }

        const observedAt = statusData && (statusData.last_observed_at || statusData.last_update_at);
        if (observedAt && typeof utils.formatWibDateTime === "function") {
            globalStatusMeta.textContent = `Observasi: ${utils.formatWibDateTime(observedAt)} WIB`;
        } else if (meta.status === "offline") {
            globalStatusMeta.textContent = "Perangkat offline";
        } else if (meta.status === "stale") {
            globalStatusMeta.textContent = "Data belum diperbarui";
        } else {
            globalStatusMeta.textContent = "Waktu tampilan: WIB";
        }
    }

    function publishDeviceStatus(statusData, failed = false) {
        const detail = {
            ...(statusData && typeof statusData === "object" ? statusData : {}),
            status: (statusData && statusData.status) || "unknown",
            failed: Boolean(failed)
        };

        lastStatusDetail = detail;
        renderGlobalStatus(detail, detail.failed);
        window.dispatchEvent(new CustomEvent("skysense:device-status", { detail }));
        return detail;
    }

    async function refreshGlobalStatus(options = {}) {
        if (typeof utils.fetchDeviceStatus !== "function") {
            return null;
        }

        if (inFlightStatusPromise) {
            return inFlightStatusPromise;
        }

        const minAgeMs = Number(options && options.minAgeMs) || 0;
        if (
            !(options && options.force) &&
            minAgeMs > 0 &&
            lastStatusDetail &&
            (Date.now() - lastStatusFetchedAt) < minAgeMs
        ) {
            return lastStatusDetail;
        }

        inFlightStatusPromise = (async () => {
            try {
                const data = await utils.fetchDeviceStatus();
                lastStatusFetchedAt = Date.now();
                return publishDeviceStatus(data, false);
            } catch (error) {
                lastStatusFetchedAt = Date.now();
                return publishDeviceStatus(
                    {
                        ...(lastStatusDetail && typeof lastStatusDetail === "object" ? lastStatusDetail : {}),
                        status: "unknown"
                    },
                    true
                );
            } finally {
                inFlightStatusPromise = null;
            }
        })();

        return inFlightStatusPromise;
    }

    window.SkySenseStatus = {
        refresh: refreshGlobalStatus,
        publish: publishDeviceStatus,
        getLastStatus: () => lastStatusDetail
    };

    // Inisialisasi status collapse desktop & aksesibilitas viewport.
    applyDesktopCollapse(readCollapsedPreference(), false);
    syncSidebarAriaForViewport();
    window.requestAnimationFrame(() => {
        document.documentElement.classList.remove("sidebar-preload");
    });

    if (collapseButton) {
        collapseButton.addEventListener("click", () => {
            const nextCollapsed = !body.classList.contains("sidebar-collapsed");
            applyDesktopCollapse(nextCollapsed, true);
        });
    }

    if (toggle) {
        toggle.addEventListener("click", () => {
            setNavigationOpen(!body.classList.contains("nav-open"), true);
        });
    }

    [close, overlay].filter(Boolean).forEach(control => {
        control.addEventListener("click", () => setNavigationOpen(false, true));
    });

    if (sidebar) {
        const supportsCrossDocViewTransition = "onpagereveal" in window;
        let navTransitionTimerId = null;

        function shouldInterceptNavigation(link, event) {
            if (!link || !event || event.defaultPrevented) return false;
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
            if (link.target && link.target !== "_self") return false;
            if (link.hasAttribute("download")) return false;

            let targetUrl;
            try {
                targetUrl = new URL(link.href, window.location.href);
            } catch (error) {
                return false;
            }

            if (targetUrl.origin !== window.location.origin) return false;
            if (targetUrl.pathname === window.location.pathname && targetUrl.search === window.location.search) {
                return false;
            }

            return true;
        }

        sidebar.querySelectorAll("nav a, .logo-box").forEach(link => {
            link.addEventListener("click", event => {
                if (window.innerWidth < DESKTOP_BREAKPOINT) {
                    setNavigationOpen(false, false);
                }

                if (!shouldInterceptNavigation(link, event)) {
                    return;
                }

                if (supportsCrossDocViewTransition || (typeof utils.prefersReducedMotion === "function" && utils.prefersReducedMotion())) {
                    return;
                }

                event.preventDefault();
                body.classList.add("is-page-leaving");
                window.clearTimeout(navTransitionTimerId);
                navTransitionTimerId = window.setTimeout(() => {
                    window.location.href = link.href;
                }, 110);
            });
        });

        window.addEventListener("pageshow", () => {
            window.clearTimeout(navTransitionTimerId);
            body.classList.remove("is-page-leaving");
            document.documentElement.classList.remove("nav-open");
            body.classList.remove("nav-open");
            if (toggle) {
                toggle.setAttribute("aria-expanded", "false");
            }
            syncSidebarAriaForViewport();
        });
    }

    document.addEventListener("keydown", event => {
        if (!body.classList.contains("nav-open")) {
            return;
        }

        if (event.key === "Escape") {
            event.preventDefault();
            setNavigationOpen(false, true);
            return;
        }

        if (event.key === "Tab") {
            const focusables = getSidebarFocusableElements();
            if (focusables.length === 0) {
                return;
            }

            const first = focusables[0];
            const last = focusables[focusables.length - 1];

            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        }
    });

    window.addEventListener("resize", () => {
        syncSidebarAriaForViewport();
        scheduleChartResize();
    });

    if (globalStatusChip) {
        refreshGlobalStatus({ force: true });
        window.setInterval(() => refreshGlobalStatus(), STATUS_POLL_INTERVAL_MS);
    }

    if ("serviceWorker" in navigator && window.isSecureContext) {
        const registerServiceWorker = () => {
            navigator.serviceWorker.register("/service-worker.js", { scope: "/" })
                .then(registration => {
                    registration.addEventListener("updatefound", () => {
                        const installingWorker = registration.installing;
                        if (!installingWorker) {
                            return;
                        }
                        installingWorker.addEventListener("statechange", () => {
                            if (installingWorker.state === "installed" && navigator.serviceWorker.controller) {
                                console.info("[PWA] Versi aset SkySense baru siap digunakan pada navigasi berikutnya.");
                            }
                        });
                    });
                })
                .catch(error => {
                    console.warn("[PWA] Registrasi Service Worker dilewati:", error && error.message ? error.message : error);
                });
        };

        if (document.readyState === "complete") {
            registerServiceWorker();
        } else {
            window.addEventListener("load", registerServiceWorker, { once: true });
        }
    }
});
