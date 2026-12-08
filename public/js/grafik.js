"use strict";

const utils = window.SkySenseUtils;
const MAX_API_LIMIT = 2500;
const HISTORY_URL = `${utils ? utils.HISTORY_API_URL : "/api/ecowitt/history"}?limit=${MAX_API_LIMIT}`;
const GAP_THRESHOLD_MS = 15 * 60 * 1000;

const charts = new Map();
let historyRows = [];
let apiReturnedCount = 0;
let apiLimit = MAX_API_LIMIT;
let activeChartFilter = "all";

const chartDefinitions = [
    { key: "temp", id: "chartTemp", stateId: "stateTemp", field: "temperature_c", label: "Suhu", unit: "°C", color: "#c2410c", digits: 1, autoTightScale: true },
    { key: "humidity", id: "chartHumidity", stateId: "stateHumidity", field: "relative_humidity_pct", label: "Kelembapan", unit: "%", color: "#0b5cab", digits: 0, suggestedMin: 0, suggestedMax: 100 },
    { key: "wind", id: "chartWind", stateId: "stateWind", field: "wind_speed_mps", label: "Kecepatan angin", unit: "m/s", color: "#0e7490", digits: 1, suggestedMin: 0 },
    { key: "windDir", id: "chartWindDir", stateId: "stateWindDir", field: "wind_direction_deg", label: "Arah angin", unit: "°", color: "#354b60", digits: 0, isWindDirection: true },
    { key: "solar", id: "chartSolar", stateId: "stateSolar", field: "solar_radiation_wm2", label: "Radiasi matahari", unit: "W/m²", color: "#9a5a00", digits: 1, suggestedMin: 0 }
];

function asNumber(value) {
    return utils ? utils.getNumber(value) : (value === null || value === undefined || value === "" ? null : Number(value));
}

function parseObservedAt(value) {
    return utils ? utils.parseObservedAt(value) : new Date(value);
}

function formatDateTime(value) {
    return utils ? utils.formatWibDateTime(value) : String(value || "Tidak tersedia");
}

function formatTick(timestamp) {
    return utils ? utils.formatWibAxisLabel(timestamp) : String(timestamp);
}

function formatSpan(milliseconds) {
    const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    if (days > 0) {
        return `${days} hari ${hours} jam`;
    }
    if (hours > 0) {
        return `${hours} jam ${minutes} menit`;
    }
    return `${minutes} menit`;
}

function setStatus(title, message, variant, visible = true) {
    const container = document.getElementById("chartStatus");
    if (!container) return;
    container.hidden = !visible;
    container.className = variant ? `notice ${variant}` : "notice";
    const heading = container.querySelector("h2");
    const paragraph = container.querySelector("p");
    if (heading) heading.textContent = title;
    if (paragraph) paragraph.textContent = message;
}

function sortedRows(rows) {
    const unique = new Map();
    rows.forEach(row => {
        const date = parseObservedAt(row.observed_at);
        if (date && row.device_id) {
            unique.set(`${row.device_id}|${date.getTime()}`, Object.assign({}, row, { timestamp: date.getTime() }));
        }
    });
    return Array.from(unique.values()).sort((left, right) => left.timestamp - right.timestamp);
}

function getSelectedHours() {
    return Number(document.getElementById("rangeSelect")?.value || 24);
}

function rowsInSelectedRange() {
    const hours = getSelectedHours();
    if (!historyRows.length) return [];
    const newest = historyRows[historyRows.length - 1].timestamp;
    return historyRows.filter(row => row.timestamp >= newest - (hours * 60 * 60 * 1000));
}

function pointsFor(rows, field) {
    const points = [];
    let validCount = 0;
    rows.forEach((row, index) => {
        if (index > 0 && row.timestamp - rows[index - 1].timestamp > GAP_THRESHOLD_MS) {
            points.push({ x: rows[index - 1].timestamp + ((row.timestamp - rows[index - 1].timestamp) / 2), y: null });
        }
        const numeric = asNumber(row[field]);
        if (numeric !== null) {
            validCount += 1;
        }
        points.push({ x: row.timestamp, y: numeric });
    });
    return { points, validCount };
}

