"use strict";

const pwaPreDomState = {
    deferredPrompt: null,
    appInstalled: false,
    onChange: null
};

function isIosDevice() {
    const ua = window.navigator.userAgent || "";
    const isAppleTouchMac = window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1;
    return (/iPad|iPhone|iPod/i.test(ua) || isAppleTouchMac) && !window.MSStream;
}

function isStandaloneModeActive() {
    const mediaMatch = typeof window.matchMedia === "function" &&
        window.matchMedia("(display-mode: standalone)").matches;
    return Boolean(mediaMatch || window.navigator.standalone === true || pwaPreDomState.appInstalled);
}

window.addEventListener("beforeinstallprompt", event => {
    if (isStandaloneModeActive() || isIosDevice()) {
        return;
    }

    event.preventDefault();
    pwaPreDomState.deferredPrompt = event;
    if (typeof pwaPreDomState.onChange === "function") {
        pwaPreDomState.onChange();
    }
});

window.addEventListener("appinstalled", () => {
    pwaPreDomState.appInstalled = true;
    pwaPreDomState.deferredPrompt = null;
    if (typeof pwaPreDomState.onChange === "function") {
        pwaPreDomState.onChange();
    }
});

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
        if (pwaModal && !pwaModal.hidden) {
            if (event.key === "Escape") {
                event.preventDefault();
                closeInstallModal(true);
                return;
            }

            if (event.key === "Tab") {
                const modalFocusables = Array.from(
                    pwaModal.querySelectorAll('button:not([disabled]), [tabindex]:not([tabindex="-1"])')
                );
                if (modalFocusables.length > 0) {
                    const first = modalFocusables[0];
                    const last = modalFocusables[modalFocusables.length - 1];
                    if (event.shiftKey && document.activeElement === first) {
                        event.preventDefault();
                        last.focus();
                    } else if (!event.shiftKey && document.activeElement === last) {
                        event.preventDefault();
                        first.focus();
                    }
                }
            }
            return;
        }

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

    // -----------------------------------------------------
    // PWA INSTALL CONTROL & GUIDE MODAL
    // -----------------------------------------------------

    let pwaInstallSection = null;
    let pwaInstallBtn = null;
    let pwaInstalledBadge = null;
    let pwaModal = null;
    let pwaModalTitle = null;
    let pwaModalDesc = null;
    let pwaModalSteps = null;
    let pwaModalClose = null;
    let pwaModalDone = null;
    let lastModalTrigger = null;

    function supportsChromiumInstallPrompt() {
        return "onbeforeinstallprompt" in window;
    }

    function ensureInstallModal() {
        if (pwaModal) {
            return pwaModal;
        }

        const backdrop = document.createElement("div");
        backdrop.className = "pwa-modal-backdrop";
        backdrop.id = "pwaInstallModal";
        backdrop.hidden = true;
        backdrop.setAttribute("role", "dialog");
        backdrop.setAttribute("aria-modal", "true");
        backdrop.setAttribute("aria-labelledby", "pwaModalTitle");

        const card = document.createElement("div");
        card.className = "pwa-modal-card";

        const header = document.createElement("div");
        header.className = "pwa-modal-header";

        const titleGroup = document.createElement("div");
        titleGroup.className = "pwa-modal-title-group";

        const iconBox = document.createElement("span");
        iconBox.className = "pwa-modal-icon";
        iconBox.setAttribute("aria-hidden", "true");
        iconBox.innerHTML = '<i class="fa-solid fa-mobile-screen-button"></i>';

        const title = document.createElement("h2");
        title.id = "pwaModalTitle";
        title.textContent = "Pasang SkySense";

        titleGroup.appendChild(iconBox);
        titleGroup.appendChild(title);

        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "icon-button pwa-modal-close";
        closeBtn.id = "pwaModalClose";
        closeBtn.setAttribute("aria-label", "Tutup panduan instalasi");
        closeBtn.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';

        header.appendChild(titleGroup);
        header.appendChild(closeBtn);

        const desc = document.createElement("p");
        desc.className = "pwa-modal-desc";
        desc.id = "pwaModalDesc";

        const steps = document.createElement("ol");
        steps.className = "pwa-guide-steps";
        steps.id = "pwaModalSteps";

        const actions = document.createElement("div");
        actions.className = "pwa-modal-actions";

        const doneBtn = document.createElement("button");
        doneBtn.type = "button";
        doneBtn.className = "button secondary";
        doneBtn.id = "pwaModalDone";
        doneBtn.textContent = "Tutup";

        actions.appendChild(doneBtn);

        card.appendChild(header);
        card.appendChild(desc);
        card.appendChild(steps);
        card.appendChild(actions);
        backdrop.appendChild(card);
        body.appendChild(backdrop);

        closeBtn.addEventListener("click", () => closeInstallModal(true));
        doneBtn.addEventListener("click", () => closeInstallModal(true));
        backdrop.addEventListener("click", event => {
            if (event.target === backdrop) {
                closeInstallModal(true);
            }
        });

        pwaModal = backdrop;
        pwaModalTitle = title;
        pwaModalDesc = desc;
        pwaModalSteps = steps;
        pwaModalClose = closeBtn;
        pwaModalDone = doneBtn;

        return pwaModal;
    }

    function openInstallModal(mode) {
        ensureInstallModal();
        lastModalTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : pwaInstallBtn;

        pwaModalSteps.replaceChildren();

        if (mode === "ios") {
            pwaModalTitle.textContent = "Pasang SkySense di iOS / Safari";
            pwaModalDesc.textContent = "Safari di iOS tidak mendukung tombol instalasi otomatis. Ikuti langkah berikut untuk menambahkan SkySense ke layar utama:";
            [
                "Buka SkySense melalui Safari.",
                "Tekan tombol Share.",
                "Pilih Add to Home Screen.",
                "Aktifkan Open as Web App jika tersedia.",
                "Tekan Add."
            ].forEach(stepText => {
                const li = document.createElement("li");
                li.textContent = stepText;
                pwaModalSteps.appendChild(li);
            });
        } else {
            pwaModalTitle.textContent = "Pasang SkySense melalui Browser";
            pwaModalDesc.textContent = "Browser Anda tidak menyediakan dialog instalasi otomatis saat ini. Anda dapat memasang SkySense lewat menu browser:";
            [
                "Buka menu browser (ikon menu atau pengaturan di bilah alamat).",
                "Pilih opsi Install App, Pasang Aplikasi, atau Add to Home Screen bila tersedia.",
                "Ikuti konfirmasi pemasangan di browser."
            ].forEach(stepText => {
                const li = document.createElement("li");
                li.textContent = stepText;
                pwaModalSteps.appendChild(li);
            });
        }

        if (window.innerWidth < DESKTOP_BREAKPOINT && body.classList.contains("nav-open")) {
            setNavigationOpen(false, false);
        }

        pwaModal.hidden = false;
        window.requestAnimationFrame(() => {
            if (pwaModalClose) {
                pwaModalClose.focus();
            }
        });
    }

    function closeInstallModal(restoreFocus = true) {
        if (!pwaModal || pwaModal.hidden) {
            return;
        }
        pwaModal.hidden = true;
        if (restoreFocus) {
            const targetInClosedDrawer = Boolean(
                lastModalTrigger &&
                sidebar &&
                sidebar.contains(lastModalTrigger) &&
                window.innerWidth < DESKTOP_BREAKPOINT &&
                !body.classList.contains("nav-open")
            );
            const focusTarget = targetInClosedDrawer && toggle
                ? toggle
                : lastModalTrigger;
            if (focusTarget && typeof focusTarget.focus === "function") {
                focusTarget.focus();
            }
            lastModalTrigger = null;
        }
    }

    function ensureSidebarInstallSection() {
        if (!sidebar || pwaInstallSection) {
            return;
        }

        const section = document.createElement("div");
        section.className = "sidebar-pwa";
        section.id = "sidebarPwaSection";
        section.hidden = true;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sidebar-install-btn";
        btn.id = "pwaInstallBtn";
        btn.title = "Pasang SkySense";
        btn.innerHTML = '<i class="fa-solid fa-download" aria-hidden="true"></i><span class="nav-label">Pasang SkySense</span>';
        btn.hidden = true;

        const statusBadge = document.createElement("div");
        statusBadge.className = "sidebar-pwa-status";
        statusBadge.id = "pwaInstalledBadge";
        statusBadge.title = "Sudah terpasang";
        statusBadge.setAttribute("role", "status");
        statusBadge.innerHTML = '<i class="fa-solid fa-circle-check" aria-hidden="true"></i><span class="sidebar-pwa-status-text">Sudah terpasang</span>';
        statusBadge.hidden = true;

        section.appendChild(btn);
        section.appendChild(statusBadge);
        sidebar.appendChild(section);

        btn.addEventListener("click", async () => {
            if (isStandaloneModeActive()) {
                syncInstallControl();
                return;
            }

            if (isIosDevice()) {
                openInstallModal("ios");
                return;
            }

            if (pwaPreDomState.deferredPrompt) {
                const promptEvent = pwaPreDomState.deferredPrompt;
                pwaPreDomState.deferredPrompt = null;
                btn.disabled = true;

                try {
                    await promptEvent.prompt();
                    const choice = await promptEvent.userChoice;
                    if (choice && choice.outcome === "accepted") {
                        console.info("[PWA] Pengguna menerima prompt instalasi browser.");
                    } else {
                        console.info("[PWA] Pengguna menutup prompt instalasi browser.");
                    }
                } catch (error) {
                    console.warn("[PWA] Prompt instalasi gagal dipicu:", error && error.message ? error.message : error);
                } finally {
                    btn.disabled = false;
                    syncInstallControl();
                }
                return;
            }

            if (!supportsChromiumInstallPrompt()) {
                openInstallModal("browser");
            }
        });

        pwaInstallSection = section;
        pwaInstallBtn = btn;
        pwaInstalledBadge = statusBadge;
    }

    function syncInstallControl() {
        if (!sidebar) {
            return;
        }
        ensureSidebarInstallSection();

        const installed = isStandaloneModeActive();
        if (installed) {
            closeInstallModal(false);
            pwaInstallBtn.hidden = true;
            pwaInstalledBadge.hidden = false;
            pwaInstallSection.hidden = false;
            return;
        }

        pwaInstalledBadge.hidden = true;

        const canShowPrompt = Boolean(pwaPreDomState.deferredPrompt);
        const canShowGuide = isIosDevice() || !supportsChromiumInstallPrompt();

        const shouldShowButton = canShowPrompt || canShowGuide;
        pwaInstallBtn.hidden = !shouldShowButton;
        pwaInstallSection.hidden = !shouldShowButton;
    }

    pwaPreDomState.onChange = syncInstallControl;

    if (typeof window.matchMedia === "function") {
        const standaloneQuery = window.matchMedia("(display-mode: standalone)");
        if (typeof standaloneQuery.addEventListener === "function") {
            standaloneQuery.addEventListener("change", syncInstallControl);
        }
    }

    syncInstallControl();

    // -----------------------------------------------------
    // SERVICE WORKER REGISTRATION & SAFE UPDATE LIFECYCLE
    // -----------------------------------------------------

    let waitingServiceWorker = null;
    let userApprovedUpdate = false;
    let updateReloadTriggered = false;
    let updateBanner = null;
    let updateNowBtn = null;
    let updateLaterBtn = null;

    function ensureUpdateBanner() {
        if (updateBanner) {
            return updateBanner;
        }

        const banner = document.createElement("aside");
        banner.className = "pwa-update-banner";
        banner.id = "pwaUpdateBanner";
        banner.hidden = true;
        banner.setAttribute("role", "region");
        banner.setAttribute("aria-live", "polite");
        banner.setAttribute("aria-label", "Pemberitahuan pembaruan SkySense");

        const copy = document.createElement("div");
        copy.className = "pwa-update-copy";
        copy.innerHTML = '<i class="fa-solid fa-arrows-rotate" aria-hidden="true"></i><div><p class="pwa-update-title">Pembaruan SkySense tersedia</p><p class="pwa-update-sub">Versi antarmuka terbaru siap diterapkan tanpa memengaruhi data sensor.</p></div>';

        const actions = document.createElement("div");
        actions.className = "pwa-update-actions";

        const nowBtn = document.createElement("button");
        nowBtn.type = "button";
        nowBtn.className = "button";
        nowBtn.id = "pwaUpdateNow";
        nowBtn.textContent = "Perbarui sekarang";

        const laterBtn = document.createElement("button");
        laterBtn.type = "button";
        laterBtn.className = "button secondary pwa-update-later";
        laterBtn.id = "pwaUpdateLater";
        laterBtn.textContent = "Nanti";

        actions.appendChild(nowBtn);
        actions.appendChild(laterBtn);

        banner.appendChild(copy);
        banner.appendChild(actions);
        body.appendChild(banner);

        laterBtn.addEventListener("click", () => {
            banner.hidden = true;
        });

        nowBtn.addEventListener("click", () => {
            if (!waitingServiceWorker) {
                banner.hidden = true;
                return;
            }
            userApprovedUpdate = true;
            nowBtn.disabled = true;
            laterBtn.disabled = true;
            nowBtn.textContent = "Memperbarui...";
            waitingServiceWorker.postMessage({ type: "SKYSENSE_SKIP_WAITING" });
        });

        updateBanner = banner;
        updateNowBtn = nowBtn;
        updateLaterBtn = laterBtn;

        return updateBanner;
    }

    function showUpdateNotice(worker) {
        if (!worker) {
            return;
        }
        waitingServiceWorker = worker;
        ensureUpdateBanner();
        updateNowBtn.disabled = false;
        updateLaterBtn.disabled = false;
        updateNowBtn.textContent = "Perbarui sekarang";
        updateBanner.hidden = false;
    }

    if ("serviceWorker" in navigator && window.isSecureContext) {
        navigator.serviceWorker.addEventListener("controllerchange", () => {
            if (!userApprovedUpdate || updateReloadTriggered) {
                return;
            }
            updateReloadTriggered = true;
            window.location.reload();
        });

        const registerServiceWorker = () => {
            navigator.serviceWorker.register("/service-worker.js", { scope: "/" })
                .then(registration => {
                    if (registration.waiting && navigator.serviceWorker.controller) {
                        showUpdateNotice(registration.waiting);
                    }

                    registration.addEventListener("updatefound", () => {
                        const installingWorker = registration.installing;
                        if (!installingWorker) {
                            return;
                        }
                        installingWorker.addEventListener("statechange", () => {
                            if (installingWorker.state === "installed" && navigator.serviceWorker.controller) {
                                showUpdateNotice(registration.waiting || installingWorker);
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
