
const socket = io();

const API_LATEST = "/api/ecowitt/latest";
const API_HISTORY = "/api/ecowitt/history";

let sensorChart = null;
let sensorHistory = [];

const elements = {
    currentTime: document.getElementById("currentTime"),
    currentStatus: document.getElementById("currentStatus"),
    currentTemp: document.getElementById("currentTemp"),
    temperature: document.getElementById("temperature"),
    humidity: document.getElementById("humidity"),
    arahangin: document.getElementById("arahangin"),
    wind: document.getElementById("wind"),
    rainfall: document.getElementById("rainfall"),
    light: document.getElementById("light"),
    historyTable: document.getElementById("historyTable")
};

// ========================================
// 1. JAM AKTUAL WIB
// ========================================

function updateLiveClock() {
    const now = new Date();

    const parts = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23"
    }).formatToParts(now);

    const values = {};

    parts.forEach(part => {
        if (part.type !== "literal") {
            values[part.type] = part.value;
        }
    });

    elements.currentTime.textContent =
        `${values.hour}.${values.minute}.${values.second}`;
}

// ========================================
// 2. HELPER FUNCTIONS
// ========================================

function getNumber(value) {
    if (value === null || value === undefined || value === "") {
        return null;
    }

    const number = Number(value);

    return Number.isFinite(number) ? number : null;
}

function formatNumber(value, digits = 1) {
    const number = getNumber(value);

    return number === null
        ? "--"
        : number.toFixed(digits);
}

function parseDate(value) {
    if (!value) return null;

    let dateString = String(value);

    // MySQL DATETIME dianggap sebagai waktu WIB.
    if (
        /^\d{4}-\d{2}-\d{2}[ T]/.test(dateString) &&
        !/(Z|[+-]\d{2}:\d{2})$/i.test(dateString)
    ) {
        dateString = dateString.replace(" ", "T") + "+07:00";
    }

    const date = new Date(dateString);

    return Number.isNaN(date.getTime()) ? null : date;
}