function hasObservedValue(points) {
    return points.some(point => point.y !== null);
}

function destroyChart(id) {
    const chart = charts.get(id);
    if (chart) chart.destroy();
    charts.delete(id);
}

function chartOptions(rows, unit, suggestedMin, suggestedMax, digits = 1) {
    const first = rows[0]?.timestamp;
    const last = rows[rows.length - 1]?.timestamp;
    const hasValidBounds = Number.isFinite(first) && Number.isFinite(last);

    return {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        parsing: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
            legend: { display: false },
            tooltip: {
                backgroundColor: "#0a1929",
                titleColor: "#f4f8fc",
                bodyColor: "#e6f0fa",
                borderColor: "#1b3a57",
                borderWidth: 1,
                padding: 10,
                cornerRadius: 8,
                callbacks: {
                    title(items) {
                        return items[0]?.raw?.x ? `${formatDateTime(new Date(items[0].raw.x))} WIB` : "";
                    },
                    label(context) {
                        if (context.parsed?.y === null || context.parsed?.y === undefined) {
                            return `${context.dataset.label}: Tidak tersedia`;
                        }
                        return `${context.dataset.label}: ${Number(context.parsed.y).toFixed(digits)}`;
                    }
                }
            }
        },
        scales: {
            x: {
                type: "linear",
                min: hasValidBounds ? (first === last ? first - 30000 : first) : undefined,
                max: hasValidBounds ? (first === last ? last + 30000 : last) : undefined,
                border: { color: "#cbd8e6" },
                grid: { color: "rgba(199, 213, 227, 0.45)" },
                ticks: {
                    color: "#42586e",
                    maxTicksLimit: 6,
                    callback: formatTick,
                    maxRotation: 0,
                    font: { family: "Poppins, sans-serif", size: 11 }
                },
                title: {
                    display: true,
                    text: "Waktu pengamatan (WIB)",
                    color: "#42586e",
                    font: { family: "Poppins, sans-serif", size: 11, weight: "600" }
                }
            },
            y: {
                suggestedMin,
                suggestedMax,
                border: { color: "#cbd8e6" },
                grid: { color: "#e2eaf2" },
                ticks: {
                    color: "#42586e",
                    font: { family: "Poppins, sans-serif", size: 11 }
                },
                title: {
                    display: true,
                    text: unit,
                    color: "#42586e",
                    font: { family: "Poppins, sans-serif", size: 11, weight: "600" }
                }
            }
        }
    };
}

function renderSingleChart(definition, rows) {
    const canvas = document.getElementById(definition.id);
    const state = document.getElementById(definition.stateId);
    if (!canvas || !state) return;

    if (typeof Chart === "undefined") {
        state.textContent = "Pustaka grafik tidak dapat dimuat. Periksa koneksi jaringan.";
        state.hidden = false;
        canvas.hidden = true;
        return;
    }

    const { points, validCount } = pointsFor(rows, definition.field);
    const hasData = hasObservedValue(points);
    state.hidden = hasData;
    canvas.hidden = !hasData;
    destroyChart(definition.id);
    if (!hasData) return;

    const options = chartOptions(rows, definition.unit, definition.suggestedMin, definition.suggestedMax, definition.digits);
    if (definition.autoTightScale) {
        const numericValues = points.map(p => p.y).filter(v => v !== null);
        const minVal = Math.min(...numericValues);
        const maxVal = Math.max(...numericValues);
        const pad = Math.max(0.5, (maxVal - minVal) * 0.25);
        options.scales.y.min = Math.floor((minVal - pad) * 2) / 2;
        options.scales.y.max = Math.ceil((maxVal + pad) * 2) / 2;
    }

    if (definition.isWindDirection) {
        options.scales.y.min = 0;
        options.scales.y.max = 360;
        options.scales.y.ticks.stepSize = 90;
        options.scales.y.ticks.callback = value => `${value}°`;
        options.plugins.tooltip.callbacks.label = context => {
            const val = context.parsed?.y;
            if (val === null || val === undefined) {
                return "Arah angin: Tidak tersedia";
            }
            const compassText = utils && typeof utils.getCompassDirection === "function"
                ? utils.getCompassDirection(val)
                : `${Number(val).toFixed(0)}°`;
            return `Arah angin: ${compassText}`;
        };
    }

    charts.set(definition.id, new Chart(canvas, {
        type: "line",
        data: {
            datasets: [{
                label: `${definition.label} (${definition.unit})`,
                data: points,
                borderColor: definition.color,
                backgroundColor: definition.color,
                borderWidth: 2.2,
                pointRadius: validCount <= 3 ? 3.5 : 0,
                pointHoverRadius: 5,
                pointHoverBackgroundColor: "#ffffff",
                pointHoverBorderWidth: 2,
                tension: 0.2,
                spanGaps: false
            }]
        },
        options
    }));
}

