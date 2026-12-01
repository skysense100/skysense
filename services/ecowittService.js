
const axios = require("axios");
const db = require("../db");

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

function normalizeEcowittData(data) {
    const timestamp = toNumber(
        data?.outdoor?.temperature?.time ??
        data?.indoor?.temperature?.time
    );

    if (!timestamp || timestamp <= 0) {
        throw new Error("Ecowitt observation timestamp is missing");
    }

    return {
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
}

async function syncEcowitt(io) {
    if (syncInProgress) {
        console.log("[Ecowitt] Previous sync is still running.");
        return;
    }

    syncInProgress = true;

    const startedAt = Date.now();

    try {
        const response = await axios.get(
            "https://api.ecowitt.net/api/v3/device/real_time",
            {
                params: {
                    application_key:
                        process.env.ECOWITT_APPLICATION_KEY,

                    api_key:
                        process.env.ECOWITT_API_KEY,

                    mac:
                        process.env.ECOWITT_MAC,

                    call_back: "all",
                    temp_unitid: 1,
                    pressure_unitid: 3,
                    wind_speed_unitid: 6,
                    rainfall_unitid: 12,
                    solar_irradiance_unitid: 16
                },
                timeout: 20000
            }
        );

        const result = response.data;

        if (Number(result.code) !== 0) {
            throw new Error(
                result.msg || "Ecowitt API request failed"
            );
        }

        const weather = normalizeEcowittData(result.data);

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
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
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

        const insertResult = await dbQuery(sql, values);

        const inserted = insertResult.affectedRows || 0;
        const responseTime = Date.now() - startedAt;

        await writeSyncLog(
            "success",
            inserted,
            responseTime
        );

        // Event terpisah agar tidak mengganggu MQTT lama.
        if (io) {
            io.emit("ecowittData", weather);
        }

        console.log(
            `[Ecowitt] Sync success. Inserted: ${inserted}, ` +
            `Temperature: ${weather.temperature_c} °C`
        );

    } catch (error) {
        const responseTime = Date.now() - startedAt;

        await writeSyncLog(
            "failed",
            0,
            responseTime,
            error.message
        );

        console.error("[Ecowitt] Sync failed:", error.message);

    } finally {
        syncInProgress = false;
    }
}

module.exports = function startEcowittCollector(io) {
    if (collectorStarted) {
        return;
    }

    const requiredVariables = [
        "ECOWITT_APPLICATION_KEY",
        "ECOWITT_API_KEY",
        "ECOWITT_MAC"
    ];

    const missingVariables = requiredVariables.filter(
        (variable) => !process.env[variable]
    );

    if (missingVariables.length > 0) {
        console.error(
            "[Ecowitt] Missing environment variables:",
            missingVariables.join(", ")
        );
        return;
    }

    collectorStarted = true;

    console.log(
        `[Ecowitt] Collector started. Interval: ${POLL_INTERVAL_MS} ms`
    );

    // Pengambilan pertama langsung dilakukan.
    syncEcowitt(io);

    // Selanjutnya berjalan secara berkala.
    setInterval(() => {
        syncEcowitt(io);
    }, POLL_INTERVAL_MS);
};
