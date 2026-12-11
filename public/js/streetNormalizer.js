(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StreetNormalizer = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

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
    WALK: 'WALK'
  };

  /**
   * Parse Address Line 1 into { houseNumber, normalizedStreet }
   * Strips leading house numbers, trailing unit/apt tokens, and standardizes suffixes in uppercase.
   */
  function normalizeStreetAddress(addressLine1) {
    const raw = String(addressLine1 || '').trim();
    if (!raw) {
      return { houseNumber: null, normalizedStreet: '' };
    }

    // Remove trailing city/state/zip if caller passed full period/comma address accidentally
    let line = raw.split(',')[0].trim();
    if (line.includes('.')) {
      const periodParts = line.split('.');
      // Only take first segment if it looks like "750 YOSEMITE DR. SUWANEE. GA. 30024"
      if (periodParts.length >= 3 && /\d{5}/.test(periodParts[periodParts.length - 1])) {
        line = periodParts[0].trim();
      }
    }

    // Uppercase and strip punctuation except # and - and /
    let upper = line.toUpperCase().replace(/[.,;:]+/g, ' ').replace(/\s+/g, ' ').trim();

    // Extract leading house number (e.g. "1488", "1488A", "1488-B")
    let houseNumber = null;
    const houseMatch = upper.match(/^(\d+)(?:[A-Z]|-[A-Z0-9]+)?\s+(.*)$/);
    if (houseMatch) {
      houseNumber = parseInt(houseMatch[1], 10);
      upper = houseMatch[2].trim();
    }

    // Strip trailing unit / apt / ste / # tokens
    upper = upper
      .replace(/\s+(?:APT|APARTMENT|STE|SUITE|UNIT|BLDG|BUILDING|FL|FLOOR|RM|ROOM|LOT|TRLR)\b.*$/i, '')
      .replace(/\s+#.*$/, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!upper) {
      return { houseNumber, normalizedStreet: '' };
    }

    // Standardize street suffixes (check last token, or second-to-last if trailing directional like NW/SE)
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

  /**
   * Parse Seq No into { rawSeqLabel, baseStopNum, subStopNum, isDecimalAddition }
   */
  function parseSeqNoParts(rawSeq) {
    const rawStr = String(rawSeq === null || rawSeq === undefined ? '' : rawSeq).trim();
    if (!rawStr || rawStr === '?' || rawStr === '--') {
      return {
        rawSeqLabel: rawStr || '?',
        baseStopNum: Number.POSITIVE_INFINITY,
        subStopNum: 0,
        isDecimalAddition: false
      };
    }

    const dotIdx = rawStr.indexOf('.');
    if (dotIdx !== -1) {
      const basePart = rawStr.slice(0, dotIdx).replace(/[^\d-]/g, '');
      const subPart = rawStr.slice(dotIdx + 1).replace(/[^\d]/g, '');
      const baseStopNum = parseInt(basePart, 10);
      const subStopNum = subPart ? parseInt(subPart, 10) : 0;
      const isDecimalAddition = Number.isFinite(baseStopNum) && subPart.length > 0 && subStopNum > 0;
      return {
        rawSeqLabel: rawStr,
        baseStopNum: Number.isFinite(baseStopNum) ? baseStopNum : Number.POSITIVE_INFINITY,
        subStopNum: Number.isFinite(subStopNum) ? subStopNum : 0,
        isDecimalAddition
      };
    }

    const baseNum = parseInt(rawStr.replace(/[^\d-]/g, ''), 10);
    return {
      rawSeqLabel: rawStr,
      baseStopNum: Number.isFinite(baseNum) ? baseNum : Number.POSITIVE_INFINITY,
      subStopNum: 0,
      isDecimalAddition: false
    };
  }

  /**
   * Address-Only Spatial Slotting & Ordered Street Memory Engine
   * Never uses Lat/Lng or external geocoding APIs.
   */
  function computeSpatialSlotting(packages, zoneConfig, options) {
    const list = Array.isArray(packages) ? packages : [];
    const cfg = zoneConfig || {};
    const zones = Array.isArray(cfg.zones) ? cfg.zones : [];
    const outlierGapThreshold = Number.isFinite(Number(options && options.outlierGapThreshold))
      ? Number(options.outlierGapThreshold)
      : (Number.isFinite(Number(cfg.outlierGapThreshold)) ? Number(cfg.outlierGapThreshold) : 15);

    // Build street -> zone(s) index preserving ordered index in each zone.streets
    const streetToZones = new Map();
    const zoneById = new Map();
    zones.forEach((z) => {
      if (!z || !z.id) return;
      zoneById.set(z.id, z);
      const streets = Array.isArray(z.streets) ? z.streets : [];
      streets.forEach((st, idx) => {
        const norm = normalizeStreetAddress(st).normalizedStreet || String(st).toUpperCase().trim();
        if (!norm) return;
        if (!streetToZones.has(norm)) streetToZones.set(norm, []);
        streetToZones.get(norm).push({ zone: z, index: idx });
      });
    });

    // Pre-parse street and sequence parts on every package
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
      if (pkg.origIndex === undefined) pkg.origIndex = idx;
    });

    // Track base integer stops by normalizedStreet and by zoneId+street
    const integerStopsByStreet = new Map();
    const integerStopsByZoneStreet = new Map();

    // PASS 1: Assign base integer stops (isDecimalAddition === false)
    list.forEach((pkg) => {
      if (pkg.isDecimalAddition) return;

      pkg.slotAnchorSeq = null;
      pkg.slotBadge = '';
      pkg.slotType = 'base';
      pkg.effectiveOrderKey = Number.isFinite(pkg.baseStopNum)
        ? pkg.baseStopNum
        : (999999 + (pkg.origIndex || 0));

      const streetMatches = streetToZones.get(pkg.normalizedStreet) || [];
      if (streetMatches.length === 1) {
        pkg.assignedZoneId = streetMatches[0].zone.id;
      } else if (streetMatches.length > 1) {
        // Multi-zone road: will break ties after collecting all base stops, tentatively assign first
        pkg.assignedZoneId = streetMatches[0].zone.id;
      } else {
        pkg.assignedZoneId = 'unassigned';
      }

      if (pkg.normalizedStreet && Number.isFinite(pkg.baseStopNum)) {
        if (!integerStopsByStreet.has(pkg.normalizedStreet)) {
          integerStopsByStreet.set(pkg.normalizedStreet, []);
        }
        integerStopsByStreet.get(pkg.normalizedStreet).push(pkg);
      }
    });

    // Tie-breaker pass for multi-zone streets using closest houseNumber to existing stops on that street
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

    // Index integer stops by (zoneId + '|' + normalizedStreet)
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

    // PASS 2: Slot decimal additions (isDecimalAddition === true)
    list.forEach((pkg) => {
      if (!pkg.isDecimalAddition) return;

      const sameStreetCandidates = integerStopsByStreet.get(pkg.normalizedStreet) || [];
      const nearestSameStreet = pickClosestAnchor(sameStreetCandidates, pkg);
      const isOutlier = !nearestSameStreet ||
        !Number.isFinite(pkg.baseStopNum) ||
        Math.abs(pkg.baseStopNum - nearestSameStreet.baseStopNum) > outlierGapThreshold;

      // Case 1: Same-Street Match in Active Manifest (when outlier or matching street)
      if (nearestSameStreet && isOutlier) {
        pkg.slotAnchorSeq = nearestSameStreet.rawSeqLabel;
        pkg.effectiveOrderKey = nearestSameStreet.baseStopNum + (pkg.subStopNum / 10000);
        pkg.assignedZoneId = nearestSameStreet.assignedZoneId || 'unassigned';
        pkg.slotBadge = 'Slotted → #' + nearestSameStreet.rawSeqLabel;
        pkg.slotType = 'same_street';
        return;
      }

      if (nearestSameStreet && !isOutlier) {
        // Non-outlier decimal stop stays in natural sequence order & inherits street's zone
        pkg.slotAnchorSeq = null;
        pkg.effectiveOrderKey = pkg.baseStopNum + (pkg.subStopNum / 10000);
        pkg.assignedZoneId = nearestSameStreet.assignedZoneId || 'unassigned';
        pkg.slotBadge = '';
        pkg.slotType = 'natural_decimal';
        return;
      }

      // Case 2: Ordered Street Memory Match (Street is missing from today's manifest, but exists in zone.streets)
      const zoneEntries = streetToZones.get(pkg.normalizedStreet) || [];
      if (zoneEntries.length > 0) {
        let matchedAnchor = null;
        let matchedZoneId = zoneEntries[0].zone.id;

        for (const entry of zoneEntries) {
          const z = entry.zone;
          const orderedStreets = Array.isArray(z.streets) ? z.streets : [];
          // Walk backward from entry.index - 1 to find nearest preceding street present in today's manifest
          for (let i = entry.index - 1; i >= 0; i--) {
            const prevNorm = normalizeStreetAddress(orderedStreets[i]).normalizedStreet || String(orderedStreets[i]).toUpperCase().trim();
            if (!prevNorm) continue;
            const prevCandidates = integerStopsByZoneStreet.get(z.id + '|' + prevNorm) || integerStopsByStreet.get(prevNorm) || [];
            if (prevCandidates.length > 0) {
              // Pick the last/highest stop on that preceding street
              const sortedPrev = [...prevCandidates].sort((a, b) => a.baseStopNum - b.baseStopNum);
              matchedAnchor = sortedPrev[sortedPrev.length - 1];
              matchedZoneId = z.id;
              break;
            }
          }
          if (matchedAnchor) break;
        }

        if (matchedAnchor) {
          pkg.slotAnchorSeq = matchedAnchor.rawSeqLabel;
          pkg.effectiveOrderKey = matchedAnchor.baseStopNum + (pkg.subStopNum / 10000);
          pkg.assignedZoneId = matchedZoneId;
          pkg.slotBadge = 'After #' + matchedAnchor.rawSeqLabel + ' (Zone Order)';
          pkg.slotType = 'zone_order';
          return;
        }

        // Street is in a zone, even if no preceding street is in today's manifest
        pkg.slotAnchorSeq = null;
        pkg.effectiveOrderKey = Number.isFinite(pkg.baseStopNum)
          ? (pkg.baseStopNum + (pkg.subStopNum / 10000))
          : (999999 + (pkg.origIndex || 0));
        pkg.assignedZoneId = matchedZoneId;
        pkg.slotBadge = '';
        pkg.slotType = 'zone_memory';
        return;
      }

      // Case 3: Fallback — Unmapped and absent today
      pkg.slotAnchorSeq = null;
      pkg.effectiveOrderKey = Number.isFinite(pkg.baseStopNum)
        ? (pkg.baseStopNum + (pkg.subStopNum / 10000))
        : (999999 + (pkg.origIndex || 0));
      pkg.assignedZoneId = 'unassigned';
      pkg.slotBadge = 'Needs Zone';
      pkg.slotType = 'needs_zone';
    });

    return list;
  }

  /**
   * 2D Shipping Barcode Payload Parser (PDF417, DataMatrix, QR)
   * Extracts { trackingBarcode, streetAddress, clientName, zip, unit }
   */
  function parseShippingBarcodePayload(rawText) {
    const raw = String(rawText || '').trim();
    if (!raw) {
      return { trackingBarcode: '', streetAddress: '', clientName: '', zip: '', unit: '' };
    }

    let trackingBarcode = '';
    let streetAddress = '';
    let clientName = '';
    let zip = '';
    let unit = '';

    // 1. JSON payload
    if ((raw.startsWith('{') && raw.endsWith('}')) || (raw.startsWith('[') && raw.endsWith(']'))) {
      try {
        const obj = JSON.parse(raw);
        if (obj && typeof obj === 'object') {
          trackingBarcode = String(obj.barcode || obj.tracking || obj.trackingNo || obj.trackingNumber || obj.id || obj.tba || '').trim();
          streetAddress = String(obj.address || obj.street || obj.streetAddress || obj.addr || (obj.shipTo && (obj.shipTo.address || obj.shipTo.street)) || '').trim();
          clientName = String(obj.recipient || obj.name || obj.client || obj.customer || (obj.shipTo && obj.shipTo.name) || '').trim();
          zip = String(obj.zip || obj.zipCode || obj.postalCode || '').trim();
          unit = String(obj.unit || obj.apt || obj.suite || '').trim();
        }
      } catch (e) {}
    }

    // 2. Carrier tracking regex extraction across entire payload
    const trackingMatch = raw.match(/\b(1LS[A-Z0-9]{10,}|D100[A-Z0-9]{9,}|C\d{2}[A-Z0-9]{9,}|L[A-Z]{2}[A-Z0-9]{8,}|SPX[A-Z0-9]{10,}|TBA\d{10,}|1Z[A-Z0-9]{16}|9[2-5]\d{18,24})\b/i);
    if (!trackingBarcode && trackingMatch) {
      trackingBarcode = trackingMatch[0].toUpperCase();
    }

    // 3. Split by ANSI/GS1 delimiters (\x1e, \x1d, |, \n, \r, \t, ;)
    const tokens = raw.split(/[\x1e\x1d|\n\r\t;]+/).map(t => t.trim()).filter(Boolean);

    // Key-value extraction (e.g., ADDR:, NAME:, TO:, ZIP:)
    tokens.forEach(tok => {
      const kv = tok.match(/^(ADDR|ADDRESS|STREET|ST|NAME|REC|RECIPIENT|CLIENT|TO|ZIP|POSTAL|APT|UNIT|STE|TRACK|TRACKING|BARCODE)\s*[:=]\s*(.+)$/i);
      if (kv) {
        const k = kv[1].toUpperCase();
        const v = kv[2].trim();
        if (['ADDR', 'ADDRESS', 'STREET', 'ST'].includes(k) && !streetAddress) streetAddress = v;
        else if (['NAME', 'REC', 'RECIPIENT', 'CLIENT', 'TO'].includes(k) && !clientName) clientName = v;
        else if (['ZIP', 'POSTAL'].includes(k) && !zip) zip = v;
        else if (['APT', 'UNIT', 'STE'].includes(k) && !unit) unit = v;
        else if (['TRACK', 'TRACKING', 'BARCODE'].includes(k) && !trackingBarcode) trackingBarcode = v.toUpperCase();
      }
    });

    // Heuristic token scan for street address & client name if not explicitly keyed
    const streetRegex = /\b\d{1,6}\s+[A-Za-z0-9.\s'-]{2,45}\b(?:ST|STREET|AVE|AVENUE|RD|ROAD|DR|DRIVE|LN|LANE|CT|COURT|BLVD|BOULEVARD|WAY|PKWY|PARKWAY|CIR|CIRCLE|PL|PLACE|TRL|TRAIL|HWY|TER|TERRACE)\b/i;
    for (const tok of tokens) {
      if (!streetAddress && streetRegex.test(tok)) {
        const m = tok.match(streetRegex);
        if (m) streetAddress = m[0].trim();
      } else if (!zip && /^\d{5}(?:-\d{4})?$/.test(tok)) {
        zip = tok.split('-')[0];
      } else if (
        !clientName &&
        tok !== trackingBarcode &&
        !/^\d+$/.test(tok) &&
        !/^\[?\)\>/.test(tok) &&
        !/^(1LS|D100|C\d{2}|SPX|TBA|1Z)/i.test(tok) &&
        /^[A-Za-z][A-Za-z\s.'-]{2,35}$/.test(tok) &&
        tok.includes(' ')
      ) {
        clientName = tok;
      }
    }

    if (!trackingBarcode) {
      trackingBarcode = tokens[0] ? tokens[0].replace(/[^A-Za-z0-9-]/g, '').toUpperCase() : raw.toUpperCase();
    }

    return {
      trackingBarcode: trackingBarcode.toUpperCase().trim(),
      streetAddress: streetAddress.trim(),
      clientName: clientName.trim(),
      zip: zip.trim(),
      unit: unit.trim()
    };
  }

  return {
    SUFFIX_MAP,
    normalizeStreetAddress,
    parseSeqNoParts,
    computeSpatialSlotting,
    parseShippingBarcodePayload
  };
}));
