
const axios = require("axios");
const db = require("../db");
const { sanitizeDiagnosticText } = require("../middleware/security");

const API_BASE = "https://api.ecowitt.net/api/v3/device";

const DEVICE_ID =
    process.env.ECOWITT_DEVICE_ID || "skysense-ecowitt-01";

const SYNC_TYPE = "ecowitt_api";

const configuredInterval = Number(
    process.env.ECOWITT_POLL_INTERVAL_MS
);

const POLL_INTERVAL_MS =
    Number.isFinite(configuredInterval) &&
    configuredInterval >= 15000
        ? configuredInterval
        : 60000;

let syncInProgress = false;
let collectorStarted = false;
let pollTimerId = null;

// =====================================================
// DATABASE QUERY
// =====================================================

function dbQuery(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.query(sql, params, (error, result) => {
            if (error) {
                reject(error);
                return;
            }

            resolve(result);
        });
    });
}

// =====================================================
// DATA NORMALIZATION
// =====================================================

function toNumber(value) {
    if (
        value === undefined ||
        value === null ||
        value === ""
    ) {
        return null;
    }

    const number = Number(value);

    return Number.isFinite(number) ? number : null;
}

function getMetric(data, group, metric) {
    return toNumber(data?.[group]?.[metric]?.value);
}

// Cari timestamp dari beberapa parameter sensor.
function getObservationTimestamp(data, deviceLastUpdateTimestamp = null) {
    const candidates = [
        deviceLastUpdateTimestamp,

        data?.outdoor?.temperature?.time,
        data?.outdoor?.humidity?.time,

        data?.indoor?.temperature?.time,
        data?.indoor?.humidity?.time,

        data?.wind?.wind_speed?.time,
        data?.wind?.wind_direction?.time,

        data?.rainfall?.daily?.time,
        data?.rainfall?.rain_rate?.time,

        data?.solar_and_uvi?.solar?.time,
        data?.pressure?.relative?.time
    ];

    const validTimestamps = candidates
        .map(value => toNumber(value))
        .filter(timestamp =>
            Number.isFinite(timestamp) && timestamp > 0
        );

    if (validTimestamps.length === 0) {
        return null;
    }

    return Math.max(...validTimestamps);
}

// Timestamp Ecowitt berupa Unix seconds.
// Simpan waktu pengamatan dalam DATETIME WIB.
function formatWIBDateTime(timestamp) {
    const date = new Date(timestamp * 1000);

    if (Number.isNaN(date.getTime())) {
        throw new Error("Invalid Ecowitt timestamp");
    }

    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23"
    }).formatToParts(date);

    const values = {};

    for (const part of parts) {
        if (part.type !== "literal") {
            values[part.type] = part.value;
        }
    }

    return `${values.year}-${values.month}-${values.day} ${values.hour}:${values.minute}:${values.second}`;
}

function formatUtcTimestamp(timestamp) {
    const seconds = toNumber(timestamp);

    if (!seconds || seconds <= 0) {
        return null;
    }

    return new Date(seconds * 1000).toISOString();
}

// =====================================================
// ECOWITT API
// =====================================================

function getApiParams() {
    return {
        application_key: process.env.ECOWITT_APPLICATION_KEY,
        api_key: process.env.ECOWITT_API_KEY,
        mac: process.env.ECOWITT_MAC
    };
}

async function requestEcowitt(endpoint, extraParams = {}) {
    const response = await axios.get(
        `${API_BASE}/${endpoint}`,
        {
            params: {
                ...getApiParams(),
                ...extraParams
            },
            timeout: 20000
        }
    );

    const result = response.data;

    if (Number(result?.code) !== 0) {
        throw new Error(
            result?.msg ||
            `Ecowitt ${endpoint} request failed`
        );
    }

    return result.data;
}

// =====================================================
// SYNC LOG
// =====================================================

async function writeSyncLog(
    status,
    recordsIngested,
    responseTime,
    errorMessage = null
) {
    try {
        await dbQuery(
            `INSERT INTO data_sync_logs (
                sync_type,
                status,
                records_ingested,
                response_time_ms,
                error_message
            ) VALUES (?, ?, ?, ?, ?)`,
            [
                SYNC_TYPE,
                status,
                recordsIngested,
                responseTime,
                errorMessage
            ]
        );
    } catch (error) {
        console.error(
            "[Ecowitt] Failed to write sync log:",
            error.message
        );
    }
}

