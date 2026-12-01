require("dotenv").config();
const express = require("express");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");
const ecowittRoute = require("./routes/ecowittRoute");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const DEFAULT_PORT = parseInt(process.env.PORT, 10) || 5000;

app.use(cors());
app.use(express.json());
app.use("/api/ecowitt", ecowittRoute);

// PENTING: kirim io ke MQTT
require("./mqtt")(io);
require("./services/ecowittService")(io);

// API sensor
const sensorRoute = require("./routes/sensorRoute");
app.use("/api/sensor", sensorRoute);
app.get("/avgdata", (req, res, next) => {
    req.url = "/avgdata";
    sensorRoute(req, res, next);
});

const predictionRoute = require("./routes/predictionRoute");
app.use("/api/prediction", predictionRoute);

// STATIC FILE
app.use(express.static("public"));

// CAMERA ROUTE
const cameraRoute = require("./routes/cameraRoute");
app.use("/api", cameraRoute);

// CAMERA PAGE
app.get("/camera", (req, res) => {
    res.sendFile(__dirname + "/public/camera.html");
});

// SOCKET CONNECTION
io.on("connection", (socket) => {
    console.log("Browser connected:", socket.id);
});

// START SERVER DENGAN FALLBACK PORT JIKA PORT TERPAKAI
function startServer(port) {
    const s = server.listen(port, () => {
        console.log(`Server running on port ${port}`);
        console.log(`Buka http://localhost:${port} di browser`);
    });

    s.on("error", (err) => {
        if (err.code === "EADDRINUSE" || err.code === "EACCES") {
            console.warn(`Port ${port} sedang digunakan atau dibatasi (${err.code}). Mencoba port ${port + 1}...`);
            startServer(port + 1);
        } else {
            console.error("Server error:", err);
        }
    });
}


startServer(DEFAULT_PORT);
