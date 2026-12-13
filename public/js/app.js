"use strict";

// =====================================================
// SKYSENSE DASHBOARD FRONTEND
// Data source: MISOL -> Ecowitt Cloud -> Express API -> MySQL
// =====================================================

// -----------------------------------------------------
// 1. CONNECTION AND API CONFIGURATION
// -----------------------------------------------------

const socket = typeof io === "function" ? io() : null;

const API_STATUS = "/api/ecowitt/status";
const API_LATEST = "/api/ecowitt/latest";
const API_HISTORY = "/api/ecowitt/history";

const LATEST_REFRESH_INTERVAL = 15000;
const HISTORY_REFRESH_INTERVAL = 60000;

const MAX_HISTORY_RECORDS = 2000;
const TABLE_HISTORY_LIMIT = 20;
const CHART_WINDOW_MS = 24 * 60 * 60 * 1000;

let sensorChart = null;
let sensorHistory = [];
let latestData = null;
let activeChartMode = "all";

let deviceStatus = {
    status: "unknown",
    status_message: "Memeriksa status perangkat..."
};

let latestRequestFailed = false;
let statusRequestFailed = false;
let historyRequestFailed = false;

let latestFetchInProgress = false;
let historyFetchInProgress = false;
let dashboardInitialized = false;
let hasCompletedSocketConnect = false;

const elements = {
    currentTime: document.getElementById("currentTime"),
    currentStatus: document.getElementById("currentStatus"),
    currentTemp: document.getElementById("currentTemp"),
    currentTempUnit: document.getElementById("currentReadingTitle"),

    temperature: document.getElementById("temperature"),
    humidity: document.getElementById("humidity"),
    arahangin: document.getElementById("arahangin"),
    wind: document.getElementById("wind"),
    rainfall: document.getElementById("rainfall"),
    light: document.getElementById("light"),

    historyTable: document.getElementById("historyTable"),

    deviceStatusPanel: document.getElementById("deviceStatusPanel"),
    deviceStatusBadge: document.getElementById("deviceStatusBadge"),
    deviceStatusTitle: document.getElementById("deviceStatusTitle"),
    deviceStatusMessage: document.getElementById("deviceStatusMessage"),

    lastObservation: document.getElementById("lastObservation"),
    historyInfo: document.getElementById("historyInfo")
};


// -----------------------------------------------------
// 2. LIVE CLOCK WIB
// -----------------------------------------------------

function updateLiveClock() {
    if (!elements.currentTime) return;

    elements.currentTime.textContent = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23"
    })
        .format(new Date())
        .replace(/:/g, ".");
}


// -----------------------------------------------------
// 3. HELPER FUNCTIONS
// -----------------------------------------------------

function getNumber(value) {
    if (value === null || value === undefined || value === "") {
        return null;
    }

    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}


function formatNumber(value, digits = 1) {
    const number = getNumber(value);
    return number === null ? "Tidak tersedia" : number.toFixed(digits);
}


function parseDate(value) {
    if (!value) return null;

    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }

    let dateString = String(value).trim();
    if (!dateString) return null;

    // MySQL DATETIME tanpa timezone dianggap sebagai waktu WIB.
    // Contoh: 2026-12-08 13:00:15 -> 2026-12-08T13:00:15+07:00
    if (
        /^\d{4}-\d{2}-\d{2}[ T]/.test(dateString) &&
        !/(Z|[+-]\d{2}:?\d{2})$/i.test(dateString)
    ) {
        dateString = dateString.replace(" ", "T");
        dateString += "+07:00";
    }

    const date = new Date(dateString);
    return Number.isNaN(date.getTime()) ? null : date;
}


function getObservationTimestampMs(data) {
    const date = parseDate(data?.observed_at);
    return date ? date.getTime() : null;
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


function formatTime(value) {
    const date = parseDate(value);
    if (!date) return "--:--:--";

    return date.toLocaleTimeString("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23"
    });
}


