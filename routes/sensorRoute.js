
"use strict";

const express = require("express");
const router = express.Router();
const db = require("../db");
const { requireAdminOrDisabled } = require("../middleware/security");

// =====================================================
// DATABASE HELPER
// =====================================================

function dbQuery(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.query(sql, params, (error, rows) => {
            if (error) {
                reject(error);
                return;
            }

            resolve(rows);
        });
    });
}

function parseOptionalNumber(body, field, options = {}) {
    const raw = body[field];

    if (
        raw === undefined ||
        raw === null ||
        raw === ""
    ) {
        return {
            value: null,
            error: null
        };
    }

    const value = Number(raw);

    if (!Number.isFinite(value)) {
        return {
            value: null,
            error: `${field} harus berupa angka yang valid`
        };
    }

    if (
        options.min !== undefined &&
        value < options.min
    ) {
        return {
            value: null,
            error: `${field} tidak boleh kurang dari ${options.min}`
        };
    }

    if (
        options.max !== undefined &&
        value > options.max
    ) {
        return {
            value: null,
            error: `${field} tidak boleh lebih dari ${options.max}`
        };
    }

    return {
        value,
        error: null
    };
}

function validateSensorPayload(body) {
    if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body)
    ) {
        return {
            valid: false,
            error: "Request body harus berupa objek JSON"
        };
    }

    const fields = {
        suhu: {},
        kelembapan: {
            min: 0,
            max: 100
        },
        kecepatan_angin: {
            min: 0
        },
        arahangin: {
            min: 0,
            max: 360
        },
        curah_hujan: {
            min: 0
        },
        intensitas_cahaya: {
            min: 0
        }
    };

    const values = {};

    for (const [field, options] of Object.entries(fields)) {
        const result = parseOptionalNumber(
            body,
            field,
            options
        );

        if (result.error) {
            return {
                valid: false,
                error: result.error
            };
        }

        values[field] = result.value;
    }

    if (
        values.suhu === null ||
        values.kelembapan === null
    ) {
        return {
            valid: false,
            error: "Suhu dan kelembapan wajib diisi"
        };
    }

    return {
        valid: true,
        values
    };
}


// =====================================================
// 1. POST SENSOR DATA
// POST /api/sensor
// =====================================================

router.post("/", requireAdminOrDisabled("LEGACY_SENSOR_WRITE_ENABLED", "Endpoint tulis sensor legacy"), async (req, res) => {
    const validation = validateSensorPayload(req.body);

    if (!validation.valid) {
        return res.status(400).json({
            success: false,
            message: validation.error
        });
    }

    const {
        suhu,
        kelembapan,
        kecepatan_angin,
        arahangin,
        curah_hujan,
        intensitas_cahaya
    } = validation.values;

    try {
        const result = await dbQuery(
            `INSERT INTO sensor_data (
                suhu,
                kelembapan,
                kecepatan_angin,
                arahangin,
                curah_hujan,
                intensitas_cahaya
            ) VALUES (?, ?, ?, ?, ?, ?)`,
            [
                suhu,
                kelembapan,
                kecepatan_angin,
                arahangin,
                curah_hujan,
                intensitas_cahaya
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Data berhasil disimpan",
            data: {
                id: result.insertId
            }
        });

    } catch (error) {
        console.error(
            "[Sensor] Insert failed:",
            error.message
        );

        return res.status(500).json({
            success: false,
            message: "Gagal menyimpan data sensor"
        });
    }
});


// =====================================================
// 2. GET LATEST SENSOR DATA
// GET /api/sensor/latest
// =====================================================

router.get("/latest", async (req, res) => {
    try {
        const rows = await dbQuery(
            `SELECT *
             FROM sensor_data
             ORDER BY id DESC
             LIMIT 1`
        );

        if (rows.length === 0) {
            return res.json({
                suhu: null,
                kelembapan: null,
                kecepatan_angin: null,
                arahangin: null,
                curah_hujan: null,
                intensitas_cahaya: null,
                created_at: null
            });
        }

        return res.json(rows[0]);

    } catch (error) {
        console.error(
            "[Sensor] Latest query failed:",
            error.message
        );

        return res.status(500).json({
            success: false,
            message: "Gagal mengambil data sensor terbaru"
        });
    }
});


