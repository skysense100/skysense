"use strict";

const crypto = require("crypto");

function parseBearerOrHeaderToken(req) {
    const authHeader = req.get("authorization");
    if (authHeader && /^Bearer\s+/i.test(authHeader)) {
        return authHeader.replace(/^Bearer\s+/i, "").trim();
    }

    const headerToken = req.get("x-admin-token") || req.get("x-api-key");
    return headerToken ? String(headerToken).trim() : "";
}

function timingSafeMatch(expected, provided) {
    if (!expected || !provided) {
        return false;
    }

    const expectedBuf = Buffer.from(String(expected), "utf8");
    const providedBuf = Buffer.from(String(provided), "utf8");
    if (expectedBuf.length !== providedBuf.length) {
        return false;
    }

    return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function isAuthorizedAdmin(req) {
    const configuredToken = (process.env.SKYSENSE_ADMIN_TOKEN || "").trim();
    if (configuredToken.length < 16) {
        return false;
    }

    const provided = parseBearerOrHeaderToken(req);
    return timingSafeMatch(configuredToken, provided);
}

function requireAdminOrDisabled(featureFlagEnv, featureLabel = "Endpoint") {
    return (req, res, next) => {
        if (String(process.env[featureFlagEnv] || "").toLowerCase() !== "true") {
            return res.status(403).json({
                success: false,
                message: `${featureLabel} dinonaktifkan pada konfigurasi server saat ini.`
            });
        }

        if (!isAuthorizedAdmin(req)) {
            return res.status(401).json({
                success: false,
                message: "Otorisasi operator atau administrator diperlukan."
            });
        }

        return next();
    };
}

function sanitizeDiagnosticText(rawValue, maxLength = 240) {
    if (rawValue === null || rawValue === undefined || rawValue === "") {
        return null;
    }

    let text = String(rawValue)
        .replace(/([A-Za-z0-9_]*?(?:api_key|application_key|password|token|secret|mac)\s*[=:]\s*)([^\s,&;]+)/gi, "$1[REDACTED]")
        .replace(/mysql:\/\/[^\s]+/gi, "[REDACTED_DB_URL]")
        .replace(/[A-Za-z]:\\[^\s;]+/g, "[PATH]")
        .replace(/\/(?:app|var|home|Users|srv|opt|etc)\/[^\s;]+/g, "[PATH]")
        .replace(/\s+/g, " ")
        .trim();

    if (text.length > maxLength) {
        text = `${text.slice(0, maxLength - 3)}...`;
    }

    return text || null;
}

function createRateLimiter({ windowMs = 60000, max = 120, keyPrefix = "api", message = "Terlalu banyak permintaan. Coba lagi sebentar." } = {}) {
    const hits = new Map();

    const cleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of hits.entries()) {
            if (entry.resetAt <= now) {
                hits.delete(key);
            }
        }
    }, Math.max(30000, windowMs));

    if (typeof cleanupTimer.unref === "function") {
        cleanupTimer.unref();
    }

    return (req, res, next) => {
        const now = Date.now();
        const clientIp = req.ip || req.socket?.remoteAddress || "unknown";
        const bucketKey = `${keyPrefix}:${clientIp}`;

        let entry = hits.get(bucketKey);
        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            hits.set(bucketKey, entry);
        }

        entry.count += 1;

        const remaining = Math.max(0, max - entry.count);
        const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

        res.setHeader("X-RateLimit-Limit", String(max));
        res.setHeader("X-RateLimit-Remaining", String(remaining));
        res.setHeader("X-RateLimit-Reset", String(resetSeconds));

        if (entry.count > max) {
            res.setHeader("Retry-After", String(resetSeconds));
            return res.status(429).json({
                success: false,
                message
            });
        }

        return next();
    };
}

function securityHeaders(req, res, next) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");

    const isHttps = Boolean(req.secure || String(req.get("x-forwarded-proto") || "").toLowerCase().includes("https"));
    if (isHttps) {
        res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }

    const cspDirectives = [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
        "font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com",
        "img-src 'self' data: blob:",
        "connect-src 'self' ws: wss: https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
        "manifest-src 'self'",
        "worker-src 'self'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'"
    ];
    res.setHeader("Content-Security-Policy", cspDirectives.join("; "));

    return next();
}

function blockPublicSensitivePaths(req, res, next) {
    const reqPath = req.path || "/";
    if (
        /\.backup(?:-final)?$/i.test(reqPath) ||
        /\.(?:env|sql|key|pem|crt|log|bak)$/i.test(reqPath) ||
        (/\/\./.test(reqPath) && !reqPath.startsWith("/.well-known/"))
    ) {
        return res.status(404).json({
            success: false,
            message: "Not found."
        });
    }

    return next();
}

module.exports = {
    isAuthorizedAdmin,
    requireAdminOrDisabled,
    sanitizeDiagnosticText,
    createRateLimiter,
    securityHeaders,
    blockPublicSensitivePaths
};