// =====================================================
// DEVICE STATUS MANAGEMENT
// =====================================================

async function updateDeviceStatus({
    status,
    message = null,
    error = null,
    observedAt = null,
    apiSuccess = false
}) {
    const sql = `
        UPDATE devices
        SET
            connection_status = ?,

            last_checked_at = NOW(),

            last_api_success_at = CASE
                WHEN ? = 1 THEN NOW()
                ELSE last_api_success_at
            END,

            last_observed_at = CASE
                WHEN ? IS NULL THEN last_observed_at

                WHEN last_observed_at IS NULL
                     OR last_observed_at < ?
                THEN ?

                ELSE last_observed_at
            END,

            status_message = ?,
            last_error = ?

        WHERE id = ?
    `;

    return dbQuery(sql, [
        status,
        apiSuccess ? 1 : 0,
        observedAt,
        observedAt,
        observedAt,
        message,
        error,
        DEVICE_ID
    ]);
}

// =====================================================
// NORMALIZE ECOWITT OBSERVATION
// =====================================================

function normalizeEcowittData(data, deviceLastUpdateTimestamp = null) {
    if (
        !data ||
        typeof data !== "object" ||
        Object.keys(data).length === 0
    ) {
        throw new Error(
            "Ecowitt returned empty observation data"
        );
    }

    const timestamp = getObservationTimestamp(
        data,
        deviceLastUpdateTimestamp
    );

    if (!timestamp) {
        throw new Error(
            "Ecowitt real-time observation has no valid sensor timestamp"
        );
    }

    const weather = {
        device_id: DEVICE_ID,

        observed_at: formatWIBDateTime(timestamp),

        temperature_c:
            getMetric(data, "outdoor", "temperature"),

        relative_humidity_pct:
            getMetric(data, "outdoor", "humidity"),

        feels_like_c:
            getMetric(data, "outdoor", "feels_like"),

        dew_point_c:
            getMetric(data, "outdoor", "dew_point"),

        indoor_temperature_c:
            getMetric(data, "indoor", "temperature"),

        indoor_humidity_pct:
            getMetric(data, "indoor", "humidity"),

        rainfall_mm:
            getMetric(data, "rainfall", "daily"),

        rainfall_rate_mm_hr:
            getMetric(data, "rainfall", "rain_rate"),

        rainfall_event_mm:
            getMetric(data, "rainfall", "event"),

        rainfall_weekly_mm:
            getMetric(data, "rainfall", "weekly"),

        rainfall_monthly_mm:
            getMetric(data, "rainfall", "monthly"),

        rainfall_yearly_mm:
            getMetric(data, "rainfall", "yearly"),

        wind_speed_mps:
            getMetric(data, "wind", "wind_speed"),

        wind_gust_mps:
            getMetric(data, "wind", "wind_gust"),

        wind_direction_deg:
            getMetric(data, "wind", "wind_direction"),

        solar_radiation_wm2:
            getMetric(data, "solar_and_uvi", "solar"),

        uv_index:
            getMetric(data, "solar_and_uvi", "uvi"),

        pressure_relative_hpa:
            getMetric(data, "pressure", "relative"),

        pressure_absolute_hpa:
            getMetric(data, "pressure", "absolute"),

        vpd_inhg:
            getMetric(data, "outdoor", "vpd"),

        source_type: SYNC_TYPE,
        is_simulation: 0
    };

    const primaryMeasurements = [
        weather.temperature_c,
        weather.relative_humidity_pct,
        weather.wind_speed_mps,
        weather.wind_direction_deg,
        weather.rainfall_mm,
        weather.solar_radiation_wm2
    ];

    if (
        primaryMeasurements.every(
            value => value === null
        )
    ) {
        throw new Error(
            "Ecowitt observation contains no valid primary measurements"
        );
    }

    return weather;
}

// =====================================================
// DATABASE INSERT
// =====================================================