function formatDateTime(value) {
    const date = parseDate(value);
    if (!date) return "Tidak tersedia";

    return date.toLocaleString("id-ID", {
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


function formatChartAxisLabel(timestamp) {
    const date = new Date(Number(timestamp));
    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleString("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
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


function getCompassDirection(degreesValue) {
    const degrees = getNumber(degreesValue);
    if (degrees === null) return "--";

    const normalized = ((degrees % 360) + 360) % 360;
    const directions = ["U", "TL", "T", "TG", "S", "BD", "B", "BL"];
    const index = Math.round(normalized / 45) % 8;

    return `${directions[index]} (${normalized.toFixed(0)}°)`;
}


function setText(element, value) {
    if (element) {
        element.textContent = value;
    }
}


// -----------------------------------------------------
// 4. DEVICE STATUS HELPERS
// -----------------------------------------------------

function getStatus() {
    const status = String(deviceStatus?.status || "unknown").toLowerCase();
    const allowedStatuses = ["online", "offline", "stale", "unknown"];

    return allowedStatuses.includes(status) ? status : "unknown";
}


function getStatusLabel(status = getStatus()) {
    const labels = {
        online: "ONLINE",
        offline: "OFFLINE",
        stale: "STALE",
        unknown: "UNKNOWN"
    };

    return labels[status] || "UNKNOWN";
}


function renderHistoryInfo() {
    if (!elements.historyInfo) return;

    const status = getStatus();

    if (historyRequestFailed) {
        elements.historyInfo.textContent =
            "Riwayat sensor gagal dimuat. Data yang sudah tampil tetap dipertahankan.";
    } else if (status === "offline") {
        elements.historyInfo.textContent =
            "Perangkat sedang offline. Grafik menampilkan data dalam 24 jam terakhir dari observasi terakhir, dan tabel menampilkan 20 pembacaan terbaru yang tersimpan.";
    } else if (status === "stale") {
        elements.historyInfo.textContent =
            "Data sensor belum diperbarui. Grafik menampilkan data dalam 24 jam terakhir dari observasi terakhir, dan tabel menampilkan 20 pembacaan terbaru.";
    } else if (status === "online") {
        elements.historyInfo.textContent =
            "Grafik menampilkan pembacaan 24 jam terakhir. Tabel menampilkan 20 pembacaan terbaru dan diperbarui otomatis.";
    } else {
        elements.historyInfo.textContent =
            "Status perangkat belum diketahui. Grafik dan tabel menampilkan pembacaan historis yang tersimpan.";
    }
}


// -----------------------------------------------------
// 5. DEVICE STATUS DISPLAY
// -----------------------------------------------------

function renderDeviceStatus() {
    const status = getStatus();

    const configurations = {
        online: {
            title: "Weather Station Terhubung",
            message: "Perangkat terhubung dan data sensor tersedia.",
            className: "status-online"
        },
        offline: {
            title: "Weather Station Tidak Aktif",
            message:
                "Receiver MISOL sedang offline. Nilai sensor yang terlihat merupakan pembacaan historis terakhir, bukan kondisi cuaca saat ini.",
            className: "status-offline"
        },
        stale: {
            title: "Data Sensor Kedaluwarsa",
            message:
                "Belum ada pembacaan sensor baru dalam batas kesegaran data.",
            className: "status-stale"
        },
        unknown: {
            title: "Status Perangkat Belum Diketahui",
            message:
                "Sistem belum dapat memastikan status perangkat. Periksa koneksi backend dan Ecowitt Cloud.",
            className: "status-unknown"
        }
    };

    const config = configurations[status] || configurations.unknown;

    if (elements.deviceStatusPanel) {
        elements.deviceStatusPanel.dataset.status = status;
    }

    if (elements.deviceStatusBadge) {
        elements.deviceStatusBadge.textContent = getStatusLabel(status);
        elements.deviceStatusBadge.className = `status-badge ${config.className}`;
    }

    setText(elements.deviceStatusTitle, config.title);

    let message = config.message;

    if (statusRequestFailed) {
        message =
            "Gagal memeriksa status melalui backend. Status perangkat belum dapat dipastikan.";
    } else if (status === "stale") {
        const age = getNumber(deviceStatus.observation_age_seconds);
        const staleAfter = getNumber(deviceStatus.stale_after_seconds) ?? 120;

        if (age !== null) {
            message =
                `Tidak ada pembacaan sensor baru selama ${formatElapsedDuration(age)}. ` +
                `Batas kesegaran data ${staleAfter} detik. ` +
                "Pembacaan terakhir tetap ditampilkan sebagai data historis.";
        }
    } else if (status === "online") {
        message = "Perangkat terhubung dan pembacaan sensor terbaru berhasil diterima.";
    }

    if (!statusRequestFailed && deviceStatus.last_error) {
        message += ` Detail: ${deviceStatus.last_error}`;
    }

    setText(elements.deviceStatusMessage, message);

    const observedAt =
        deviceStatus.last_observed_at ||
        deviceStatus.last_update_at ||
        latestData?.observed_at;

    setText(elements.lastObservation, formatDateTime(observedAt));

    const currentStatusLabels = {
        online: "Data Aktual Ecowitt",
        offline: "Sensor Offline (Data Real-Time Tidak Tersedia)",
        stale: "Data Terakhir Tidak Diperbarui",
        unknown: "Status Data Belum Diketahui"
    };

    setText(elements.currentStatus, currentStatusLabels[status]);
    syncDashboardCards();
    renderHistoryInfo();
}


// -----------------------------------------------------
// 6. DASHBOARD SENSOR DISPLAY
// -----------------------------------------------------

function renderEmptyDashboard() {
    setText(elements.currentTemp, "--");
    if (elements.currentTempUnit) {
        elements.currentTempUnit.hidden = true;
    }
    setText(elements.temperature, "--");
    setText(elements.humidity, "--");
    setText(elements.arahangin, "--");
    setText(elements.wind, "--");
    setText(elements.rainfall, "--");
    setText(elements.light, "--");
}


function syncDashboardCards() {
    const status = getStatus();
    if (status === "offline" || status === "unknown") {
        renderEmptyDashboard();
        return;
    }

    if (latestData) {
        updateDashboard(latestData);
    } else {
        renderEmptyDashboard();
    }
}


function updateDashboard(data) {
    if (!data) {
        renderEmptyDashboard();
        return;
    }

    const status = getStatus();
    if (status === "offline" || status === "unknown") {
        renderEmptyDashboard();
        return;
    }

    const temperature = getNumber(data.temperature_c);
    const humidity = getNumber(data.relative_humidity_pct);
    const windSpeed = getNumber(data.wind_speed_mps);
    const rainfall = getNumber(data.rainfall_mm);
    const solarRadiation = getNumber(data.solar_radiation_wm2);

    setText(
        elements.currentTemp,
        temperature === null ? "--" : temperature.toFixed(1)
    );
    if (elements.currentTempUnit) {
        elements.currentTempUnit.hidden = temperature === null;
    }

    setText(
        elements.temperature,
        temperature === null ? "--" : `${temperature.toFixed(1)} °C`
    );

    setText(
        elements.humidity,
        humidity === null ? "--" : `${humidity.toFixed(0)}%`
    );

    setText(
        elements.arahangin,
        getCompassDirection(data.wind_direction_deg)
    );

    setText(
        elements.wind,
        windSpeed === null ? "--" : `${windSpeed.toFixed(1)} m/s`
    );

    setText(
        elements.rainfall,
        rainfall === null ? "--" : `${rainfall.toFixed(1)} mm`
    );

    setText(
        elements.light,
        solarRadiation === null
            ? "--"
            : `${solarRadiation.toFixed(1)} W/m²`
    );
}


// -----------------------------------------------------
// 7. CHART CREATION
// -----------------------------------------------------

function setChartState(visible, message = "") {
    const canvas = document.getElementById("sensorChart");
    const state = document.getElementById("sensorChartState");

    if (canvas) {
        canvas.hidden = visible;
    }

    if (state) {
        state.hidden = !visible;
        if (message) {
            state.textContent = message;
        }
    }
}

function getNumericValues(rows, field) {
    return rows
        .map(item => getNumber(item.row[field]))
        .filter(value => value !== null);
}

function updateChartSummaryStrip(visibleData) {
    const tempEl = document.getElementById("chartTempRange");
    const humEl = document.getElementById("chartHumidityRange");
    const windEl = document.getElementById("chartWindMax");
    const countEl = document.getElementById("chartSampleCount");

    if (countEl) {
        countEl.textContent = `${visibleData.length} observasi`;
    }

    const temps = getNumericValues(visibleData, "temperature_c");
    if (tempEl) {
        if (temps.length === 0) {
            tempEl.textContent = "Tidak tersedia";
        } else {
            const minT = Math.min(...temps);
            const maxT = Math.max(...temps);
            tempEl.textContent = minT === maxT
                ? `${minT.toFixed(1)} °C`
                : `${minT.toFixed(1)} - ${maxT.toFixed(1)} °C`;
        }
    }

    const hums = getNumericValues(visibleData, "relative_humidity_pct");
    if (humEl) {
        if (hums.length === 0) {
            humEl.textContent = "Tidak tersedia";
        } else {
            const minH = Math.min(...hums);
            const maxH = Math.max(...hums);
            humEl.textContent = minH === maxH
                ? `${minH.toFixed(0)}%`
                : `${minH.toFixed(0)} - ${maxH.toFixed(0)}%`;
        }
    }

    const winds = getNumericValues(visibleData, "wind_speed_mps");
    if (windEl) {
        if (winds.length === 0) {
            windEl.textContent = "Tidak tersedia";
        } else {
            const maxW = Math.max(...winds);
            windEl.textContent = `${maxW.toFixed(1)} m/s`;
        }
    }
}

function setupChartTabs() {
    const tabContainer = document.getElementById("dashboardChartTabs");
    if (!tabContainer) return;

    const buttons = Array.from(tabContainer.querySelectorAll("[data-chart-mode]"));
    buttons.forEach(button => {
        button.addEventListener("click", () => {
            const nextMode = button.dataset.chartMode || "all";
            if (nextMode === activeChartMode) return;

            activeChartMode = nextMode;
            buttons.forEach(item => {
                const isSelected = item === button;
                item.classList.toggle("is-active", isSelected);
                item.setAttribute("aria-pressed", String(isSelected));
            });

            updateChart();

            const utils = window.SkySenseUtils;
            if (utils && typeof utils.replayCssAnimation === "function") {
                utils.replayCssAnimation(document.querySelector(".dashboard-chart-box"), "is-feature-switching");
            }
        });
    });
}

function createChart() {
    const canvas = document.getElementById("sensorChart");

    if (!canvas || typeof Chart === "undefined") {
        setChartState(true, "Pustaka grafik tidak dapat dimuat. Periksa koneksi jaringan.");
        console.error(
            "[Chart] Chart.js atau canvas sensorChart tidak ditemukan."
        );
        return;
    }

    setChartState(true, "Memuat grafik observasi 24 jam.");

    sensorChart = new Chart(canvas, {
        type: "line",
        data: {
            datasets: [
                {
                    label: "Suhu (°C)",
                    data: [],
                    borderColor: "#c2410c",
                    backgroundColor: "rgba(194, 65, 12, 0.08)",
                    borderWidth: 2.2,
                    tension: 0.22,
                    spanGaps: false,
                    fill: false,
                    pointRadius: 0,
                    pointHoverRadius: 5,
                    pointHoverBackgroundColor: "#ffffff",
                    pointHoverBorderColor: "#c2410c",
                    pointHoverBorderWidth: 2,
                    yAxisID: "yTemp"
                },
                {
                    label: "Kelembapan (%)",
                    data: [],
                    borderColor: "#0b5cab",
                    backgroundColor: "rgba(11, 92, 171, 0.08)",
                    borderWidth: 2.2,
                    tension: 0.22,
                    spanGaps: false,
                    fill: false,
                    pointRadius: 0,
                    pointHoverRadius: 5,
                    pointHoverBackgroundColor: "#ffffff",
                    pointHoverBorderColor: "#0b5cab",
                    pointHoverBorderWidth: 2,
                    yAxisID: "yHum"
                },
                {
                    label: "Angin (m/s)",
                    data: [],
                    borderColor: "#0e7490",
                    backgroundColor: "rgba(14, 116, 144, 0.08)",
                    borderWidth: 2.2,
                    tension: 0.22,
                    spanGaps: false,
                    fill: false,
                    pointRadius: 0,
                    pointHoverRadius: 5,
                    pointHoverBackgroundColor: "#ffffff",
                    pointHoverBorderColor: "#0e7490",
                    pointHoverBorderWidth: 2,
                    yAxisID: "yWind"
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            parsing: false,
            interaction: {
                mode: "index",
                intersect: false
            },
            plugins: {
                legend: {
                    display: true,
                    position: "top",
                    align: "start",
                    labels: {
                        usePointStyle: true,
                        pointStyle: "line",
                        boxWidth: 22,
                        padding: 16,
                        color: "#102233",
                        font: {
                            family: "Poppins, sans-serif",
                            size: 12,
                            weight: "600"
                        }
                    }
                },
                tooltip: {
                    backgroundColor: "#0a1929",
                    titleColor: "#f4f8fc",
                    bodyColor: "#e6f0fa",
                    borderColor: "#1b3a57",
                    borderWidth: 1,
                    padding: 10,
                    cornerRadius: 8,
                    displayColors: true,
                    usePointStyle: true,
                    callbacks: {
                        title(items) {
                            if (!items || items.length === 0) return "";

                            const timestamp = Number(items[0].raw?.x);
                            if (!Number.isFinite(timestamp)) return "";

                            return `${formatDateTime(new Date(timestamp).toISOString())} WIB`;
                        },
                        label(context) {
                            const value = context.parsed?.y;
                            const formatted =
                                value === null || value === undefined
                                    ? "Tidak tersedia"
                                    : Number(value).toFixed(1);

                            return ` ${context.dataset.label}: ${formatted}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    type: "linear",
                    border: {
                        color: "#cbd8e6"
                    },
                    grid: {
                        color: "rgba(199, 213, 227, 0.45)",
                        tickLength: 4
                    },
                    title: {
                        display: true,
                        text: "Waktu Pengamatan (WIB)",
                        color: "#42586e",
                        font: {
                            family: "Poppins, sans-serif",
                            size: 11,
                            weight: "600"
                        }
                    },
                    ticks: {
                        color: "#42586e",
                        autoSkip: true,
                        maxTicksLimit: 6,
                        maxRotation: 0,
                        minRotation: 0,
                        font: {
                            family: "Poppins, sans-serif",
                            size: 11
                        },
                        callback(value) {
                            return formatChartAxisLabel(value);
                        }
                    }
                },
                yTemp: {
                    type: "linear",
                    position: "left",
                    display: true,
                    border: {
                        color: "#cbd8e6"
                    },
                    grid: {
                        color: "#e2eaf2"
                    },
                    ticks: {
                        color: "#42586e",
                        padding: 6,
                        font: {
                            family: "Poppins, sans-serif",
                            size: 11
                        }
                    },
                    title: {
                        display: true,
                        text: "Suhu (°C)",
                        color: "#c2410c",
                        font: {
                            family: "Poppins, sans-serif",
                            size: 11,
                            weight: "600"
                        }
                    }
                },
                yHum: {
                    type: "linear",
                    position: "right",
                    display: true,
                    min: 0,
                    max: 100,
                    border: {
                        color: "#cbd8e6"
                    },
                    grid: {
                        drawOnChartArea: false,
                        color: "#e2eaf2"
                    },
                    ticks: {
                        color: "#42586e",
                        padding: 6,
                        font: {
                            family: "Poppins, sans-serif",
                            size: 11
                        }
                    },
                    title: {
                        display: true,
                        text: "Kelembapan (%)",
                        color: "#0b5cab",
                        font: {
                            family: "Poppins, sans-serif",
                            size: 11,
                            weight: "600"
                        }
                    }
                },
                yWind: {
                    type: "linear",
                    position: "left",
                    display: false,
                    min: 0,
                    border: {
                        color: "#cbd8e6"
                    },
                    grid: {
                        color: "#e2eaf2"
                    },
                    ticks: {
                        color: "#42586e",
                        padding: 6,
                        font: {
                            family: "Poppins, sans-serif",
                            size: 11
                        }
                    },
                    title: {
                        display: true,
                        text: "Kecepatan Angin (m/s)",
                        color: "#0e7490",
                        font: {
                            family: "Poppins, sans-serif",
                            size: 11,
                            weight: "600"
                        }
                    }
                }
            }
        }
    });
}


// -----------------------------------------------------
// 8. UPDATE CHART: LAST 24 HOURS FROM LATEST OBSERVATION
// -----------------------------------------------------


function updateChart() {
    if (!sensorChart) return;

    // 1. Hilangkan pembacaan duplikat.
    const uniqueHistory = new Map();

    sensorHistory.forEach(row => {
        const key = getHistoryIdentity(row);

        if (key) {
            uniqueHistory.set(key, row);
        }
    });

    // 2. Urutkan data berdasarkan waktu observasi.
    const ordered = Array.from(uniqueHistory.values())
        .map(row => {
            const date = parseDate(row.observed_at);

            return {
                row,
                timestamp: date ? date.getTime() : null
            };
        })
        .filter(item => Number.isFinite(item.timestamp))
        .sort((a, b) => a.timestamp - b.timestamp);

    if (ordered.length === 0) {
        sensorChart.data.datasets.forEach(dataset => {
            dataset.data = [];
        });

        updateChartSummaryStrip([]);
        setChartState(
            true,
            historyRequestFailed
                ? "Grafik tidak dapat dimuat. Periksa koneksi backend."
                : "Belum ada observasi aktual dalam 24 jam terakhir."
        );
        sensorChart.update("none");
        return;
    }

    // 3. Ambil pembacaan dalam 24 jam terakhir.
    const newestTimestamp =
        ordered[ordered.length - 1].timestamp;

    const cutoffTimestamp =
        newestTimestamp - (24 * 60 * 60 * 1000);

    const visibleData = ordered.filter(item =>
        item.timestamp >= cutoffTimestamp
    );

    if (visibleData.length === 0) {
        updateChartSummaryStrip([]);
        setChartState(true, "Belum ada observasi dalam rentang 24 jam terakhir.");
        return;
    }

    updateChartSummaryStrip(visibleData);
    setChartState(false);

    // 4. Buat titik grafik dan tandai jeda pembacaan.
    // Jeda lebih dari 3 menit tidak akan dihubungkan garis.
    const GAP_THRESHOLD = 3 * 60 * 1000;

    function buildSeries(field) {
        const points = [];
        let validCount = 0;

        for (let i = 0; i < visibleData.length; i++) {
            const current = visibleData[i];

            if (i > 0) {
                const previous = visibleData[i - 1];

                const gap =
                    current.timestamp - previous.timestamp;

                if (gap > GAP_THRESHOLD) {
                    points.push({
                        x: previous.timestamp + gap / 2,
                        y: null
                    });
                }
            }

            const numericValue = getNumber(current.row[field]);
            if (numericValue !== null) {
                validCount += 1;
            }

            points.push({
                x: current.timestamp,
                y: numericValue
            });
        }

        return { points, validCount };
    }

    const tempSeries = buildSeries("temperature_c");
    const humSeries = buildSeries("relative_humidity_pct");
    const windSeries = buildSeries("wind_speed_mps");

    const datasets = sensorChart.data.datasets;
    datasets[0].data = tempSeries.points;
    datasets[1].data = humSeries.points;
    datasets[2].data = windSeries.points;

    datasets[0].pointRadius = tempSeries.validCount <= 3 ? 3.5 : 0;
    datasets[1].pointRadius = humSeries.validCount <= 3 ? 3.5 : 0;
    datasets[2].pointRadius = windSeries.validCount <= 3 ? 3.5 : 0;

    // 5. Terapkan mode tampilan tab & skala sumbu yang proporsional.
    const mode = activeChartMode;
    const isAll = mode === "all";
    datasets[0].hidden = !(isAll || mode === "temp");
    datasets[1].hidden = !(isAll || mode === "humidity");
    datasets[2].hidden = !(isAll || mode === "wind");

    datasets[0].fill = mode === "temp";
    datasets[1].fill = mode === "humidity";
    datasets[2].fill = mode === "wind";

    const subtitleMap = {
        all: "Suhu, kelembapan, dan kecepatan angin dari observasi aktual.",
        temp: "Tren suhu udara (°C) 24 jam terakhir dari observasi aktual.",
        humidity: "Tren kelembapan relatif (%) 24 jam terakhir dari observasi aktual.",
        wind: "Tren kecepatan angin (m/s) 24 jam terakhir dari observasi aktual."
    };
    const subtitleEl = document.getElementById("summaryChartSubtitle");
    if (subtitleEl) {
        subtitleEl.textContent = subtitleMap[mode] || subtitleMap.all;
    }

    sensorChart.options.plugins.legend.display = isAll;

    // Hitung skala otomatis suhu agar perubahan termal terlihat jelas.
    const temps = getNumericValues(visibleData, "temperature_c");
    const yTempScale = sensorChart.options.scales.yTemp;
    yTempScale.display = isAll || mode === "temp";
    if (temps.length > 0) {
        const minT = Math.min(...temps);
        const maxT = Math.max(...temps);
        const paddingT = Math.max(0.5, (maxT - minT) * 0.25);
        yTempScale.min = Math.floor((minT - paddingT) * 2) / 2;
        yTempScale.max = Math.ceil((maxT + paddingT) * 2) / 2;
    } else {
        delete yTempScale.min;
        delete yTempScale.max;
    }

    // Skala kelembapan: 0-100 pada gabungan, atau terfokus saat tab Kelembapan aktif.
    const hums = getNumericValues(visibleData, "relative_humidity_pct");
    const yHumScale = sensorChart.options.scales.yHum;
    yHumScale.display = isAll || mode === "humidity";
    yHumScale.position = mode === "humidity" ? "left" : "right";
    yHumScale.grid.drawOnChartArea = mode === "humidity";
    if (mode === "humidity" && hums.length > 0) {
        const minH = Math.min(...hums);
        const maxH = Math.max(...hums);
        const paddingH = Math.max(4, (maxH - minH) * 0.2);
        yHumScale.min = Math.max(0, Math.floor(minH - paddingH));
        yHumScale.max = Math.min(100, Math.ceil(maxH + paddingH));
    } else {
        yHumScale.min = 0;
        yHumScale.max = 100;
    }

    // Skala angin: tersembunyi pada gabungan agar tidak menekan skala suhu, tampil pada tab Angin.
    const winds = getNumericValues(visibleData, "wind_speed_mps");
    const yWindScale = sensorChart.options.scales.yWind;
    yWindScale.display = mode === "wind";
    yWindScale.min = 0;
    if (winds.length > 0) {
        const maxW = Math.max(...winds);
        yWindScale.suggestedMax = Math.max(3, Math.ceil(maxW + 1));
    } else {
        yWindScale.suggestedMax = 5;
    }

    // 6. Kunci batas grafik pada pembacaan aktual.
    let firstTimestamp = visibleData[0].timestamp;
    let lastTimestamp = newestTimestamp;

    // Hindari rentang nol jika hanya ada satu pembacaan.
    if (firstTimestamp === lastTimestamp) {
        firstTimestamp -= 30000;
        lastTimestamp += 30000;
    }

    sensorChart.options.scales.x.min = firstTimestamp;
    sensorChart.options.scales.x.max = lastTimestamp;

    // 7. Perbarui grafik.
    sensorChart.update("none");
}



// -----------------------------------------------------
// 9. HISTORY TABLE
// -----------------------------------------------------

function updateHistoryTable() {
    const tbody = elements.historyTable;
    if (!tbody) return;

    tbody.replaceChildren();

    if (sensorHistory.length === 0) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 6;
        cell.className = "table-state";
        cell.textContent = historyRequestFailed
            ? "Riwayat tidak dapat dimuat. Periksa koneksi backend."
            : "Belum ada pembacaan Ecowitt yang tersimpan.";
        row.appendChild(cell);
        tbody.appendChild(row);
        return;
    }

    sensorHistory.slice(0, TABLE_HISTORY_LIMIT).forEach(data => {
        const row = document.createElement("tr");

        const values = [
            formatDateTime(data.observed_at),
            `${formatNumber(data.temperature_c)} °C`,
            `${formatNumber(data.relative_humidity_pct, 0)}%`,
            `${formatNumber(data.wind_speed_mps)} m/s`,
            `${formatNumber(data.rainfall_mm)} mm`,
            `${formatNumber(data.solar_radiation_wm2)} W/m²`
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        tbody.appendChild(row);
    });
}


// -----------------------------------------------------
// 10. ADD / MERGE HISTORY DATA
// -----------------------------------------------------

function sortAndLimitHistory(rows) {
    const uniqueHistory = new Map();

    rows.forEach(row => {
        const key = getHistoryIdentity(row);
        if (key) {
            uniqueHistory.set(key, row);
        }
    });

    return Array.from(uniqueHistory.values())
        .sort((a, b) => {
            const timeA = getObservationTimestampMs(a) ?? 0;
            const timeB = getObservationTimestampMs(b) ?? 0;
            return timeB - timeA;
        })
        .slice(0, MAX_HISTORY_RECORDS);
}


function addHistoryData(data) {
    const incomingKey = getHistoryIdentity(data);
    if (!incomingKey) return;

    const existingIndex = sensorHistory.findIndex(row =>
        getHistoryIdentity(row) === incomingKey
    );

    if (existingIndex >= 0) {
        sensorHistory[existingIndex] = {
            ...sensorHistory[existingIndex],
            ...data
        };
    } else {
        sensorHistory.unshift(data);
    }

    sensorHistory = sortAndLimitHistory(sensorHistory);
    updateHistoryTable();
    updateChart();
}


function applyLatestReading(data) {
    if (!data || !data.observed_at) return;

    const incomingTimestamp = getObservationTimestampMs(data);
    const currentTimestamp = getObservationTimestampMs(latestData);

    // Simpan ke riwayat meskipun pembacaan ini bukan yang terbaru.
    addHistoryData(data);

    // Respons API yang lebih lama tidak boleh menimpa data Socket.IO terbaru.
    if (
        incomingTimestamp !== null &&
        (
            currentTimestamp === null ||
            incomingTimestamp >= currentTimestamp
        )
    ) {
        latestData = data;
        updateDashboard(data);
    }
}


// -----------------------------------------------------
// 11. SHARED DEVICE STATUS SYNCHRONIZATION
// -----------------------------------------------------

function applySharedDeviceStatus(statusDetail) {
    if (!statusDetail || typeof statusDetail !== "object") {
        return;
    }

    statusRequestFailed = Boolean(statusDetail.failed);
    deviceStatus = {
        ...deviceStatus,
        ...statusDetail
    };
    renderDeviceStatus();
}

window.addEventListener("skysense:device-status", event => {
    applySharedDeviceStatus(event && event.detail);
});


// -----------------------------------------------------
// 12. FETCH LATEST SENSOR DATA
// -----------------------------------------------------

async function fetchLatestData(allowHistorical = false) {
    if (latestFetchInProgress) return;

    const status = getStatus();

    // Polling reguler hanya mengambil data terbaru jika status ONLINE.
    if (!allowHistorical && status !== "online") {
        return;
    }

    latestFetchInProgress = true;

    try {
        const response = await fetch(API_LATEST, {
            method: "GET",
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const result = await response.json();

        if (result.success && result.data) {
            latestRequestFailed = false;
            applyLatestReading(result.data);

            console.log("[Dashboard] Latest Ecowitt data:", result.data);
        } else {
            latestRequestFailed = false;

            if (!latestData) {
                renderEmptyDashboard();
            }
        }
    } catch (error) {
        console.error("[Dashboard] Latest data error:", error);
        latestRequestFailed = true;

        if (!latestData) {
            renderEmptyDashboard();
        }

        if (elements.currentStatus) {
            elements.currentStatus.textContent =
                "Gagal mengambil data sensor";
        }
    } finally {
        latestFetchInProgress = false;
        renderDeviceStatus();
    }
}


// -----------------------------------------------------
// 13. FETCH SENSOR HISTORY
// -----------------------------------------------------

async function fetchHistoryData() {
    if (historyFetchInProgress) return;

    historyFetchInProgress = true;

    try {
        const response = await fetch(`${API_HISTORY}?limit=${MAX_HISTORY_RECORDS}`, {
            method: "GET",
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const result = await response.json();

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error("Invalid history response");
        }

        // Data REST API dimasukkan terlebih dahulu.
        // Data Socket.IO yang datang selama request berlangsung tetap digabungkan.
        sensorHistory = sortAndLimitHistory([
            ...result.data,
            ...sensorHistory
        ]);

        historyRequestFailed = false;
        updateHistoryTable();
        updateChart();

        console.log(
            `[Dashboard] ${sensorHistory.length} historical records loaded`
        );
    } catch (error) {
        console.error("[Dashboard] History error:", error);
        historyRequestFailed = true;
        updateHistoryTable();
        updateChart();
        renderHistoryInfo();
    } finally {
        historyFetchInProgress = false;
    }
}


// -----------------------------------------------------
// 14. REFRESH DASHBOARD
// -----------------------------------------------------

async function refreshDashboardData() {
    if (getStatus() === "online") {
        await fetchLatestData();
    } else {
        renderDeviceStatus();
    }
}


// -----------------------------------------------------
// 15. SOCKET.IO EVENTS
// -----------------------------------------------------

if (socket) {
    socket.on("connect", () => {
        console.log("[Socket.IO] Connected:", socket.id);

        if (!hasCompletedSocketConnect) {
            hasCompletedSocketConnect = true;
            return;
        }

        if (window.SkySenseStatus && typeof window.SkySenseStatus.refresh === "function") {
            window.SkySenseStatus.refresh({ force: true });
        }
        refreshDashboardData();
        fetchHistoryData();
    });

    socket.on("ecowittData", data => {
        console.log("[Ecowitt] New sensor reading:", data);
        applyLatestReading(data);
    });

    socket.on("ecowittStatus", data => {
        console.log("[Ecowitt] Device status update:", data);

        if (!data || typeof data !== "object") {
            return;
        }

        const nextStatus = {
            ...deviceStatus,
            status: data.status || deviceStatus.status || "unknown",
            last_observed_at: data.last_observed_at || deviceStatus.last_observed_at || null,
            status_message: data.message || deviceStatus.status_message
        };

        if (window.SkySenseStatus && typeof window.SkySenseStatus.publish === "function") {
            window.SkySenseStatus.publish(nextStatus, false);
        } else {
            applySharedDeviceStatus({ ...nextStatus, failed: false });
        }
    });

    socket.on("disconnect", reason => {
        console.warn("[Socket.IO] Disconnected:", reason);
    });

    socket.on("connect_error", error => {
        console.error("[Socket.IO] Connection error:", error.message);
    });
} else {
    console.warn("[Socket.IO] Library tidak ditemukan. Dashboard tetap menggunakan REST API.");
}


// -----------------------------------------------------
// 16. INITIALIZE DASHBOARD
// -----------------------------------------------------

async function initializeDashboard() {
    if (dashboardInitialized) return;
    dashboardInitialized = true;

    console.log("[Dashboard] Initializing SkySense...");

    createChart();
    setupChartTabs();
    updateLiveClock();
    setInterval(updateLiveClock, 1000);

    if (window.SkySenseStatus && typeof window.SkySenseStatus.getLastStatus === "function") {
        const cachedStatus = window.SkySenseStatus.getLastStatus();
        if (cachedStatus) {
            applySharedDeviceStatus(cachedStatus);
        } else {
            renderDeviceStatus();
        }
    } else {
        renderDeviceStatus();
    }

    // Latest tetap boleh dimuat pada awal halaman sebagai nilai historis terakhir.
    await Promise.all([
        fetchLatestData(true),
        fetchHistoryData()
    ]);

    setInterval(() => {
        if (getStatus() === "online") {
            fetchLatestData();
        }
    }, LATEST_REFRESH_INTERVAL);

    setInterval(fetchHistoryData, HISTORY_REFRESH_INTERVAL);

    console.log("[Dashboard] Initialization complete.");
}


if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeDashboard, { once: true });
} else {
    initializeDashboard();
}
