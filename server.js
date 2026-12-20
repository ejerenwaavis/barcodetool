require("dotenv").config();

const SERVER = !(process.execPath.includes("C:"));

const MONGOPASSWORD = process.env.MONGOPASSWORD;
const MONGOUSER = process.env.MONGOUSER;
const MONGOURI2 = process.env.MONGOURI2;
const MONGODB_URI =
  process.env.MONGODB_URI ||
  process.env.MONGO_URI ||
  (MONGOUSER && MONGOPASSWORD && MONGOURI2
    ? "mongodb+srv://" + MONGOUSER + ":" + MONGOPASSWORD + MONGOURI2
    : "");

const SECRETE = process.env.SECRETE;
const ACED_SSO_SECRET =
  process.env.ACED_SSO_SECRET ||
  process.env.JWT_SECRET ||
  SECRETE ||
  "aced-division-sso-fallback-key";
const ACED_HUB_URL = process.env.ACED_HUB_URL || "https://aceddivision.com";
const ACED_SSO_LOGIN_URL = process.env.ACED_SSO_LOGIN_URL || "";
const ACED_SSO_COOKIE = "aced_sso_token";

const APP_DIRECTORY = !SERVER ? "" : process.env.APP_DIRECTORY ? process.env.APP_DIRECTORY : "";
const PUBLIC_FOLDER = SERVER ? "./" : "../";
const PUBLIC_FILES = process.env.PUBLIC_FILES;
const TEMP_FILEPATH = process.env.TEMP_FILEPATH ? process.env.TEMP_FILEPATH : "tmp/";
const tempFilePath = TEMP_FILEPATH;

const express = require("express");
const app = express();
const ejs = require("ejs");
const papa = require("papaparse");
const bodyParser = require("body-parser");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const mongoose = require("mongoose");
const portfinder = require("portfinder");
const fsp = fs.promises;

// Configure app to use EJS and generous payload limits for 500+ stop manifest syncs
app.set("view engine", "ejs");
app.set("trust proxy", 1);
app.use(bodyParser.urlencoded({ extended: true, limit: "15mb" }));
app.use(express.json({ limit: "15mb" }));

app.use(express.static(path.join(__dirname, "public", "dist")));
app.use(express.static(path.join(__dirname, "public")));
app.use(express.static(tempFilePath));
app.use(express.static("."));
if (APP_DIRECTORY) {
  app.use(APP_DIRECTORY, express.static(path.join(__dirname, "public", "dist")));
  app.use(APP_DIRECTORY, express.static(path.join(__dirname, "public")));
}

/* ==========================================================================
   MongoDB Atlas Connection & Schemas (With Graceful Offline Fallback)
   ========================================================================== */

if (MONGODB_URI) {
  mongoose
    .connect(MONGODB_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      useCreateIndex: true,
      useFindAndModify: false
    })
    .catch(function (err) {
      console.error(outputDate() + "Initial MongoDB connect failed: " + err.message);
    });
} else {
  console.error(outputDate() + "MONGODB_URI not configured; running with local IndexedDB persistence until configured.");
}

mongoose.connection.on("error", function (err) {
  console.error(outputDate() + "MongoDB connection error: " + err.message);
});

mongoose.connection.once("open", function () {
  console.error(outputDate() + "MongoDB connected.");
});

function isMongoReady() {
  return mongoose.connection.readyState === 1;
}

const brandSchema = new mongoose.Schema({
  _id: String,
  trackingPrefixes: [String]
});
const Brand = mongoose.model("Brand", brandSchema);

// 1. User Preferences Schema
const barcodeUserPrefsSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true, index: true },
  defaultRetentionDays: { type: Number, default: 3 },
  carrierFilter: { type: String, default: "auto" },
  soundEnabled: { type: Boolean, default: true },
  voiceEnabled: { type: Boolean, default: false },
  hapticEnabled: { type: Boolean, default: true },
  defaultSortOrder: { type: String, default: "seq" },
  zoneConfig: { type: Object, default: null },
  updatedAt: { type: Date, default: Date.now }
});
const BarcodeUserPrefs = mongoose.model("BarcodeUserPrefs", barcodeUserPrefsSchema);

