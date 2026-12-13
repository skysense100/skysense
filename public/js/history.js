"use strict";

const utils = window.SkySenseUtils;
const HISTORY_URL = `${utils ? utils.HISTORY_API_URL : "/api/ecowitt/history"}?limit=2500`;
let pageSize = 25;
let allRows = [];
let filteredRows = [];
let currentPage = 1;
let hasLoadedHistory = false;
let historyLoadError = false;

function asNumber(value, digits) {
    if (utils && typeof utils.formatNumber === "function") {
        return utils.formatNumber(value, digits, "Tidak tersedia");
    }
    if (value === null || value === undefined || value === "") return "Tidak tersedia";
    const number = Number(value);
    return Number.isFinite(number) ? number.toFixed(digits) : "Tidak tersedia";
}

function parseObservedAt(value) {
    if (utils && typeof utils.parseObservedAt === "function") {
        return utils.parseObservedAt(value);
    }
    if (!value) return null;
    let text = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}[ T]/.test(text) && !/(Z|[+-]\d{2}:?\d{2})$/i.test(text)) text = text.replace(" ", "T") + "+07:00";
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value) {
    if (utils && typeof utils.formatWibDateTime === "function") {
        return utils.formatWibDateTime(value, "Tidak tersedia");
    }
    const date = parseObservedAt(value);
    if (!date) return "Tidak tersedia";
    return date.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
}

function compass(value) {
    if (utils && typeof utils.getCompassDirection === "function") {
        return utils.getCompassDirection(value, "Tidak tersedia");
    }
    if (value === null || value === undefined || value === "") return "Tidak tersedia";
    const degree = Number(value);
    if (!Number.isFinite(degree)) return "Tidak tersedia";
    const directions = ["U", "TL", "T", "TG", "S", "BD", "B", "BL"];
    const normalized = ((degree % 360) + 360) % 360;
    return directions[Math.round(normalized / 45) % 8] + " (" + normalized.toFixed(0) + "°)";
}

function setStatus(title, message, variant, visible = true) {
    const element = document.getElementById("historyStatus");
    if (!element) return;
    element.hidden = !visible;
    element.className = variant ? "notice " + variant : "notice";
    element.querySelector("h2").textContent = title;
    element.querySelector("p").textContent = message;
}

function tableCell(value) {
    const cell = document.createElement("td");
    cell.textContent = value;
    return cell;
}

function getFilterState() {
    const searchInput = document.getElementById("tableSearch");
    const startInput = document.getElementById("startDate");
    const endInput = document.getElementById("endDate");
    const search = searchInput ? searchInput.value.trim().toLocaleLowerCase("id-ID") : "";
    const startDate = startInput ? startInput.value.trim() : "";
    const endDate = endInput ? endInput.value.trim() : "";
    const hasFilter = Boolean(search || startDate || endDate);
    const invalidDateRange = Boolean(startDate && endDate && startDate > endDate);
    return { search, startDate, endDate, hasFilter, invalidDateRange };
}

function renderEmptyTableRow(body, message) {
    const row = document.createElement("tr");
    const cell = tableCell(message);
    cell.colSpan = 8;
    cell.className = "table-state";
    row.appendChild(cell);
    body.appendChild(row);
}