function formatTime(value) {
    const date = parseDate(value);

    if (!date) return "--:--";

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

    if (!date) return "-";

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

// ========================================
// 3. KONVERSI ARAH ANGIN
// ========================================

function getWindDirection(degrees) {
    const value = getNumber(degrees);

    if (value === null) return "--";

    const directions = [
        "U", "UTL", "TL", "TTL",
        "T", "TTG", "TG", "STG",
        "S", "SBD", "BD", "BBD",
        "B", "BBL", "BL", "UBL"
    ];

    const index = Math.round(value / 22.5) % 16;

    return `${directions[index]} (${value}°)`;
}

// ========================================
// 4. UPDATE DASHBOARD
// ========================================

function updateDashboard(data) {
    if (!data) return;

    const temperature = getNumber(data.temperature_c);
    const humidity = getNumber(data.relative_humidity_pct);
    const windSpeed = getNumber(data.wind_speed_mps);
    const windDirection = getNumber(data.wind_direction_deg);
    const rainfall = getNumber(data.rainfall_mm);
    const solar = getNumber(data.solar_radiation_wm2);

    // Suhu
    elements.currentTemp.textContent =
        formatNumber(temperature);

    elements.temperature.textContent =
        `${formatNumber(temperature)} °C`;

    // Kelembapan
    elements.humidity.textContent =
        `${formatNumber(humidity, 0)}%`;

    // Arah angin
    elements.arahangin.textContent =
        getWindDirection(windDirection);

    // Kecepatan angin
    elements.wind.textContent =
        `${formatNumber(windSpeed)} m/s`;

    // Curah hujan harian
    elements.rainfall.textContent =
        `${formatNumber(rainfall)} mm`;

    // Radiasi matahari
    elements.light.textContent =
        `${formatNumber(solar)} W/m²`;

    // Status data
    elements.currentStatus.textContent =
        "Data Aktual Ecowitt";

    // Jam tidak diambil dari timestamp sensor.
    // Jam diperbarui oleh updateLiveClock().
}

// ========================================
// 5. MEMBUAT GRAFIK SENSOR
// ========================================

function createChart() {
    const canvas = document.getElementById("sensorChart");

    if (!canvas || typeof Chart === "undefined") {
        console.error(
            "[Chart] Chart.js atau canvas sensorChart tidak ditemukan."
        );
        return;
    }

    sensorChart = new Chart(canvas, {
        type: "line",

        data: {
            labels: [],

            datasets: [
                {
                    label: "Suhu (°C)",
                    data: [],
                    borderColor: "#ef4444",
                    backgroundColor: "rgba(239, 68, 68, 0.1)",
                    borderWidth: 2,
                    tension: 0.35,
                    fill: true,
                    yAxisID: "y"
                },
                {
                    label: "Kelembapan (%)",
                    data: [],
                    borderColor: "#3b82f6",
                    backgroundColor: "rgba(59, 130, 246, 0.08)",
                    borderWidth: 2,
                    tension: 0.35,
                    fill: false,
                    yAxisID: "y1"
                },
                {
                    label: "Angin (m/s)",
                    data: [],
                    borderColor: "#16a34a",
                    borderWidth: 2,
                    tension: 0.35,
                    fill: false,
                    yAxisID: "y"
                }
            ]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            interaction: {
                mode: "index",
                intersect: false
            },

            plugins: {
                legend: {
                    display: true,
                    position: "bottom"
                }
            },

            scales: {
                x: {
                    title: {
                        display: true,
                        text: "Waktu"
                    }
                },

                y: {
                    type: "linear",
                    position: "left",
                    title: {
                        display: true,
                        text: "Suhu / Kecepatan Angin"
                    }
                },

                y1: {
                    type: "linear",
                    position: "right",
                    min: 0,
                    max: 100,

                    title: {
                        display: true,
                        text: "Kelembapan (%)"
                    },

                    grid: {
                        drawOnChartArea: false
                    }
                }
            }
        }
    });
}

// ========================================
// 6. UPDATE GRAFIK
// ========================================

function updateChart() {
    if (!sensorChart) return;

    const ordered = [...sensorHistory].sort((a, b) => {
        return parseDate(a.observed_at) - parseDate(b.observed_at);
    });

    sensorChart.data.labels = ordered.map(row => {
        return formatTime(row.observed_at);
    });

    sensorChart.data.datasets[0].data = ordered.map(row => {
        return getNumber(row.temperature_c);
    });

    sensorChart.data.datasets[1].data = ordered.map(row => {
        return getNumber(row.relative_humidity_pct);
    });

    sensorChart.data.datasets[2].data = ordered.map(row => {
        return getNumber(row.wind_speed_mps);
    });

    sensorChart.update("none");
}

// ========================================
// 7. UPDATE TABEL RIWAYAT
// ========================================

function updateHistoryTable() {
    const tbody = elements.historyTable;

    if (!tbody) return;

    tbody.replaceChildren();

    sensorHistory.slice(0, 20).forEach(data => {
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

// ========================================
// 8. MENAMBAHKAN DATA KE RIWAYAT
// ========================================

function addHistoryData(data) {
    if (!data || !data.observed_at) return;

    const existingIndex = sensorHistory.findIndex(row => {
        return (
            row.device_id === data.device_id &&
            row.observed_at === data.observed_at
        );
    });

    if (existingIndex !== -1) {
        sensorHistory[existingIndex] = data;
    } else {
        sensorHistory.unshift(data);
    }

    sensorHistory.sort((a, b) => {
        return parseDate(b.observed_at) - parseDate(a.observed_at);
    });

    sensorHistory = sensorHistory.slice(0, 50);

    updateHistoryTable();
    updateChart();
}

// ========================================
// 9. MENGAMBIL DATA SENSOR TERBARU
// ========================================

async function fetchLatestData() {
    try {
        const response = await fetch(API_LATEST);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const result = await response.json();

        if (result.success && result.data) {
            updateDashboard(result.data);

            console.log(
                "[Dashboard] Latest Ecowitt data:",
                result.data
            );
        } else {
            elements.currentStatus.textContent =
                "Belum ada data sensor";
        }

    } catch (error) {
        console.error(
            "[Dashboard] Latest data error:",
            error
        );

        elements.currentStatus.textContent =
            "Gagal mengambil data";
    }
}

// ========================================
// 10. MENGAMBIL RIWAYAT SENSOR
// ========================================

async function fetchHistoryData() {
    try {
        const response = await fetch(
            `${API_HISTORY}?limit=50`
        );

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const result = await response.json();

        if (
            result.success &&
            Array.isArray(result.data)
        ) {
            sensorHistory = result.data;

            sensorHistory.sort((a, b) => {
                return parseDate(b.observed_at) -
                    parseDate(a.observed_at);
            });

            updateHistoryTable();
            updateChart();

            console.log(
                `[Dashboard] ${sensorHistory.length} historical records loaded`
            );
        }

    } catch (error) {
        console.error(
            "[Dashboard] History error:",
            error
        );
    }
}

// ========================================
// 11. SOCKET.IO CONNECTION
// ========================================

socket.on("connect", () => {
    console.log(
        "[Socket.IO] Connected:",
        socket.id
    );
});

socket.on("ecowittData", (data) => {
    console.log(
        "[Ecowitt] New sensor reading:",
        data
    );

    updateDashboard(data);
    addHistoryData(data);
});

socket.on("disconnect", () => {
    console.warn(
        "[Socket.IO] Disconnected"
    );
});

// ========================================
// 12. INITIALIZE DASHBOARD
// ========================================

document.addEventListener("DOMContentLoaded", async () => {

    // Membuat grafik
    createChart();

    // Menampilkan jam aktual WIB
    updateLiveClock();

    // Jam berubah setiap 1 detik
    setInterval(updateLiveClock, 1000);

    // Mengambil data awal
    await Promise.all([
        fetchLatestData(),
        fetchHistoryData()
    ]);

    // Update kartu sensor setiap 5 detik
    setInterval(() => {
        fetchLatestData();
    }, 5000);

    // Update grafik dan tabel setiap 5 detik
    setInterval(() => {
        fetchHistoryData();
    }, 5000);

    console.log("[Dashboard] Initialization complete.");
});
