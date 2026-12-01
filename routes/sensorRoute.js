const express = require("express");
const router = express.Router();
const db = require("../db");

// ==============================
// 1. POST data dari MQTT
// ==============================
router.post("/", (req, res) => {
    const { suhu, kelembapan } = req.body;

    if (suhu === undefined || kelembapan === undefined) {
        return res.status(400).json({ error: "Data tidak lengkap" });
    }

    const sql = "INSERT INTO sensor_data (suhu, kelembapan) VALUES (?, ?)";
    db.query(sql, [suhu, kelembapan], (err, result) => {
        if (err) {
            console.error("Error insert:", err.message);
            return res.status(500).json({ error: "Database error" });
        }
        res.json({ message: "Data berhasil disimpan" });
    });
});


// ==============================
// 2. GET data terbaru
// ==============================
router.get("/latest", (req, res) => {
    const sql = "SELECT * FROM sensor_data ORDER BY id DESC LIMIT 1";
    db.query(sql, (err, rows) => {
        if (err || !Array.isArray(rows) || rows.length === 0) {
            return res.json({
                suhu: null,
                kelembapan: null,
                kecepatan_angin: null,
                curah_hujan: null,
                intensitas_cahaya: null
            });
        }
        res.json(rows[0] || {});
    });
});


// ==============================
// 3. GET history untuk tabel & grafik
// ==============================
router.get("/history", (req, res) => {
    const sql = "SELECT * FROM sensor_data ORDER BY id DESC LIMIT 50";
    db.query(sql, (err, rows) => {
        if (err || !Array.isArray(rows)) {
            return res.json([]);
        }
        res.json(rows);
    });
});


// ==============================
// 4. GET alert (suhu > 35 atau kelembapan > 85)
// ==============================
router.get("/alerts", (req, res) => {
    const sql = `
        SELECT * FROM sensor_data 
        WHERE suhu > 35 OR kelembapan > 85
        ORDER BY id DESC LIMIT 10
    `;
    db.query(sql, (err, rows) => {
        if (err || !Array.isArray(rows)) {
            return res.json([]);
        }
        res.json(rows);
    });
});
// ==============================
// 5. GET semua riwayat
// ==============================
router.get("/history-all", (req, res) => {
    const sql = "SELECT * FROM sensor_data ORDER BY id DESC";
    db.query(sql, (err, rows) => {
        if (err || !Array.isArray(rows)) {
            return res.json([]);
        }
        res.json(rows);
    });
});
// ==============================
// 6. GET rata-rata harian (avgdata)
// ==============================
router.get("/avgdata", (req, res) => {
    const sql = `
        SELECT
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
        GROUP BY DATE(created_at)
        ORDER BY tanggal DESC
    `;
    db.query(sql, (err, rows) => {
        if (err || !Array.isArray(rows)) {
            return res.json([]);
        }
        res.json(rows);
    });
});
module.exports = router;