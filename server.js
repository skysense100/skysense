
"use strict";

// =====================================================
// 1. ENVIRONMENT
// =====================================================

require("dotenv").config();

const path = require("path");


// =====================================================
// 2. DEPENDENCIES
// =====================================================

const express = require("express");
const cors = require("cors");
const http = require("http");
const db = require("./db");
const {
    securityHeaders,
    blockPublicSensitivePaths,
    createRateLimiter
} = require("./middleware/security");

const { Server } = require("socket.io");


// =====================================================
// 3. ROUTES
// =====================================================

const ecowittRoute = require("./routes/ecowittRoute");
const sensorRoute = require("./routes/sensorRoute");
const predictionRoute = require("./routes/predictionRoute");
const cameraRoute = require("./routes/cameraRoute");


// =====================================================
// 4. APPLICATION SETUP
// =====================================================

const app = express();

const server = http.createServer(app);

const IS_PRODUCTION =
    process.env.NODE_ENV === "production" ||
    Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID);

if (IS_PRODUCTION || String(process.env.TRUST_PROXY || "").toLowerCase() === "true") {
    app.set("trust proxy", 1);
}

const configuredOrigins = (process.env.CORS_ALLOWED_ORIGINS || "")
    .split(",")
    .map(origin => origin.trim())
    .filter(origin => origin && origin !== "*");

const railwayDomain = (process.env.RAILWAY_PUBLIC_DOMAIN || "").trim();
if (railwayDomain) {
    const railwayOrigin = railwayDomain.startsWith("http")
        ? railwayDomain
        : `https://${railwayDomain}`;
    if (!configuredOrigins.includes(railwayOrigin)) {
        configuredOrigins.push(railwayOrigin);
    }
}

const CORS_ALLOWED_ORIGINS = configuredOrigins;

const io = new Server(
    server,
    CORS_ALLOWED_ORIGINS.length > 0
        ? {
            cors: {
                origin(requestOrigin, callback) {
                    if (!requestOrigin || CORS_ALLOWED_ORIGINS.includes(requestOrigin)) {
                        return callback(null, true);
                    }
                    return callback(null, false);
                },
                methods: ["GET", "POST"]
            }
        }
        : {}
);

const PUBLIC_DIRECTORY = path.join(
    __dirname,
    "public"
);

const DEFAULT_HOST = IS_PRODUCTION ? "0.0.0.0" : "127.0.0.1";
const HOST =
    (process.env.SKYSENSE_HOST || DEFAULT_HOST).trim() || DEFAULT_HOST;

const DEFAULT_PORT =
    Number.parseInt(process.env.PORT, 10) || 5000;

app.disable("x-powered-by");
app.use(securityHeaders);
app.use(blockPublicSensitivePaths);

const apiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: Number.parseInt(process.env.RATE_LIMIT_MAX, 10) || 180,
    keyPrefix: "api"
});

const syncStatusLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: Number.parseInt(process.env.SYNC_STATUS_RATE_LIMIT_MAX, 10) || 60,
    keyPrefix: "sync-status"
});

const legacyRestrictedLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: Number.parseInt(process.env.SENSITIVE_RATE_LIMIT_MAX, 10) || 25,
    keyPrefix: "legacy-restricted"
});

if (CORS_ALLOWED_ORIGINS.length > 0) {
    app.use(cors({
        origin(requestOrigin, callback) {
            if (!requestOrigin) {
                return callback(null, true);
            }

            return callback(
                null,
                CORS_ALLOWED_ORIGINS.includes(requestOrigin)
            );
        },
        methods: ["GET", "POST", "OPTIONS"]
    }));
}

app.use(express.json({
    limit: "1mb"
}));

app.use(express.urlencoded({
    extended: true,
    limit: "1mb"
}));