// 2. Session & Rolling History Schema (with MongoDB TTL Index on expiresAt)
const barcodeSessionSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, unique: true, index: true },
  userId: { type: String, required: true, index: true },
  routeName: { type: String, default: "Active Route" },
  driverName: { type: String, default: "Driver 1" },
  filename: { type: String, default: "manifest.csv" },
  reason: { type: String, default: "active" },
  status: { type: String, default: "active", index: true }, // 'active' | 'archived'
  scannedCount: { type: Number, default: 0 },
  totalCount: { type: Number, default: 0 },
  routes: { type: Array, default: [] },
  filters: { type: Object, default: {} },
  packages: { type: Array, default: [] },
  exportLedger: { type: Array, default: [] },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }
});
const BarcodeSession = mongoose.model("BarcodeSession", barcodeSessionSchema);

var allBrands;
let stringBrands = "[]";
let cacheTime = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;
const BASE_PORT = Number(process.env.PORT) || 3035;
const MAX_PORT_RETRIES = 20;

/* ==========================================================================
   ACED Division Unified SSO (Shared .aceddivision.com JWT Cookie & Bearer)
   ========================================================================== */

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), "utf8");
  return buf.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function base64UrlDecode(str) {
  let b64 = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4 !== 0) b64 += "=";
  return Buffer.from(b64, "base64").toString("utf8");
}

function signAcedJwt(payload, secret, expiresInSec = 7 * 24 * 3600) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = { alg: "HS256", typ: "JWT" };
  const body = Object.assign({ iat: nowSec, exp: nowSec + expiresInSec, iss: "aceddivision.com" }, payload);
  const unsigned = base64UrlEncode(JSON.stringify(header)) + "." + base64UrlEncode(JSON.stringify(body));
  const sig = crypto.createHmac("sha256", secret).update(unsigned).digest();
  return unsigned + "." + base64UrlEncode(sig);
}

function verifyAcedJwt(token, secret) {
  if (!token || typeof token !== "string") return null;
  const parts = token.trim().split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(base64UrlDecode(parts[0]));
    if (!header || header.alg !== "HS256") return null;

    const unsigned = parts[0] + "." + parts[1];
    const expectedSig = base64UrlEncode(crypto.createHmac("sha256", secret).update(unsigned).digest());
    const providedBuf = Buffer.from(parts[2]);
    const expectedBuf = Buffer.from(expectedSig);
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(parts[1]));
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.exp && Number(payload.exp) < nowSec) {
      return null;
    }
    return payload;
  } catch (e) {
    return null;
  }
}

function parseCookies(req) {
  const list = {};
  const rc = req.headers && req.headers.cookie;
  if (!rc) return list;
  rc.split(";").forEach(function (cookie) {
    const idx = cookie.indexOf("=");
    if (idx > 0) {
      const key = cookie.substring(0, idx).trim();
      const val = cookie.substring(idx + 1).trim();
      try {
        list[key] = decodeURIComponent(val);
      } catch (e) {
        list[key] = val;
      }
    }
  });
  return list;
}

