"use strict";

(function attachSkySenseUtils(globalScope) {
    const STATUS_API_URL = "/api/ecowitt/status";
    const LATEST_API_URL = "/api/ecowitt/latest";
    const HISTORY_API_URL = "/api/ecowitt/history";
    const SYNC_STATUS_API_URL = "/api/ecowitt/sync-status";

    const VALID_STATUSES = ["online", "offline", "stale", "unknown"];
    const COMPASS_DIRECTIONS = ["U", "TL", "T", "TG", "S", "BD", "B", "BL"];

    const STATUS_META_MAP = {
        online: {
            status: "online",
            label: "ONLINE",
            shortLabel: "Terhubung",
            title: "Weather Station Terhubung",
            className: "status-online"
        },
        stale: {
            status: "stale",
            label: "STALE",
            shortLabel: "Kedaluwarsa",
            title: "Data Sensor Kedaluwarsa",
            className: "status-stale"
        },
        offline: {
            status: "offline",
            label: "OFFLINE",
            shortLabel: "Tidak Aktif",
            title: "Weather Station Tidak Aktif",
            className: "status-offline"
        },
        unknown: {
            status: "unknown",
            label: "UNKNOWN",
            shortLabel: "Belum Diketahui",
            title: "Status Perangkat Belum Diketahui",
            className: "status-unknown"
        }
    };

    function getNumber(value) {
        if (value === null || value === undefined || value === "") {
            return null;
        }

        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : null;
    }

    function formatNumber(value, digits = 1, fallback = "Tidak tersedia") {
        const parsed = getNumber(value);
        return parsed === null ? fallback : parsed.toFixed(digits);
    }

    function parseObservedAt(value) {
        if (!value) {
            return null;
        }

        if (value instanceof Date) {
            return Number.isNaN(value.getTime()) ? null : value;
        }

        let text = String(value).trim();
        if (!text) {
            return null;
        }

        // MySQL DATETIME tanpa zona waktu diperlakukan sebagai waktu WIB (+07:00).
        if (
            /^\d{4}-\d{2}-\d{2}[ T]/.test(text) &&
            !/(Z|[+-]\d{2}:?\d{2})$/i.test(text)
        ) {
            text = text.replace(" ", "T") + "+07:00";
        }

        const parsed = new Date(text);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    }

    function getObservationTimestampMs(data) {
        const parsed = parseObservedAt(data && data.observed_at);
        return parsed ? parsed.getTime() : null;
    }

    function getHistoryIdentity(data) {
        if (!data || !data.device_id || !data.observed_at) {
            return null;
        }

        const timestamp = getObservationTimestampMs(data);
        if (!Number.isFinite(timestamp)) {
            return null;
        }

        return `${data.device_id}|${timestamp}`;
    }

    function formatWibDateTime(value, fallback = "Tidak tersedia") {
        const parsed = parseObservedAt(value);
        if (!parsed) {
            return fallback;
        }

        return parsed.toLocaleString("id-ID", {
            timeZone: "Asia/Jakarta",
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hourCycle: "h23"
        });
    }

    function formatWibTime(value, fallback = "--:--:--") {
        const parsed = parseObservedAt(value);
        if (!parsed) {
            return fallback;
        }

        return parsed.toLocaleTimeString("id-ID", {
            timeZone: "Asia/Jakarta",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hourCycle: "h23"
        });
    }

    function formatWibAxisLabel(timestamp) {
        const parsed = new Date(Number(timestamp));
        if (Number.isNaN(parsed.getTime())) {
            return "";
        }

        return parsed.toLocaleString("id-ID", {
            timeZone: "Asia/Jakarta",
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23"
        });
    }

    function formatWibDateInput(value = new Date()) {
        const parsed = parseObservedAt(value);
        if (!parsed) {
            return "";
        }

        return parsed.toLocaleDateString("en-CA", {
            timeZone: "Asia/Jakarta"
        });
    }

    function formatElapsedDuration(secondsValue) {
        const seconds = Math.max(0, Math.floor(getNumber(secondsValue) ?? 0));
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const remainingSeconds = seconds % 60;

        if (hours > 0) {
            return `${hours} jam ${minutes} menit`;
        }

        if (minutes > 0) {
            return `${minutes} menit ${remainingSeconds} detik`;
        }

        return `${remainingSeconds} detik`;
    }

    function getCompassDirection(degreesValue, fallback = "Tidak tersedia") {
        const degrees = getNumber(degreesValue);
        if (degrees === null) {
            return fallback;
        }

        const normalized = ((degrees % 360) + 360) % 360;
        const index = Math.round(normalized / 45) % COMPASS_DIRECTIONS.length;
        return `${COMPASS_DIRECTIONS[index]} (${normalized.toFixed(0)}°)`;
    }

    function normalizeDeviceStatus(rawStatus) {
        const normalized = String(rawStatus || "unknown").toLowerCase();
        return VALID_STATUSES.includes(normalized) ? normalized : "unknown";
    }

    function getStatusMeta(rawStatus) {
        const status = normalizeDeviceStatus(rawStatus);
        return STATUS_META_MAP[status] || STATUS_META_MAP.unknown;
    }

    async function fetchDeviceStatus(signal) {
        const response = await fetch(STATUS_API_URL, {
            method: "GET",
            cache: "no-store",
            signal
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const result = await response.json();
        if (!result || !result.success || !result.data) {
            throw new Error("Respons status perangkat tidak valid");
        }

        return result.data;
    }

    function escapeCsvCell(value) {
        return '"' + String(value ?? "").replace(/"/g, '""') + '"';
    }

    const activeAnimationHandlers = new WeakMap();

    function prefersReducedMotion() {
        return typeof globalScope.matchMedia === "function"
            && globalScope.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    function replayCssAnimation(element, className, delayMs = 0) {
        if (!element || !className || prefersReducedMotion()) {
            return;
        }

        const prevHandler = activeAnimationHandlers.get(element);
        if (prevHandler) {
            element.removeEventListener("animationend", prevHandler);
            activeAnimationHandlers.delete(element);
        }

        element.classList.remove(className);
        if (delayMs > 0) {
            element.style.animationDelay = `${delayMs}ms`;
        } else {
            element.style.removeProperty("animation-delay");
        }

        void element.offsetWidth;

        const handleEnd = event => {
            if (event.target !== element) return;
            element.classList.remove(className);
            element.style.removeProperty("animation-delay");
            element.removeEventListener("animationend", handleEnd);
            activeAnimationHandlers.delete(element);
        };

        activeAnimationHandlers.set(element, handleEnd);
        element.addEventListener("animationend", handleEnd);
        element.classList.add(className);
    }

    function triggerChartResize() {
        if (typeof globalScope.Chart === "function" && globalScope.Chart.instances) {
            Object.values(globalScope.Chart.instances).forEach(instance => {
                if (instance && typeof instance.resize === "function") {
                    instance.resize();
                }
            });
        }

        globalScope.dispatchEvent(new CustomEvent("skysense:layout-change"));
    }

    globalScope.SkySenseUtils = Object.freeze({
        STATUS_API_URL,
        LATEST_API_URL,
        HISTORY_API_URL,
        SYNC_STATUS_API_URL,
        getNumber,
        formatNumber,
        parseObservedAt,
        getObservationTimestampMs,
        getHistoryIdentity,
        formatWibDateTime,
        formatWibTime,
        formatWibAxisLabel,
        formatWibDateInput,
        formatElapsedDuration,
        getCompassDirection,
        normalizeDeviceStatus,
        getStatusMeta,
        fetchDeviceStatus,
        escapeCsvCell,
        prefersReducedMotion,
        replayCssAnimation,
        triggerChartResize
    });
})(window);
