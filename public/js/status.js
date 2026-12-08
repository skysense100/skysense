"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const utils = window.SkySenseUtils;
    const REFRESH_INTERVAL_MS = 15000;
    const socket = typeof io === "function" ? io() : null;

    let lastDeviceStatusData = null;
    let refreshInProgress = false;
    let syncFetchInProgress = false;

    const elements = {
        refreshButton: document.getElementById("refreshSystemStatus"),
        panel: document.getElementById("deviceStatusPanel"),
        badge: document.getElementById("deviceStatusBadge"),
        title: document.getElementById("deviceStatusTitle"),
        message: document.getElementById("deviceStatusMessage"),
        lastObservation: document.getElementById("lastObservation"),

        deviceId: document.getElementById("diagDeviceId"),
        deviceName: document.getElementById("diagDeviceName"),
        deviceLocation: document.getElementById("diagDeviceLocation"),
        reportedStatus: document.getElementById("diagReportedStatus"),
        observationAge: document.getElementById("diagObservationAge"),
        staleLimit: document.getElementById("diagStaleLimit"),
        lastChecked: document.getElementById("diagLastChecked"),

        syncType: document.getElementById("diagSyncType"),
        syncStatus: document.getElementById("diagSyncStatus"),
        syncExecuted: document.getElementById("diagSyncExecuted"),
        syncRecords: document.getElementById("diagSyncRecords"),
        syncDuration: document.getElementById("diagSyncDuration"),
        lastApiSuccess: document.getElementById("diagLastApiSuccess"),
        syncError: document.getElementById("diagSyncError")
    };

    function setText(el, value) {
        if (el) {
            el.textContent = value;
        }
    }

    function formatDateOrFallback(value) {
        if (!utils || typeof utils.formatWibDateTime !== "function") {
            return value || "Tidak tersedia";
        }
        return utils.formatWibDateTime(value, "Tidak tersedia");
    }

    function renderDeviceStatus(statusData, failed = false) {
        lastDeviceStatusData = failed ? null : statusData;
        const status = utils
            ? utils.normalizeDeviceStatus(statusData && statusData.status)
            : "unknown";
        const meta = utils
            ? utils.getStatusMeta(status)
            : { status, label: status.toUpperCase(), title: "Status Perangkat", className: `status-${status}` };

        if (elements.panel) {
            elements.panel.dataset.status = meta.status;
        }
        if (elements.badge) {
            elements.badge.textContent = meta.label;
            elements.badge.className = `status-badge ${meta.className}`;
        }

        setText(elements.title, failed ? "Status Sistem Tidak Dapat Diperiksa" : meta.title);

        let message = "Sistem belum dapat memastikan status perangkat. Periksa koneksi backend dan Ecowitt Cloud.";
        if (failed) {
            message = "Gagal mengambil status perangkat dari backend. Periksa koneksi server lalu coba ulang.";
        } else if (status === "online") {
            message = "Perangkat terhubung dan pembacaan sensor terbaru berhasil diterima.";
        } else if (status === "offline") {
            message = "Receiver MISOL sedang offline. Nilai sensor yang terlihat merupakan pembacaan historis terakhir.";
        } else if (status === "stale") {
            const age = utils.getNumber(statusData && statusData.observation_age_seconds);
            const staleAfter = utils.getNumber(statusData && statusData.stale_after_seconds) ?? 120;
            message = age !== null
                ? `Tidak ada pembacaan sensor baru selama ${utils.formatElapsedDuration(age)}. Batas kesegaran data ${staleAfter} detik. Pembacaan terakhir tetap ditampilkan sebagai data historis.`
                : (statusData && statusData.status_message) || "Belum ada pembacaan sensor baru dalam batas kesegaran data.";
        } else if (statusData && statusData.status_message) {
            message = statusData.status_message;
        }

        if (!failed && statusData && statusData.last_error) {
            message += ` Detail: ${statusData.last_error}`;
        }

        setText(elements.message, message);
        setText(elements.lastObservation, formatDateOrFallback(statusData && statusData.last_observed_at));

        setText(elements.deviceId, (statusData && statusData.device_id) || "Tidak tersedia");
        setText(elements.deviceName, (statusData && statusData.device_name) || "Tidak tersedia");

        const typeAndLocation = [statusData && statusData.device_type, statusData && statusData.location_name]
            .filter(Boolean)
            .join(" / ");
        setText(elements.deviceLocation, typeAndLocation || "Tidak tersedia");

        setText(
            elements.reportedStatus,
            statusData && statusData.reported_status
                ? String(statusData.reported_status).toUpperCase()
                : "Tidak tersedia"
        );

        const ageSeconds = utils ? utils.getNumber(statusData && statusData.observation_age_seconds) : null;
        setText(
            elements.observationAge,
            ageSeconds !== null ? utils.formatElapsedDuration(ageSeconds) : "Tidak tersedia"
        );

        const staleSeconds = utils ? utils.getNumber(statusData && statusData.stale_after_seconds) : null;
        setText(
            elements.staleLimit,
            staleSeconds !== null ? `${staleSeconds} detik` : "Tidak tersedia"
        );

        setText(elements.lastChecked, formatDateOrFallback(statusData && statusData.last_checked_at));
        setText(elements.lastApiSuccess, formatDateOrFallback(statusData && statusData.last_api_success_at));
    }

    function renderSyncStatus(syncData, deviceStatusData, failed = false) {
        if (failed) {
            setText(elements.syncType, "Tidak tersedia");
            setText(elements.syncStatus, "Gagal memuat");
            setText(elements.syncExecuted, "Tidak tersedia");
            setText(elements.syncRecords, "Tidak tersedia");
            setText(elements.syncDuration, "Tidak tersedia");
            setText(elements.syncError, "Tidak dapat mengambil catatan sinkronisasi dari server.");
            return;
        }

        if (!syncData) {
            setText(elements.syncType, "ecowitt_api");
            setText(elements.syncStatus, "Belum ada log");
            setText(elements.syncExecuted, "Tidak tersedia");
            setText(elements.syncRecords, "Tidak tersedia");
            setText(elements.syncDuration, "Tidak tersedia");
            setText(elements.syncError, (deviceStatusData && deviceStatusData.last_error) || "Tidak ada");
            return;
        }

        setText(elements.syncType, syncData.sync_type || "Tidak tersedia");
        setText(elements.syncStatus, syncData.status ? String(syncData.status).toUpperCase() : "Tidak tersedia");
        setText(elements.syncExecuted, formatDateOrFallback(syncData.executed_at));

        const ingested = utils ? utils.getNumber(syncData.records_ingested) : null;
        setText(elements.syncRecords, ingested !== null ? `${ingested} record` : "Tidak tersedia");

        const duration = utils ? utils.getNumber(syncData.response_time_ms) : null;
        setText(elements.syncDuration, duration !== null ? `${duration} ms` : "Tidak tersedia");

        const errorDetail = syncData.error_message || (deviceStatusData && deviceStatusData.last_error);
        setText(elements.syncError, errorDetail || "Tidak ada");
    }

    async function fetchJson(url) {
        const response = await fetch(url, { method: "GET", cache: "no-store" });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const payload = await response.json();
        if (!payload || !payload.success) {
            throw new Error("Respons server tidak valid");
        }
        return payload.data || null;
    }

    async function loadSyncStatus() {
        if (syncFetchInProgress) return null;
        syncFetchInProgress = true;

        try {
            const syncData = await fetchJson(utils ? utils.SYNC_STATUS_API_URL : "/api/ecowitt/sync-status");
            renderSyncStatus(syncData, lastDeviceStatusData, false);
            return syncData;
        } catch (error) {
            renderSyncStatus(null, lastDeviceStatusData, true);
            return null;
        } finally {
            syncFetchInProgress = false;
        }
    }

    async function refreshSystemManually() {
        if (refreshInProgress) return;
        refreshInProgress = true;

        if (elements.refreshButton) {
            elements.refreshButton.disabled = true;
            elements.refreshButton.classList.add("is-loading");
        }

        try {
            const tasks = [loadSyncStatus()];
            if (window.SkySenseStatus && typeof window.SkySenseStatus.refresh === "function") {
                tasks.unshift(window.SkySenseStatus.refresh({ force: true }));
            }

            await Promise.allSettled(tasks);

            if (utils && typeof utils.replayCssAnimation === "function") {
                utils.replayCssAnimation(elements.panel, "is-feature-switching");
                utils.replayCssAnimation(document.querySelector(".status-detail-grid"), "is-feature-switching");
            }
        } finally {
            refreshInProgress = false;
            if (elements.refreshButton) {
                elements.refreshButton.disabled = false;
                elements.refreshButton.classList.remove("is-loading");
            }
        }
    }

    window.addEventListener("skysense:device-status", event => {
        const detail = event && event.detail;
        if (detail) {
            renderDeviceStatus(detail, Boolean(detail.failed));
        }
    });

    if (elements.refreshButton) {
        elements.refreshButton.addEventListener("click", refreshSystemManually);
    }

    if (socket) {
        socket.on("ecowittStatus", () => {
            loadSyncStatus();
            if (window.SkySenseStatus && typeof window.SkySenseStatus.refresh === "function") {
                window.SkySenseStatus.refresh({ minAgeMs: 5000 });
            }
        });
    }

    if (window.SkySenseStatus && typeof window.SkySenseStatus.getLastStatus === "function") {
        const cachedStatus = window.SkySenseStatus.getLastStatus();
        if (cachedStatus) {
            renderDeviceStatus(cachedStatus, Boolean(cachedStatus.failed));
        }
    }

    loadSyncStatus();
    window.setInterval(loadSyncStatus, REFRESH_INTERVAL_MS);
});
