(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StreetNormalizer = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_ZONES = [
    { id: 'zone_a', name: 'Zone A', shortLabel: 'A', color: '#ec4899', driverName: '', isRemainderZone: false, streets: [] },
    { id: 'zone_b', name: 'Zone B', shortLabel: 'B', color: '#8b5cf6', driverName: '', isRemainderZone: false, streets: [] },
    { id: 'zone_c', name: 'Zone C', shortLabel: 'C', color: '#3b82f6', driverName: '', isRemainderZone: false, streets: [] }
  ];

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

    let line = raw.split(',')[0].trim();
    if (line.includes('.')) {
      const periodParts = line.split('.');
      if (periodParts.length >= 3 && /\d{5}/.test(periodParts[periodParts.length - 1])) {
        line = periodParts[0].trim();
      }
    }

    let upper = line.toUpperCase().replace(/[.,;:]+/g, ' ').replace(/\s+/g, ' ').trim();

    let houseNumber = null;
    const houseMatch = upper.match(/^(\d+)(?:[A-Z]|-[A-Z0-9]+)?\s+(.*)$/);
    if (houseMatch) {
      houseNumber = parseInt(houseMatch[1], 10);
      upper = houseMatch[2].trim();
    }

    upper = upper
      .replace(/\s+(?:APT|APARTMENT|STE|SUITE|UNIT|BLDG|BUILDING|FL|FLOOR|RM|ROOM|LOT|TRLR)\b.*$/i, '')
      .replace(/\s+#.*$/, '')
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

  /**
   * Ensure zoneConfig always has seeded default zones (Zone A, Zone B, Zone C),
   * clean deduplicated street lists, and at most one Remainder Zone.
   */
  function ensureZoneConfig(rawCfg) {
    const cfg = (rawCfg && typeof rawCfg === 'object') ? rawCfg : {};
    const out = {
      outlierGapThreshold: Number.isFinite(Number(cfg.outlierGapThreshold)) ? Number(cfg.outlierGapThreshold) : 15,
      zones: []
    };

    const palette = ['#ec4899', '#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444'];
    const rawZones = Array.isArray(cfg.zones) && cfg.zones.length > 0
      ? cfg.zones
      : JSON.parse(JSON.stringify(DEFAULT_ZONES));

    let remainderClaimed = false;
    rawZones.forEach((z, idx) => {
      if (!z || typeof z !== 'object') return;
      const letter = String.fromCharCode(65 + (idx % 26));
      const name = String(z.name || ('Zone ' + letter)).trim() || ('Zone ' + letter);
      const shortMatch = name.match(/^Zone\s+([A-Z0-9]{1,3})$/i);
      const shortLabel = String(z.shortLabel || (shortMatch ? shortMatch[1].toUpperCase() : name.slice(0, 3).toUpperCase())).trim();

      const dedupedStreets = [];
      const seen = new Set();
      (Array.isArray(z.streets) ? z.streets : []).forEach((st) => {
        const norm = normalizeStreetAddress(st).normalizedStreet || String(st || '').toUpperCase().trim();
        if (norm && !seen.has(norm)) {
          seen.add(norm);
          dedupedStreets.push(norm);
        }
      });

      let isRem = Boolean(z.isRemainderZone);
      if (isRem) {
        if (remainderClaimed) isRem = false;
        else remainderClaimed = true;
      }

      out.zones.push({
        id: String(z.id || ('zone_' + letter.toLowerCase())),
        name,
        shortLabel,
        color: String(z.color || palette[idx % palette.length]),
        driverName: String(z.driverName || '').trim(),
        isRemainderZone: isRem,
        streets: dedupedStreets
      });
    });

    if (!out.zones.length) {
      out.zones = JSON.parse(JSON.stringify(DEFAULT_ZONES));
    }

    return out;
  }

  /**
   * Parse Seq No into { rawSeqLabel, baseStopNum, subStopNum, isDecimalAddition, numericSeq }
   * Never mutates rawSeqLabel.
   */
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

  /**
   * Address-Only Spatial Slotting, Remainder Zone Resolution & Continuous effectiveOrderKey Engine.
   * Never uses Lat/Lng or external geocoding APIs, and NEVER alters rawSeqLabel.
   */
  function computeSpatialSlotting(packages, zoneConfig, options) {
    const list = Array.isArray(packages) ? packages : [];
    const cfg = ensureZoneConfig(zoneConfig);
    const zones = cfg.zones;
    const opts = options || {};

    // Determine active Remainder / Catch-All Zone (session override OR zone.isRemainderZone)
    let remainderZone = null;
    if (opts.remainderZoneId) {
      remainderZone = zones.find(z => z.id === opts.remainderZoneId) || null;
    }
    if (!remainderZone) {
      remainderZone = zones.find(z => z.isRemainderZone) || null;
    }

    // Build street -> zone(s) index preserving ordered index in each zone.streets
    const streetToZones = new Map();
    zones.forEach((z) => {
      if (!z || !z.id) return;
      const streets = Array.isArray(z.streets) ? z.streets : [];
      streets.forEach((st, idx) => {
        const norm = normalizeStreetAddress(st).normalizedStreet || String(st).toUpperCase().trim();
        if (!norm) return;
        if (!streetToZones.has(norm)) streetToZones.set(norm, []);
        streetToZones.get(norm).push({ zone: z, index: idx });
      });
    });

    // Pre-parse street and sequence parts on every package (keeping rawSeqLabel immutable)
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

    // PASS 1: Base Integer Stops (isDecimalAddition === false)
    list.forEach((pkg) => {
      if (pkg.isDecimalAddition) return;

      pkg.slotAnchorSeq = null;
      pkg.slottedNearStop = null;
      pkg.slotBadge = '';
      pkg.slotType = 'base';
      pkg.effectiveOrderKey = Number.isFinite(pkg.baseStopNum)
        ? pkg.baseStopNum
        : (999999 + (pkg.origIndex || 0));

      const streetMatches = streetToZones.get(pkg.normalizedStreet) || [];
      if (streetMatches.length >= 1) {
        pkg.assignedZoneId = streetMatches[0].zone.id;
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

    // Multi-zone street tie-breaker using closest houseNumber to existing stops on that street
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

    // Fractional slot allocator so multiple packages anchored to the same integer stop
    // receive strictly increasing continuous keys (e.g., 207.001, 207.002) < 207.49
    const anchorCounters = new Map();
    function nextFractionalOffset(bucketKey) {
      const nextRank = (anchorCounters.get(bucketKey) || 0) + 1;
      anchorCounters.set(bucketKey, nextRank);
      return Math.min(nextRank * 0.001, 0.489);
    }

    // Sort decimal additions deterministically before slotting so fractional offsets preserve subStop / origIndex order
    const decimalStops = list
      .filter(p => p.isDecimalAddition)
      .sort((a, b) => {
        const na = Number.isFinite(a.numericSeq) ? a.numericSeq : 999999;
        const nb = Number.isFinite(b.numericSeq) ? b.numericSeq : 999999;
        if (na !== nb) return na - nb;
        return (a.origIndex || 0) - (b.origIndex || 0);
      });

    // Track first decimal stop per unmapped street so multi-package decimal-only streets also stay grouped
    const firstUnanchoredDecimalByStreet = new Map();

    // PASS 2: Deterministic Slotting for Decimal / Late-Wave Stops
    decimalStops.forEach((pkg) => {
      // Priority 1: Same-Street Integer Anchor in Active Manifest (Highest Priority)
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

      // Priority 2: Ordered Street Memory Neighbor Anchor (Preceding or Following Street in Zone Memory)
      const zoneEntries = pkg.normalizedStreet ? (streetToZones.get(pkg.normalizedStreet) || []) : [];
      if (zoneEntries.length > 0) {
        let precedingAnchor = null;
        let followingAnchor = null;
        let matchedZoneId = zoneEntries[0].zone.id;

        for (const entry of zoneEntries) {
          const z = entry.zone;
          const orderedStreets = Array.isArray(z.streets) ? z.streets : [];

          // 2a. Walk backward for nearest preceding street present in today's manifest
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

          // 2b. Walk forward for nearest following street present in today's manifest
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

        // Mapped in zone memory, though no neighbor street has an integer stop today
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

      // Priority 3: Natural Numeric Fallback (keeping same-street decimal-only siblings grouped together)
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

      if (remainderZone) {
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

    const trackingMatch = raw.match(/\b(1LS[A-Z0-9]{10,}|D100[A-Z0-9]{9,}|C\d{2}[A-Z0-9]{9,}|L[A-Z]{2}[A-Z0-9]{8,}|SPX[A-Z0-9]{10,}|TBA\d{10,}|1Z[A-Z0-9]{16}|9[2-5]\d{18,24})\b/i);
    if (!trackingBarcode && trackingMatch) {
      trackingBarcode = trackingMatch[0].toUpperCase();
    }

    const tokens = raw.split(/[\x1e\x1d|\n\r\t;]+/).map(t => t.trim()).filter(Boolean);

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
    DEFAULT_ZONES,
    SUFFIX_MAP,
    ensureZoneConfig,
    normalizeStreetAddress,
    parseSeqNoParts,
    computeSpatialSlotting,
    parseShippingBarcodePayload
  };
}));
