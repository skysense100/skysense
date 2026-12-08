const mysql = require("mysql2");

const pool = mysql.createPool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_NAME,

    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,

    enableKeepAlive: true,
    keepAliveInitialDelay: 0
});

// Pemeriksaan koneksi awal.
pool.getConnection((error, connection) => {
    if (error) {
        console.error(
            "[DB] Initial MySQL connection failed:",
            error.code || error.message
        );

        return;
    }

    console.log("[DB] MySQL connection pool connected");

    connection.release();
});

// Export pool agar tetap kompatibel dengan db.query()
// pada modul backend lainnya.
module.exports = pool;