function renderRainChart(rows) {
    const canvas = document.getElementById("chartRain");
    const state = document.getElementById("stateRain");
    if (!canvas || !state) return;

    if (typeof Chart === "undefined") {
        state.textContent = "Pustaka grafik tidak dapat dimuat. Periksa koneksi jaringan.";
        state.hidden = false;
        canvas.hidden = true;
        return;
    }

    const total = pointsFor(rows, "rainfall_mm");
    const rate = pointsFor(rows, "rainfall_rate_mm_hr");
    const hasData = hasObservedValue(total.points) || hasObservedValue(rate.points);
    state.hidden = hasData;
    canvas.hidden = !hasData;
    destroyChart("chartRain");
    if (!hasData) return;

    const options = chartOptions(rows, "mm", 0, undefined, 1);
    options.plugins.legend = {
        display: true,
        position: "bottom",
        labels: {
            usePointStyle: true,
            pointStyle: "line",
            boxWidth: 20,
            color: "#102233",
            font: { family: "Poppins, sans-serif", size: 11, weight: "600" }
        }
    };
    options.scales.y.title.text = "Hujan harian (mm)";
    options.scales.y1 = {
        position: "right",
        suggestedMin: 0,
        border: { color: "#cbd8e6" },
        grid: { drawOnChartArea: false },
        ticks: { color: "#42586e", font: { family: "Poppins, sans-serif", size: 11 } },
        title: {
            display: true,
            text: "Intensitas (mm/jam)",
            color: "#9a5a00",
            font: { family: "Poppins, sans-serif", size: 11, weight: "600" }
        }
    };

    charts.set("chartRain", new Chart(canvas, {
        type: "line",
        data: {
            datasets: [
                {
                    label: "Akumulasi hujan harian (mm)",
                    data: total.points,
                    borderColor: "#0b5cab",
                    backgroundColor: "#0b5cab",
                    borderWidth: 2.2,
                    pointRadius: total.validCount <= 3 ? 3.5 : 0,
                    pointHoverRadius: 5,
                    tension: 0.2,
                    spanGaps: false,
                    yAxisID: "y"
                },
                {
                    label: "Intensitas hujan (mm/jam)",
                    data: rate.points,
                    borderColor: "#9a5a00",
                    backgroundColor: "#9a5a00",
                    borderWidth: 2.2,
                    pointRadius: rate.validCount <= 3 ? 3.5 : 0,
                    pointHoverRadius: 5,
                    tension: 0.2,
                    spanGaps: false,
                    yAxisID: "y1"
                }
            ]
        },
        options
    }));
}

function applyChartFilter(filterKey, animateCards = true) {
    activeChartFilter = filterKey || "all";
    const grid = document.getElementById("sensorChartGrid");
    const cards = Array.from(document.querySelectorAll("#sensorChartGrid [data-chart-key]"));
    const buttons = Array.from(document.querySelectorAll("#sensorChartTopbar [data-chart-filter]"));

    const isAll = activeChartFilter === "all";
    if (grid) {
        grid.classList.toggle("is-single", !isAll);
    }

    let visibleIndex = 0;
    cards.forEach(card => {
        const matches = isAll || card.dataset.chartKey === activeChartFilter;
        card.hidden = !matches;
        if (matches && animateCards && utils && typeof utils.replayCssAnimation === "function") {
            utils.replayCssAnimation(card, "is-card-entering", Math.min(visibleIndex * 35, 175));
            visibleIndex += 1;
        }
    });

    buttons.forEach(button => {
        const selected = button.dataset.chartFilter === activeChartFilter;
        button.classList.toggle("is-active", selected);
        button.setAttribute("aria-pressed", String(selected));
    });

    if (utils && typeof utils.triggerChartResize === "function") {
        utils.triggerChartResize();
    }
}

