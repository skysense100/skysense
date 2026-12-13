"use strict";

const mysql = require("mysql2");

function parseMysqlUrl(rawUrl) {
    if (!rawUrl) {
        return null;
    }

    try {
        const parsed = new URL(rawUrl);
        if (!/^mysql2?:$/.test(parsed.protocol)) {
            return null;
        }
        return {
            host: parsed.hostname || undefined,
            port: parsed.port ? Number(parsed.port) : undefined,
            user: parsed.username ? decodeURIComponent(parsed.username) : undefined,
            password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
            database: parsed.pathname ? parsed.pathname.replace(/^\//, "") : undefined
        };
    } catch (error) {
        console.error("[DB] Invalid MYSQL_URL format.");
        return null;
    }
}

function resolveDbConfig() {
    const urlConfig = parseMysqlUrl(process.env.MYSQL_URL || process.env.DATABASE_URL);

    const host =
        process.env.DB_HOST ||
        process.env.MYSQLHOST ||
        (urlConfig && urlConfig.host) ||
        "127.0.0.1";

    const port = Number(
        process.env.DB_PORT ||
        process.env.MYSQLPORT ||
        (urlConfig && urlConfig.port) ||
        3306
    );

    const user =
        process.env.DB_USER ||
        process.env.MYSQLUSER ||
        (urlConfig && urlConfig.user) ||
        "";

    const password =
        process.env.DB_PASS !== undefined
            ? process.env.DB_PASS
            : process.env.MYSQLPASSWORD !== undefined
                ? process.env.MYSQLPASSWORD
                : (urlConfig && urlConfig.password) || "";

    const database =
        process.env.DB_NAME ||
        process.env.MYSQLDATABASE ||
        (urlConfig && urlConfig.database) ||
        "";

    const connectionLimit = Number(process.env.DB_CONNECTION_LIMIT || 10);
    const connectTimeout = Number(process.env.DB_CONNECT_TIMEOUT_MS || 10000);

    return {
        host,
        port: Number.isFinite(port) && port > 0 ? port : 3306,
        user,
        password,
        database,
        charset: "utf8mb4",
        timezone: "+07:00",
        waitForConnections: true,
        connectionLimit: Number.isFinite(connectionLimit) && connectionLimit > 0 ? connectionLimit : 10,
        queueLimit: 0,
        connectTimeout: Number.isFinite(connectTimeout) && connectTimeout >= 1000 ? connectTimeout : 10000,
        enableKeepAlive: true,
        keepAliveInitialDelay: 0
    };
}

const dbConfig = resolveDbConfig();

if (!dbConfig.user || !dbConfig.database) {
    console.warn("[DB] Incomplete database configuration (DB_USER/MYSQLUSER or DB_NAME/MYSQLDATABASE missing).");
}

const pool = mysql.createPool(dbConfig);

// Sinkronkan session MySQL ke +07:00 WIB agar NOW() & TIMESTAMPDIFF konsisten di Laragon dan Railway.
pool.on("connection", connection => {
    connection.query("SET time_zone = '+07:00'", () => {});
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

pool.checkHealth = function checkHealth(timeoutMs = 3000) {
    return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            reject(new Error("DB_HEALTH_TIMEOUT"));
        }, timeoutMs);

        pool.query("SELECT 1 AS ok", error => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (error) {
                reject(error);
                return;
            }
            resolve(true);
        });
    });
};

pool.closePool = function closePool() {
    return new Promise(resolve => {
        pool.end(() => resolve());
    });
};

// Export pool agar tetap kompatibel dengan db.query() pada modul backend lainnya.
module.exports = pool;