// Healthcheck readiness endpoint (terpisah dari status online/offline sensor cuaca).
app.get("/healthz", async (req, res) => {
    try {
        await db.checkHealth(3000);
        return res.status(200).json({
            status: "ok",
            app: "ready",
            database: "connected",
            collector_enabled: String(process.env.ECOWITT_COLLECTOR_ENABLED || "").toLowerCase() !== "false",
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        return res.status(503).json({
            status: "degraded",
            app: "not_ready",
            database: "unavailable",
            timestamp: new Date().toISOString()
        });
    }
});

app.use("/api/ecowitt/sync-status", syncStatusLimiter);
app.use("/api/sensor/history-all", legacyRestrictedLimiter);
app.use("/api/prediction", legacyRestrictedLimiter);
app.post("/api/sensor", legacyRestrictedLimiter);
app.post("/api/sensor/", legacyRestrictedLimiter);
app.use("/api", apiLimiter);
app.use("/avgdata", apiLimiter);


// =====================================================
// 5. ECOWITT API
// =====================================================

app.use(
    "/api/ecowitt",
    ecowittRoute
);


// =====================================================
// 6. LEGACY SENSOR API
// =====================================================

// Jalur legacy tetap dipertahankan (POST /api/sensor belum memakai autentikasi;
// batasi ke akses lokal atau tambahkan autentikasi sebelum deployment publik).
app.use(
    "/api/sensor",
    sensorRoute
);

// Endpoint lama yang digunakan oleh riwayat.html.
// Tetap mempertahankan format respons array.
app.get("/avgdata", (req, res, next) => {
    sensorRoute(req, res, next);
});


// =====================================================
// 7. PREDICTION API
// =====================================================

// Route lama dipertahankan agar tidak merusak
// halaman prediksi yang masih tersedia.
// Pengembangan AI/ML tetap tidak diaktifkan di sini.
app.use(
    "/api/prediction",
    predictionRoute
);


// =====================================================
// 8. CAMERA API
// =====================================================

app.use(
    "/api",
    cameraRoute
);


// =====================================================
// 9. CLEAN PAGE ROUTES & STATIC WEBSITE
// =====================================================

const LEGACY_PAGE_REDIRECTS = new Map([
    ["/index.html", "/"],
    ["/grafik.html", "/grafik"],
    ["/riwayat.html", "/riwayat"],
    ["/status.html", "/status"],
    ["/camera.html", "/tentang"],
    ["/camera", "/tentang"],
    ["/grafik/", "/grafik"],
    ["/riwayat/", "/riwayat"],
    ["/status/", "/status"],
    ["/tentang/", "/tentang"]
]);

const CLEAN_PAGE_ROUTES = new Map([
    ["/", "index.html"],
    ["/grafik", "grafik.html"],
    ["/riwayat", "riwayat.html"],
    ["/status", "status.html"],
    ["/tentang", "camera.html"]
]);

app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return next();
    }

    const rawUrl = req.originalUrl || req.url || "";
    const queryIndex = rawUrl.indexOf("?");
    const pathname = queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;
    const redirectTarget = LEGACY_PAGE_REDIRECTS.get(pathname);

    if (redirectTarget) {
        const query = queryIndex >= 0 ? rawUrl.slice(queryIndex) : "";
        return res.redirect(301, redirectTarget + query);
    }

    return next();
});

for (const [routePath, filename] of CLEAN_PAGE_ROUTES.entries()) {
    app.get(routePath, (req, res) => {
        res.sendFile(path.join(PUBLIC_DIRECTORY, filename));
    });
}

app.use(
    express.static(PUBLIC_DIRECTORY, {
        index: "index.html"
    })
);

app.use((error, req, res, next) => {
    if (error && error.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Format JSON pada body request tidak valid."
        });
    }

    if (error) {
        console.error("[Server] Unhandled request error:", error.message || "Unknown error");
        if (res.headersSent) {
            return next(error);
        }
        return res.status(500).json({
            success: false,
            message: "Terjadi kesalahan internal pada server."
        });
    }

    return next();
});


// =====================================================
// 11. SOCKET.IO
// =====================================================