function computeInitials(name, email) {
  const src = String(name || email || "AD").trim();
  const parts = src.split(/[\s._@-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

function normalizeSsoProfile(payload) {
  if (!payload) return null;
  const rawId = payload.sub || payload.userId || payload.id || payload.email || payload.username;
  if (!rawId) return null;
  const userId = String(rawId).trim().toLowerCase();
  const name = String(payload.name || payload.fullName || payload.driverName || payload.username || userId.split("@")[0]).trim();
  const email = payload.email ? String(payload.email).trim().toLowerCase() : "";
  return {
    userId,
    name,
    email,
    role: payload.role || "operator",
    initials: computeInitials(name, email)
  };
}

function buildSsoCookieHeader(token, req, clear = false) {
  const host = String((req.headers && (req.headers["x-forwarded-host"] || req.headers.host)) || "").toLowerCase();
  const isAcedDomain = host.includes("aceddivision.com");
  const isSecure = req.secure || req.headers["x-forwarded-proto"] === "https" || isAcedDomain;

  const attrs = [
    `${ACED_SSO_COOKIE}=${clear ? "" : encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${clear ? 0 : 7 * 24 * 3600}`
  ];
  if (isAcedDomain) {
    attrs.push("Domain=.aceddivision.com");
  }
  if (isSecure) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

function attachAcedSsoUser(req, res, next) {
  req.acedUser = null;
  let token = "";

  const authHeader = req.headers && req.headers.authorization;
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    token = authHeader.slice(7).trim();
  }

  if (!token) {
    const cookies = parseCookies(req);
    token = cookies[ACED_SSO_COOKIE] || cookies.aced_token || cookies.sso_token || "";
  }

  if (token) {
    // Verify against primary ACED_SSO_SECRET, falling back to SECRETE if distinct
    let verified = verifyAcedJwt(token, ACED_SSO_SECRET);
    if (!verified && SECRETE && SECRETE !== ACED_SSO_SECRET) {
      verified = verifyAcedJwt(token, SECRETE);
    }
    if (verified) {
      req.acedUser = normalizeSsoProfile(verified);
    }
  }

  next();
}

app.use(attachAcedSsoUser);

function resolveEffectiveUserId(req) {
  if (req.acedUser && req.acedUser.userId) {
    return req.acedUser.userId;
  }
  const deviceId = String((req.headers && req.headers["x-aced-device-id"]) || (req.query && req.query.deviceId) || "").trim();
  if (deviceId && /^[a-zA-Z0-9_-]{8,80}$/.test(deviceId)) {
    return "guest:" + deviceId;
  }
  return null;
}

async function migrateGuestSessionsToAccount(guestDeviceId, accountUserId) {
  if (!isMongoReady() || !guestDeviceId || !accountUserId) return;
  const cleanGuest = guestDeviceId.startsWith("guest:") ? guestDeviceId : "guest:" + guestDeviceId;
  if (cleanGuest === accountUserId) return;
  try {
    await BarcodeSession.updateMany(
      { userId: cleanGuest },
      { $set: { userId: accountUserId, updatedAt: new Date() } }
    );
  } catch (err) {
    console.error(outputDate() + "Guest-to-account migration warning: " + err.message);
  }
}

/* ==========================================================================
   BarcodeTool Cloud Sync, Preferences & SSO Router (/api/barcode/...)
   ========================================================================== */

const barcodeApi = express.Router();

// 1. SSO Callback Handoff from aceddivision.com & sibling apps
barcodeApi.all("/auth/sso-callback", async function (req, res) {
  const token = String((req.query && req.query.token) || (req.body && req.body.token) || "").trim();
  const guestDeviceId = String((req.query && req.query.deviceId) || (req.body && req.body.deviceId) || "").trim();
  const defaultRedirect = APP_DIRECTORY ? APP_DIRECTORY + "/" : "/";
  const rawReturnTo = String((req.query && req.query.returnTo) || (req.body && req.body.returnTo) || "").trim();
  const safeRedirect = rawReturnTo && rawReturnTo.startsWith("/") && !rawReturnTo.startsWith("//") ? rawReturnTo : defaultRedirect;

  let verified = verifyAcedJwt(token, ACED_SSO_SECRET);
  if (!verified && SECRETE && SECRETE !== ACED_SSO_SECRET) {
    verified = verifyAcedJwt(token, SECRETE);
  }

  if (!verified) {
    if (req.method === "POST") {
      return res.status(401).json({ ok: false, error: "Invalid or expired ACED SSO token" });
    }
    return res.redirect(safeRedirect + (safeRedirect.includes("?") ? "&" : "?") + "sso=invalid");
  }

  const profile = normalizeSsoProfile(verified);
  if (profile && guestDeviceId) {
    await migrateGuestSessionsToAccount(guestDeviceId, profile.userId);
  }

  res.setHeader("Set-Cookie", buildSsoCookieHeader(token, req, false));
  if (req.method === "POST") {
    return res.json({ ok: true, user: profile });
  }
  return res.redirect(safeRedirect);
});

// Operator Sign-In / Token Handoff Endpoint (supports direct SSO JWT paste OR Operator ID badge)
barcodeApi.post("/auth/operator-signin", async function (req, res) {
  const rawToken = String((req.body && req.body.ssoToken) || "").trim();
  const guestDeviceId = String((req.body && req.body.guestDeviceId) || (req.headers && req.headers["x-aced-device-id"]) || "").trim();

  if (rawToken) {
    let verified = verifyAcedJwt(rawToken, ACED_SSO_SECRET);
    if (!verified && SECRETE && SECRETE !== ACED_SSO_SECRET) {
      verified = verifyAcedJwt(rawToken, SECRETE);
    }
    if (!verified) {
      return res.status(401).json({ ok: false, error: "Invalid or expired SSO token" });
    }
    const profile = normalizeSsoProfile(verified);
    if (profile && guestDeviceId) {
      await migrateGuestSessionsToAccount(guestDeviceId, profile.userId);
    }
    res.setHeader("Set-Cookie", buildSsoCookieHeader(rawToken, req, false));
    return res.json({ ok: true, user: profile });
  }

  if (process.env.ACED_SSO_STRICT === "true") {
    return res.status(403).json({ ok: false, error: "Please sign in through the central ACED Division Hub." });
  }

  const name = String((req.body && req.body.name) || "").trim();
  const emailOrId = String((req.body && req.body.email) || "").trim().toLowerCase();
  if (!name && !emailOrId) {
    return res.status(400).json({ ok: false, error: "Please enter your Operator Name or ACED Email" });
  }

  const cleanUserId = emailOrId || "op:" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const signedJwt = signAcedJwt(
    {
      sub: cleanUserId,
      name: name || emailOrId.split("@")[0],
      email: emailOrId.includes("@") ? emailOrId : "",
      role: "driver"
    },
    ACED_SSO_SECRET
  );

  if (guestDeviceId) {
    await migrateGuestSessionsToAccount(guestDeviceId, cleanUserId);
  }

  res.setHeader("Set-Cookie", buildSsoCookieHeader(signedJwt, req, false));
  const profile = normalizeSsoProfile(verifyAcedJwt(signedJwt, ACED_SSO_SECRET));
  return res.json({ ok: true, user: profile });
});

barcodeApi.post("/auth/logout", function (req, res) {
  res.setHeader("Set-Cookie", buildSsoCookieHeader("", req, true));
  // Also clear host-only cookie if on localhost
  res.append("Set-Cookie", `${ACED_SSO_COOKIE}=; Path=/; HttpOnly; Max-Age=0`);
  return res.json({ ok: true });
});

// 2. GET /api/barcode/bootstrap
barcodeApi.get("/bootstrap", async function (req, res) {
  const effectiveUserId = resolveEffectiveUserId(req);
  const guestDeviceId = String((req.headers && req.headers["x-aced-device-id"]) || "").trim();

  if (req.acedUser && guestDeviceId) {
    await migrateGuestSessionsToAccount(guestDeviceId, req.acedUser.userId);
  }

  const basePayload = {
    ok: true,
    authenticated: Boolean(req.acedUser),
    user: req.acedUser || null,
    hubUrl: ACED_HUB_URL,
    ssoLoginUrl: ACED_SSO_LOGIN_URL,
    mongoConnected: isMongoReady(),
    prefs: null,
    activeSession: null,
    history: []
  };

  if (!isMongoReady() || !effectiveUserId) {
    return res.json(basePayload);
  }

  try {
    const now = new Date();
    const [prefsDoc, activeDoc, historyDocs] = await Promise.all([
      BarcodeUserPrefs.findOne({ userId: effectiveUserId }).lean(),
      BarcodeSession.findOne({ userId: effectiveUserId, status: "active", expiresAt: { $gt: now } })
        .sort({ updatedAt: -1 })
        .lean(),
      BarcodeSession.find(
        { userId: effectiveUserId, expiresAt: { $gt: now } },
        { packages: 0 } // Keep bootstrap payload fast; fetch full packages on demand via /session/:sessionId
      )
        .sort({ updatedAt: -1 })
        .limit(30)
        .lean()
    ]);

    basePayload.prefs = prefsDoc || null;
    basePayload.activeSession = activeDoc || null;
    basePayload.history = historyDocs || [];
    return res.json(basePayload);
  } catch (err) {
    console.error(outputDate() + "Bootstrap query error: " + err.message);
    return res.json(basePayload);
  }
});

// 3. GET /api/barcode/session/:sessionId (Restore full snapshot from MongoDB)
barcodeApi.get("/session/:sessionId", async function (req, res) {
  const effectiveUserId = resolveEffectiveUserId(req);
  if (!isMongoReady() || !effectiveUserId) {
    return res.status(503).json({ ok: false, mongoConnected: false, error: "Cloud storage offline" });
  }
  try {
    const sessionId = String(req.params.sessionId || "").trim();
    const doc = await BarcodeSession.findOne({ sessionId, userId: effectiveUserId }).lean();
    if (!doc) {
      return res.status(404).json({ ok: false, error: "Session snapshot not found or expired" });
    }
    return res.json({ ok: true, session: doc });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 4. POST /api/barcode/session/sync (Upsert active session & rolling history checkpoints)
barcodeApi.post("/session/sync", async function (req, res) {
  const effectiveUserId = resolveEffectiveUserId(req);
  const guestDeviceId = String((req.body && req.body.guestDeviceId) || (req.headers && req.headers["x-aced-device-id"]) || "").trim();

  if (req.acedUser && guestDeviceId) {
    await migrateGuestSessionsToAccount(guestDeviceId, req.acedUser.userId);
  }

  if (!isMongoReady() || !effectiveUserId) {
    return res.json({ ok: true, mongoConnected: false, synced: false });
  }

  try {
    const prefsDoc = await BarcodeUserPrefs.findOne({ userId: effectiveUserId }).lean();
    const retentionDays = [3, 7, 10].includes(Number(prefsDoc && prefsDoc.defaultRetentionDays))
      ? Number(prefsDoc.defaultRetentionDays)
      : Number((req.body && req.body.retentionDays) || 3);
    const safeDays = [3, 7, 10].includes(retentionDays) ? retentionDays : 3;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + safeDays * 24 * 3600 * 1000);

    const activePayload = req.body && req.body.activeSession;
    const snapshotPayload = req.body && req.body.snapshot;
    const exportLedger = Array.isArray(req.body && req.body.exportLedger) ? req.body.exportLedger : [];

    if (snapshotPayload && snapshotPayload.sessionId && Array.isArray(snapshotPayload.packages) && snapshotPayload.packages.length) {
      await BarcodeSession.findOneAndUpdate(
        { sessionId: String(snapshotPayload.sessionId) },
        {
          $set: {
            userId: effectiveUserId,
            routeName: String(snapshotPayload.routeName || "Archived Route"),
            driverName: String(snapshotPayload.driverName || "Driver 1"),
            filename: String(snapshotPayload.filename || "manifest.csv"),
            reason: String(snapshotPayload.reason || "Checkpoint"),
            status: "archived",
            scannedCount: Number(snapshotPayload.scannedCount || 0),
            totalCount: Number(snapshotPayload.totalCount || snapshotPayload.packages.length),
            routes: Array.isArray(snapshotPayload.routes) ? snapshotPayload.routes : [],
            filters: snapshotPayload.filters || {},
            packages: snapshotPayload.packages,
            exportLedger,
            updatedAt: now,
            expiresAt
          },
          $setOnInsert: { createdAt: snapshotPayload.createdAt ? new Date(snapshotPayload.createdAt) : now }
        },
        { upsert: true, new: true }
      );
    }

    if (activePayload && activePayload.sessionId && activePayload.active && Array.isArray(activePayload.packages) && activePayload.packages.length) {
      const sId = String(activePayload.sessionId);
      // Archive any other previously active session for this user
      await BarcodeSession.updateMany(
        { userId: effectiveUserId, status: "active", sessionId: { $ne: sId } },
        { $set: { status: "archived", updatedAt: now } }
      );

      await BarcodeSession.findOneAndUpdate(
        { sessionId: sId },
        {
          $set: {
            userId: effectiveUserId,
            routeName: String(activePayload.routeName || "Active Route"),
            driverName: String(activePayload.driverName || "Driver 1"),
            filename: String(activePayload.filename || "manifest.csv"),
            reason: "Active Session",
            status: "active",
            scannedCount: Number(activePayload.scannedCount || 0),
            totalCount: Number(activePayload.packages.length),
            routes: Array.isArray(activePayload.routes) ? activePayload.routes : [],
            filters: activePayload.filters || {},
            packages: activePayload.packages,
            exportLedger,
            updatedAt: now,
            expiresAt
          },
          $setOnInsert: { createdAt: activePayload.timestamp ? new Date(activePayload.timestamp) : now }
        },
        { upsert: true, new: true }
      );
    } else if (req.body && req.body.archiveActive === true) {
      await BarcodeSession.updateMany(
        { userId: effectiveUserId, status: "active" },
        { $set: { status: "archived", updatedAt: now } }
      );
    }

    return res.json({ ok: true, mongoConnected: true, synced: true, syncedAt: now.toISOString() });
  } catch (err) {
    console.error(outputDate() + "Session sync error: " + err.message);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 5. PUT /api/barcode/preferences
barcodeApi.put("/preferences", async function (req, res) {
  const effectiveUserId = resolveEffectiveUserId(req);
  if (!isMongoReady() || !effectiveUserId) {
    return res.json({ ok: true, mongoConnected: false, saved: false });
  }

  try {
    const body = req.body || {};
    const days = [3, 7, 10].includes(Number(body.defaultRetentionDays)) ? Number(body.defaultRetentionDays) : 3;
    const sortOrder = body.defaultSortOrder === "recent" ? "recent" : "seq";
    const carrierFilter = ["auto", "ontrac", "speedx", "gobolt", "all"].includes(body.carrierFilter) ? body.carrierFilter : "auto";

    const update = {
      userId: effectiveUserId,
      defaultRetentionDays: days,
      carrierFilter,
      soundEnabled: body.soundEnabled !== undefined ? Boolean(body.soundEnabled) : true,
      voiceEnabled: body.voiceEnabled !== undefined ? Boolean(body.voiceEnabled) : false,
      hapticEnabled: body.hapticEnabled !== undefined ? Boolean(body.hapticEnabled) : true,
      defaultSortOrder: sortOrder,
      updatedAt: new Date()
    };
    if (body.zoneConfig && typeof body.zoneConfig === "object") {
      update.zoneConfig = body.zoneConfig;
    }

    const prefs = await BarcodeUserPrefs.findOneAndUpdate(
      { userId: effectiveUserId },
      { $set: update },
      { upsert: true, new: true }
    ).lean();

    // Refresh expiresAt on non-expired sessions to honor updated retention setting
    const newExpiry = new Date(Date.now() + days * 24 * 3600 * 1000);
    await BarcodeSession.updateMany(
      { userId: effectiveUserId, expiresAt: { $gt: new Date() } },
      { $set: { expiresAt: newExpiry } }
    );

    return res.json({ ok: true, mongoConnected: true, saved: true, prefs });
  } catch (err) {
    console.error(outputDate() + "Preferences save error: " + err.message);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// Mount Sync & SSO Router at /api/barcode AND APP_DIRECTORY/api/barcode (and /barcode/api/barcode)
app.use("/api/barcode", barcodeApi);
if (APP_DIRECTORY && APP_DIRECTORY !== "/api/barcode") {
  app.use(APP_DIRECTORY + "/api/barcode", barcodeApi);
}
app.use("/barcode/api/barcode", barcodeApi);

/* ==========================================================================
   Page & Legacy Business Logic Routes
   ========================================================================== */

function renderHomeView(req, res, trackingVal) {
  res.render("home.ejs", {
    body: new Body("Home", "", ""),
    tracking: trackingVal || null,
    acedUser: req.acedUser || null,
    hubUrl: ACED_HUB_URL
  });
}

app.route(APP_DIRECTORY + "/").get(function (req, res) {
  renderHomeView(req, res, null);
});

if (APP_DIRECTORY !== "/barcode") {
  app.route("/barcode").get(function (req, res) {
    renderHomeView(req, res, null);
  });
}

app.route(APP_DIRECTORY + "/track/:tnumber").get(function (req, res) {
  renderHomeView(req, res, req.params.tnumber || null);
});

app.route(APP_DIRECTORY + "/findBrand/:tracking").get(function (req, res) {
  let tracking = req.params.tracking.substring(0, 7);

  if (!isMongoReady()) {
    if (Array.isArray(allBrands) && allBrands.length) {
      const fallback = allBrands.filter(function (brand) {
        return Array.isArray(brand.trackingPrefixes) && brand.trackingPrefixes.includes(tracking);
      });
      return res.send(fallback);
    }
    return res.send([]);
  }

  Brand.find({ trackingPrefixes: tracking }, "-__v", function (err, foundItem) {
    if (!err) {
      res.send(foundItem);
    } else {
      res.send("error");
    }
  });
});

process.on("unhandledRejection", function (reason) {
  console.error(outputDate() + "Unhandled promise rejection:", reason);
});

process.on("uncaughtException", function (err) {
  console.error(outputDate() + "Uncaught exception:", err);
});

startServerWithFallback(BASE_PORT, MAX_PORT_RETRIES);

/* ==========================================================================
   Helper Functions
   ========================================================================== */

async function cacheBrands() {
  if (Date.now() - cacheTime < CACHE_TTL_MS && allBrands) {
    return allBrands;
  }

  if (!isMongoReady()) {
    return allBrands || [];
  }

  try {
    allBrands = await Brand.find({}, "-__v").maxTimeMS(5000);
    stringBrands = JSON.stringify(allBrands);
    cacheTime = Date.now();
    await fsp.mkdir(tempFilePath, { recursive: true });
    await fsp.writeFile(path.join(tempFilePath, "brands.txt"), stringBrands);
    console.error(outputDate() + "Brands cache refreshed.");
    return allBrands;
  } catch (err) {
    console.error(outputDate() + "Failed to refresh brands cache: " + err.message);
    return allBrands || [];
  }
}

async function keepAlive() {
  const interval = 3600000;
  let count = 1;
  console.error(outputDate() + "Keep Alive Service Initiated, [Interval: " + interval / 60000 + " mins]");
  setInterval(function () {
    console.log(outputDate() + "Keep Alive Ping: " + count++);
  }, interval);
}

async function clearTempFolder() {
  try {
    const files = await fsp.readdir(tempFilePath);
    const removable = files.filter(function (file) {
      return file.startsWith("R4M") || file.startsWith("RW") || file === "brands.txt";
    });

    await Promise.all(
      removable.map(function (file) {
        return fsp.unlink(path.join(tempFilePath, file));
      })
    );
    console.error(outputDate() + "Temp folder cleanup complete.");
  } catch (err) {
    if (err.code !== "ENOENT") {
      console.error(outputDate() + "Failed to clear temp folder: " + err.message);
    }
  }
}

async function startServerWithFallback(startPort, maxRetries) {
  const maxPort = startPort + maxRetries;
  portfinder.basePort = startPort;
  portfinder.highestPort = maxPort;

  let selectedPort;
  try {
    selectedPort = await portfinder.getPortPromise();
  } catch (err) {
    console.error(outputDate() + "No free port found between " + startPort + " and " + maxPort + ".");
    process.exit(1);
    return;
  }

  if (selectedPort !== startPort) {
    console.error(outputDate() + "Port " + startPort + " is busy. Switching to port " + selectedPort + ".");
  }

  const server = app.listen(selectedPort, async function () {
    console.error(outputDate() + "Barcode is live on port " + selectedPort);
    keepAlive();
    await clearTempFolder();
    await cacheBrands();
    setInterval(function () {
      cacheBrands();
    }, CACHE_TTL_MS);
  });

  server.on("error", function (err) {
    if (err.code === "EADDRINUSE" && selectedPort < maxPort) {
      startServerWithFallback(selectedPort + 1, maxPort - (selectedPort + 1));
      return;
    }
    console.error(outputDate() + "Server startup error: " + err.message);
    process.exit(1);
  });
}

function outputDate() {
  return new Date().toLocaleString() + " >> ";
}

function Body(title, error, message) {
  this.title = title;
  this.error = error;
  this.message = message;
  this.domain = APP_DIRECTORY;
  this.publicFolder = PUBLIC_FOLDER;
  this.publicFiles = PUBLIC_FILES;
}