async function insertWeatherReading(weather) {
    const sql = `
        INSERT IGNORE INTO weather_readings (
            device_id,
            observed_at,

            temperature_c,
            relative_humidity_pct,

            feels_like_c,
            dew_point_c,

            indoor_temperature_c,
            indoor_humidity_pct,

            rainfall_mm,
            rainfall_rate_mm_hr,
            rainfall_event_mm,
            rainfall_weekly_mm,
            rainfall_monthly_mm,
            rainfall_yearly_mm,

            wind_speed_mps,
            wind_gust_mps,
            wind_direction_deg,

            solar_radiation_wm2,
            uv_index,

            pressure_relative_hpa,
            pressure_absolute_hpa,

            vpd_inhg,

            source_type,
            is_simulation
        ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        )
    `;

    const values = [
        weather.device_id,
        weather.observed_at,

        weather.temperature_c,
        weather.relative_humidity_pct,

        weather.feels_like_c,
        weather.dew_point_c,

        weather.indoor_temperature_c,
        weather.indoor_humidity_pct,

        weather.rainfall_mm,
        weather.rainfall_rate_mm_hr,
        weather.rainfall_event_mm,
        weather.rainfall_weekly_mm,
        weather.rainfall_monthly_mm,
        weather.rainfall_yearly_mm,

        weather.wind_speed_mps,
        weather.wind_gust_mps,
        weather.wind_direction_deg,

        weather.solar_radiation_wm2,
        weather.uv_index,

        weather.pressure_relative_hpa,
        weather.pressure_absolute_hpa,

        weather.vpd_inhg,

        weather.source_type,
        weather.is_simulation
    ];

    return dbQuery(sql, values);
}

// =====================================================
// MAIN ECOWITT SYNCHRONIZATION
// =====================================================

async function syncEcowitt(io) {
    if (syncInProgress) {
        console.log(
            "[Ecowitt] Previous sync is still running."
        );

        return;
    }

    syncInProgress = true;

    const startedAt = Date.now();

    let apiInfoSucceeded = false;
    let reportedStatus = "unknown";
    let infoObservedAt = null;

    try {
        // STEP 1: Ambil informasi perangkat.
        const deviceInfo = await requestEcowitt("info");

        apiInfoSucceeded = true;

        reportedStatus = String(
            deviceInfo?.device_status || "unknown"
        ).toLowerCase();

        // Ambil waktu pengamatan terakhir dari metadata.
        const lastUpdateTimestamp = toNumber(
            deviceInfo?.last_update_time
        );

        infoObservedAt =
            lastUpdateTimestamp &&
            lastUpdateTimestamp > 0
                ? formatWIBDateTime(lastUpdateTimestamp)
                : null;

        const lastUpdateIso =
            formatUtcTimestamp(lastUpdateTimestamp);

        // STEP 2: Tangani perangkat offline.
        if (reportedStatus === "offline") {
            const message =
                `Device offline. Last cloud observation: ${lastUpdateIso || "unknown"}`;

            await updateDeviceStatus({
                status: "offline",
                message,
                error: null,
                observedAt: infoObservedAt,
                apiSuccess: true
            });

            await writeSyncLog(
                "offline",
                0,
                Date.now() - startedAt,
                message
            );

            if (io) {
                io.emit("ecowittStatus", {
                    device_id: DEVICE_ID,
                    status: "offline",
                    last_observed_at: lastUpdateIso,
                    checked_at: new Date().toISOString(),
                    message
                });
            }

            console.warn("[Ecowitt]", message);

            return;
        }

        // STEP 3: Tangani status yang tidak dikenal.
        if (reportedStatus !== "online") {
            const message =
                `Unrecognized Ecowitt device status: ${reportedStatus}`;

            await updateDeviceStatus({
                status: "unknown",
                message,
                error: message,
                observedAt: infoObservedAt,
                apiSuccess: true
            });

            await writeSyncLog(
                "failed",
                0,
                Date.now() - startedAt,
                message
            );

            console.warn("[Ecowitt]", message);

            return;
        }

        // STEP 4: Perangkat dilaporkan online.
        await updateDeviceStatus({
            status: "online",
            message: "Device online. Checking real-time observation.",
            error: null,
            observedAt: infoObservedAt,
            apiSuccess: true
        });

        // STEP 5: Ambil observation terbaru.
        const realtimeData = await requestEcowitt(
            "real_time",
            {
                call_back: "all",
                temp_unitid: 1,
                pressure_unitid: 3,
                wind_speed_unitid: 6,
                rainfall_unitid: 12,
                solar_irradiance_unitid: 16
            }
        );

        // STEP 6: Validasi observation.
        const weather = normalizeEcowittData(
            realtimeData,
            lastUpdateTimestamp
        );

        // STEP 7: Simpan pembacaan aktual.
        const insertResult =
            await insertWeatherReading(weather);

        const inserted =
            insertResult.affectedRows || 0;

        const responseTime =
            Date.now() - startedAt;

        // STEP 8: Perbarui status perangkat.
        await updateDeviceStatus({
            status: "online",
            message: "Ecowitt observation received successfully.",
            error: null,
            observedAt: weather.observed_at,
            apiSuccess: true
        });

        await writeSyncLog(
            "success",
            inserted,
            responseTime
        );

        if (io) {
            io.emit("ecowittData", weather);

            io.emit("ecowittStatus", {
                device_id: DEVICE_ID,
                status: "online",
                last_observed_at: weather.observed_at,
                checked_at: new Date().toISOString(),
                message: "Ecowitt observation received"
            });
        }

        console.log(
            `[Ecowitt] Sync success. Inserted: ${inserted}, ` +
            `Temperature: ${weather.temperature_c} °C`
        );

    } catch (error) {
        const responseTime =
            Date.now() - startedAt;

        const safeError =
            sanitizeDiagnosticText(error && error.message ? error.message : "Unknown Ecowitt sync error") ||
            "Unknown Ecowitt sync error";

        // Jika info API berhasil dan melaporkan online,
        // pertahankan status online tetapi catat error ingest.
        const statusToPersist =
            apiInfoSucceeded &&
            reportedStatus === "online"
                ? "online"
                : "unknown";

        const message =
            `Observation synchronization failed: ${safeError}`;

        try {
            await updateDeviceStatus({
                status: statusToPersist,
                message,
                error: safeError,
                observedAt: infoObservedAt,
                apiSuccess: apiInfoSucceeded
            });
        } catch (statusError) {
            console.error(
                "[Ecowitt] Failed to update device status:",
                statusError.message
            );
        }

        await writeSyncLog(
            "failed",
            0,
            responseTime,
            safeError
        );

        if (io) {
            io.emit("ecowittStatus", {
                device_id: DEVICE_ID,
                status: statusToPersist,
                checked_at: new Date().toISOString(),
                message
            });
        }

        console.error(
            "[Ecowitt] Sync failed:",
            safeError
        );

    } finally {
        syncInProgress = false;
    }
}