function renderTable() {
    const body = document.getElementById("historyFullTable");
    if (!body) return;
    body.replaceChildren();
    const { hasFilter, invalidDateRange } = getFilterState();
    const paginationInfo = document.getElementById("paginationInfo");
    const prevBtn = document.getElementById("previousPage");
    const nextBtn = document.getElementById("nextPage");

    if (!hasFilter) {
        let emptyMessage = "Silakan filter Mulai tanggal - Sampai tanggal atau cari nilai/waktu untuk menampilkan data.";
        let infoMessage = "Terapkan filter tanggal atau pencarian untuk menampilkan observasi.";
        if (historyLoadError) {
            emptyMessage = "Riwayat tidak dapat dimuat.";
            infoMessage = "Riwayat tidak tersedia.";
        } else if (!hasLoadedHistory) {
            emptyMessage = "Memuat riwayat observasi.";
            infoMessage = "Memuat data.";
        } else if (!allRows.length) {
            emptyMessage = "Belum ada observasi yang tersimpan.";
            infoMessage = "Tidak ada observasi untuk ditampilkan.";
        }
        renderEmptyTableRow(body, emptyMessage);
        paginationInfo.textContent = infoMessage;
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        return;
    }

    const start = (currentPage - 1) * pageSize;
    const visibleRows = filteredRows.slice(start, start + pageSize);
    if (!visibleRows.length) {
        renderEmptyTableRow(
            body,
            invalidDateRange
                ? "Rentang tanggal tidak valid. Mulai tanggal tidak boleh melebihi Sampai tanggal."
                : "Tidak ada observasi yang sesuai dengan filter."
        );
    } else {
        visibleRows.forEach(rowData => {
            const row = document.createElement("tr");
            [
                formatDate(rowData.observed_at),
                asNumber(rowData.temperature_c, 1),
                asNumber(rowData.relative_humidity_pct, 0),
                asNumber(rowData.wind_speed_mps, 1),
                compass(rowData.wind_direction_deg),
                asNumber(rowData.rainfall_mm, 1),
                asNumber(rowData.rainfall_rate_mm_hr, 1),
                asNumber(rowData.solar_radiation_wm2, 1)
            ].forEach(value => row.appendChild(tableCell(value)));
            body.appendChild(row);
        });
    }
    const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
    paginationInfo.textContent = filteredRows.length
        ? "Menampilkan " + String(start + 1) + " sampai " + String(Math.min(start + pageSize, filteredRows.length)) + " dari " + String(filteredRows.length) + " observasi."
        : "Tidak ada observasi yang sesuai dengan filter.";
    prevBtn.disabled = currentPage === 1;
    nextBtn.disabled = currentPage >= totalPages;

    if (utils && typeof utils.replayCssAnimation === "function") {
        utils.replayCssAnimation(body, "is-table-updating");
    }
}

