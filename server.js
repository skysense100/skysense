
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

const io = new Server(server);

const PUBLIC_DIRECTORY = path.join(
    __dirname,
    "public"
);

const DEFAULT_PORT =
    Number.parseInt(process.env.PORT, 10) || 5000;

app.disable("x-powered-by");

app.use(cors());

app.use(express.json({
    limit: "1mb"
}));

app.use(express.urlencoded({
    extended: true,
    limit: "1mb"
}));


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

// Jalur legacy tetap dipertahankan.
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
// 9. STATIC WEBSITE
// =====================================================

app.use(
    express.static(PUBLIC_DIRECTORY, {
        index: "index.html"
    })
);


// =====================================================
// 10. CAMERA PAGE
// =====================================================

app.get("/camera", (req, res) => {
    res.sendFile(
        path.join(PUBLIC_DIRECTORY, "camera.html")
    );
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
// 12. START MQTT
// =====================================================

const mqttClient = require("./mqtt")(io);


// =====================================================
// 13. START ECOWITT COLLECTOR
// =====================================================

require("./services/ecowittService")(io);


// =====================================================
// 14. SERVER STARTUP
// =====================================================

function startServer(port) {
    server.once("error", error => {
        if (
            error.code === "EADDRINUSE" ||
            error.code === "EACCES"
        ) {
            console.warn(
                `[Server] Port ${port} tidak tersedia. ` +
                `Mencoba port ${port + 1}...`
            );

            startServer(port + 1);
            return;
        }

        console.error(
            "[Server] Startup failed:",
            error.message
        );
    });

    server.listen(port, () => {
        const address = server.address();

        const actualPort =
            typeof address === "object"
                ? address.port
                : port;

        console.log("--------------------------------");
        console.log("[Server] SkySense backend started.");
        console.log(`[Server] Port: ${actualPort}`);
        console.log(
            `[Server] Website: http://localhost:${actualPort}`
        );
        console.log(
            `[Server] Ecowitt: /api/ecowitt/status`
        );
        console.log("--------------------------------");
    });
}


// =====================================================
// 15. GRACEFUL SHUTDOWN
// =====================================================

let shuttingDown = false;

function shutdown(signal) {
    if (shuttingDown) return;

    shuttingDown = true;

    console.log(
        `\n[Server] Received ${signal}. Shutting down...`
    );

    if (mqttClient && mqttClient.connected) {
        mqttClient.end(false);
    }

    io.close(() => {
        server.close(() => {
            console.log("[Server] HTTP server closed.");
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
// 16. START
// =====================================================

startServer(DEFAULT_PORT);