// =====================================================
// COLLECTOR STARTUP
// =====================================================

module.exports = function startEcowittCollector(io) {
    if (String(process.env.ECOWITT_COLLECTOR_ENABLED || "").toLowerCase() === "false") {
        console.log("[Ecowitt] Collector explicitly disabled via ECOWITT_COLLECTOR_ENABLED=false.");
        return { stop() {} };
    }

    if (collectorStarted) {
        return {
            stop() {
                if (pollTimerId) {
                    clearInterval(pollTimerId);
                    pollTimerId = null;
                }
                collectorStarted = false;
            }
        };
    }

    const requiredVariables = [
        "ECOWITT_APPLICATION_KEY",
        "ECOWITT_API_KEY",
        "ECOWITT_MAC"
    ];

    const missingVariables = requiredVariables.filter(
        variable => !process.env[variable]
    );

    if (missingVariables.length > 0) {
        console.error(
            "[Ecowitt] Missing environment variables:",
            missingVariables.join(", ")
        );

        return { stop() {} };
    }

    collectorStarted = true;

    console.log(
        `[Ecowitt] Collector started. Interval: ${POLL_INTERVAL_MS} ms`
    );

    // Sinkronisasi pertama langsung saat server hidup.
    syncEcowitt(io);

    // Sinkronisasi berikutnya berdasarkan interval.
    pollTimerId = setInterval(() => {
        syncEcowitt(io);
    }, POLL_INTERVAL_MS);

    return {
        stop() {
            if (pollTimerId) {
                clearInterval(pollTimerId);
                pollTimerId = null;
            }
            collectorStarted = false;
        }
    };
};
