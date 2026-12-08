"use strict";

const express = require("express");
const router = express.Router();
const db = require("../db");

const DEVICE_ID =
    process.env.ECOWITT_DEVICE_ID || "skysense-ecowitt-01";

const configuredStaleSeconds = Number(
    process.env.ECOWITT_STALE_AFTER_SECONDS || 120
);

const STALE_AFTER_SECONDS =
    Number.isFinite(configuredStaleSeconds) && configuredStaleSeconds > 0
        ? Math.floor(configuredStaleSeconds)
        : 120;

const DEFAULT_HISTORY_LIMIT = 2000;
const MAX_HISTORY_LIMIT = 2500;

function dbQuery(sql, values = []) {
    return new Promise((resolve, reject) => {
        db.query(sql, values, (error, rows) => {
            if (error) {
                reject(error);
                return;
            }

            resolve(rows);
        });
    });
}

function getHistoryLimit(rawValue) {
    if (rawValue === undefined || rawValue === null || rawValue === "") {
        return DEFAULT_HISTORY_LIMIT;
    }

    const requested = Number(rawValue);

    if (!Number.isFinite(requested) || requested <= 0) {
        return DEFAULT_HISTORY_LIMIT;
    }

    return Math.min(Math.floor(requested), MAX_HISTORY_LIMIT);
}

function sendServerError(res, error, context) {
    console.error(`[Ecowitt Route] ${context}:`, error);

    return res.status(500).json({
        success: false,
        message: "Terjadi kesalahan saat mengambil data Ecowitt."
    });
}

// -----------------------------------------------------
// DEVICE STATUS
// -----------------------------------------------------

router.get("/status", async (req, res) => {
    try {
        const rows = await dbQuery(
            `
                SELECT
                    id AS device_id,
                    name AS device_name,
                    device_type,
                    location_name,
                    is_active,
                    connection_status AS reported_status,
                    last_checked_at,
                    last_api_success_at,
                    last_observed_at,
                    TIMESTAMPDIFF(
                        SECOND,
                        last_observed_at,
                        NOW()
                    ) AS observation_age_seconds,
                    status_message,
                    last_error
                FROM devices
                WHERE id = ?
                LIMIT 1
            `,
            [DEVICE_ID]
        );

        if (!rows.length) {
            return res.status(404).json({
                success: false,
                message: `Device ${DEVICE_ID} tidak ditemukan.`
            });
        }

        const device = rows[0];
        const reportedStatus = String(
            device.reported_status || "unknown"
        ).toLowerCase();

        const ageValue = device.observation_age_seconds;
        const observationAge =
            ageValue === null || ageValue === undefined
                ? null
                : Number(ageValue);

        let status = reportedStatus;
        let statusMessage = device.status_message || "Status perangkat belum tersedia.";

        // ONLINE dari Cloud tidak cukup jika observasi sensornya sudah kedaluwarsa.
        if (
            reportedStatus === "online" &&
            (
                observationAge === null ||
                !Number.isFinite(observationAge) ||
                observationAge > STALE_AFTER_SECONDS
            )
        ) {
            status = "stale";
            statusMessage = observationAge === null
                ? "Belum ada waktu observasi sensor yang valid. Data dianggap stale."
                : `Tidak ada pembacaan sensor baru selama ${Math.max(0, Math.floor(observationAge))} detik. Data dianggap stale.`;
        } else if (reportedStatus === "online") {
            statusMessage =
                "Ecowitt observation received successfully.";
        }

        return res.json({
            success: true,
            data: {
                device_id: device.device_id,
                device_name: device.device_name,
                device_type: device.device_type,
                location_name: device.location_name,
                is_active: Boolean(device.is_active),
                status,
                reported_status: reportedStatus,
                last_checked_at: device.last_checked_at,
                last_api_success_at: device.last_api_success_at,
                last_observed_at: device.last_observed_at,
                observation_age_seconds: observationAge,
                stale_after_seconds: STALE_AFTER_SECONDS,
                status_message: statusMessage,
                last_error: device.last_error
            }
        });
    } catch (error) {
        return sendServerError(res, error, "GET /status");
    }
});

// -----------------------------------------------------
// LATEST ACTUAL SENSOR READING
// -----------------------------------------------------

router.get("/latest", async (req, res) => {
    try {
        const rows = await dbQuery(
            `
                SELECT *
                FROM weather_readings
                WHERE device_id = ?
                  AND source_type = 'ecowitt_api'
                  AND is_simulation = 0
                ORDER BY observed_at DESC, id DESC
                LIMIT 1
            `,
            [DEVICE_ID]
        );

        return res.json({
            success: true,
            data: rows[0] || null
        });
    } catch (error) {
        return sendServerError(res, error, "GET /latest");
    }
});

// -----------------------------------------------------
// SENSOR HISTORY
// Default: 2000 records, maximum: 2500 records.
// At roughly one observation per minute this covers more than 24 hours.
// -----------------------------------------------------

router.get("/history", async (req, res) => {
    try {
        const limit = getHistoryLimit(req.query.limit);

        const rows = await dbQuery(
            `
                SELECT *
                FROM weather_readings
                WHERE device_id = ?
                  AND source_type = 'ecowitt_api'
                  AND is_simulation = 0
                ORDER BY observed_at DESC, id DESC
                LIMIT ?
            `,
            [DEVICE_ID, limit]
        );

        return res.json({
            success: true,
            count: rows.length,
            limit,
            data: rows
        });
    } catch (error) {
        return sendServerError(res, error, "GET /history");
    }
});

// -----------------------------------------------------
// LATEST SYNC LOG
// -----------------------------------------------------

router.get("/sync-status", async (req, res) => {
    try {
        const rows = await dbQuery(
            `
                SELECT *
                FROM data_sync_logs
                WHERE sync_type = 'ecowitt_api'
                ORDER BY executed_at DESC, id DESC
                LIMIT 1
            `
        );

        return res.json({
            success: true,
            data: rows[0] || null
        });
    } catch (error) {
        return sendServerError(res, error, "GET /sync-status");
    }
});

module.exports = router;
