
const express = require("express");
const router = express.Router();
const db = require("../db");

const DEVICE_ID =
    process.env.ECOWITT_DEVICE_ID || "skysense-ecowitt-01";

// GET data Ecowitt terbaru
router.get("/latest", (req, res) => {
    const sql = `
        SELECT *
        FROM weather_readings
        WHERE device_id = ?
          AND source_type = 'ecowitt_api'
          AND is_simulation = 0
        ORDER BY observed_at DESC
        LIMIT 1
    `;

    db.query(sql, [DEVICE_ID], (err, rows) => {
        if (err) {
            return res.status(500).json({
                success: false,
                message: "Failed to retrieve Ecowitt data"
            });
        }

        res.json({
            success: true,
            data: rows[0] || null
        });
    });
});

// GET riwayat Ecowitt
router.get("/history", (req, res) => {
    const requestedLimit = Number.parseInt(req.query.limit, 10);

    const limit =
        Number.isInteger(requestedLimit)
            ? Math.min(Math.max(requestedLimit, 1), 500)
            : 50;

    const sql = `
        SELECT *
        FROM weather_readings
        WHERE device_id = ?
          AND source_type = 'ecowitt_api'
          AND is_simulation = 0
        ORDER BY observed_at DESC
        LIMIT ?
    `;

    db.query(sql, [DEVICE_ID, limit], (err, rows) => {
        if (err) {
            return res.status(500).json({
                success: false,
                message: "Failed to retrieve Ecowitt history"
            });
        }

        res.json({
            success: true,
            count: rows.length,
            data: rows
        });
    });
});

// GET status sinkronisasi terakhir
router.get("/sync-status", (req, res) => {
    const sql = `
        SELECT *
        FROM data_sync_logs
        WHERE sync_type = 'ecowitt_api'
        ORDER BY id DESC
        LIMIT 1
    `;

    db.query(sql, (err, rows) => {
        if (err) {
            return res.status(500).json({
                success: false,
                message: "Failed to retrieve sync status"
            });
        }

        res.json({
            success: true,
            data: rows[0] || null
        });
    });
});

module.exports = router;