io.on("connection", socket => {
    console.log(
        "[Socket.IO] Browser connected:",
        socket.id
    );

    socket.on("disconnect", reason => {
        console.log(
            "[Socket.IO] Browser disconnected:",
            socket.id,
            reason
        );
    });
});


// =====================================================
// 12. BACKGROUND SERVICE MODULES
// =====================================================

const startMqtt = require("./mqtt");
const startEcowittCollector = require("./services/ecowittService");

let mqttClient = null;
let ecowittCollector = null;
let backgroundServicesStarted = false;


// =====================================================
// 13. SERVER STARTUP (FAIL-FAST ON PORT CONFLICT)
// =====================================================

function startBackgroundServices() {
    if (backgroundServicesStarted) {
        return;
    }

    backgroundServicesStarted = true;
    mqttClient = startMqtt(io);
    ecowittCollector = startEcowittCollector(io);
}

function startServer(port, host) {
    let isListening = false;

    const handleStartupError = error => {
        if (isListening) {
            return;
        }

        if (error.code === "EADDRINUSE") {
            console.error(
                `[Server] Startup aborted: ${host}:${port} is already in use (EADDRINUSE).`
            );
        } else if (error.code === "EACCES") {
            console.error(
                `[Server] Startup aborted: permission denied on ${host}:${port} (EACCES).`
            );
        } else {
            console.error(
                `[Server] Startup failed on ${host}:${port}:`,
                error.message
            );
        }

        process.exit(1);
    };

    server.once("error", handleStartupError);

    server.on("error", error => {
        if (isListening) {
            console.error("[Server] HTTP server error:", error.message);
        }
    });

    server.listen(port, host, () => {
        isListening = true;
        server.removeListener("error", handleStartupError);

        const address = server.address();
        const actualHost =
            typeof address === "object" && address
                ? address.address
                : host;
        const actualPort =
            typeof address === "object" && address
                ? address.port
                : port;

        console.log("--------------------------------");
        console.log("[Server] SkySense backend started.");
        console.log(`[Server] Host: ${actualHost}`);
        console.log(`[Server] Port: ${actualPort}`);
        console.log(
            `[Server] Website: http://${actualHost}:${actualPort}`
        );
        console.log(
            `[Server] Ecowitt: /api/ecowitt/status`
        );
        console.log("--------------------------------");

        startBackgroundServices();
    });
}


// =====================================================
// 14. GRACEFUL SHUTDOWN
// =====================================================

let shuttingDown = false;

function stopEcowittCollector() {
    if (!ecowittCollector) {
        return;
    }

    if (typeof ecowittCollector.stop === "function") {
        ecowittCollector.stop();
    } else if (typeof ecowittCollector.close === "function") {
        ecowittCollector.close();
    } else if (typeof ecowittCollector === "function") {
        ecowittCollector();
    }
}

function shutdown(signal) {
    if (shuttingDown) return;

    shuttingDown = true;

    console.log(
        `\n[Server] Received ${signal}. Shutting down...`
    );

    stopEcowittCollector();

    if (mqttClient && typeof mqttClient.end === "function") {
        mqttClient.end(false);
    }

    io.close(() => {
        if (typeof server.closeIdleConnections === "function") {
            server.closeIdleConnections();
        }
        server.close(async () => {
            console.log("[Server] HTTP server closed.");
            if (typeof db.closePool === "function") {
                await db.closePool();
                console.log("[DB] MySQL pool closed.");
            }
            process.exit(0);
        });
    });

    setTimeout(() => {
        console.error(
            "[Server] Shutdown timeout. Forcing exit."
        );

        process.exit(1);
    }, 10000).unref();
}

process.on("SIGINT", () => {
    shutdown("SIGINT");
});

process.on("SIGTERM", () => {
    shutdown("SIGTERM");
});


// =====================================================
// 15. START
// =====================================================

startServer(DEFAULT_PORT, HOST);