function dateInputValue(date) {
    if (utils && typeof utils.formatWibDateInput === "function") {
        return utils.formatWibDateInput(date);
    }
    return date.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

function applyFilters() {
    const { search, startDate, endDate, hasFilter, invalidDateRange } = getFilterState();

    if (invalidDateRange) {
        setStatus("Rentang tanggal tidak valid", "Mulai tanggal tidak boleh melebihi Sampai tanggal.", "warning", true);
        filteredRows = [];
        currentPage = 1;
        renderTable();
        return;
    }

    if (hasLoadedHistory && !historyLoadError && allRows.length) {
        setStatus("", "", "", false);
    }

    if (!hasFilter) {
        filteredRows = [];
        currentPage = 1;
        renderTable();
        return;
    }

    filteredRows = allRows.filter(row => {
        const date = parseObservedAt(row.observed_at);
        const localDate = date ? dateInputValue(date) : "";
        if (startDate && (!localDate || localDate < startDate)) return false;
        if (endDate && (!localDate || localDate > endDate)) return false;
        if (!search) return true;
        const values = [
            formatDate(row.observed_at),
            asNumber(row.temperature_c, 1),
            asNumber(row.relative_humidity_pct, 0),
            asNumber(row.wind_speed_mps, 1),
            compass(row.wind_direction_deg),
            asNumber(row.rainfall_mm, 1),
            asNumber(row.rainfall_rate_mm_hr, 1),
            asNumber(row.solar_radiation_wm2, 1),
            row.temperature_c,
            row.relative_humidity_pct,
            row.wind_speed_mps,
            row.wind_direction_deg,
            row.rainfall_mm,
            row.rainfall_rate_mm_hr,
            row.solar_radiation_wm2
        ].join(" ").toLocaleLowerCase("id-ID");
        return values.includes(search);
    });
    currentPage = 1;
    renderTable();
}

function exportRows() {
    const { hasFilter, invalidDateRange } = getFilterState();
    if (!hasFilter) {
        setStatus("Filter diperlukan sebelum ekspor", "Pilih Mulai tanggal - Sampai tanggal atau masukkan pencarian terlebih dahulu.", "warning", true);
        return null;
    }
    if (invalidDateRange || !filteredRows.length) {
        setStatus("Tidak ada data untuk diekspor", "Tidak ada observasi yang sesuai dengan filter aktif.", "warning", true);
        return null;
    }
    return filteredRows.map(row => ({
        "Waktu pengamatan (WIB)": formatDate(row.observed_at),
        "Suhu (°C)": asNumber(row.temperature_c, 1),
        "Kelembapan (%)": asNumber(row.relative_humidity_pct, 0),
        "Kecepatan angin (m/s)": asNumber(row.wind_speed_mps, 1),
        "Arah angin": compass(row.wind_direction_deg),
        "Hujan harian (mm)": asNumber(row.rainfall_mm, 1),
        "Intensitas hujan (mm/jam)": asNumber(row.rainfall_rate_mm_hr, 1),
        "Radiasi matahari (W/m²)": asNumber(row.solar_radiation_wm2, 1)
    }));
}

function escapeCsv(value) {
    if (utils && typeof utils.escapeCsvCell === "function") {
        return utils.escapeCsvCell(value);
    }
    return '"' + String(value).replace(/"/g, '""') + '"';
}

function getExportDateSuffix() {
    return dateInputValue(new Date()) || new Date().toISOString().slice(0, 10);
}

function exportCsv() {
    const rows = exportRows();
    if (!rows) return;
    const keys = Object.keys(rows[0]);
    const output = [keys.map(escapeCsv).join(",")].concat(rows.map(row => keys.map(key => escapeCsv(row[key])).join(","))).join("\r\n");
    const blob = new Blob(["\uFEFF" + output], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "riwayat-ecowitt-" + getExportDateSuffix() + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
}

function exportXlsx() {
    const rows = exportRows();
    if (!rows) return;
    if (!window.XLSX) {
        setStatus("Ekspor XLSX tidak tersedia", "Pustaka ekspor belum termuat. Gunakan ekspor CSV atau periksa koneksi internet.", "warning", true);
        return;
    }
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Riwayat Ecowitt");
    XLSX.writeFile(workbook, "riwayat-ecowitt-" + getExportDateSuffix() + ".xlsx");
}

async function loadHistory() {
    hasLoadedHistory = false;
    historyLoadError = false;
    setStatus("", "", "", false);
    try {
        const response = await fetch(HISTORY_URL, { cache: "no-store" });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const result = await response.json();
        if (!result.success || !Array.isArray(result.data)) throw new Error("Respons riwayat tidak valid");
        allRows = result.data.slice().sort((left, right) => (parseObservedAt(right.observed_at)?.getTime() || 0) - (parseObservedAt(left.observed_at)?.getTime() || 0));
        hasLoadedHistory = true;
        if (allRows.length) {
            setStatus("", "", "", false);
        } else {
            setStatus("Belum ada observasi aktual", "Server tidak mengembalikan observasi aktual.", "", true);
        }
        applyFilters();
    } catch (error) {
        hasLoadedHistory = true;
        historyLoadError = true;
        allRows = [];
        filteredRows = [];
        renderTable();
        setStatus("Riwayat tidak dapat dimuat", "Server tidak mengembalikan riwayat observasi. Periksa koneksi backend lalu muat ulang halaman.", "warning", true);
    }
}

document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("tableSearch").addEventListener("input", applyFilters);
    ["startDate", "endDate"].forEach(id => {
        const el = document.getElementById(id);
        el.addEventListener("input", applyFilters);
        el.addEventListener("change", applyFilters);
    });
    document.getElementById("resetFilters").addEventListener("click", () => {
        document.getElementById("tableSearch").value = "";
        document.getElementById("startDate").value = "";
        document.getElementById("endDate").value = "";
        applyFilters();
    });
    document.getElementById("pageSizeSelect")?.addEventListener("change", event => {
        const nextSize = Number(event.target.value);
        if (Number.isFinite(nextSize) && nextSize > 0) {
            pageSize = nextSize;
            currentPage = 1;
            renderTable();
        }
    });
    document.getElementById("previousPage").addEventListener("click", () => { if (currentPage > 1) { currentPage -= 1; renderTable(); } });
    document.getElementById("nextPage").addEventListener("click", () => { if (currentPage < Math.ceil(filteredRows.length / pageSize)) { currentPage += 1; renderTable(); } });
    document.getElementById("exportCsv").addEventListener("click", exportCsv);
    document.getElementById("exportXlsx").addEventListener("click", exportXlsx);
    loadHistory();
});