function renderCoverageStatus(rows) {
    const selectedHours = getSelectedHours();
    if (!rows.length) {
        setStatus("Tidak ada riwayat pada rentang ini", "Pilih rentang lain setelah observasi tersedia.", "", true);
        return;
    }

    const oldestTs = rows[0].timestamp;
    const newestTs = rows[rows.length - 1].timestamp;
    const actualSpanMs = Math.max(0, newestTs - oldestTs);
    const requestedSpanMs = selectedHours * 60 * 60 * 1000;
    const reachedApiLimit = apiReturnedCount >= apiLimit;

    if (selectedHours > 24 && actualSpanMs < requestedSpanMs * 0.9) {
        const reason = reachedApiLimit
            ? `Data terpotong batas maksimal ${apiLimit} record API sehingga cakupan aktual yang tersedia adalah ${formatSpan(actualSpanMs)}.`
            : `Cakupan data tersimpan yang tersedia saat ini baru ${formatSpan(actualSpanMs)}, bukan ${selectedHours} jam penuh.`;
        setStatus(
            `Cakupan aktual: ${formatSpan(actualSpanMs)}`,
            `${rows.length} observasi (${formatDateTime(new Date(oldestTs))} s.d. ${formatDateTime(new Date(newestTs))} WIB). ${reason}`,
            "warning",
            true
        );
        return;
    }

    if (reachedApiLimit && selectedHours > 24) {
        setStatus(
            "Batas 2.500 record tercapai",
            `Menampilkan ${rows.length} observasi terbaru dari batas maksimal ${apiLimit} record API.`,
            "warning",
            true
        );
        return;
    }

    setStatus("", "", "", false);
}

function renderAllCharts() {
    const rows = rowsInSelectedRange();
    chartDefinitions.forEach(definition => renderSingleChart(definition, rows));
    renderRainChart(rows);
    applyChartFilter(activeChartFilter);
    renderCoverageStatus(rows);
}

async function loadHistory() {
    const refreshButton = document.getElementById("refreshCharts");
    if (refreshButton) {
        refreshButton.disabled = true;
        refreshButton.classList.add("is-loading");
    }
    setStatus("", "", "", false);
    try {
        const response = await fetch(HISTORY_URL, { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = await response.json();
        if (!result.success || !Array.isArray(result.data)) throw new Error("Respons riwayat tidak valid");
        apiReturnedCount = Number(result.count ?? result.data.length) || result.data.length;
        apiLimit = Number(result.limit) || MAX_API_LIMIT;
        historyRows = sortedRows(result.data);
        renderAllCharts();
    } catch (error) {
        apiReturnedCount = 0;
        historyRows = [];
        chartDefinitions.forEach(definition => renderSingleChart(definition, []));
        renderRainChart([]);
        setStatus("Grafik tidak dapat dimuat", "Server tidak mengembalikan riwayat Ecowitt. Periksa koneksi backend lalu muat ulang.", "warning");
    } finally {
        if (refreshButton) {
            refreshButton.disabled = false;
            refreshButton.classList.remove("is-loading");
        }
    }
}

document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("rangeSelect")?.addEventListener("change", renderAllCharts);
    document.getElementById("refreshCharts")?.addEventListener("click", loadHistory);
    document.querySelectorAll("#sensorChartTopbar [data-chart-filter]").forEach(button => {
        button.addEventListener("click", () => {
            applyChartFilter(button.dataset.chartFilter || "all");
        });
    });
    loadHistory();
});
