
"use strict";

const mqtt = require("mqtt");

function parseBoolean(value, defaultValue = false) {
    if (value === undefined || value === null || value === "") {
        return defaultValue;
    }

    return ["true", "1", "yes", "on"].includes(
        String(value).toLowerCase()
    );
}

function parseOptionalNumber(value) {
    if (
        value === undefined ||
        value === null ||
        value === ""
    ) {
        return null;
    }

    const number = Number(value);

    return Number.isFinite(number) ? number : null;
}

function validateMqttPayload(payload) {
    if (
        !payload ||
        typeof payload !== "object" ||
        Array.isArray(payload)
    ) {
        return {
            valid: false,
            error: "Payload harus berupa JSON object"
        };
    }

    const data = {
        suhu: parseOptionalNumber(payload.temperature),
        kelembapan: parseOptionalNumber(payload.humidity),
        arahangin: parseOptionalNumber(payload.windDirection),
        kecepatan_angin: parseOptionalNumber(payload.windSpeed),
        curah_hujan: parseOptionalNumber(payload.rainRate),
        intensitas_cahaya: parseOptionalNumber(payload.light)
    };

    if (
        data.suhu === null &&
        data.kelembapan === null &&
        data.arahangin === null &&
        data.kecepatan_angin === null &&
        data.curah_hujan === null &&
        data.intensitas_cahaya === null
    ) {
        return {
            valid: false,
            error: "Payload tidak memiliki pengukuran numerik"
        };
    }

    if (
        data.kelembapan !== null &&
        (data.kelembapan < 0 || data.kelembapan > 100)
    ) {
        return {
            valid: false,
            error: "Nilai kelembapan di luar rentang 0-100"
        };
    }

    if (
        data.arahangin !== null &&
        (data.arahangin < 0 || data.arahangin > 360)
    ) {
        return {
            valid: false,
            error: "Arah angin harus berada pada rentang 0-360"
        };
    }

    for (const field of [
        "kecepatan_angin",
        "curah_hujan",
        "intensitas_cahaya"
    ]) {
        if (data[field] !== null && data[field] < 0) {
            return {
                valid: false,
                error: `${field} tidak boleh negatif`
            };
        }
    }

    return {
        valid: true,
        data
    };
}

module.exports = function startMqtt(io) {
    const explicitlyEnabled = process.env.MQTT_ENABLED;

    // Jika MQTT_ENABLED tidak diatur, layanan dijalankan
    // ketika host dan topic telah tersedia.
    const enabled = explicitlyEnabled === undefined
        ? Boolean(process.env.MQTT_HOST && process.env.MQTT_TOPIC)
        : parseBoolean(explicitlyEnabled);

    if (!enabled) {
        console.log("[MQTT] Service disabled.");
        return null;
    }

    const host = process.env.MQTT_HOST;
    const topic = process.env.MQTT_TOPIC;

    const port = Number(process.env.MQTT_PORT || 1883);

    const useTLS = parseBoolean(
        process.env.MQTT_TLS,
        false
    );

    if (!host || !topic) {
        console.error(
            "[MQTT] MQTT_HOST and MQTT_TOPIC are required."
        );

        return null;
    }

    if (
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535
    ) {
        console.error("[MQTT] Invalid MQTT_PORT.");
        return null;
    }

    const options = {
        host,
        port,

        protocol: useTLS ? "mqtts" : "mqtt",

        clean: true,

        connectTimeout: 30000,

        reconnectPeriod: 5000,

        keepalive: 60,

        resubscribe: true,

        clientId:
            process.env.MQTT_CLIENT_ID ||
            `skysense-${process.pid}`
    };

    if (process.env.MQTT_USERNAME) {
        options.username = process.env.MQTT_USERNAME;
    }

    if (process.env.MQTT_PASSWORD) {
        options.password = process.env.MQTT_PASSWORD;
    }

    console.log(
        `[MQTT] Connecting to ${host}:${port}...`
    );

    const client = mqtt.connect(options);

    client.on("connect", () => {
        console.log("[MQTT] Connected.");

        if (io) {
            io.emit("mqttStatus", {
                status: "online",
                message: "MQTT broker connected",
                checked_at: new Date().toISOString()
            });
        }

        client.subscribe(topic, { qos: 0 }, error => {
            if (error) {
                console.error(
                    "[MQTT] Subscription failed:",
                    error.message
                );

                return;
            }

            console.log(
                `[MQTT] Subscribed to topic: ${topic}`
            );
        });
    });

    client.on("reconnect", () => {
        console.warn("[MQTT] Reconnecting...");
    });

    client.on("offline", () => {
        console.warn("[MQTT] Client offline.");

        if (io) {
            io.emit("mqttStatus", {
                status: "offline",
                message: "MQTT client offline",
                checked_at: new Date().toISOString()
            });
        }
    });

    client.on("close", () => {
        console.warn("[MQTT] Connection closed.");
    });

    client.on("error", error => {
        console.error(
            "[MQTT] Connection error:",
            error.message
        );
    });

    client.on("message", (receivedTopic, message) => {
        try {
            const payload = JSON.parse(
                message.toString()
            );

            const validation =
                validateMqttPayload(payload);

            if (!validation.valid) {
                console.warn(
                    "[MQTT] Invalid message:",
                    validation.error
                );

                return;
            }

            const normalizedData = {
                ...validation.data,

                source_type: "mqtt",
                received_at: new Date().toISOString()
            };

            // MQTT tetap menjadi jalur terpisah.
            // Data tidak dimasukkan ke weather_readings.
            if (io) {
                io.emit("mqttData", normalizedData);
            }

            console.log(
                `[MQTT] Valid message received from ${receivedTopic}`
            );

        } catch (error) {
            console.error(
                "[MQTT] Message processing failed:",
                error.message
            );
        }
    });

    return client;
};