// =====================================================
// 3. GET SENSOR HISTORY
// GET /api/sensor/history
// =====================================================

router.get("/history", async (req, res) => {
    const rawLimit = req.query.limit;
    let limit = 50;
    if (rawLimit !== undefined && rawLimit !== "") {
        if (!/^\d+$/.test(String(rawLimit).trim())) {
            return res.status(400).json({
                success: false,
                message: "Parameter limit harus berupa bilangan bulat positif"
            });
        }
        const requestedLimit = Number(rawLimit);
        if (!Number.isSafeInteger(requestedLimit) || requestedLimit <= 0) {
            return res.status(400).json({
                success: false,
                message: "Parameter limit harus berupa bilangan bulat positif"
            });
        }
        limit = Math.min(requestedLimit, 500);
    }

    try {
        const rows = await dbQuery(
            `SELECT *
             FROM sensor_data
             ORDER BY id DESC
             LIMIT ?`,
            [limit]
        );

        return res.json(rows);

    } catch (error) {
        console.error(
            "[Sensor] History query failed:",
            error.message
        );

        return res.status(500).json({
            success: false,
            message: "Gagal mengambil histori sensor"
        });
    }
});


// =====================================================
// 4. GET SENSOR ALERTS
// GET /api/sensor/alerts
// =====================================================

router.get("/alerts", async (req, res) => {
    try {
        const rows = await dbQuery(
            `SELECT *
             FROM sensor_data
             WHERE suhu > 35
                OR kelembapan > 85
             ORDER BY id DESC
             LIMIT 10`
        );

        return res.json(rows);

    } catch (error) {
        console.error(
            "[Sensor] Alerts query failed:",
            error.message
        );

        return res.status(500).json({
            success: false,
            message: "Gagal mengambil alert sensor"
        });
    }
});


// =====================================================
// 5. GET ALL SENSOR HISTORY
// GET /api/sensor/history-all
// =====================================================

router.get("/history-all", requireAdminOrDisabled("LEGACY_SENSOR_READ_ALL_ENABLED", "Endpoint unduh seluruh histori legacy"), async (req, res) => {
    try {
        const rows = await dbQuery(
            `SELECT *
             FROM sensor_data
             ORDER BY id DESC
             LIMIT 500`
        );

        return res.json(rows);

    } catch (error) {
        console.error(
            "[Sensor] History-all query failed:",
            error.message
        );

        return res.status(500).json({
            success: false,
            message: "Gagal mengambil seluruh histori"
        });
    }
});


// =====================================================
// 6. GET DAILY AVERAGE
// GET /avgdata
//
// Legacy endpoint untuk riwayat.html.
// Data tetap berasal dari sensor_data.
// =====================================================

router.get("/avgdata", async (req, res) => {
    try {
        const rows = await dbQuery(
            `SELECT
                DATE(created_at) AS tanggal,

                AVG(suhu) AS avg_temperature,
                MAX(suhu) AS max_temperature,
                MIN(suhu) AS min_temperature,

                AVG(kelembapan) AS avg_humidity,
                MAX(kelembapan) AS max_humidity,
                MIN(kelembapan) AS min_humidity,

                AVG(kecepatan_angin) AS avg_wind_speed,
                MAX(kecepatan_angin) AS max_wind_speed,
                MIN(kecepatan_angin) AS min_wind_speed,

                AVG(intensitas_cahaya) AS avg_ldr,
                MAX(intensitas_cahaya) AS max_ldr,
                MIN(intensitas_cahaya) AS min_ldr

            FROM sensor_data

            WHERE created_at IS NOT NULL

            GROUP BY DATE(created_at)

            ORDER BY tanggal DESC`
        );

        return res.json(rows);

    } catch (error) {
        console.error(
            "[Sensor] Average query failed:",
            error.message
        );

        return res.status(500).json({
            success: false,
            message: "Gagal mengambil rata-rata harian"
        });
    }
});

module.exports = router;
