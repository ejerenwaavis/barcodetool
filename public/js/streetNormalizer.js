(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StreetNormalizer = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_ZONES = [
    { id: 'zone_a', label: 'Zone A', name: 'Zone A', shortLabel: 'A', color: '#ec4899', driverName: '', isRemainderZone: false, streets: [], rules: { stopRanges: [], streets: [] } },
    { id: 'zone_b', label: 'Zone B', name: 'Zone B', shortLabel: 'B', color: '#8b5cf6', driverName: '', isRemainderZone: false, streets: [], rules: { stopRanges: [], streets: [] } },
    { id: 'zone_c', label: 'Zone C', name: 'Zone C', shortLabel: 'C', color: '#3b82f6', driverName: '', isRemainderZone: false, streets: [], rules: { stopRanges: [], streets: [] } }
  ];

  const SEED_ROUTE_PROFILES = [
    { routeId: '334', routeName: 'Route 334 • Suwanee', dominantZips: ['30024'] },
    { routeId: '336', routeName: 'Route 336 • Cumming', dominantZips: ['30040', '30041'] },
    { routeId: '337', routeName: 'Route 337 • Alpharetta', dominantZips: ['30004', '30005', '30009', '30022'] },
    { routeId: 'default', routeName: 'General Route', dominantZips: [] }
  ];

  const US_STATES = new Set([
    'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
    'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
    'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
    'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
    'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
    'DC', 'PR', 'VI'
  ]);

  const SUFFIX_MAP = {
    STREET: 'ST',
    STR: 'ST',
    ST: 'ST',
    DRIVE: 'DR',
    DRV: 'DR',
    DR: 'DR',
    LANE: 'LN',
    LN: 'LN',
    ROAD: 'RD',
    RD: 'RD',
    COURT: 'CT',
    CRT: 'CT',
    CT: 'CT',
    CIRCLE: 'CIR',
    CIRC: 'CIR',
    CIR: 'CIR',
    PARKWAY: 'PKWY',
    PKY: 'PKWY',
    PKWY: 'PKWY',
    TRAIL: 'TRL',
    TRL: 'TRL',
    BOULEVARD: 'BLVD',
    BLVD: 'BLVD',
    AVENUE: 'AVE',
    AVE: 'AVE',
    AV: 'AVE',
    PLACE: 'PL',
    PL: 'PL',
    WAY: 'WAY',
    TERRACE: 'TER',
    TER: 'TER',
    HIGHWAY: 'HWY',
    HWY: 'HWY',
    ALLEY: 'ALY',
    ALY: 'ALY',
    COVE: 'CV',
    CV: 'CV',
    CROSSING: 'XING',
    XING: 'XING',
    PASS: 'PASS',
    PATH: 'PATH',
    PIKE: 'PIKE',
    PLAZA: 'PLZ',
    PLZ: 'PLZ',
    POINT: 'PT',
    PT: 'PT',
    RIDGE: 'RDG',
    RDG: 'RDG',
    RUN: 'RUN',
    SQUARE: 'SQ',
    SQ: 'SQ',
    TRACE: 'TRCE',
    TRCE: 'TRCE',
    VIEW: 'VW',
    VW: 'VW',
    WALK: 'WALK',
    LOOP: 'LOOP'
  };

  /* ------------------------------------------------------------------------
     1. Scanner Format Locking (2D Only vs 1D Only vs All)
     ------------------------------------------------------------------------ */

  const SCANNER_FORMAT_PROFILES = {
    '2d': {
      barcodeDetector: ['pdf417', 'qr_code', 'data_matrix', 'aztec', 'maxicode'],
      zxing: ['PDF_417', 'QR_CODE', 'DATA_MATRIX', 'AZTEC', 'MAXICODE']
    },
    '1d': {
      barcodeDetector: ['code_128', 'code_39', 'itf', 'upc_a', 'ean_13'],
      zxing: ['CODE_128', 'CODE_39', 'ITF', 'UPC_A', 'EAN_13']
    },
    'all': {
      barcodeDetector: ['pdf417', 'qr_code', 'data_matrix', 'aztec', 'maxicode', 'code_128', 'code_39', 'itf', 'upc_a', 'ean_13'],
      zxing: ['PDF_417', 'QR_CODE', 'DATA_MATRIX', 'AZTEC', 'MAXICODE', 'CODE_128', 'CODE_39', 'ITF', 'UPC_A', 'EAN_13']
    }
  };

  const FORMAT_TOKENS_2D = new Set(['pdf417', 'pdf_417', 'qr_code', 'qrcode', 'qr', 'data_matrix', 'datamatrix', 'aztec', 'maxicode']);
  const FORMAT_TOKENS_1D = new Set(['code_128', 'code128', 'code_39', 'code39', 'code_93', 'code93', 'itf', 'ean_13', 'ean13', 'ean_8', 'ean8', 'upc_a', 'upca', 'upc_e', 'upce', 'codabar', 'rss_14', 'rss_expanded']);

  function normalizeScannerFormatMode(mode) {
    const m = String(mode || '').toLowerCase().trim();
    if (m === '1d' || m === '1d_only') return '1d';
    if (m === 'all' || m === 'both') return 'all';
    return '2d';
  }

  function getScannerFormats(formatMode) {
    const mode = normalizeScannerFormatMode(formatMode);
    return SCANNER_FORMAT_PROFILES[mode] || SCANNER_FORMAT_PROFILES['2d'];
  }

  function resolveZxingFormatName(rawFormat, zxingGlobal) {
    if (rawFormat === null || rawFormat === undefined || rawFormat === '') return '';
    if (typeof rawFormat === 'string' && !/^\d+$/.test(rawFormat)) {
      return rawFormat.toLowerCase().trim();
    }
    const num = Number(rawFormat);
    const zx = zxingGlobal || (typeof ZXing !== 'undefined' ? ZXing : null);
    if (Number.isFinite(num) && zx && zx.BarcodeFormat) {
      const keys = Object.keys(zx.BarcodeFormat);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (zx.BarcodeFormat[k] === num && isNaN(Number(k))) {
          return k.toLowerCase();
        }
      }
    }
    return String(rawFormat).toLowerCase().trim();
  }

  /**
   * Post-decode guard ensuring 1D codes never slip through when 2D Only is active (and vice versa),
   * even if a browser's native BarcodeDetector ignores constructor format filters.
   */
  function isDetectedFormatAllowed(detectedFormat, formatMode, zxingGlobal) {
    const mode = normalizeScannerFormatMode(formatMode);
    if (mode === 'all') return true;
    const fmt = resolveZxingFormatName(detectedFormat, zxingGlobal);
    if (!fmt) return true;
    if (mode === '2d') {
      if (FORMAT_TOKENS_1D.has(fmt)) return false;
      if (FORMAT_TOKENS_2D.has(fmt)) return true;
      return !(/128|39|93|ean|upc|itf|codabar/i.test(fmt));
    }
    if (mode === '1d') {
      if (FORMAT_TOKENS_2D.has(fmt)) return false;
      if (FORMAT_TOKENS_1D.has(fmt)) return true;
      return !(/pdf|qr|matrix|aztec|maxi/i.test(fmt));
    }
    return true;
  }

  /* ------------------------------------------------------------------------
     2. Address Normalizer & Spatial Slotting Engine
     ------------------------------------------------------------------------ */

  function normalizeStreetAddress(addressLine1) {
    const raw = String(addressLine1 || '').trim();
    if (!raw) {
      return { houseNumber: null, normalizedStreet: '' };
    }

    let line = raw.split(',')[0].trim();
    if (line.includes('.')) {
      const periodParts = line.split('.');
      if (periodParts.length >= 3 && /\d{5}/.test(periodParts[periodParts.length - 1])) {
        line = periodParts[0].trim();
      }
    }

    let upper = line.toUpperCase().replace(/[.,;:'"()]+/g, ' ').replace(/\s+/g, ' ').trim();

    let houseNumber = null;
    const houseMatch = upper.match(/^(\d+)(?:[A-Z]|-[A-Z0-9]+)?\s+(.*)$/);
    if (houseMatch) {
      houseNumber = parseInt(houseMatch[1], 10);
      upper = houseMatch[2].trim();
    }

    upper = upper
      .replace(/\s+(?:APT|APARTMENT|STE|SUITE|UNIT|BLDG|BUILDING|FL|FLOOR|RM|ROOM|LOT|TRLR)\b.*$/i, '')
      .replace(/\s+#.*$/, '')
      .replace(/[^A-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!upper) {
      return { houseNumber, normalizedStreet: '' };
    }

    const tokens = upper.split(' ').filter(Boolean);
    const DIRECTIONALS = new Set(['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW']);

    if (tokens.length >= 2) {
      const last = tokens[tokens.length - 1];
      if (SUFFIX_MAP[last]) {
        tokens[tokens.length - 1] = SUFFIX_MAP[last];
      } else if (DIRECTIONALS.has(last) && tokens.length >= 3) {
        const prev = tokens[tokens.length - 2];
        if (SUFFIX_MAP[prev]) {
          tokens[tokens.length - 2] = SUFFIX_MAP[prev];
        }
      }
    } else if (tokens.length === 1 && SUFFIX_MAP[tokens[0]]) {
      tokens[0] = SUFFIX_MAP[tokens[0]];
    }

    return {
      houseNumber: Number.isFinite(houseNumber) ? houseNumber : null,
      normalizedStreet: tokens.join(' ').trim()
    };
  }

  function normalizeZonesArray(rawZonesInput) {
    const palette = ['#ec4899', '#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444'];
    const rawZones = Array.isArray(rawZonesInput) && rawZonesInput.length > 0
      ? rawZonesInput
      : JSON.parse(JSON.stringify(DEFAULT_ZONES));

    const zones = [];
    let remainderClaimed = false;

    rawZones.forEach((z, idx) => {
      if (!z || typeof z !== 'object') return;
      const letter = String.fromCharCode(65 + (idx % 26));
      const rawTitle = String(z.name || z.label || ('Zone ' + letter)).trim() || ('Zone ' + letter);
      const shortMatch = rawTitle.match(/^Zone\s+([A-Z0-9]{1,3})$/i);
      const shortLabel = String(z.shortLabel || (shortMatch ? shortMatch[1].toUpperCase() : rawTitle.slice(0, 3).toUpperCase())).trim();

      const combinedRawStreets = []
        .concat(z.rules && Array.isArray(z.rules.streets) ? z.rules.streets : [])
        .concat(Array.isArray(z.streets) ? z.streets : []);

      const dedupedStreets = [];
      const seen = new Set();
      combinedRawStreets.forEach((st) => {
        const norm = normalizeStreetAddress(st).normalizedStreet || String(st || '').toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
        if (norm && !seen.has(norm)) {
          seen.add(norm);
          dedupedStreets.push(norm);
        }
      });

      const rawRanges = (z.rules && Array.isArray(z.rules.stopRanges))
        ? z.rules.stopRanges
        : (Array.isArray(z.stopRanges) ? z.stopRanges : []);
      const cleanRanges = [];
      rawRanges.forEach((r) => {
        if (!r || typeof r !== 'object') return;
        const s = parseInt(r.start, 10);
        const e = parseInt(r.end, 10);
        if (Number.isFinite(s) && Number.isFinite(e)) {
          cleanRanges.push({ start: Math.min(s, e), end: Math.max(s, e) });
        }
      });

      let isRem = Boolean(z.isRemainderZone);
      if (isRem) {
        if (remainderClaimed) isRem = false;
        else remainderClaimed = true;
      }

      const rawId = String(z.id || ('zone_' + letter.toLowerCase())).trim();
      zones.push({
        id: rawId,
        label: rawTitle,
        name: rawTitle,
        shortLabel,
        color: String(z.color || palette[idx % palette.length]),
        driverName: String(z.driverName || '').trim(),
        isRemainderZone: isRem,
        streets: dedupedStreets,
        stopRanges: cleanRanges,
        rules: {
          stopRanges: cleanRanges.map(r => ({ start: r.start, end: r.end })),
          streets: dedupedStreets.slice()
        }
      });
    });

    return zones.length ? zones : normalizeZonesArray(DEFAULT_ZONES);
  }

  function normalizeRouteProfileObject(rawProfile, fallbackId) {
    const p = (rawProfile && typeof rawProfile === 'object') ? rawProfile : {};
    const routeId = String(p.routeId || fallbackId || 'default').trim() || 'default';
    const routeName = String(p.routeName || (routeId === 'default' ? 'General Route' : ('Route ' + routeId))).trim();
    const dominantZips = Array.from(new Set(
      (Array.isArray(p.dominantZips) ? p.dominantZips : [])
        .map(z => String(z || '').trim().slice(0, 5))
        .filter(z => /^\d{5}$/.test(z))
    ));
    return {
      routeId,
      routeName,
      dominantZips,
      zones: normalizeZonesArray(p.zones),
      updatedAt: p.updatedAt || new Date().toISOString()
    };
  }

  function ensureZoneConfig(rawCfg, internalOpts) {
    const cfg = (rawCfg && typeof rawCfg === 'object') ? rawCfg : {};
    const opts = internalOpts || {};
    const outlierGapThreshold = Number.isFinite(Number(cfg.outlierGapThreshold)) ? Number(cfg.outlierGapThreshold) : 15;

    const profilesMap = {};
    // 1. Seed defaults first
    SEED_ROUTE_PROFILES.forEach((seed) => {
      profilesMap[seed.routeId] = normalizeRouteProfileObject({
        routeId: seed.routeId,
        routeName: seed.routeName,
        dominantZips: seed.dominantZips,
        zones: JSON.parse(JSON.stringify(DEFAULT_ZONES)),
        updatedAt: cfg.updatedAt || new Date().toISOString()
      }, seed.routeId);
    });

    // 2. Load any saved routeProfiles from cfg.routeProfiles (supports Object map or Array)
    const hadSavedProfiles = Boolean(cfg.routeProfiles && (
      Array.isArray(cfg.routeProfiles) ? cfg.routeProfiles.length > 0 : Object.keys(cfg.routeProfiles).length > 0
    ));
    if (Array.isArray(cfg.routeProfiles)) {
      cfg.routeProfiles.forEach((rp) => {
        if (rp && rp.routeId) {
          profilesMap[String(rp.routeId)] = normalizeRouteProfileObject(rp, rp.routeId);
        }
      });
    } else if (cfg.routeProfiles && typeof cfg.routeProfiles === 'object') {
      Object.keys(cfg.routeProfiles).forEach((k) => {
        const rp = cfg.routeProfiles[k];
        if (rp && typeof rp === 'object') {
          const rid = String(rp.routeId || k).trim();
          profilesMap[rid] = normalizeRouteProfileObject(rp, rid);
        }
      });
    }

    let activeRouteId = String(cfg.activeRouteId || '').trim();
    if (!activeRouteId || !profilesMap[activeRouteId]) {
      activeRouteId = profilesMap['334'] ? '334' : 'default';
    }

    // 3. Synchronize top-level `zones` <-> `routeProfiles[activeRouteId].zones`
    const hasTopZones = Array.isArray(cfg.zones) && cfg.zones.length > 0;
    let activeZones;
    if (opts.loadFromActiveProfile) {
      activeZones = normalizeZonesArray(profilesMap[activeRouteId].zones);
    } else if (hasTopZones) {
      activeZones = normalizeZonesArray(cfg.zones);
      // Migrate legacy global zones (if routeProfiles didn't exist yet) or sync active edits into activeRouteId
      if (!hadSavedProfiles) {
        const targetMigId = String(cfg.activeRouteId || '334');
        if (!profilesMap[targetMigId]) {
          profilesMap[targetMigId] = normalizeRouteProfileObject({ routeId: targetMigId, zones: activeZones }, targetMigId);
        } else {
          profilesMap[targetMigId].zones = JSON.parse(JSON.stringify(activeZones));
        }
        activeRouteId = targetMigId;
      } else {
        profilesMap[activeRouteId].zones = JSON.parse(JSON.stringify(activeZones));
        profilesMap[activeRouteId].updatedAt = new Date().toISOString();
      }
    } else {
      activeZones = normalizeZonesArray(profilesMap[activeRouteId].zones);
    }

    profilesMap[activeRouteId].zones = JSON.parse(JSON.stringify(activeZones));

    return {
      outlierGapThreshold,
      activeRouteId,
      routeProfiles: profilesMap,
      zones: activeZones
    };
  }

  function switchActiveRouteProfile(rawCfg, nextRouteId) {
    const current = ensureZoneConfig(rawCfg);
    const targetId = String(nextRouteId || '').trim();
    if (!targetId || !current.routeProfiles[targetId]) {
      return current;
    }
    const nextRaw = Object.assign({}, current, {
      activeRouteId: targetId,
      zones: JSON.parse(JSON.stringify(current.routeProfiles[targetId].zones))
    });
    return ensureZoneConfig(nextRaw, { loadFromActiveProfile: true });
  }

  function upsertRouteProfile(rawCfg, profileInput, makeActive) {
    const current = ensureZoneConfig(rawCfg);
    const normProf = normalizeRouteProfileObject(profileInput, profileInput && profileInput.routeId);
    const nextProfiles = Object.assign({}, current.routeProfiles, {
      [normProf.routeId]: normProf
    });
    const nextActiveId = makeActive !== false ? normProf.routeId : current.activeRouteId;
    return ensureZoneConfig({
      outlierGapThreshold: current.outlierGapThreshold,
      activeRouteId: nextActiveId,
      routeProfiles: nextProfiles,
      zones: JSON.parse(JSON.stringify(nextProfiles[nextActiveId].zones))
    }, { loadFromActiveProfile: true });
  }

  function detectRouteProfileForManifest(packages, filename, rawCfg) {
    const current = ensureZoneConfig(rawCfg);
    const list = Array.isArray(packages) ? packages : [];
    const fname = String(filename || '').trim();

    // 1. Tally explicit route numbers, dominant ZIPs, and dominant City
    const routeCounts = {};
    const zipCounts = {};
    const cityCounts = {};

    list.forEach((p) => {
      if (!p || typeof p !== 'object') return;
      const rRaw = String(p.route || '').trim();
      if (rRaw) {
        const rm = rRaw.match(/(?:route|rte|rt|r)?[\s\-_#]*(\d{2,4}[A-Z]?)\b/i);
        const key = rm ? rm[1].toUpperCase() : rRaw.toUpperCase();
        if (key && key.length <= 10) routeCounts[key] = (routeCounts[key] || 0) + 1;
      }
      const z = String(p.zip || '').trim().slice(0, 5);
      if (/^\d{5}$/.test(z)) {
        zipCounts[z] = (zipCounts[z] || 0) + 1;
      }
      const c = String(p.city || '').trim().toUpperCase();
      if (c && c.length >= 2) {
        cityCounts[c] = (cityCounts[c] || 0) + 1;
      }
    });

    let explicitRouteId = '';
    const sortedRoutes = Object.keys(routeCounts).sort((a, b) => routeCounts[b] - routeCounts[a]);
    if (sortedRoutes.length > 0) {
      explicitRouteId = sortedRoutes[0];
    } else if (fname) {
      const fm = fname.match(/(?:route|rte|rt)[\s\-_#]*(\d{2,4}[A-Z]?)/i) || fname.match(/\b(3\d{2})\b/);
      if (fm && fm[1]) explicitRouteId = fm[1].toUpperCase();
    }

    const sortedZips = Object.keys(zipCounts).sort((a, b) => zipCounts[b] - zipCounts[a]);
    const topZips = sortedZips.slice(0, 3);
    const primaryZip = topZips[0] || '';

    const sortedCities = Object.keys(cityCounts).sort((a, b) => cityCounts[b] - cityCounts[a]);
    const rawCity = sortedCities[0] || '';
    const titleCity = rawCity
      ? rawCity.toLowerCase().replace(/\b[a-z]/g, ch => ch.toUpperCase())
      : '';

    const profiles = current.routeProfiles || {};

    // Match 1: Exact routeId match in saved profiles
    if (explicitRouteId && profiles[explicitRouteId]) {
      const updatedProf = Object.assign({}, profiles[explicitRouteId]);
      if (primaryZip && !updatedProf.dominantZips.includes(primaryZip)) {
        updatedProf.dominantZips = Array.from(new Set([primaryZip].concat(updatedProf.dominantZips)));
      }
      const nextCfg = upsertRouteProfile(current, updatedProf, true);
      return { nextConfig: nextCfg, matchedRouteId: explicitRouteId, createdNew: false };
    }

    // Match 2: Dominant ZIP match in saved profiles
    if (primaryZip) {
      const zipMatchedId = Object.keys(profiles).find(rid => {
        const dz = profiles[rid] && profiles[rid].dominantZips;
        return Array.isArray(dz) && dz.includes(primaryZip);
      });
      if (zipMatchedId) {
        return {
          nextConfig: switchActiveRouteProfile(current, zipMatchedId),
          matchedRouteId: zipMatchedId,
          createdNew: false
        };
      }
    }

    // Match 3: Auto-create isolated profile if an explicit new Route ID or distinct ZIP+City was detected
    if (explicitRouteId || primaryZip) {
      const newId = explicitRouteId || ('zip_' + primaryZip);
      const newName = explicitRouteId
        ? ('Route ' + explicitRouteId + (titleCity ? (' • ' + titleCity) : (primaryZip ? (' • ' + primaryZip) : '')))
        : ((titleCity ? (titleCity + ' • ') : 'Zone ') + primaryZip);
      const nextCfg = upsertRouteProfile(current, {
        routeId: newId,
        routeName: newName,
        dominantZips: topZips,
        zones: JSON.parse(JSON.stringify(DEFAULT_ZONES)),
        updatedAt: new Date().toISOString()
      }, true);
      return { nextConfig: nextCfg, matchedRouteId: newId, createdNew: true };
    }

    return { nextConfig: current, matchedRouteId: current.activeRouteId, createdNew: false };
  }

  function parseSeqNoParts(rawSeq) {
    const rawStr = String(rawSeq === null || rawSeq === undefined ? '' : rawSeq).trim();
    if (!rawStr || rawStr === '?' || rawStr === '--') {
      return {
        rawSeqLabel: rawStr || '?',
        baseStopNum: Number.POSITIVE_INFINITY,
        subStopNum: 0,
        isDecimalAddition: false,
        numericSeq: Number.POSITIVE_INFINITY
      };
    }

    const dotIdx = rawStr.indexOf('.');
    if (dotIdx !== -1) {
      const basePart = rawStr.slice(0, dotIdx).replace(/[^\d-]/g, '');
      const subPart = rawStr.slice(dotIdx + 1).replace(/[^\d]/g, '');
      const baseStopNum = parseInt(basePart, 10);
      const subStopNum = subPart ? parseInt(subPart, 10) : 0;
      const isDecimalAddition = Number.isFinite(baseStopNum) && subPart.length > 0 && subStopNum > 0;
      const numericSeq = Number.isFinite(baseStopNum)
        ? (baseStopNum + (subStopNum / 10000))
        : Number.POSITIVE_INFINITY;
      return {
        rawSeqLabel: rawStr,
        baseStopNum: Number.isFinite(baseStopNum) ? baseStopNum : Number.POSITIVE_INFINITY,
        subStopNum: Number.isFinite(subStopNum) ? subStopNum : 0,
        isDecimalAddition,
        numericSeq
      };
    }

    const baseNum = parseInt(rawStr.replace(/[^\d-]/g, ''), 10);
    const validBase = Number.isFinite(baseNum) ? baseNum : Number.POSITIVE_INFINITY;
    return {
      rawSeqLabel: rawStr,
      baseStopNum: validBase,
      subStopNum: 0,
      isDecimalAddition: false,
      numericSeq: validBase
    };
  }

  function computeSpatialSlotting(packages, zoneConfig, options) {
    const list = Array.isArray(packages) ? packages : [];
    const cfg = ensureZoneConfig(zoneConfig);
    const zones = cfg.zones;
    const opts = options || {};

    let remainderZone = null;
    if (opts.remainderZoneId) {
      remainderZone = zones.find(z => z.id === opts.remainderZoneId) || null;
    }
    if (!remainderZone) {
      remainderZone = zones.find(z => z.isRemainderZone) || null;
    }

    const streetToZones = new Map();
    zones.forEach((z) => {
      if (!z || !z.id) return;
      const streets = (z.rules && Array.isArray(z.rules.streets) && z.rules.streets.length)
        ? z.rules.streets
        : (Array.isArray(z.streets) ? z.streets : []);
      streets.forEach((st, idx) => {
        const norm = normalizeStreetAddress(st).normalizedStreet || String(st).toUpperCase().trim();
        if (!norm) return;
        if (!streetToZones.has(norm)) streetToZones.set(norm, []);
        streetToZones.get(norm).push({ zone: z, index: idx });
      });
    });

    function findZoneByStopRangeRule(baseStop) {
      if (!Number.isFinite(baseStop)) return null;
      for (let i = 0; i < zones.length; i++) {
        const z = zones[i];
        const ranges = (z && z.rules && Array.isArray(z.rules.stopRanges))
          ? z.rules.stopRanges
          : (Array.isArray(z && z.stopRanges) ? z.stopRanges : []);
        for (let j = 0; j < ranges.length; j++) {
          const r = ranges[j];
          if (r && Number.isFinite(r.start) && Number.isFinite(r.end) && baseStop >= r.start && baseStop <= r.end) {
            return z;
          }
        }
      }
      return null;
    }

    list.forEach((pkg, idx) => {
      const addrForParse = pkg.addressLine1 || pkg.primaryAddr || pkg.address || '';
      const parsedAddr = normalizeStreetAddress(addrForParse);
      const seqParts = parseSeqNoParts(pkg.seq);

      pkg.houseNumber = parsedAddr.houseNumber;
      pkg.normalizedStreet = parsedAddr.normalizedStreet;
      pkg.rawSeqLabel = seqParts.rawSeqLabel;
      pkg.baseStopNum = seqParts.baseStopNum;
      pkg.subStopNum = seqParts.subStopNum;
      pkg.isDecimalAddition = seqParts.isDecimalAddition;
      pkg.numericSeq = seqParts.numericSeq;
      pkg.assignedViaRemainder = false;
      pkg.slottedNearStop = null;
      if (pkg.origIndex === undefined) pkg.origIndex = idx;
    });

    const integerStopsByStreet = new Map();
    const integerStopsByZoneStreet = new Map();

    list.forEach((pkg) => {
      if (pkg.isDecimalAddition) return;

      pkg.slotAnchorSeq = null;
      pkg.slottedNearStop = null;
      pkg.slotBadge = '';
      pkg.slotType = 'base';
      pkg.effectiveOrderKey = Number.isFinite(pkg.baseStopNum)
        ? pkg.baseStopNum
        : (999999 + (pkg.origIndex || 0));

      const streetMatches = pkg.normalizedStreet ? (streetToZones.get(pkg.normalizedStreet) || []) : [];
      const rangeZone = streetMatches.length === 0 ? findZoneByStopRangeRule(pkg.baseStopNum) : null;

      if (streetMatches.length >= 1) {
        pkg.assignedZoneId = streetMatches[0].zone.id;
        pkg.assignedViaRemainder = false;
      } else if (rangeZone) {
        pkg.assignedZoneId = rangeZone.id;
        pkg.assignedViaRemainder = false;
      } else if (remainderZone) {
        pkg.assignedZoneId = remainderZone.id;
        pkg.assignedViaRemainder = true;
      } else {
        pkg.assignedZoneId = 'unassigned';
        pkg.assignedViaRemainder = false;
      }

      if (pkg.normalizedStreet && Number.isFinite(pkg.baseStopNum)) {
        if (!integerStopsByStreet.has(pkg.normalizedStreet)) {
          integerStopsByStreet.set(pkg.normalizedStreet, []);
        }
        integerStopsByStreet.get(pkg.normalizedStreet).push(pkg);
      }
    });

    list.forEach((pkg) => {
      if (pkg.isDecimalAddition || !pkg.normalizedStreet) return;
      const streetMatches = streetToZones.get(pkg.normalizedStreet) || [];
      if (streetMatches.length <= 1) return;

      const siblings = integerStopsByStreet.get(pkg.normalizedStreet) || [];
      let bestZoneId = streetMatches[0].zone.id;
      if (pkg.houseNumber !== null) {
        let bestDist = Infinity;
        streetMatches.forEach(({ zone }) => {
          const zoneSibs = siblings.filter(s => s !== pkg && s.houseNumber !== null && s.assignedZoneId === zone.id);
          zoneSibs.forEach(s => {
            const dist = Math.abs(pkg.houseNumber - s.houseNumber);
            if (dist < bestDist) {
              bestDist = dist;
              bestZoneId = zone.id;
            }
          });
        });
      }
      pkg.assignedZoneId = bestZoneId;
    });

    list.forEach((pkg) => {
      if (pkg.isDecimalAddition || !pkg.normalizedStreet || !pkg.assignedZoneId || pkg.assignedZoneId === 'unassigned') return;
      const key = pkg.assignedZoneId + '|' + pkg.normalizedStreet;
      if (!integerStopsByZoneStreet.has(key)) integerStopsByZoneStreet.set(key, []);
      integerStopsByZoneStreet.get(key).push(pkg);
    });

    function pickClosestAnchor(candidates, targetPkg) {
      if (!candidates || !candidates.length) return null;
      if (candidates.length === 1) return candidates[0];
      let best = candidates[0];
      let bestScore = Infinity;
      candidates.forEach(c => {
        let score;
        if (targetPkg.houseNumber !== null && c.houseNumber !== null) {
          score = Math.abs(targetPkg.houseNumber - c.houseNumber);
        } else {
          score = Math.abs((targetPkg.baseStopNum || 0) - (c.baseStopNum || 0));
        }
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
      });
      return best;
    }

    const anchorCounters = new Map();
    function nextFractionalOffset(bucketKey) {
      const nextRank = (anchorCounters.get(bucketKey) || 0) + 1;
      anchorCounters.set(bucketKey, nextRank);
      return Math.min(nextRank * 0.001, 0.489);
    }

    const decimalStops = list
      .filter(p => p.isDecimalAddition)
      .sort((a, b) => {
        const na = Number.isFinite(a.numericSeq) ? a.numericSeq : 999999;
        const nb = Number.isFinite(b.numericSeq) ? b.numericSeq : 999999;
        if (na !== nb) return na - nb;
        return (a.origIndex || 0) - (b.origIndex || 0);
      });

    const firstUnanchoredDecimalByStreet = new Map();

    decimalStops.forEach((pkg) => {
      const sameStreetCandidates = pkg.normalizedStreet ? (integerStopsByStreet.get(pkg.normalizedStreet) || []) : [];
      const nearestSameStreet = pickClosestAnchor(sameStreetCandidates, pkg);

      if (nearestSameStreet && Number.isFinite(nearestSameStreet.baseStopNum)) {
        const offset = nextFractionalOffset('after_' + nearestSameStreet.baseStopNum);
        const movedAcrossStops = !Number.isFinite(pkg.baseStopNum) || Math.abs(pkg.baseStopNum - nearestSameStreet.baseStopNum) > 1;

        pkg.effectiveOrderKey = nearestSameStreet.baseStopNum + offset;
        pkg.assignedZoneId = nearestSameStreet.assignedZoneId || (remainderZone ? remainderZone.id : 'unassigned');
        pkg.assignedViaRemainder = Boolean(nearestSameStreet.assignedViaRemainder);
        pkg.slottedNearStop = nearestSameStreet.rawSeqLabel;

        if (movedAcrossStops) {
          pkg.slotAnchorSeq = nearestSameStreet.rawSeqLabel;
          pkg.slotBadge = 'Slotted → #' + nearestSameStreet.rawSeqLabel;
          pkg.slotType = 'same_street';
        } else {
          pkg.slotAnchorSeq = null;
          pkg.slotBadge = '';
          pkg.slotType = 'natural_decimal';
        }
        return;
      }

      const zoneEntries = pkg.normalizedStreet ? (streetToZones.get(pkg.normalizedStreet) || []) : [];
      if (zoneEntries.length > 0) {
        let precedingAnchor = null;
        let followingAnchor = null;
        let matchedZoneId = zoneEntries[0].zone.id;

        for (const entry of zoneEntries) {
          const z = entry.zone;
          const orderedStreets = Array.isArray(z.streets) ? z.streets : [];

          for (let i = entry.index - 1; i >= 0; i--) {
            const prevNorm = normalizeStreetAddress(orderedStreets[i]).normalizedStreet || String(orderedStreets[i]).toUpperCase().trim();
            if (!prevNorm) continue;
            const prevCandidates = integerStopsByZoneStreet.get(z.id + '|' + prevNorm) || integerStopsByStreet.get(prevNorm) || [];
            if (prevCandidates.length > 0) {
              const sortedPrev = [...prevCandidates].sort((a, b) => a.baseStopNum - b.baseStopNum);
              precedingAnchor = sortedPrev[sortedPrev.length - 1];
              matchedZoneId = z.id;
              break;
            }
          }
          if (precedingAnchor) break;

          for (let i = entry.index + 1; i < orderedStreets.length; i++) {
            const nextNorm = normalizeStreetAddress(orderedStreets[i]).normalizedStreet || String(orderedStreets[i]).toUpperCase().trim();
            if (!nextNorm) continue;
            const nextCandidates = integerStopsByZoneStreet.get(z.id + '|' + nextNorm) || integerStopsByStreet.get(nextNorm) || [];
            if (nextCandidates.length > 0) {
              const sortedNext = [...nextCandidates].sort((a, b) => a.baseStopNum - b.baseStopNum);
              followingAnchor = sortedNext[0];
              matchedZoneId = z.id;
              break;
            }
          }
          if (followingAnchor) break;
        }

        if (precedingAnchor && Number.isFinite(precedingAnchor.baseStopNum)) {
          const offset = nextFractionalOffset('after_' + precedingAnchor.baseStopNum);
          pkg.slotAnchorSeq = precedingAnchor.rawSeqLabel;
          pkg.slottedNearStop = precedingAnchor.rawSeqLabel;
          pkg.effectiveOrderKey = precedingAnchor.baseStopNum + offset;
          pkg.assignedZoneId = matchedZoneId;
          pkg.assignedViaRemainder = false;
          pkg.slotBadge = 'After #' + precedingAnchor.rawSeqLabel + ' (Zone Order)';
          pkg.slotType = 'zone_order';
          return;
        }

        if (followingAnchor && Number.isFinite(followingAnchor.baseStopNum)) {
          const offset = nextFractionalOffset('before_' + followingAnchor.baseStopNum);
          pkg.slotAnchorSeq = followingAnchor.rawSeqLabel;
          pkg.slottedNearStop = followingAnchor.rawSeqLabel;
          pkg.effectiveOrderKey = followingAnchor.baseStopNum - 0.5 + offset;
          pkg.assignedZoneId = matchedZoneId;
          pkg.assignedViaRemainder = false;
          pkg.slotBadge = 'Before #' + followingAnchor.rawSeqLabel + ' (Zone Order)';
          pkg.slotType = 'zone_order';
          return;
        }

        pkg.slotAnchorSeq = null;
        pkg.slottedNearStop = null;
        pkg.effectiveOrderKey = Number.isFinite(pkg.numericSeq)
          ? pkg.numericSeq
          : (999999 + (pkg.origIndex || 0));
        pkg.assignedZoneId = matchedZoneId;
        pkg.assignedViaRemainder = false;
        pkg.slotBadge = '';
        pkg.slotType = 'zone_memory';
        return;
      }

      let naturalKey = Number.isFinite(pkg.numericSeq)
        ? pkg.numericSeq
        : (999999 + (pkg.origIndex || 0));

      if (pkg.normalizedStreet) {
        if (firstUnanchoredDecimalByStreet.has(pkg.normalizedStreet)) {
          const leadPkg = firstUnanchoredDecimalByStreet.get(pkg.normalizedStreet);
          const sibOffset = nextFractionalOffset('decsib_' + pkg.normalizedStreet) * 0.01;
          naturalKey = leadPkg.effectiveOrderKey + sibOffset;
          pkg.slotAnchorSeq = leadPkg.rawSeqLabel;
          pkg.slottedNearStop = leadPkg.rawSeqLabel;
        } else {
          firstUnanchoredDecimalByStreet.set(pkg.normalizedStreet, pkg);
          pkg.slotAnchorSeq = null;
        }
      } else {
        pkg.slotAnchorSeq = null;
      }

      pkg.effectiveOrderKey = naturalKey;
      const decRangeZone = findZoneByStopRangeRule(pkg.baseStopNum);

      if (decRangeZone) {
        pkg.assignedZoneId = decRangeZone.id;
        pkg.assignedViaRemainder = false;
        pkg.slotBadge = pkg.slotAnchorSeq ? ('Slotted → #' + pkg.slotAnchorSeq) : '';
        pkg.slotType = pkg.slotAnchorSeq ? 'same_street' : 'stop_range';
      } else if (remainderZone) {
        pkg.assignedZoneId = remainderZone.id;
        pkg.assignedViaRemainder = true;
        pkg.slotBadge = pkg.slotAnchorSeq ? ('Slotted → #' + pkg.slotAnchorSeq) : '';
        pkg.slotType = pkg.slotAnchorSeq ? 'same_street' : 'remainder';
      } else {
        pkg.assignedZoneId = 'unassigned';
        pkg.assignedViaRemainder = false;
        pkg.slotBadge = pkg.slotAnchorSeq ? ('Slotted → #' + pkg.slotAnchorSeq) : 'Needs Zone';
        pkg.slotType = pkg.slotAnchorSeq ? 'same_street' : 'needs_zone';
      }
    });

    // Strict Zero-Silent-Drops Invariant Guard: every package MUST map to an active zone id or 'unassigned' (Unzoned)
    const validZoneIds = new Set(zones.map(z => z.id));
    list.forEach((pkg) => {
      if (!pkg.assignedZoneId || !validZoneIds.has(pkg.assignedZoneId)) {
        pkg.assignedZoneId = 'unassigned';
        pkg.assignedViaRemainder = false;
      }
    });

    return list;
  }

  function computeRouteZoneBreakdown(packages, zoneConfig, options) {
    const list = Array.isArray(packages) ? packages : [];
    const cfg = ensureZoneConfig(zoneConfig);
    computeSpatialSlotting(list, cfg, options);

    const bucketMap = new Map();
    cfg.zones.forEach((z) => {
      bucketMap.set(z.id, {
        id: z.id,
        label: z.label || z.name,
        name: z.name || z.label,
        shortLabel: z.shortLabel,
        color: z.color,
        driverName: z.driverName || '',
        count: 0,
        packages: []
      });
    });

    const unzonedPackages = [];
    list.forEach((pkg) => {
      const zid = pkg && pkg.assignedZoneId;
      if (zid && bucketMap.has(zid)) {
        const b = bucketMap.get(zid);
        b.packages.push(pkg);
        b.count += 1;
      } else {
        if (pkg) pkg.assignedZoneId = 'unassigned';
        unzonedPackages.push(pkg);
      }
    });

    const zoneBuckets = Array.from(bucketMap.values());
    const sumZones = zoneBuckets.reduce((acc, b) => acc + b.count, 0);
    const unzonedCount = unzonedPackages.length;
    const totalCount = list.length;

    return {
      routeId: cfg.activeRouteId,
      routeProfile: (cfg.routeProfiles && cfg.routeProfiles[cfg.activeRouteId]) || null,
      zones: zoneBuckets,
      unzoned: {
        id: 'unassigned',
        label: 'Unzoned',
        name: 'Unzoned',
        count: unzonedCount,
        packages: unzonedPackages
      },
      sumZones,
      unzonedCount,
      totalCount,
      invariantHolds: (sumZones + unzonedCount) === totalCount
    };
  }

  /* ------------------------------------------------------------------------
     3. Carrier Pattern Detection & Robust PDF417 / 2D Shipping Payload Parser
     ------------------------------------------------------------------------ */

  const CARRIER_REGEX = {
    // OnTrac / LaserShip: D100 + 11 digits, 1LS + 10+ word chars, C + 14 digits, LX + word chars, or L[A-Z]{2}\d{8,}
    ontracExact: /^(?:D100\d{11}|1LS[A-Z0-9]{10,24}|C\d{14}|LX[A-Z0-9]{6,24}|L[A-Z]{2}\d{8,20})$/i,
    ontracEmbed: /(?:^|[^A-Z0-9])(D100\d{11}|1LS[A-Z0-9]{10,24}|C\d{14}|LX[A-Z0-9]{6,24}|L[A-Z]{2}\d{8,20})(?=$|[^A-Z0-9])/i,
    // SpeedX: SPX + 10+ word chars
    speedxExact: /^SPX[A-Z0-9]{10,26}$/i,
    speedxEmbed: /(?:^|[^A-Z0-9])(SPX[A-Z0-9]{10,26})(?=$|[^A-Z0-9])/i,
    // GoBolt: GB + 6+ alphanumeric chars or GOBOLT prefix
    goboltExact: /^(?:GB[A-Z0-9]{6,24}|GOBOLT[A-Z0-9-]{5,24})$/i,
    goboltEmbed: /(?:^|[^A-Z0-9])(GB[A-Z0-9]{6,24}|GOBOLT[A-Z0-9-]{5,24})(?=$|[^A-Z0-9])/i
  };

  function detectCarrierFromTracking(code) {
    const t = String(code || '').trim().toUpperCase();
    if (!t) return '';
    if (CARRIER_REGEX.ontracExact.test(t)) return 'ontrac';
    if (CARRIER_REGEX.speedxExact.test(t)) return 'speedx';
    if (CARRIER_REGEX.goboltExact.test(t)) return 'gobolt';
    return '';
  }

  function getCarrierDisplayName(carrierCode) {
    if (carrierCode === 'ontrac') return 'OnTrac / LaserShip';
    if (carrierCode === 'speedx') return 'SpeedX';
    if (carrierCode === 'gobolt') return 'GoBolt';
    return '';
  }

  function extractCarrierTrackingFromToken(str) {
    const s = String(str || '').trim();
    if (!s) return '';
    // Direct exact match
    if (CARRIER_REGEX.ontracExact.test(s) || CARRIER_REGEX.speedxExact.test(s) || CARRIER_REGEX.goboltExact.test(s)) {
      return s.toUpperCase();
    }
    // Strip 1-3 char ANSI MH10.8.2 Data Identifier prefix (e.g. "20LD100...", "15ND100...", "1J1LS...")
    const ansiStripped = s.replace(/^(?:\d{1,2}[A-Z]|[A-Z]{1,2})\s*/i, '');
    if (CARRIER_REGEX.ontracExact.test(ansiStripped) || CARRIER_REGEX.speedxExact.test(ansiStripped) || CARRIER_REGEX.goboltExact.test(ansiStripped)) {
      return ansiStripped.toUpperCase();
    }
    // Substring match inside delimited / ANSI segment
    const mOntrac = s.match(/(D100\d{11}|1LS[A-Z0-9]{10,22}|C\d{14}|LX[A-Z0-9]{8,22}|L[A-Z]{2}\d{8,18})/i);
    if (mOntrac) return mOntrac[1].toUpperCase();
    const mSpeedx = s.match(/(SPX[A-Z0-9]{10,24})/i);
    if (mSpeedx) return mSpeedx[1].toUpperCase();
    const mGobolt = s.match(/\b(GB[A-Z0-9]{6,22}|GOBOLT[A-Z0-9-]{5,22})\b/i);
    if (mGobolt) return mGobolt[1].toUpperCase();
    return '';
  }

  const STREET_LINE_REGEX = /\b(\d{1,6}(?:-[A-Z0-9]+)?\s+(?:[NSEW]\.?\s+)?[A-Za-z0-9.\s'-]{1,42}?\s+(?:ST|STREET|STR|AVE|AVENUE|AV|RD|ROAD|DR|DRIVE|DRV|LN|LANE|CT|COURT|CRT|BLVD|BOULEVARD|WAY|PKWY|PARKWAY|PKY|CIR|CIRCLE|PL|PLACE|TRL|TRAIL|HWY|HIGHWAY|TER|TERRACE|WALK|CV|COVE|RDG|RIDGE|RUN|LOOP|PASS|PATH|SQ|SQUARE|VW|VIEW|XING|CROSSING|PT|POINT|PLZ|PLAZA|ALY|ALLEY)(?:\s+(?:NE|NW|SE|SW|N|S|E|W))?(?:\s+(?:APT|STE|SUITE|UNIT|BLDG|FL|RM|#)\s*[A-Za-z0-9-]+)?)\b/i;
  const UNIT_EXTRACT_REGEX = /\b(?:APT|APARTMENT|STE|SUITE|UNIT|BLDG|FL|FLOOR|RM|ROOM|#)\s*([A-Za-z0-9-]+)\b/i;

  /**
   * 2D Shipping Barcode Payload Parser (PDF417, DataMatrix, QR — OnTrac, LaserShip, SpeedX, GoBolt, ANSI MH10.8.2)
   * Extracts { trackingNumber, trackingBarcode, streetAddress, unit, city, state, zip, recipientName, clientName, carrier, is2DPayload }
   */
  function parseShippingBarcodePayload(rawText) {
    const rawOriginal = String(rawText || '').replace(/\x04+$/g, '').trim();
    if (!rawOriginal) {
      return {
        trackingNumber: '',
        trackingBarcode: '',
        streetAddress: '',
        unit: '',
        city: '',
        state: '',
        zip: '',
        recipientName: '',
        clientName: '',
        carrier: '',
        is2DPayload: false
      };
    }

    let trackingNumber = '';
    let streetAddress = '';
    let unit = '';
    let city = '';
    let state = '';
    let zip = '';
    let recipientName = '';

    const has2DDelimiters = /[\x1c\x1d\x1e|\n\r\t;~]/.test(rawOriginal) ||
      rawOriginal.startsWith('[)>') ||
      (rawOriginal.startsWith('{') && rawOriginal.endsWith('}')) ||
      rawOriginal.length > 34;

    // 1. JSON payload
    if ((rawOriginal.startsWith('{') && rawOriginal.endsWith('}')) || (rawOriginal.startsWith('[') && rawOriginal.endsWith(']'))) {
      try {
        const obj = JSON.parse(rawOriginal);
        if (obj && typeof obj === 'object') {
          const shipTo = obj.shipTo || obj.destination || obj.consignee || {};
          trackingNumber = String(obj.trackingNumber || obj.tracking || obj.trackingNo || obj.barcode || obj.packageId || obj.id || obj.tba || '').trim();
          streetAddress = String(obj.streetAddress || obj.addressLine1 || obj.address1 || obj.address || obj.street || obj.addr || shipTo.addressLine1 || shipTo.address || shipTo.street || '').trim();
          unit = String(obj.unit || obj.addressLine2 || obj.apt || obj.suite || shipTo.unit || shipTo.apt || '').trim();
          city = String(obj.city || shipTo.city || '').trim();
          state = String(obj.state || obj.province || shipTo.state || '').trim().toUpperCase();
          zip = String(obj.zip || obj.zipCode || obj.postalCode || shipTo.zip || shipTo.postalCode || '').trim();
          recipientName = String(obj.recipientName || obj.recipient || obj.clientName || obj.name || obj.client || obj.customer || shipTo.name || '').trim();
        }
      } catch (e) {}
    }

    // 2. URL Query Parameters
    if (!trackingNumber && !streetAddress && (rawOriginal.includes('http://') || rawOriginal.includes('https://')) && rawOriginal.includes('?')) {
      try {
        const qIdx = rawOriginal.indexOf('?');
        const params = new URLSearchParams(rawOriginal.slice(qIdx));
        trackingNumber = params.get('tracking') || params.get('trackingNumber') || params.get('barcode') || params.get('id') || '';
        streetAddress = params.get('address') || params.get('street') || params.get('addr') || '';
        unit = params.get('unit') || params.get('apt') || '';
        city = params.get('city') || '';
        state = (params.get('state') || '').toUpperCase();
        zip = params.get('zip') || params.get('postal') || '';
        recipientName = params.get('recipient') || params.get('name') || '';
      } catch (e) {}
    }

    // 3. Split by ANSI MH10.8.2 / GS1 / pipe / tilde / newline delimiters
    const tokens = rawOriginal
      .replace(/^\[?\)\>[\x1e~|]?0?\d?[\x1d~|]?/i, '')
      .split(/[\x1c\x1d\x1e|\n\r\t;~]+/)
      .map(t => t.trim())
      .filter(Boolean);

    // 3a. Key-Value extraction across tokens (e.g. TRACK:, ADDR:, CITY:, STATE:, ZIP:, NAME:)
    const consumedIndices = new Set();
    tokens.forEach((tok, idx) => {
      const kv = tok.match(/^(TRACK|TRACKING|TRACKING\s*NO|BARCODE|AWB|PKG|ADDR|ADDRESS|STREET|ST|APT|UNIT|STE|SUITE|CITY|STATE|PROVINCE|ZIP|ZIPCODE|POSTAL|NAME|REC|RECIPIENT|CLIENT|CONSIGNEE|TO)\s*[:=]\s*(.+)$/i);
      if (!kv) return;
      consumedIndices.add(idx);
      const k = kv[1].toUpperCase().replace(/\s+/g, '');
      const v = kv[2].trim();
      if (['TRACK', 'TRACKING', 'TRACKINGNO', 'BARCODE', 'AWB', 'PKG'].includes(k) && !trackingNumber) trackingNumber = v.toUpperCase();
      else if (['ADDR', 'ADDRESS', 'STREET', 'ST'].includes(k) && !streetAddress) streetAddress = v;
      else if (['APT', 'UNIT', 'STE', 'SUITE'].includes(k) && !unit) unit = v;
      else if (k === 'CITY' && !city) city = v;
      else if (['STATE', 'PROVINCE'].includes(k) && !state) state = v.toUpperCase();
      else if (['ZIP', 'ZIPCODE', 'POSTAL'].includes(k) && !zip) zip = v.split('-')[0].slice(0, 5);
      else if (['NAME', 'REC', 'RECIPIENT', 'CLIENT', 'CONSIGNEE', 'TO'].includes(k) && !recipientName) recipientName = v;
    });

    // 3b. Extract carrier tracking number from tokens first, then full payload
    if (!trackingNumber) {
      for (let i = 0; i < tokens.length; i++) {
        if (consumedIndices.has(i)) continue;
        const found = extractCarrierTrackingFromToken(tokens[i]);
        if (found) {
          trackingNumber = found;
          if (tokens[i].toUpperCase() === found || tokens[i].length <= found.length + 3) {
            consumedIndices.add(i);
          }
          break;
        }
      }
    }
    if (!trackingNumber) {
      const fallbackCarrier = extractCarrierTrackingFromToken(rawOriginal);
      if (fallbackCarrier) trackingNumber = fallbackCarrier;
    }

    // 3c. Extract ANSI MH10.8.2 "96" Postal Code segment, standalone ZIP, and "CITY, ST ZIP" combined segments
    tokens.forEach((tok, idx) => {
      if (consumedIndices.has(idx)) return;

      // ANSI DI "96" + 5-or-9 digit US Zip (e.g. "96300240000" or "9630024")
      const ansiZip = tok.match(/^96(\d{5})(?:\d{4}|\d{0})?$/);
      if (ansiZip) {
        if (!zip) zip = ansiZip[1];
        consumedIndices.add(idx);
        return;
      }

      // Combined "SUWANEE, GA 30024" or "SUWANEE GA 30024-1234" or "SUWANEE. GA. 30024"
      const csz = tok.match(/^([A-Za-z][A-Za-z\s.'-]{1,28}?)[,.\s]+([A-Za-z]{2})[,.\s]+(\d{5})(?:-\d{4})?$/);
      if (csz && US_STATES.has(csz[2].toUpperCase())) {
        if (!city) city = csz[1].trim().toUpperCase();
        if (!state) state = csz[2].toUpperCase();
        if (!zip) zip = csz[3];
        consumedIndices.add(idx);
        return;
      }

      // Combined "SUWANEE, GA" (when zip was in ANSI 96 token or separate token)
      const csOnly = tok.match(/^([A-Za-z][A-Za-z\s.'-]{1,28}?),\s*([A-Za-z]{2})$/);
      if (csOnly && US_STATES.has(csOnly[2].toUpperCase())) {
        if (!city) city = csOnly[1].trim().toUpperCase();
        if (!state) state = csOnly[2].toUpperCase();
        consumedIndices.add(idx);
        return;
      }

      // Standalone 5-digit or ZIP+4 token
      const pureZip = tok.match(/^(\d{5})(?:-\d{4})?$/);
      if (pureZip && tokens.length > 1) {
        if (!zip) zip = pureZip[1];
        consumedIndices.add(idx);
      }
    });

    // 3d. Adjacent positional [CITY] followed by [2-LETTER US STATE] tokens (ANSI / pipe OnTrac & LaserShip format)
    for (let i = 0; i < tokens.length; i++) {
      if (consumedIndices.has(i)) continue;
      const tUpper = tokens[i].toUpperCase();
      if (US_STATES.has(tUpper) && tokens[i].length === 2) {
        if (!state) state = tUpper;
        consumedIndices.add(i);
        // Check preceding unconsumed token for City name (if it has no digits and isn't a street line)
        if (!city && i > 0 && !consumedIndices.has(i - 1)) {
          const prevTok = tokens[i - 1].replace(/^(?:\d{1,2}[A-Z])\s*/i, '').trim();
          if (/^[A-Za-z][A-Za-z\s.'-]{1,28}$/.test(prevTok) && !STREET_LINE_REGEX.test(prevTok)) {
            city = prevTok.toUpperCase();
            consumedIndices.add(i - 1);
          }
        }
        break;
      }
    }

    // 3e. Street Address & Unit extraction across remaining tokens
    for (let i = 0; i < tokens.length; i++) {
      if (consumedIndices.has(i)) continue;
      const cleanedTok = tokens[i].replace(/^(?:11Z|20L|21L|14D)\s*/i, '').trim();
      if (!streetAddress && STREET_LINE_REGEX.test(cleanedTok)) {
        const sm = cleanedTok.match(STREET_LINE_REGEX);
        let addrCandidate = sm ? sm[1].trim() : cleanedTok;
        const um = addrCandidate.match(UNIT_EXTRACT_REGEX);
        if (um && !unit) {
          unit = um[0].trim().toUpperCase();
          addrCandidate = addrCandidate.replace(UNIT_EXTRACT_REGEX, '').trim();
        }
        streetAddress = addrCandidate.toUpperCase();
        consumedIndices.add(i);

        // If next unconsumed token is a standalone unit like "APT 302" or "STE B"
        if (!unit && i + 1 < tokens.length && !consumedIndices.has(i + 1)) {
          if (/^(?:APT|APARTMENT|STE|SUITE|UNIT|BLDG|FL|RM|#)\s*[A-Za-z0-9-]+$/i.test(tokens[i + 1])) {
            unit = tokens[i + 1].trim().toUpperCase();
            consumedIndices.add(i + 1);
          }
        }
        // If next unconsumed token looks like City (when city still empty and state/zip known)
        if (!city && (state || zip) && i + 1 < tokens.length && !consumedIndices.has(i + 1)) {
          const nextCandidate = tokens[i + 1].trim();
          if (/^[A-Za-z][A-Za-z\s.'-]{2,26}$/.test(nextCandidate) && !US_STATES.has(nextCandidate.toUpperCase())) {
            city = nextCandidate.toUpperCase();
            consumedIndices.add(i + 1);
          }
        }
        break;
      }
    }

    // If street address had embedded "820 APOLLO DR. SUWANEE. GA. 30024" period-delimited format
    if (streetAddress && streetAddress.includes('.') && !city) {
      const pParts = streetAddress.split('.').map(s => s.trim()).filter(Boolean);
      if (pParts.length >= 3) {
        streetAddress = pParts[0];
        if (!city && /^[A-Z\s'-]+$/.test(pParts[1])) city = pParts[1];
        if (!state && pParts[2] && US_STATES.has(pParts[2])) state = pParts[2];
        if (!zip && pParts[3] && /^\d{5}/.test(pParts[3])) zip = pParts[3].slice(0, 5);
      }
    }

    // 3f. Recipient Name extraction from unconsumed human/business name tokens
    const NOISE_WORDS = new Set([
      'ONTRAC', 'LASERSHIP', 'SPEEDX', 'GOBOLT', 'GROUND', 'RESIDENTIAL', 'COMMERCIAL',
      'STANDARD', 'EXPRESS', 'SIGNATURE', 'REQUIRED', 'DELIVERY', 'SHIP', 'FROM', 'USA', 'US'
    ]);
    if (!recipientName && tokens.length > 1) {
      for (let i = 0; i < tokens.length; i++) {
        if (consumedIndices.has(i)) continue;
        const cand = tokens[i].replace(/^(?:14N|15N|N)\s+/i, '').trim();
        const candUpper = cand.toUpperCase();
        if (
          cand.length >= 3 &&
          cand.length <= 38 &&
          candUpper !== trackingNumber &&
          candUpper !== city &&
          candUpper !== state &&
          !US_STATES.has(candUpper) &&
          !NOISE_WORDS.has(candUpper) &&
          !/^\d+$/.test(cand) &&
          !/\d{4,}/.test(cand) &&
          !/^\[?\)\>/.test(cand) &&
          !/^(?:1LS|D100|C\d{2}|LX|SPX|GB|TBA|1Z)/i.test(cand) &&
          !/\b(?:LBS?|KG|OZ|WT|DIM|SEQ|STOP|ZONE|RTE|ROUTE)\b/i.test(cand) &&
          /^[A-Za-z][A-Za-z\s.'&-]{2,37}$/.test(cand) &&
          cand.includes(' ')
        ) {
          recipientName = cand.toUpperCase();
          consumedIndices.add(i);
          break;
        }
      }
    }

    // 4. Final fallback for trackingNumber — NEVER return a multi-line or giant 2D blob
    if (!trackingNumber) {
      if (!has2DDelimiters) {
        trackingNumber = rawOriginal.replace(/\s+/g, '').toUpperCase();
      } else {
        // Pick best alphanumeric identifier token (8..30 chars) that isn't an ANSI header or pure 5-digit zip
        const idCandidate = tokens.find(t => {
          const clean = t.replace(/[^A-Za-z0-9-]/g, '');
          return clean.length >= 8 && clean.length <= 30 && !/^96\d{5,9}$/.test(clean) && !/^\d{5}$/.test(clean);
        });
        trackingNumber = idCandidate
          ? idCandidate.replace(/[^A-Za-z0-9-]/g, '').toUpperCase()
          : (tokens[0] || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 30).toUpperCase();
      }
    }

    const detectedCarrier = detectCarrierFromTracking(trackingNumber);
    const is2DPayload = Boolean(has2DDelimiters || streetAddress || recipientName || city);

    return {
      trackingNumber: trackingNumber.toUpperCase().trim(),
      trackingBarcode: trackingNumber.toUpperCase().trim(),
      streetAddress: streetAddress.trim(),
      unit: unit.trim(),
      city: city.trim(),
      state: state.trim().toUpperCase(),
      zip: zip.trim(),
      recipientName: recipientName.trim(),
      clientName: recipientName.trim(),
      carrier: detectedCarrier,
      is2DPayload
    };
  }

  /**
   * Shared Carrier Scan Validator across Generate & Scan tabs.
   * selectedCarrier: 'auto' | 'ontrac' | 'speedx' | 'gobolt' | 'any'
   */
  function normalizeCarrierFilterValue(val) {
    const v = String(val || '').toLowerCase().trim();
    if (v === 'ontrac' || v === 'lasership') return 'ontrac';
    if (v === 'speedx') return 'speedx';
    if (v === 'gobolt' || v === 'gopro') return 'gobolt';
    if (v === 'any' || v === 'all' || v === 'off') return 'any';
    return 'auto';
  }

  function isValidCarrierScan(rawText, selectedCarrier, options) {
    const filter = normalizeCarrierFilterValue(selectedCarrier);
    const parsed = parseShippingBarcodePayload(rawText);
    const tracking = (parsed.trackingNumber || '').toUpperCase().trim();
    const opts = options || {};

    if (!tracking) {
      return {
        valid: false,
        carrier: '',
        carrierLabel: '',
        trackingNumber: '',
        parsed,
        reason: 'Ignored non-carrier code'
      };
    }

    const isOntrac = CARRIER_REGEX.ontracExact.test(tracking) ||
      Boolean(parsed.is2DPayload && parsed.streetAddress && CARRIER_REGEX.ontracEmbed.test(String(rawText || '')));
    const isSpeedx = CARRIER_REGEX.speedxExact.test(tracking);
    const isGobolt = CARRIER_REGEX.goboltExact.test(tracking);

    const detected = isOntrac ? 'ontrac' : (isSpeedx ? 'speedx' : (isGobolt ? 'gobolt' : ''));

    if (filter === 'any') {
      return {
        valid: true,
        carrier: detected || 'custom',
        carrierLabel: getCarrierDisplayName(detected) || 'Custom',
        trackingNumber: tracking,
        parsed,
        reason: ''
      };
    }

    if (filter === 'ontrac') {
      return {
        valid: isOntrac,
        carrier: isOntrac ? 'ontrac' : '',
        carrierLabel: isOntrac ? 'OnTrac / LaserShip' : '',
        trackingNumber: tracking,
        parsed,
        reason: isOntrac ? '' : 'Ignored non-carrier code'
      };
    }

    if (filter === 'speedx') {
      return {
        valid: isSpeedx,
        carrier: isSpeedx ? 'speedx' : '',
        carrierLabel: isSpeedx ? 'SpeedX' : '',
        trackingNumber: tracking,
        parsed,
        reason: isSpeedx ? '' : 'Ignored non-carrier code'
      };
    }

    if (filter === 'gobolt') {
      return {
        valid: isGobolt,
        carrier: isGobolt ? 'gobolt' : '',
        carrierLabel: isGobolt ? 'GoBolt' : '',
        trackingNumber: tracking,
        parsed,
        reason: isGobolt ? '' : 'Ignored non-carrier code'
      };
    }

    // filter === 'auto' ("Valid Carriers (Auto)"): OnTrac/LaserShip, SpeedX, GoBolt, or exact match in active manifest
    const inLoadedManifest = Boolean(
      opts.allowedBarcodesSet &&
      typeof opts.allowedBarcodesSet.has === 'function' &&
      opts.allowedBarcodesSet.has(tracking)
    );
    const isAutoValid = Boolean(isOntrac || isSpeedx || isGobolt || inLoadedManifest);

    return {
      valid: isAutoValid,
      carrier: detected || (inLoadedManifest ? 'manifest' : ''),
      carrierLabel: getCarrierDisplayName(detected) || (inLoadedManifest ? 'Manifest' : ''),
      trackingNumber: tracking,
      parsed,
      reason: isAutoValid ? '' : 'Ignored non-carrier code'
    };
  }


  /* ------------------------------------------------------------------------
     4. Shared 2-Column PDF Label Sheet Generator (Bulk Task & Scan Tab)
        Strict innerCardWidth wrapping, dynamic card height, quiet-zone bars
     ------------------------------------------------------------------------ */

  function stripRedundantLabelPrefix(str) {
    return String(str || '').trim().replace(/^Label\s*#?\s*\d+\s*(?:[\u00B7\u2022·|:\-]+\s*)?/i, '').trim();
  }

  function stripRedundantSeqPrefix(str) {
    let out = stripRedundantLabelPrefix(str);
    // Repeatedly strip any leading "Seq #1 · " / "Stop #130 - " prefix from address/recipient fields
    const rx = /^(?:(?:Seq|Stop)\s*#\s*[0-9A-Za-z.?-]+|(?:Seq|Stop)\s+[0-9.?]+)\s*(?:[\u00B7\u2022·|:\-]+\s*)/i;
    while (rx.test(out)) {
      out = out.replace(rx, '').trim();
    }
    if (/^(?:Seq|Stop)\s*#?\s*[0-9.?]+$/i.test(out)) {
      return '';
    }
    return out;
  }

  function formatSeqHeaderUpper(seqStr, fallbackIndex) {
    const cleaned = stripRedundantLabelPrefix(seqStr);
    if (!cleaned || cleaned === '?' || cleaned === 'null' || cleaned === 'undefined') {
      return 'SEQ #' + (fallbackIndex + 1);
    }
    const m = cleaned.match(/^(?:seq|stop)\s*#?\s*(.+)$/i);
    if (m && m[1]) {
      return 'SEQ #' + m[1].trim().toUpperCase();
    }
    return 'SEQ #' + cleaned.replace(/^#/, '').trim().toUpperCase();
  }

  function normalizePdfLabelItem(rawItem, index) {
    if (!rawItem) return null;
    let tracking = '';
    let streetAddress = '';
    let seqText = '';
    let recipientName = '';

    if (typeof rawItem === 'string') {
      const trimmed = rawItem.trim();
      if (!trimmed) return null;
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try {
          return normalizePdfLabelItem(JSON.parse(trimmed), index);
        } catch (e) {}
      }
      if (trimmed.includes('|') && (trimmed.indexOf(',') === -1 || trimmed.indexOf('|') < trimmed.indexOf(','))) {
        const rawParts = trimmed.split('|').map(s => s.trim()).filter(Boolean);
        tracking = (rawParts[0] || '').toUpperCase();
        const rest = rawParts.slice(1).map(stripRedundantLabelPrefix).filter(Boolean);
        if (rest.length && /^(?:seq|stop)\s*#?\s*[0-9.?]/i.test(rest[0])) {
          seqText = rest[0];
          streetAddress = rest[1] || '';
          recipientName = rest.slice(2).join(' · ');
        } else {
          streetAddress = rest[0] || '';
          recipientName = rest.slice(1).join(' · ');
        }
      } else {
        const commaIdx = trimmed.indexOf(',');
        if (commaIdx !== -1) {
          tracking = trimmed.slice(0, commaIdx).trim().toUpperCase();
          const meta = trimmed.slice(commaIdx + 1).trim();
          const pParts = meta.split('|').map(stripRedundantLabelPrefix).filter(Boolean);
          if (pParts.length && /^(?:seq|stop)\s*#?\s*[0-9.?]/i.test(pParts[0])) {
            seqText = pParts[0];
            streetAddress = pParts[1] || '';
            recipientName = pParts.slice(2).join(' · ');
          } else {
            streetAddress = pParts[0] || '';
            recipientName = pParts.slice(1).join(' · ');
          }
        } else {
          tracking = trimmed.toUpperCase();
        }
      }
    } else if (typeof rawItem === 'object') {
      tracking = String(rawItem.trackingNumber || rawItem.tracking || rawItem.barcode || '').trim().toUpperCase();
      const rawSeq = String(rawItem.seqLabel || rawItem.rawSeqLabel || rawItem.seq || '').trim();
      if (rawSeq && rawSeq !== '?' && rawSeq !== 'null' && rawSeq !== 'undefined') {
        seqText = stripRedundantLabelPrefix(rawSeq);
      }
      const rawAddr = stripRedundantLabelPrefix(rawItem.streetAddress || rawItem.addrLabel || rawItem.addressLine1 || rawItem.address || '');
      if (!seqText && /^(?:seq|stop)\s*#?\s*[0-9.?]+/i.test(rawAddr)) {
        const em = rawAddr.match(/^((?:seq|stop)\s*#?\s*[0-9A-Za-z.?-]+)(?:\s*[\u00B7\u2022·|:\-]+\s*|$)/i);
        if (em) seqText = em[1].trim();
      }
      const csz = [rawItem.city, rawItem.state, rawItem.zip].filter(Boolean).join(' ').trim();
      const baseAddr = stripRedundantSeqPrefix(rawAddr);
      streetAddress = (baseAddr && csz && !baseAddr.toUpperCase().includes(csz.toUpperCase()))
        ? (baseAddr + ', ' + csz)
        : (baseAddr || csz);
      recipientName = stripRedundantSeqPrefix(rawItem.recipientName || rawItem.recipient || rawItem.clientName || '');
    }

    if (!tracking) return null;

    // Extract embedded sequence if streetAddress itself started with "Seq #1 · 5635 LAUREL OAK DR"
    if (!seqText && /^(?:seq|stop)\s*#?\s*[0-9.?]+/i.test(streetAddress)) {
      const m = streetAddress.match(/^((?:seq|stop)\s*#?\s*[0-9A-Za-z.?-]+)\s*(?:[\u00B7\u2022·|:\-]+\s*)(.*)$/i);
      if (m) {
        seqText = m[1].trim();
        streetAddress = m[2].trim();
      } else if (/^(?:seq|stop)\s*#?\s*[0-9.?]+$/i.test(streetAddress)) {
        seqText = streetAddress.trim();
        streetAddress = '';
      }
    }

    streetAddress = stripRedundantSeqPrefix(streetAddress);
    recipientName = stripRedundantSeqPrefix(recipientName);

    const seqHeader = formatSeqHeaderUpper(seqText, index);
    const detailLine = [
      streetAddress ? streetAddress.toUpperCase() : '',
      recipientName ? recipientName.toUpperCase() : ''
    ].filter(Boolean).join(' · ');

    return {
      trackingNumber: tracking,
      seqHeader,
      streetAddress,
      recipientName,
      detailLine,
      subMeta: detailLine
    };
  }

  function wrapAndClampPdfLines(doc, text, maxWidth, maxLines) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean || maxWidth <= 10) return [];
    const split = doc.splitTextToSize(clean, maxWidth);
    if (split.length <= maxLines) return split;

    const clamped = split.slice(0, maxLines);
    let last = String(clamped[maxLines - 1] || '').trim();
    while (last.length > 1 && doc.getTextWidth(last + '...') > maxWidth) {
      last = last.slice(0, -1).trim();
    }
    clamped[maxLines - 1] = last + '...';
    return clamped;
  }

  function exportSharedPdfLabelSheet(rawItems, options) {
    const opts = options || {};
    const JsPDFCtor = opts.jsPDF || (typeof window !== 'undefined' && window.jspdf && window.jspdf.jsPDF);
    const JsBarcodeFn = opts.JsBarcode || (typeof JsBarcode !== 'undefined' ? JsBarcode : null);
    if (!JsPDFCtor || !JsBarcodeFn) {
      throw new Error('PDF or Barcode library not loaded');
    }

    const normalized = (Array.isArray(rawItems) ? rawItems : [])
      .map((it, idx) => normalizePdfLabelItem(it, idx))
      .filter(Boolean);

    if (!normalized.length) {
      return { count: 0, filename: '' };
    }

    const doc = new JsPDFCtor({ unit: 'pt', format: opts.pageFormat || 'letter' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();

    // >= 6mm gutters (18pt = 6.35mm) and clean outer margins
    const pageMargin = 28;
    const cols = 2;
    const gutterX = 18;
    const gutterY = 18;
    const cardPadding = 10;
    const cardWidth = (pageW - (pageMargin * 2) - gutterX) / cols;
    const innerCardWidth = cardWidth - (cardPadding * 2);

    const line1LineH = 11.2;
    const line2LineH = 10.5;
    const barcodeDrawH = 46;
    const trackingLineH = 11;

    // Pre-measure wrapped lines for every card so each 2-card row shares a uniform dynamic height
    const measuredCards = normalized.map((item) => {
      const primaryText = item.seqHeader || 'SEQ #1';
      const secondaryText = item.detailLine || '';

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      const line1Arr = wrapAndClampPdfLines(doc, primaryText, innerCardWidth, 1);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      const line2Arr = secondaryText ? wrapAndClampPdfLines(doc, secondaryText, innerCardWidth, 2) : [];

      const headerH = (line1Arr.length * line1LineH) + (line2Arr.length ? ((line2Arr.length * line2LineH) + 1) : 0);
      const requiredCardH = Math.max(114, Math.ceil(cardPadding + headerH + 6 + barcodeDrawH + 4 + trackingLineH + cardPadding));

      return {
        item,
        line1Arr,
        line2Arr,
        headerH,
        requiredCardH
      };
    });

    let cursorY = pageMargin;

    for (let i = 0; i < measuredCards.length; i += cols) {
      const rowCards = measuredCards.slice(i, i + cols);
      const rowH = Math.max.apply(null, rowCards.map(c => c.requiredCardH));

      if (cursorY + rowH > pageH - pageMargin) {
        doc.addPage();
        cursorY = pageMargin;
      }

      rowCards.forEach((mc, colIdx) => {
        const cardX = pageMargin + colIdx * (cardWidth + gutterX);
        const cardY = cursorY;

        // Card border & crisp white surface
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(212, 218, 226);
        doc.setLineWidth(0.8);
        doc.roundedRect(cardX, cardY, cardWidth, rowH, 6, 6, 'FD');

        let textCursorY = cardY + cardPadding + 8;

        // Line 1: Bold 9pt "SEQ #1" header
        if (mc.line1Arr.length) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          doc.setTextColor(15, 23, 42);
          mc.line1Arr.forEach((ln) => {
            doc.text(ln, cardX + cardPadding, textCursorY);
            textCursorY += line1LineH;
          });
        }

        // Line 2: Clean 8pt "5635 LAUREL OAK DR, SUWANEE GA · CHRISTINE CARPIO" (wrapped up to 2 lines, no duplicate Seq prefix)
        if (mc.line2Arr.length) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(51, 65, 85);
          mc.line2Arr.forEach((ln) => {
            doc.text(ln, cardX + cardPadding, textCursorY + 0.5);
            textCursorY += line2LineH;
          });
        }

        // Center: High-contrast Code 128 barcode with guaranteed left/right quiet zones
        const barcodeTopY = cardY + cardPadding + mc.headerH + 5;
        if (typeof document !== 'undefined') {
          const bcCanvas = document.createElement('canvas');
          try {
            JsBarcodeFn(bcCanvas, mc.item.trackingNumber, {
              format: 'CODE128',
              width: mc.item.trackingNumber.length > 16 ? 2.1 : 2.5,
              height: 76,
              marginTop: 4,
              marginBottom: 4,
              marginLeft: 18,
              marginRight: 18,
              background: '#FFFFFF',
              lineColor: '#000000',
              displayValue: false
            });
            const maxBcW = innerCardWidth - 8;
            let drawW = maxBcW;
            let drawH = bcCanvas.height * (drawW / bcCanvas.width);
            if (drawH > barcodeDrawH) {
              drawH = barcodeDrawH;
              drawW = bcCanvas.width * (drawH / bcCanvas.height);
            }
            const drawX = cardX + (cardWidth - drawW) / 2;
            const drawY = barcodeTopY + (barcodeDrawH - drawH) / 2;
            doc.addImage(bcCanvas.toDataURL('image/png'), 'PNG', drawX, drawY, drawW, drawH);
          } catch (e) {}
        }

        // Bottom: 8.5pt Monospace centered tracking number (clamped to innerCardWidth)
        doc.setFont('courier', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);
        const trkClamped = wrapAndClampPdfLines(doc, mc.item.trackingNumber, innerCardWidth, 1);
        if (trkClamped.length) {
          doc.text(trkClamped[0], cardX + (cardWidth / 2), barcodeTopY + barcodeDrawH + 10, { align: 'center' });
        }
      });

      cursorY += rowH + gutterY;
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
    const outName = opts.filename || ('Barcode_Labels_' + stamp + '.pdf');
    if (!opts.skipSave) {
      doc.save(outName);
    }
    return { count: normalized.length, filename: outName, doc };
  }

  return {
    DEFAULT_ZONES,
    SEED_ROUTE_PROFILES,
    SUFFIX_MAP,
    SCANNER_FORMAT_PROFILES,
    normalizeScannerFormatMode,
    getScannerFormats,
    isDetectedFormatAllowed,
    normalizeCarrierFilterValue,
    detectCarrierFromTracking,
    getCarrierDisplayName,
    isValidCarrierScan,
    ensureZoneConfig,
    switchActiveRouteProfile,
    upsertRouteProfile,
    detectRouteProfileForManifest,
    computeRouteZoneBreakdown,
    normalizeStreetAddress,
    parseSeqNoParts,
    computeSpatialSlotting,
    parseShippingBarcodePayload,
    stripRedundantSeqPrefix,
    formatSeqHeaderUpper,
    normalizePdfLabelItem,
    wrapAndClampPdfLines,
    exportSharedPdfLabelSheet
  };
}));
