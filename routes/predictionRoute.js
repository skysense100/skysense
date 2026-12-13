const express = require("express");
const axios = require("axios");
const { requireAdminOrDisabled } = require("../middleware/security");

const router = express.Router();

const ML_API_URL = process.env.ML_API_URL || "http://127.0.0.1:8000";


// ==========================================================
// GET FORECAST 7 HARI (NONAKTIF PADA SCOPE PRODUKSI SAAT INI)
// ==========================================================

router.get("/forecast", requireAdminOrDisabled("ML_ENABLED", "Endpoint prediksi AI/ML"), async (req, res) => {
    const rawDays = req.query.days === undefined ? "7" : String(req.query.days).trim();
    if (!/^\d+$/.test(rawDays)) {
        return res.status(400).json({
            success: false,
            message: "Parameter days harus berupa bilangan bulat 1 sampai 14."
        });
    }

    const days = Math.min(Math.max(Number(rawDays), 1), 14);

    try {
        const response = await axios.get(`${ML_API_URL}/forecast`, {
            params: { days },
            timeout: 10000
        });

        res.json(response.data);
    } catch (error) {
        console.error(
            "Prediction API Error:",
            error.message
        );

        res.status(500).json({
            success: false,
            error: "Gagal mengambil data prediksi dari ML API"
        });
    }
});

module.exports = router;