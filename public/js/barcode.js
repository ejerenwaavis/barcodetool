const domain = $('#domain').attr('domain');
const brandLookupCache = new Map();

function debounce(fn, wait) {
  let timeoutId;
  return function () {
    const args = arguments;
    clearTimeout(timeoutId);
    timeoutId = setTimeout(function () {
      fn.apply(null, args);
    }, wait);
  };
}

function drawCanvasLabel(canvasSelector, label, x, y, font) {
  const canvas = $(canvasSelector)[0];
  if (!canvas) {
    return;
  }
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, 48);
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.fillStyle = "#000000";
  ctx.fillText(label, x, y);
}

window.onload = (event) => {
  $("#barcodeNumber").focus();
  const debouncedRender = debounce(render, 180);
  const debouncedSearch = debounce(function (evt) {
    search(evt.target);
  }, 220);

  $("#barcodeNumber").on("input", debouncedRender);
  $("#brandFinderInput").on("input", debouncedSearch);
  $("#barcodeDescription").on("input", function () {
    transferDescription(this);
  });

  $('#delimeterText').blur(function() {
    $(this).addClass('collapsed');
  });
  $('#delimeterText').focus(function() {
    $(this).removeClass('collapsed');
  });
  initPreloadScan();
  initConsoleNavigation();
  initOutageSession();
  initGenerateTabV2();
};

function switchGenerateMode(mode) {
  genActiveFormat = mode === 'qr' ? 'qr' : 'barcode';
  if (genActiveFormat === 'qr') {
    $('#genSubtabBarcode').removeClass('active');
    $('#genSubtabQr').addClass('active');
    $('#genSheetFormatHeading').text('QR Code');
    $('#qrSettingsBtn').show();
    $('#generateBarcodeMode').hide();
    $('#generateQrMode').show();

    const barcodeVal = ($('#barcodeNumber').val() || '').trim();
    const qrVal = ($('#qrInput').val() || '').trim();
    if (barcodeVal && !qrVal) {
      $('#qrInput').val(barcodeVal);
    }
    generateQrCode();
  } else {
    $('#genSubtabQr').removeClass('active');
    $('#genSubtabBarcode').addClass('active');
    $('#genSheetFormatHeading').text('Code 128 Barcode');
    $('#qrSettingsBtn').hide();
    $('#qrSettingsPanel').hide();
    $('#generateQrMode').hide();
    $('#generateBarcodeMode').show();

    const barcodeVal = ($('#barcodeNumber').val() || '').trim();
    const qrVal = ($('#qrInput').val() || '').trim();
    if (qrVal && !barcodeVal) {
      $('#barcodeNumber').val(qrVal.toUpperCase());
    }
    render();
  }
  syncGenHeroCardText();
}

function switchToGenerateMode(mode) {
  setGenCaptureMode(mode === 'qr' ? 'qr' : 'barcode');
  switchToTab('generate');
  if (genSheetOpen) {
    switchGenerateMode(mode);
  }
}

function switchToTab(tabId) {
  if (!tabId) return;
  const cleanId = tabId.replace('-tab', '');

  if (cleanId === 'qrcode') {
    switchToGenerateMode('qr');
    return;
  }

  // 1. Switch visible tab pane in #nav-tabContent
  $('#nav-tabContent .tab-pane').removeClass('show active');
  const targetPane = $('#' + cleanId);
  if (targetPane.length) {
    targetPane.addClass('show active');
  }

  // 2. Update active states on bottom navbar
  $('.navbar .navitem, .navbar .navitem-center').removeClass('active');
  const matchingNav = $(`.navbar [data-tab="${cleanId}-tab"], .navbar [data-tab="${cleanId}"]`);
  if (matchingNav.length) {
    matchingNav.addClass('active');
  } else {
    $(`.navbar [data-tab="more-tab"]`).addClass('active');
  }

  // 3. Scroll main view to top
  const mainEl = document.querySelector('.main');
  if (mainEl) {
    mainEl.scrollTop = 0;
  }

  if (cleanId !== 'bulk-task' && typeof pauseBulkAutoScroll === 'function') {
    pauseBulkAutoScroll(true);
  }
  if (typeof closeBulkExportMenu === 'function') {
    closeBulkExportMenu();
  }

  // 4. Unified Async Camera Lifecycle Handoff (release previous tracks completely before auto-starting target camera)
  if (typeof handoffCameraToActiveTab === 'function') {
    handoffCameraToActiveTab(cleanId);
  }
}

function initConsoleNavigation() {
  // Handle bottom navbar clicks
  $(document).on('click', '.navbar [data-tab]', function () {
    const tabId = $(this).attr('data-tab');
    if (tabId && tabId !== 'more-tab' && tabId !== 'more') {
      switchToTab(tabId);
    }
  });

  // Set initial sync state
  const timeNow = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  $('#syncStateText').text('Synced ' + timeNow);
}

function getGenerateLabelMeta(text) {
  const streetClient = ($("#generateStreetClientLabel").val() || '').trim();
  const stopLbl = ($("#generateStopLabelHidden").val() || '').trim();
  const clientHidden = ($("#generateClientNameHidden").val() || '').trim();
  const brand = ($("#barcodeBrand").val() || '').trim();
  return {
    streetClient,
    stopLbl,
    clientHidden,
    brand,
    topLine: streetClient ? streetClient.toUpperCase() : (brand && brand !== '-- Server Error --' ? brand : '')
  };
}

function compositeBarcodeLabelCanvas(canvasId, text, meta) {
  const targetCanvas = document.getElementById(canvasId);
  if (!targetCanvas || typeof JsBarcode === 'undefined') return;

  const tempCanvas = document.createElement('canvas');
  JsBarcode(tempCanvas, text, {
    format: 'CODE128',
    font: 'Arial',
    width: text.length > 18 ? 1.5 : 1.9,
    marginTop: 14,
    marginBottom: 10,
    marginLeft: 24,
    marginRight: 24,
    background: '#FFFFFF',
    lineColor: '#000000',
    height: 96,
    displayValue: true,
    fontSize: 15
  });

  const padX = 20;
  const topBannerH = meta.topLine ? (meta.stopLbl ? 52 : 34) : 14;
  const bottomPad = 12;
  const finalW = Math.max(tempCanvas.width + padX * 2, 300);
  const finalH = topBannerH + tempCanvas.height + bottomPad;

  targetCanvas.width = finalW;
  targetCanvas.height = finalH;

  const ctx = targetCanvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, finalW, finalH);

  if (meta.topLine) {
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'center';
    ctx.font = 'bold 15px Arial';
    ctx.fillText(meta.topLine.slice(0, 40), finalW / 2, 24);
    if (meta.stopLbl) {
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 12px Arial';
      ctx.fillText(meta.stopLbl.slice(0, 44), finalW / 2, 42);
    }
  }

  const drawX = Math.round((finalW - tempCanvas.width) / 2);
  ctx.drawImage(tempCanvas, drawX, topBannerH);
}

function buildGeneratePngFilename(text, streetClient) {
  const cleanBarcode = String(text || 'BARCODE').trim().replace(/[^A-Za-z0-9_-]+/g, '');
  const cleanLabel = String(streetClient || '').trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 42);
  if (cleanLabel) {
    return cleanLabel + '_' + cleanBarcode + '.png';
  }
  const d = new Date();
  const ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return 'Barcode_' + cleanBarcode + '_' + ymd + '.png';
}

function render(){
  const field = $("#barcodeNumber");
  const text = (field.val() || '').toUpperCase().trim();

  if (text) {
    $("#printArea").show();
    $("#printButton").removeClass("disabled");

    if (text.length > 10) {
      $("#trackPackageBtn").removeClass("disabled");
    } else {
      $("#trackPackageBtn").addClass("disabled");
    }

    const barcodeCanvas = document.getElementById('barcode');
    if (barcodeCanvas && typeof JsBarcode !== 'undefined') {
      try {
        JsBarcode(barcodeCanvas, text, {
          format: 'CODE128',
          width: text.length > 18 ? 1.65 : 2.1,
          height: 86,
          marginTop: 8,
          marginBottom: 8,
          marginLeft: 16,
          marginRight: 16,
          background: '#FFFFFF',
          lineColor: '#000000',
          displayValue: false
        });
      } catch (e) {}
    }
    syncGenHeroCardText();

    if (text.length > 6) {
      findBrand(text).then((brand) => {
        if (brand && brand !== "-- Server Error --") {
          $("#barcodeBrand").val(brand);
        }
      }).catch(() => {});
    }
  } else {
    $("#printArea").hide();
    $("#printButton").addClass("disabled");
    $("#trackPackageBtn").addClass("disabled");
  }
}

window.bulkTaskStructuredMap = window.bulkTaskStructuredMap || new Map();

function parseBulkTaskStructuredLine(rawLine) {
  const trimmed = String(rawLine || '').trim();
  if (!trimmed) return null;

  // 1. JSON object line
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed);
      const trk = String(obj.trackingNumber || obj.barcode || obj.tracking || '').trim().toUpperCase();
      if (trk) {
        const rawSeq = String(obj.rawSeqLabel || obj.seq || '').trim();
        const seqLabel = rawSeq && rawSeq !== '?' ? (/^(seq|stop)/i.test(rawSeq) ? rawSeq : ('Seq #' + rawSeq)) : '';
        const cityStateZip = [obj.city, obj.state, obj.zip].filter(Boolean).join(' ');
        const addrLabel = [obj.streetAddress || obj.addressLine1 || obj.address, cityStateZip].filter(Boolean).join(', ');
        const recipientName = String(obj.recipientName || obj.recipient || '').trim();
        return { tracking: trk, seqLabel, addrLabel, recipientName };
      }
    } catch (e) {}
  }

  // 2. Pipe-delimited multi-field format:
  //    "BARCODE | Seq #130 | 820 APOLLO DR, SUWANEE, GA 30024 | AVIN JHA"
  //    OR "BARCODE | 820 APOLLO DR | AVIN JHA"
  if (trimmed.includes('|') && (trimmed.indexOf(',') === -1 || trimmed.indexOf('|') < trimmed.indexOf(','))) {
    const parts = trimmed.split('|').map(s => s.trim()).filter(Boolean);
    const tracking = (parts[0] || '').toUpperCase();
    if (!tracking) return null;
    let seqLabel = '';
    let addrLabel = '';
    let recipientName = '';

    const stripLabel = (s) => String(s || '').trim().replace(/^Label\s*#?\s*\d+\s*(?:[\u00B7\u2022·|:\-]+\s*)?/i, '').trim();
    const stripDupSeq = (s) => (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.stripRedundantSeqPrefix)
      ? StreetNormalizer.stripRedundantSeqPrefix(s)
      : stripLabel(s).replace(/^(?:(?:Seq|Stop)\s*#?\s*[0-9A-Za-z.?-]+)\s*(?:[\u00B7\u2022·|:\-]+\s*)/i, '').trim();

    const rest = parts.slice(1).map(stripLabel).filter(Boolean);
    if (rest.length >= 1 && /^(?:seq|stop)\s*#?\s*[0-9.?]/i.test(rest[0])) {
      seqLabel = rest[0].replace(/^stop/i, 'Seq');
      addrLabel = stripDupSeq(rest[1] || '');
      recipientName = stripDupSeq(rest.slice(2).join(' · '));
    } else {
      addrLabel = stripDupSeq(rest[0] || '');
      recipientName = stripDupSeq(rest.slice(1).join(' · '));
    }
    return { tracking, seqLabel, addrLabel, recipientName };
  }

  // 3. Legacy comma + pipe format ("BARCODE, Seq #130 | 820 APOLLO DR") or plain barcode
  const commaIdx = trimmed.indexOf(',');
  let tracking = '';
  let metaText = '';
  if (commaIdx !== -1) {
    tracking = trimmed.substring(0, commaIdx).trim().toUpperCase();
    metaText = trimmed.substring(commaIdx + 1).trim();
  } else {
    tracking = trimmed.toUpperCase();
  }
  if (!tracking) return null;

  let seqLabel = '';
  let addrLabel = metaText;
  let recipientName = '';

  const pipeIdx = metaText.indexOf('|');
  if (pipeIdx !== -1) {
    const pParts = metaText.split('|').map(s => String(s || '').trim().replace(/^Label\s*#?\s*\d+\s*(?:[\u00B7\u2022·|:\-]+\s*)?/i, '').trim()).filter(Boolean);
    if (pParts.length && /^(?:seq|stop)\s*#?\s*[0-9.?]/i.test(pParts[0])) {
      seqLabel = pParts[0].replace(/^stop/i, 'Seq');
      addrLabel = pParts[1] || '';
      recipientName = pParts.slice(2).join(' · ');
    } else {
      addrLabel = pParts[0] || '';
      recipientName = pParts.slice(1).join(' · ');
    }
  } else {
    const stopMatch = metaText.match(/^(?:\[[^\]]+\]\s*)?(Stop\s*#[0-9.?]+|Seq\s*#[0-9.?]+)\s*[-–|:]\s*(.*)$/i);
    if (stopMatch) {
      seqLabel = stopMatch[1].replace(/^stop/i, 'Seq');
      addrLabel = stopMatch[2].trim();
    }
  }

  // 4. Enrich from shared structured map or active manifest if plain barcode was entered
  if (!addrLabel && !recipientName) {
    const cached = window.bulkTaskStructuredMap.get(tracking);
    if (cached) {
      if (!seqLabel && cached.seqLabel) seqLabel = cached.seqLabel;
      if (cached.addrLabel) addrLabel = cached.addrLabel;
      if (cached.recipientName) recipientName = cached.recipientName;
    } else if (typeof preloadSession !== 'undefined' && preloadSession && Array.isArray(preloadSession.packages)) {
      const m = preloadSession.packages.find(p => String(p.barcode || '').toUpperCase() === tracking);
      if (m) {
        const rs = m.rawSeqLabel || m.seq;
        if (rs && rs !== '?') seqLabel = 'Seq #' + rs;
        addrLabel = m.fullAddress || m.cardAddress || m.addressLine1 || m.address || '';
        recipientName = m.recipient || '';
      }
    }
  }

  return { tracking, seqLabel, addrLabel, recipientName };
}

window.transferItemsToBulkTask = function(rawItems, sourceLabel) {
  const arr = Array.isArray(rawItems) ? rawItems : [];
  if (!arr.length) {
    showToast('No items available to send to Bulk Task', 'warn');
    return;
  }

  const formattedLines = [];
  arr.forEach(item => {
    if (!item) return;
    if (typeof item === 'string') {
      const clean = item.trim();
      if (clean) formattedLines.push(clean);
      return;
    }
    const trk = String(item.trackingNumber || item.barcode || '').trim().toUpperCase();
    if (!trk) return;
    const rawSeq = String(item.rawSeqLabel || item.seq || '').trim();
    const seqLabel = (rawSeq && rawSeq !== '?' && rawSeq !== 'null' && rawSeq !== 'undefined')
      ? (/^(?:seq|stop)/i.test(rawSeq) ? rawSeq.replace(/^stop/i, 'Seq') : ('Seq #' + rawSeq))
      : '';
    const street = String(item.streetAddress || item.addressLine1 || item.address || '').trim();
    const csz = [item.city, item.state, item.zip].filter(Boolean).join(' ').trim();
    const addrLabel = (street && csz && !street.toUpperCase().includes(csz.toUpperCase()))
      ? (street + ', ' + csz)
      : (street || csz || String(item.fullAddress || item.cardAddress || '').trim());
    const recipientName = String(item.recipientName || item.recipient || item.clientName || '').trim();

    window.bulkTaskStructuredMap.set(trk, { tracking: trk, seqLabel, addrLabel, recipientName });

    const segments = [trk];
    if (seqLabel) segments.push(seqLabel);
    if (addrLabel) segments.push(addrLabel);
    if (recipientName) segments.push(recipientName);
    formattedLines.push(segments.join(' | '));
  });

  if (!formattedLines.length) {
    showToast('No valid barcodes to transfer', 'warn');
    return;
  }

  $('#barcodesBatchText').val(formattedLines.join('\n'));
  switchToTab('bulk-task-tab');
  setTimeout(() => {
    processBatch();
    showToast('Loaded ' + formattedLines.length + ' stop(s) into Bulk Task' + (sourceLabel ? ' (' + sourceLabel + ')' : ''), 'ok');
  }, 180);
};

function setBulkControlsDisabledState(isDisabled) {
  const ids = ['#bulkPrintBtn', '#bulkPdfBtn', '#bulkCopyBtn', '#bulkExportMenuBtn', '#autoScrollBtn'];
  ids.forEach(sel => {
    if (isDisabled) $(sel).addClass('disabled');
    else $(sel).removeClass('disabled');
  });
}

async function processBatch(){
  const rawFieldText = $('#barcodesBatchText').val();
  const barcodeDisplay = $("#batchBarcodeDisplay");

  if (typeof pauseBulkAutoScroll === 'function') {
    pauseBulkAutoScroll(true);
  }
  const listScrollerEl = document.getElementById('bulkBarcodeListScroller');
  if (listScrollerEl) {
    listScrollerEl.scrollTop = 0;
  }

  barcodeDisplay.empty();
  let count = 0;

  const lines = String(rawFieldText || '').split(/\n/);
  const trackingData = [];

  lines.forEach(line => {
    const parsed = parseBulkTaskStructuredLine(line);
    if (parsed && parsed.tracking) {
      trackingData.push(parsed);
    }
  });

  window.currentBulkTaskRenderedItems = trackingData;

  const html = [];
  for (const element of trackingData) {
    count = count + 1;
    // Normalize through StreetNormalizer so preview & PDF share exact Line 1 ("SEQ #1") + Line 2 ("ADDRESS · RECIPIENT") without duplicate Seq prefix
    const norm = (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.normalizePdfLabelItem)
      ? StreetNormalizer.normalizePdfLabelItem({
          trackingNumber: element.tracking,
          seqLabel: element.seqLabel,
          streetAddress: element.addrLabel,
          recipientName: element.recipientName
        }, count - 1)
      : {
          trackingNumber: element.tracking,
          seqHeader: (element.seqLabel || ('SEQ #' + count)).toUpperCase(),
          streetAddress: element.addrLabel || '',
          recipientName: element.recipientName || '',
          detailLine: [element.addrLabel, element.recipientName].filter(Boolean).join(' · ').toUpperCase()
        };

    const primaryLine = norm.seqHeader || ('SEQ #' + count);
    const secondaryLine = norm.detailLine || '';
    const safeCanvasId = `bbc-${count}`;

    html.push(`
      <div class="label-card" style="background:#FFFFFF;"
           data-tracking="${escapeHtml(norm.trackingNumber)}"
           data-seq="${escapeHtml(primaryLine)}"
           data-recipient="${escapeHtml(norm.recipientName || '')}"
           data-addr="${escapeHtml(norm.streetAddress || '')}">
        <div class="w-100">
          <div class="label-addr-primary">${escapeHtml(primaryLine)}</div>
          ${secondaryLine ? `<div class="label-seq-sub">${escapeHtml(secondaryLine)}</div>` : ''}
        </div>
        <canvas id="${safeCanvasId}"></canvas>
        <div class="label-tracking-mono">${escapeHtml(norm.trackingNumber)}</div>
      </div>
    `);
  }

  if (!count){
    barcodeDisplay.html('<p class="label-empty">No valid entries found. Add one barcode per line.</p>');
    setBulkControlsDisabledState(true);
    $("#bulkLabelCount").text("0 labels");
    return;
  }

  barcodeDisplay.html(html.join(""));

  for (let idx = 0; idx < trackingData.length; idx++) {
    const element = trackingData[idx];
    const canvasSel = `#bbc-${idx + 1}`;
    try {
      JsBarcode(canvasSel, element.tracking, {
        format: "CODE128",
        width: (element.tracking.length > 15) ? 1.85 : 2.2,
        marginTop: 6,
        marginBottom: 6,
        marginLeft: 16,
        marginRight: 16,
        background: "#FFFFFF",
        lineColor: "#000000",
        height: 58,
        displayValue: false
      });
    } catch (e) {
      console.warn("JsBarcode batch render error:", e);
    }
  }

  setBulkControlsDisabledState(false);
  $("#bulkLabelCount").text(count + (count === 1 ? " label" : " labels"));
  showToast(count + (count === 1 ? " label generated" : " labels generated"), "ok");
}

function applyBulkLabelSize(sizeMode) {
  const container = $('#batchBarcodeDisplay');
  container.removeClass('bulk-size-small bulk-size-medium bulk-size-large bulk-size-full');
  const valid = ['small', 'medium', 'large', 'full'].includes(sizeMode) ? sizeMode : 'medium';
  container.addClass('bulk-size-' + valid);
  const selectEl = document.getElementById('bulkLabelSize');
  if (selectEl && selectEl.value !== valid) {
    selectEl.value = valid;
  }
  try {
    localStorage.setItem('bt_bulk_label_size', valid);
  } catch (e) {}
}

function toggleBulkExportMenu(evt) {
  if (evt && evt.stopPropagation) evt.stopPropagation();
  const btn = $('#bulkExportMenuBtn');
  if (btn.hasClass('disabled')) return;
  const menu = $('#bulkExportMenu');
  const isOpen = menu.is(':visible');
  if (isOpen) {
    closeBulkExportMenu();
  } else {
    menu.show();
    btn.addClass('is-open').attr('aria-expanded', 'true');
  }
}

function closeBulkExportMenu() {
  $('#bulkExportMenu').hide();
  $('#bulkExportMenuBtn').removeClass('is-open').attr('aria-expanded', 'false');
}

function printBulkLabels(){
  if ($("#bulkPrintBtn").hasClass("disabled")) return;
  window.print();
}

function copyBulkBarcodeList(){
  if ($("#bulkCopyBtn").hasClass("disabled")) return;
  const codes = [];
  $("#batchBarcodeDisplay .label-card").each(function () {
    const trk = ($(this).attr("data-tracking") || "").trim();
    if (trk) codes.push(trk);
  });
  if (!codes.length) {
    showToast("No barcodes to copy", "warn");
    return;
  }
  navigator.clipboard.writeText(codes.join("\n")).then(function () {
    showToast("Copied " + codes.length + (codes.length === 1 ? " barcode" : " barcodes") + " to clipboard", "ok");
  }).catch(function () {
    showToast("Copy failed — clipboard permission denied", "err");
  });
}

function exportBulkPdf(){
  if ($("#bulkPdfBtn").hasClass("disabled")) return;
  if (typeof window.jspdf === "undefined" || typeof StreetNormalizer === "undefined" || !StreetNormalizer.exportSharedPdfLabelSheet) {
    showToast("PDF library failed to load", "err");
    return;
  }

  const items = [];
  $("#batchBarcodeDisplay .label-card").each(function () {
    const card = $(this);
    items.push({
      trackingNumber: card.attr("data-tracking") || "",
      seqLabel: card.attr("data-seq") || "",
      recipientName: card.attr("data-recipient") || "",
      streetAddress: card.attr("data-addr") || ""
    });
  });

  if (!items.length) {
    showToast("No labels to export", "warn");
    return;
  }

  try {
    const res = StreetNormalizer.exportSharedPdfLabelSheet(items, {
      jsPDF: window.jspdf.jsPDF,
      JsBarcode: JsBarcode
    });
    showToast("Exported " + res.count + (res.count === 1 ? " label" : " labels") + " to PDF", "ok");
  } catch (err) {
    showToast("PDF export failed: " + (err.message || err), "err");
  }
}

async function processDelimeter() {
  var input = $('#delimeterText').val().trim();
  var lines = input.split('\n');
  var output = '';

  lines.forEach(function(line) {
    if(line){
      var parts = line.split(' - ');
      var name = parts[0].trim();
      var zipCodes = parts[1].trim().split(/\s+/).join('\n');
      var score = parts[2].trim();
      
      output += name + ' - ' + score + '\n' + zipCodes + '\n\n';
    }
  });

  $('#outputText').text(output.trim());
  if (output.trim()) {
    showToast("Reformatted", "ok");
  }
}

function copyDelimeterOutput(){
  const text = $('#outputText').text();
  if (!text.trim()) {
    showToast("Nothing to copy yet", "warn");
    return;
  }
  navigator.clipboard.writeText(text).then(function () {
    showToast("Copied to clipboard", "ok");
  }).catch(function () {
    showToast("Copy failed \u2014 select the text manually", "err");
  });
}

/* -------------------------------------------------- shared toast -------------------------------------------------- */

let toastTimer;
function showToast(message, kind){
  const el = $("#appToast");
  if (!el.length) return;
  el.text(message);
  el.removeClass("ok warn err");
  if (kind) el.addClass(kind);
  el.addClass("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    el.removeClass("show");
  }, 2200);
}

function renderModal(){
  const field = $("#barcodeNumber");
  const text = (field.val() || '').toUpperCase().trim();
  if (text) {
    $("#printButton").removeClass("disabled");
    compositeBarcodeLabelCanvas('barcodeModal', text, getGenerateLabelMeta(text));
  } else {
    $("#printButton").addClass("disabled");
    JsBarcode("#barcodeModal", " ", {
      lineColor: "#000",
      height: 45,
      displayValue: false
    });
  }
}

function transferDescription(evt){
  let descriptionField  = $(evt) 
  $("#description").val(descriptionField.val())
}

function clearNameField() {
  $("#barcodeName").val("");
  updateExportModal();
}

function updateExportModal() {
  const text = ($("#barcodeNumber").val() || '').toUpperCase().trim();
  const customName = ($("#barcodeName").val() || '').trim();
  const streetClient = ($("#generateStreetClientLabel").val() || '').trim();
  const effectiveCaption = customName || streetClient;

  if (text) {
    const meta = getGenerateLabelMeta(text);
    if (effectiveCaption) meta.topLine = effectiveCaption.toUpperCase();
    compositeBarcodeLabelCanvas('barcodeDuplicate', text, meta);

    const canvas = document.getElementById("barcodeDuplicate");
    if (!canvas) return;
    const dt = canvas.toDataURL('image/png');
    const dlName = customName
      ? (customName.replace(/[^A-Za-z0-9_-]+/g, '_') + '.png')
      : buildGeneratePngFilename(text, streetClient);
    $("#downloadButton").attr("href", dt);
    $("#downloadButton").attr("download", dlName);
  }
}

$(document).ready(function() {
  $("#barcodeName").on("input", updateExportModal);
  $("#generateStreetClientLabel").on("input", function() {
    render();
    updateExportModal();
  });
});

function search(evt) {
  const tracking = ($(evt).val()).toUpperCase();

  if(tracking.length > 6){
    
    findBrand(tracking).then((foundBrands) => {
    console.log(foundBrands);
    $("#brand").text(foundBrands)
    }).catch((err) => {
      console.log(err);
      $("#brand").text(err)
    })
  }
}

function findBrand(barcode){
  return new Promise(function (resolve, reject){
      const prefix = barcode.substring(0, 7);
      if (brandLookupCache.has(prefix)) {
        resolve(brandLookupCache.get(prefix));
        return;
      }

      $.get(domain + "/findBrand/"+barcode, function (data,status) {
        if(data){
          if(data.length > 0){
            brandLookupCache.set(prefix, data[0]._id);
            resolve(data[0]._id);
          }else{
            brandLookupCache.set(prefix, "#- UNREGITERED BRAND -#");
            resolve("#- UNREGITERED BRAND -#");
          }
        }else{
            reject("-- Server Error --");

        }
      })
      // reject("/--");
  });
}

function deleteFile(path){
  $.post(domain + "/delete", {path:path}, function(status){
    if(200){
      if(!path.includes('R4M'))
      $("#roadWarrioirLink").fadeIn("fast").fadeOut("fast").fadeIn("slow");
      return console.log("sucessfull registered deletion");
    }
  });
}

function setTrackingImage(evt) {
  const imageURL = $(evt).attr("imgurl");
  console.log(imageURL);
  $("#trackingPicture").attr("src",imageURL);
}

function trackPackage() {
  const tracking = ($("#barcodeNumber").val() || $("#qrInput").val() || '').trim();
  const listEl = $("#trackingDetails");
  if (!tracking || tracking.length <= 6) {
    listEl.html('<div class="p-3 text-center text-muted small">Enter a valid carrier tracking number to fetch tracking events.</div>');
    $('#genTrackingCountBadge').addClass('d-none');
    return;
  }

  listEl.html('<div class="p-3 text-center text-muted small"><span class="spinner-border spinner-border-sm me-2"></span>Fetching carrier tracking events...</div>');

  getTrackingnInfo(tracking).then(function (details) {
    if (Array.isArray(details) && details.length > 0) {
      let detailsHtml = "";
      details.forEach(detail => {
        detailsHtml += '<div class="list-group-item py-2.5 px-3">' +
          '<div class="d-flex w-100 justify-content-between align-items-center mb-1">' +
            '<strong style="font-size:13px; color:#0f172a;">' + escapeHtml(detail.EventType || 'Event') + '</strong>' +
            '<small class="text-muted" style="font-size:11px;">' + (detail.DateTime ? new Date(detail.DateTime).toLocaleString() : '') + '</small>' +
          '</div>';
        if (detail.Signature) {
          detailsHtml += '<p class="mb-1 small text-secondary">' + escapeHtml(detail.EventLongText || '') + ' | ' + escapeHtml(detail.Location || '') + ': ' + escapeHtml(detail.Signature) +
            ' <i onclick="setTrackingImage(this)" data-bs-toggle="modal" data-bs-target="#trackingPictureModal" imgURL="' + escapeHtml(detail.SignatureImagePath || '') + '" class="bi bi-camera ms-1" style="cursor:pointer; color:#f97316;"></i></p>';
        } else if (detail.PhotoPath) {
          detailsHtml += '<p class="mb-1 small text-secondary">' + escapeHtml(detail.EventLongText || '') + ' | ' + escapeHtml(detail.Location || '') +
            ' <i onclick="setTrackingImage(this)" data-bs-toggle="modal" data-bs-target="#trackingPictureModal" imgURL="' + escapeHtml(detail.PhotoPath) + '" class="bi bi-camera ms-1" style="cursor:pointer; color:#f97316;"></i></p>';
        } else if (detail.EventLongText) {
          detailsHtml += '<p class="mb-1 small text-secondary">' + escapeHtml(detail.EventLongText) + '</p>';
        }
        const locParts = [detail.City, detail.State, detail.PostalCode].filter(Boolean).join(', ');
        if (locParts) {
          detailsHtml += '<small class="text-muted" style="font-size:11px;">' + escapeHtml(locParts) + '</small>';
        }
        detailsHtml += '</div>';
      });
      listEl.html(detailsHtml);
      $('#genTrackingCountBadge').text(details.length).removeClass('d-none');
    } else {
      listEl.html('<div class="p-3 text-center text-muted small">No carrier tracking events reported yet for <span class="mono fw-semibold">' + escapeHtml(tracking) + '</span>.</div>');
      $('#genTrackingCountBadge').addClass('d-none');
    }
  }).catch(() => {
    listEl.html('<div class="p-3 text-center text-muted small">Unable to reach carrier tracking service right now.</div>');
  });
}

function getTrackingnInfo(trackingNumber){
  return new Promise(function (resolve, reject){
    $.get("https://t.lasership.com/Track/"+trackingNumber+"/json", function(details,status){
      if(details){
        resolve(details.Events)
      }else{
        resolve("ERR: Cant find info")
      }
    }).catch((err) =>{
      if(err.status === 404){
        resolve(err.status); 
      }else{
        console.log("Something Happened");
      }
    })
  });
}

function checkAndTrack() {
  const tracking = $("#barcodeNumber").val();
  if(tracking && tracking.length > 6){
    $("#trackPackageBtn").removeClass("disabled")
    $("#trackPackageBtn").click();
    render();
  }
}
/* -------------------------------------------------- Bulk Task Dedicated Container rAF Auto Scroll Engine -------------------------------------------------- */
const BASE_PX_PER_SEC = 75; // 0.5x = 37.5 px/s, 1x = 75 px/s, 1.5x = 112.5 px/s, 2x = 150 px/s, 3x = 225 px/s
const speedRef = { current: 1 };
const loopRef = { current: false };
const subPixelRef = { current: 0 };
const barcodeListRef = {
  get current() {
    return document.getElementById('bulkBarcodeListScroller');
  }
};
const previewCardRef = {
  get current() {
    return document.getElementById('bulkPreviewPanel');
  }
};

let bulkAutoScrollRafId = null;
let bulkAutoScrollActive = false;
let bulkAutoScrollLastTime = 0;

function formatBulkSpeedBadge(mult) {
  const n = Math.round(parseFloat(mult) * 100) / 100;
  return n + 'x';
}

function syncBulkScrollPrefsUI() {
  const currentSpeed = speedRef.current;
  const labelText = formatBulkSpeedBadge(currentSpeed);
  $('#bulkSpeedBtnLabel').text(labelText);
  const slider = document.getElementById('bulkScrollSpeedSlider');
  if (slider) slider.value = String(currentSpeed);
  $('.bulk-speed-preset').each(function () {
    const presetVal = parseFloat($(this).attr('data-scroll-speed'));
    $(this).toggleClass('active', Math.abs(presetVal - currentSpeed) < 0.01);
  });
  const loopEl = document.getElementById('bulkScrollLoopToggle');
  if (loopEl) loopEl.checked = Boolean(loopRef.current);
}

function bindBarcodeListDirectInterrupts() {
  const listEl = barcodeListRef.current;
  if (!listEl || listEl.dataset.bulkInterruptBound === 'true') return;
  listEl.dataset.bulkInterruptBound = 'true';
  listEl.style.scrollBehavior = 'auto';

  listEl.addEventListener('touchstart', function () {
    if (bulkAutoScrollActive) {
      pauseBulkAutoScroll(true);
    }
  }, { passive: true });

  listEl.addEventListener('wheel', function () {
    if (bulkAutoScrollActive) {
      pauseBulkAutoScroll(true);
    }
  }, { passive: true });
}

function initBulkTaskToolbarPrefs() {
  try {
    const savedSpeed = parseFloat(localStorage.getItem('bt_bulk_scroll_speed'));
    if (!isNaN(savedSpeed) && savedSpeed >= 0.25 && savedSpeed <= 5) {
      speedRef.current = savedSpeed;
    }
    const savedLoop = localStorage.getItem('bt_bulk_scroll_loop');
    if (savedLoop !== null) {
      loopRef.current = savedLoop === 'true';
    }
    const savedSize = localStorage.getItem('bt_bulk_label_size');
    if (savedSize && ['small', 'medium', 'large', 'full'].includes(savedSize)) {
      applyBulkLabelSize(savedSize);
    }
  } catch (e) {}
  bindBarcodeListDirectInterrupts();
  syncBulkScrollPrefsUI();
}

function toggleBulkSpeedStrip(evt) {
  if (evt && evt.stopPropagation) evt.stopPropagation();
  const strip = $('#bulkScrollSettingsStrip');
  const btn = $('#bulkSpeedToggleBtn');
  const willOpen = !strip.is(':visible');
  if (willOpen) {
    strip.slideDown(130);
    btn.addClass('is-open').attr('aria-expanded', 'true');
  } else {
    strip.slideUp(120);
    btn.removeClass('is-open').attr('aria-expanded', 'false');
  }
}

function setBulkScrollSpeed(val) {
  const parsed = parseFloat(val);
  if (isNaN(parsed) || parsed <= 0) return;
  const nextSpeed = Math.min(4, Math.max(0.25, Math.round(parsed * 100) / 100));
  // Update live ref immediately so active requestAnimationFrame loop reflects speed on next frame
  speedRef.current = nextSpeed;
  try {
    localStorage.setItem('bt_bulk_scroll_speed', String(nextSpeed));
  } catch (e) {}
  syncBulkScrollPrefsUI();
}

function setBulkScrollLoop(enabled) {
  const nextLoop = Boolean(enabled);
  loopRef.current = nextLoop;
  try {
    localStorage.setItem('bt_bulk_scroll_loop', nextLoop ? 'true' : 'false');
  } catch (e) {}
  syncBulkScrollPrefsUI();
}

function updateAutoScrollButtonUI(isScrolling) {
  const btn = $('#autoScrollBtn');
  const icon = $('#autoScrollIcon');
  const label = $('#autoScrollLabel');
  if (isScrolling) {
    btn.addClass('is-scrolling');
    icon.removeClass('bi-play-fill').addClass('bi-pause-fill');
    label.text('Pause');
  } else {
    btn.removeClass('is-scrolling');
    icon.removeClass('bi-pause-fill').addClass('bi-play-fill');
    label.text('Scroll');
  }
}

function pauseBulkAutoScroll() {
  if (bulkAutoScrollRafId) {
    cancelAnimationFrame(bulkAutoScrollRafId);
    bulkAutoScrollRafId = null;
  }
  bulkAutoScrollActive = false;
  bulkAutoScrollLastTime = 0;
  subPixelRef.current = 0;
  updateAutoScrollButtonUI(false);
}

function resetAutoScroll() {
  pauseBulkAutoScroll();
}

function stepBulkAutoScrollFrame(now) {
  if (!bulkAutoScrollActive) return;

  const el = barcodeListRef.current;
  if (!el) {
    pauseBulkAutoScroll();
    return;
  }

  if (!bulkAutoScrollLastTime) {
    bulkAutoScrollLastTime = now;
    bulkAutoScrollRafId = requestAnimationFrame(stepBulkAutoScrollFrame);
    return;
  }

  const dt = Math.min(Math.max((now - bulkAutoScrollLastTime) / 1000, 0), 0.1);
  bulkAutoScrollLastTime = now;

  subPixelRef.current += BASE_PX_PER_SEC * speedRef.current * dt;
  const wholePx = Math.trunc(subPixelRef.current);
  if (wholePx >= 1) {
    el.scrollTop += wholePx;
    subPixelRef.current -= wholePx;
  }

  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
    if (loopRef.current) {
      el.scrollTop = 0;
      subPixelRef.current = 0;
    } else {
      pauseBulkAutoScroll();
      return;
    }
  }

  bulkAutoScrollRafId = requestAnimationFrame(stepBulkAutoScrollFrame);
}

function toggleAutoScroll() {
  const btn = $('#autoScrollBtn');
  if (btn.hasClass('disabled')) return;

  if (bulkAutoScrollActive) {
    pauseBulkAutoScroll();
    return;
  }

  const cards = document.querySelectorAll('#batchBarcodeDisplay .label-card');
  if (!cards.length) {
    showToast('Generate barcodes first to auto-scroll', 'warn');
    return;
  }

  bindBarcodeListDirectInterrupts();
  const el = barcodeListRef.current;
  if (!el) return;
  el.style.scrollBehavior = 'auto';

  // Frame Label Preview card cleanly once so pinned controls & scroll container sit in view
  const previewCard = previewCardRef.current;
  if (previewCard && typeof previewCard.scrollIntoView === 'function') {
    previewCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (el.scrollHeight <= el.clientHeight + 2) {
    showToast('All labels fit in view — add more or increase label size to scroll', 'warn');
    pauseBulkAutoScroll();
    return;
  }

  // If already at the bottom of the barcode list, start cleanly from the top
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
    el.scrollTop = 0;
  }

  bulkAutoScrollActive = true;
  bulkAutoScrollLastTime = 0;
  subPixelRef.current = 0;
  updateAutoScrollButtonUI(true);
  bulkAutoScrollRafId = requestAnimationFrame(stepBulkAutoScrollFrame);
}

(function bindBulkMenuAndLifecycleGuards() {
  document.addEventListener('click', function (e) {
    const wrap = document.getElementById('bulkExportDropdownWrap');
    if (wrap && e.target && !wrap.contains(e.target)) {
      closeBulkExportMenu();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      closeBulkExportMenu();
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && bulkAutoScrollActive) {
      pauseBulkAutoScroll();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBulkTaskToolbarPrefs);
  } else {
    setTimeout(initBulkTaskToolbarPrefs, 0);
  }
})();
// --- QR Code Logic ---
const debouncedGenerateQr = debounce(generateQrCode, 200);

$("#qrInput, #qrColorDark, #qrColorLight, #qrCorrection, #qrMargin").on("input change", debouncedGenerateQr);

function generateQrCode() {
  const text = ($("#qrInput").val() || $("#barcodeNumber").val() || '').trim();
  const canvas = document.getElementById("qrCanvas");

  if (text && canvas) {
    $("#qrPrintArea").show();
    if (typeof QRCode !== 'undefined') {
      QRCode.toCanvas(canvas, text, {
        width: 205,
        margin: parseInt($("#qrMargin").val()) || 2,
        color: {
          dark: $("#qrColorDark").val() || '#000000',
          light: $("#qrColorLight").val() || '#ffffff'
        },
        errorCorrectionLevel: $("#qrCorrection").val() || 'M'
      }, function (error) {
        if (error) console.error(error);
      });
    } else {
      showToast("QR Code library not loaded", "err");
    }
    syncGenHeroCardText();
  } else {
    $("#qrPrintArea").hide();
  }
}

function exportQrCode() {
  const text = $("#qrInput").val().trim();
  if (!text) return;
  
  const canvas = document.getElementById("qrCanvas");
  const dataUrl = canvas.toDataURL("image/png");
  
  const a = document.createElement("a");
  a.href = dataUrl;
  // Generate a clean filename from the input text or a timestamp
  let cleanName = text.replace(/[^a-z0-9]/gi, '_').substring(0, 20);
  if (!cleanName) cleanName = 'qr_code';
  a.download = cleanName + ".png";
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast("QR Code exported", "ok");
}

/* ==========================================================================
   Preload Scan Module
   ========================================================================== */

const PRELOAD_STORAGE_KEY = 'barcode_preload_session_v1';
const EXPORT_LEDGER_STORAGE_KEY = 'barcode_route_export_ledger_v1';

let preloadSession = {
  filename: '',
  timestamp: 0,
  packages: [],
  routes: [],
  active: false
};

let preloadSoundEnabled = true;
let preloadVibrateEnabled = true;
let preloadVoiceEnabled = false;
let preloadStatusFilter = 'all'; // 'all' | 'delta' | 'pending' | 'prescanned'
let preloadScanMode = 'verify';  // 'verify' | 'assign'
let preloadListSortMode = 'seq'; // 'seq' | 'recent'
let preloadCarrierMode = 'auto'; // 'auto' | 'ontrac' | 'speedx' | 'all'
let learnedCarrierProfile = { label: 'Auto', type: 'generic', minLen: 8, maxLen: 34, prefixes: [] };
let preloadZipFilter = 'all';
let preloadZipLocks = new Set();
let preloadDriverFilter = 'all';
let preloadActiveZoneIds = new Set(); // empty = All Zones

const DEFAULT_ZONE_CONFIG = {
  outlierGapThreshold: 15,
  zones: [
    { id: 'zone_a', name: 'Zone A', shortLabel: 'A', color: '#ec4899', driverName: '', isRemainderZone: false, streets: [] },
    { id: 'zone_b', name: 'Zone B', shortLabel: 'B', color: '#8b5cf6', driverName: '', isRemainderZone: false, streets: [] },
    { id: 'zone_c', name: 'Zone C', shortLabel: 'C', color: '#3b82f6', driverName: '', isRemainderZone: false, streets: [] }
  ]
};
let preloadZoneConfig = JSON.parse(JSON.stringify(DEFAULT_ZONE_CONFIG));
let pendingAssignZonePkgId = null;

function ensureActiveZoneConfig(persistIfSeeded = false) {
  const wasEmpty = !preloadZoneConfig || !Array.isArray(preloadZoneConfig.zones) || preloadZoneConfig.zones.length === 0;
  if (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.ensureZoneConfig) {
    preloadZoneConfig = StreetNormalizer.ensureZoneConfig(preloadZoneConfig);
  } else if (wasEmpty) {
    preloadZoneConfig = JSON.parse(JSON.stringify(DEFAULT_ZONE_CONFIG));
  }
  if (wasEmpty && persistIfSeeded && typeof persistUserPrefs === 'function') {
    persistUserPrefs();
  }
  return preloadZoneConfig;
}

// Intentional Workflow Filter States (Late-Wave Delta & Sequence Sub-Batching)
let preloadDeltaFilter = {
  afterTime: '',          // 'HH:MM' 24h string
  unexportedOnly: false
};

let preloadSeqFilter = {
  rangesText: '',         // e.g. '25-66, 87-117'
  excludeText: '',        // e.g. '33, 41'
  adHocIncludeIds: []     // array of pkg.id overrides
};

// Draft state inside Sequence Builder sheet before tapping Apply
let draftSeqAdHocIds = new Set();
let draftZipLocks = new Set();

// Pre-Export Status Audit ("Safety Gate" Drawer) state
let currentAuditTarget = 'bulk_display'; // 'bulk_display' | 'circuit' | 'copy_barcodes' | 'roadwarrior' | 'pdf' | 'xlsx'
let currentViewerPackages = [];
let viewerAutoScrollRaf = null;
let viewerIsAutoScrolling = false;

const DRIVER_COLORS = [
  '#FF5A1F', // Orange
  '#1D63ED', // Royal Blue
  '#059669', // Emerald
  '#7C3AED', // Purple
  '#D97706', // Amber
  '#DC2626', // Red
  '#0D9488', // Teal
  '#4F46E5', // Indigo
  '#DB2777', // Pink
  '#475569'  // Slate
];

let preloadStream = null;
let preloadDetector = null;
let preloadZxingReader = null;
let preloadScanning = false;
let preloadPaused = false;
const GLOBAL_SCAN_COOLDOWN_MS = 750;
const SAME_BARCODE_LOCK_MS = 2500;
let globalScanCooldownUntil = 0;
let lastScannedCode = '';
let lastScannedTimestamp = 0;
let lastUndoRecord = null;

let preloadAudioCtx = null;
function getPreloadAudioContext() {
  if (!preloadAudioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) preloadAudioCtx = new AudioContext();
  }
  if (preloadAudioCtx && preloadAudioCtx.state === 'suspended') {
    preloadAudioCtx.resume();
  }
  return preloadAudioCtx;
}

function playPreloadAudio(type) {
  if (!preloadSoundEnabled) return;
  try {
    const ctx = getPreloadAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    const now = ctx.currentTime;

    if (type === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.12);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (type === 'duplicate') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(330, now + 0.08);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.22);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.25);
    }
  } catch (e) {
    console.warn("Preload audio error", e);
  }
}

function triggerPreloadHaptic() {
  if (preloadVibrateEnabled && navigator.vibrate) {
    try { navigator.vibrate([60]); } catch (e) {}
  }
}

function togglePreloadVoice() {
  preloadVoiceEnabled = !preloadVoiceEnabled;
  $('#preloadVoiceIcon').css('color', preloadVoiceEnabled ? 'var(--accent)' : 'var(--muted)');
  if (typeof persistUserPrefs === 'function') persistUserPrefs();
  if (preloadVoiceEnabled) {
    speakText("Voice announcements on");
    showToast("Voice announcements enabled", "ok");
  } else {
    showToast("Voice announcements disabled", "");
  }
}

function speakText(text) {
  if (!('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.05;
    utter.pitch = 1.0;
    window.speechSynthesis.speak(utter);
  } catch (e) {
    console.warn("Speech synthesis error", e);
  }
}

function togglePreloadSound() {
  preloadSoundEnabled = !preloadSoundEnabled;
  const icon = document.getElementById('preloadSoundIcon');
  if (icon) {
    icon.className = preloadSoundEnabled ? 'bi bi-volume-up-fill' : 'bi bi-volume-mute-fill';
    icon.style.color = preloadSoundEnabled ? 'var(--accent)' : 'var(--muted)';
  }
  if (typeof persistUserPrefs === 'function') persistUserPrefs();
  showToast(preloadSoundEnabled ? 'Scan sound enabled' : 'Scan sound muted', preloadSoundEnabled ? 'ok' : '');
}

function togglePreloadVibrate() {
  preloadVibrateEnabled = !preloadVibrateEnabled;
  const icon = document.getElementById('preloadVibrateIcon');
  if (icon) {
    icon.className = preloadVibrateEnabled ? 'bi bi-phone-vibrate' : 'bi bi-phone';
    icon.style.color = preloadVibrateEnabled ? 'var(--accent)' : 'var(--muted)';
  }
  if (typeof persistUserPrefs === 'function') persistUserPrefs();
  showToast(preloadVibrateEnabled ? 'Haptic vibration enabled' : 'Haptic vibration disabled', preloadVibrateEnabled ? 'ok' : '');
}

/* -------------------------------------------------- Session Export / Display Ledger -------------------------------------------------- */

function getTodayDateStamp() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getActiveRouteLedgerKey() {
  if (!preloadSession) return 'default_route';
  const sampleRoute = preloadSession.packages && preloadSession.packages.find(p => p.route);
  if (sampleRoute && sampleRoute.route) {
    return String(sampleRoute.route).trim().toUpperCase();
  }
  if (preloadSession.routes && preloadSession.routes[0] && preloadSession.routes[0].fullLabel) {
    return preloadSession.routes[0].fullLabel.trim().toUpperCase();
  }
  return 'default_route';
}

function loadExportLedger() {
  try {
    const raw = localStorage.getItem(EXPORT_LEDGER_STORAGE_KEY);
    if (!raw) return { date: getTodayDateStamp(), barcodes: {}, routes: {} };
    const parsed = JSON.parse(raw);
    // Keep same-day ledger; auto-rollover on a new calendar day
    if (!parsed || parsed.date !== getTodayDateStamp()) {
      return { date: getTodayDateStamp(), barcodes: {}, routes: {} };
    }
    if (!parsed.barcodes) parsed.barcodes = {};
    if (!parsed.routes) parsed.routes = {};
    return parsed;
  } catch (e) {
    return { date: getTodayDateStamp(), barcodes: {}, routes: {} };
  }
}

function saveExportLedger(ledger) {
  try {
    localStorage.setItem(EXPORT_LEDGER_STORAGE_KEY, JSON.stringify(ledger));
  } catch (e) {
    console.warn("Failed to persist export ledger", e);
  }
}

function recordBarcodesInSessionLedger(pkgs) {
  if (!pkgs || !pkgs.length) return;
  const ledger = loadExportLedger();
  const routeKey = getActiveRouteLedgerKey();
  if (!ledger.routes[routeKey]) ledger.routes[routeKey] = {};
  const now = Date.now();
  pkgs.forEach(p => {
    if (p && p.barcode) {
      const bc = String(p.barcode).trim().toUpperCase();
      ledger.barcodes[bc] = now;
      ledger.routes[routeKey][bc] = now;
    }
  });
  saveExportLedger(ledger);
  updatePreloadMetrics();
  renderPreloadTable();
}

function isBarcodeInExportLedger(barcode, ledgerInstance) {
  if (!barcode) return false;
  const ledger = ledgerInstance || loadExportLedger();
  return Boolean(ledger.barcodes && ledger.barcodes[String(barcode).trim().toUpperCase()]);
}

function confirmClearExportLedger() {
  if (!confirm('Clear today\'s processed export/display ledger? All items will be treated as unexported.')) return;
  localStorage.removeItem(EXPORT_LEDGER_STORAGE_KEY);
  updateLateWaveLivePreview();
  updatePreloadMetrics();
  renderPreloadTable();
  showToast('Session Export Ledger cleared', 'ok');
}

/* -------------------------------------------------- Address & Timestamp Normalization -------------------------------------------------- */

function parseManifestTimestamp(rawVal) {
  if (rawVal === null || rawVal === undefined) {
    return { timestampMs: null, formattedTime: '', minutesOfDay: null, dateStr: '' };
  }
  let s = String(rawVal).trim();
  if (!s || /^(null|none|n\/a|--|-)$/i.test(s)) {
    return { timestampMs: null, formattedTime: '', minutesOfDay: null, dateStr: '' };
  }

  // Normalize YYYY-MM-DD HH:MM:SS -> YYYY-MM-DDTHH:MM:SS for cross-browser local time parsing
  let normalized = s.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})/, '$1T$2');

  // Support time-only strings like "08:43:30" or "8:43 AM"
  if (/^\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?$/i.test(normalized)) {
    const today = getTodayDateStamp();
    const ampmMatch = normalized.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)?$/i);
    if (ampmMatch) {
      let hr = parseInt(ampmMatch[1], 10);
      const min = parseInt(ampmMatch[2], 10);
      const sec = parseInt(ampmMatch[3] || '0', 10);
      const mer = (ampmMatch[4] || '').toUpperCase();
      if (mer === 'PM' && hr < 12) hr += 12;
      if (mer === 'AM' && hr === 12) hr = 0;
      normalized = `${today}T${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    }
  }

  const dt = new Date(normalized);
  if (isNaN(dt.getTime())) {
    return { timestampMs: null, formattedTime: s, minutesOfDay: null, dateStr: '' };
  }

  const hours = dt.getHours();
  const mins = dt.getMinutes();
  const formattedTime = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;

  return {
    timestampMs: dt.getTime(),
    formattedTime,
    minutesOfDay: hours * 60 + mins,
    dateStr
  };
}

function classifyLastEvent(rawEvent) {
  const val = String(rawEvent || '').trim();
  if (!val) return 'blank';
  const lower = val.toLowerCase();
  if (/^(none|null|n\/a|-|--|blank|unscanned|pending|manifested|created|label\s*created|order\s*placed|data\s*received)$/i.test(lower)) {
    return 'blank';
  }
  if (/(load|vehicle|van|ofd|out\s*for\s*delivery|dispatch)/i.test(lower)) {
    return 'loaded';
  }
  if (/(scan|sort|arriv|receiv|inbound|hub|dock|check|verified)/i.test(lower)) {
    return 'scanned';
  }
  return 'scanned';
}

function isPkgLocallyScanned(pkg) {
  if (!pkg) return false;
  if (pkg.scannedLocally === true || pkg.localScanned === true) return true;
  if (pkg.localScanned === false && pkg.scannedLocally !== true) return false;
  return pkg.status === 'prescanned';
}

function getPkgCarrierStatus(pkg) {
  if (!pkg) return '';
  if (pkg.carrierStatus !== undefined && pkg.carrierStatus !== null) {
    return String(pkg.carrierStatus).trim();
  }
  return String(pkg.rawLastEvent || '').trim();
}

function getPkgCarrierClass(pkg) {
  return classifyLastEvent(getPkgCarrierStatus(pkg));
}

function isPkgCarrierScannedOrLoaded(pkg) {
  if (!pkg) return false;
  if (pkg.scannedOnMainApp === true) return true;
  return getPkgCarrierClass(pkg) !== 'blank';
}

function computeLocalOnlyDeltaPackages(pkgs) {
  const list = Array.isArray(pkgs) ? pkgs : [];
  return list.filter(p => isPkgLocallyScanned(p) && !isPkgCarrierScannedOrLoaded(p));
}

function normalizePkgProvenance(pkg) {
  if (!pkg) return pkg;
  if (pkg.localScanned === undefined && pkg.scannedLocally === undefined) {
    pkg.localScanned = pkg.status === 'prescanned';
  } else {
    pkg.localScanned = Boolean(pkg.localScanned || pkg.scannedLocally);
  }
  pkg.scannedLocally = pkg.localScanned;

  if (pkg.localScanned) {
    if (!pkg.localScannedAt) {
      pkg.localScannedAt = pkg.scannedAt ? new Date(pkg.scannedAt).toISOString() : new Date().toISOString();
    }
    if (!pkg.scannedAt) {
      const parsedMs = Date.parse(pkg.localScannedAt);
      pkg.scannedAt = isNaN(parsedMs) ? Date.now() : parsedMs;
    }
    pkg.status = 'prescanned';
  } else {
    pkg.localScannedAt = '';
    pkg.scannedAt = null;
    pkg.status = 'pending';
  }

  if (pkg.carrierStatus === undefined || pkg.carrierStatus === null) {
    pkg.carrierStatus = String(pkg.rawLastEvent || '').trim();
  } else {
    pkg.carrierStatus = String(pkg.carrierStatus).trim();
  }
  if (pkg.rawLastEvent === undefined || pkg.rawLastEvent === null) {
    pkg.rawLastEvent = pkg.carrierStatus;
  }

  if (pkg.carrierEventTime === undefined || pkg.carrierEventTime === null) {
    pkg.carrierEventTime = String(pkg.rawLastEventTime || '').trim();
  } else {
    pkg.carrierEventTime = String(pkg.carrierEventTime).trim();
  }
  if (pkg.rawLastEventTime === undefined || pkg.rawLastEventTime === null) {
    pkg.rawLastEventTime = pkg.carrierEventTime;
  }

  pkg.scannedOnMainApp = Boolean(pkg.scannedOnMainApp === true || classifyLastEvent(pkg.carrierStatus) !== 'blank');
  return pkg;
}

function getEffectivePkgStatus(pkg) {
  if (!pkg) return 'blank';
  if (isPkgLocallyScanned(pkg)) return 'scanned';
  return getPkgCarrierClass(pkg);
}

function getEffectivePkgTimeInfo(pkg) {
  if (!pkg) return { minutesOfDay: null, timestampMs: null, displayTime: '' };
  if (pkg.eventTimestampMs) {
    return {
      minutesOfDay: pkg.eventMinutesOfDay,
      timestampMs: pkg.eventTimestampMs,
      displayTime: pkg.formattedEventTime || ''
    };
  }
  if (pkg.scannedAt) {
    const d = new Date(pkg.scannedAt);
    return {
      minutesOfDay: d.getHours() * 60 + d.getMinutes(),
      timestampMs: pkg.scannedAt,
      displayTime: d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
  }
  return { minutesOfDay: null, timestampMs: null, displayTime: '' };
}

// Parse period-delimited ("750 YOSEMITE DR. SUWANEE. GA. 30024") and comma-delimited addresses cleanly
function parseStructuredAddress(rawAddr, colUnit, colCity, colState, colZip) {
  let raw = String(rawAddr || '').trim();
  let unit = String(colUnit || '').trim();
  let city = String(colCity || '').trim();
  let state = String(colState || '').trim();
  let postalCode = String(colZip || '').trim();
  let addressLine1 = raw;

  if (raw) {
    const trimmed = raw.replace(/\.+\s*$/, '').trim();

    // 1. Period-delimited: "750 YOSEMITE DR. SUWANEE. GA. 30024" or "750 YOSEMITE DR. SUWANEE. GA 30024"
    const periodMatch = trimmed.match(/^(.+?)\.\s*([A-Za-z][A-Za-z\s'-]{1,35})\.\s*([A-Za-z]{2})[.\s]+(\d{5}(?:-\d{4})?)$/);
    // 2. Comma-delimited: "750 YOSEMITE DR, SUWANEE, GA 30024"
    const commaMatch = !periodMatch ? trimmed.match(/^(.+?),\s*([A-Za-z][A-Za-z\s'-]{1,35}),\s*([A-Za-z]{2})[,\s]+(\d{5}(?:-\d{4})?)$/) : null;
    // 3. Period-delimited without state: "750 YOSEMITE DR. SUWANEE. 30024"
    const periodNoState = (!periodMatch && !commaMatch) ? trimmed.match(/^(.+?)\.\s*([A-Za-z][A-Za-z\s'-]{1,35})\.\s*(\d{5}(?:-\d{4})?)$/) : null;

    if (periodMatch || commaMatch) {
      const m = periodMatch || commaMatch;
      addressLine1 = m[1].trim().replace(/\.$/, '').trim();
      if (!city) city = m[2].trim();
      if (!state) state = m[3].trim().toUpperCase();
      if (!postalCode) postalCode = m[4].trim().split('-')[0];
    } else if (periodNoState) {
      addressLine1 = periodNoState[1].trim().replace(/\.$/, '').trim();
      if (!city) city = periodNoState[2].trim();
      if (!postalCode) postalCode = periodNoState[3].trim().split('-')[0];
    } else if (!postalCode) {
      const zm = trimmed.match(/\b(\d{5})(?:-\d{4})?\s*$/);
      if (zm) postalCode = zm[1];
    }
  }

  if (postalCode && postalCode.includes('-')) {
    postalCode = postalCode.split('-')[0];
  }

  let streetWithUnit = addressLine1;
  if (unit && streetWithUnit && !streetWithUnit.toUpperCase().includes(unit.toUpperCase())) {
    streetWithUnit = `${streetWithUnit}, ${unit}`;
  } else if (unit && !streetWithUnit) {
    streetWithUnit = unit;
  }

  const stateZip = [state, postalCode].filter(Boolean).join(' ');
  const fullAddress = [streetWithUnit, city, stateZip].filter(Boolean).join(', ') || raw || 'No address specified';
  const cardAddress = streetWithUnit
    ? (postalCode && !streetWithUnit.includes(postalCode) ? `${streetWithUnit}, ${postalCode}` : streetWithUnit)
    : fullAddress;

  return {
    addressLine1: streetWithUnit || fullAddress,
    rawStreetOnly: addressLine1 || fullAddress,
    unit,
    city,
    state,
    postalCode,
    fullAddress,
    cardAddress
  };
}

/* -------------------------------------------------- Strict Numeric Sequence Sorting -------------------------------------------------- */

function parseSeqNumeric(seqVal) {
  if (seqVal === null || seqVal === undefined) return Number.POSITIVE_INFINITY;
  const s = String(seqVal).trim();
  if (!s || s === '?') return Number.POSITIVE_INFINITY;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}

function sortPackagesBySequenceNumeric(pkgs) {
  if (!Array.isArray(pkgs)) return [];
  return [...pkgs].sort((a, b) => {
    const keyA = (a && a.effectiveOrderKey !== undefined && Number.isFinite(a.effectiveOrderKey))
      ? a.effectiveOrderKey
      : parseSeqNumeric(a && a.seq);
    const keyB = (b && b.effectiveOrderKey !== undefined && Number.isFinite(b.effectiveOrderKey))
      ? b.effectiveOrderKey
      : parseSeqNumeric(b && b.seq);
    if (keyA !== keyB) return keyA - keyB;
    return (a.origIndex ?? 0) - (b.origIndex ?? 0);
  });
}

function getActiveRemainderZoneId() {
  ensureActiveZoneConfig(false);
  const remZ = (preloadZoneConfig.zones || []).find(z => Boolean(z.isRemainderZone));
  return remZ ? remZ.id : '';
}

function applySpatialSlottingToSession() {
  ensureActiveZoneConfig(false);
  if (!preloadSession || !Array.isArray(preloadSession.packages) || !preloadSession.packages.length) return;
  if (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.computeSpatialSlotting) {
    StreetNormalizer.computeSpatialSlotting(preloadSession.packages, preloadZoneConfig, {
      outlierGapThreshold: (preloadZoneConfig && preloadZoneConfig.outlierGapThreshold) || 15,
      remainderZoneId: getActiveRemainderZoneId()
    });
  }
}

/* -------------------------------------------------- Storage Persistence & Initialization -------------------------------------------------- */

/* -------------------------------------------------- Carrier Pattern Auto-Learner & Silent Noise Guard -------------------------------------------------- */

const ONTRAC_TRACKING_REGEX = /^(?:D100\d{11}|1LS[A-Z0-9]{10,}|C\d{14}|LX[A-Z0-9]{6,}|L[A-Z]{2}\d{8,}|C\d{2}[A-Z0-9]{8,}|D\d{2}[A-Z0-9]{8,})$/i;
const SPEEDX_TRACKING_REGEX = /^SPX[A-Z0-9]{10,}$/i;
const GOBOLT_TRACKING_REGEX = /^(?:GB[A-Z0-9]{6,}|GOBOLT[A-Z0-9-]{5,})$/i;

function normalizeCarrierModeValue(val) {
  if (!val) return 'auto';
  const v = String(val).toLowerCase().trim();
  if (v === 'ontrac') return 'ontrac';
  if (v === 'speedx') return 'speedx';
  if (v === 'gobolt') return 'gobolt';
  if (v === 'all' || v === 'any') return 'all';
  return 'auto';
}

function learnManifestCarrierProfile(pkgs) {
  const list = Array.isArray(pkgs) ? pkgs : [];
  if (!list.length) {
    learnedCarrierProfile = { label: 'Auto', type: 'generic', minLen: 8, maxLen: 34, prefixes: [] };
    return learnedCarrierProfile;
  }

  let ontracCount = 0;
  let speedxCount = 0;
  let minLen = 999;
  let maxLen = 0;
  const prefixCounts = {};

  list.forEach(p => {
    const bc = String((p && p.barcode) || '').trim().toUpperCase();
    if (!bc) return;
    if (bc.length < minLen) minLen = bc.length;
    if (bc.length > maxLen) maxLen = bc.length;

    if (ONTRAC_TRACKING_REGEX.test(bc)) ontracCount++;
    if (SPEEDX_TRACKING_REGEX.test(bc)) speedxCount++;

    const pfx3 = bc.slice(0, 3);
    if (pfx3.length >= 2) {
      prefixCounts[pfx3] = (prefixCounts[pfx3] || 0) + 1;
    }
  });

  const total = list.length;
  const safeMinLen = minLen === 999 ? 8 : Math.max(8, minLen - 2);
  const safeMaxLen = maxLen === 0 ? 34 : Math.min(42, maxLen + 4);
  const threshold = Math.max(1, Math.floor(total * 0.05));
  const commonPrefixes = Object.keys(prefixCounts).filter(k => prefixCounts[k] >= threshold);

  if (ontracCount > 0 && speedxCount === 0 && ontracCount >= total * 0.4) {
    learnedCarrierProfile = { label: 'OnTrac', type: 'ontrac', minLen: safeMinLen, maxLen: safeMaxLen, prefixes: commonPrefixes };
  } else if (speedxCount > 0 && ontracCount === 0 && speedxCount >= total * 0.4) {
    learnedCarrierProfile = { label: 'SpeedX', type: 'speedx', minLen: safeMinLen, maxLen: safeMaxLen, prefixes: commonPrefixes };
  } else if (ontracCount > 0 && speedxCount > 0 && (ontracCount + speedxCount) >= total * 0.4) {
    learnedCarrierProfile = { label: 'OnTrac/SpeedX', type: 'ontrac_speedx', minLen: safeMinLen, maxLen: safeMaxLen, prefixes: commonPrefixes };
  } else {
    let topPfx = commonPrefixes[0] || '';
    let label = 'Manifest';
    if (topPfx === 'TBA') label = 'Amazon TBA';
    else if (topPfx.startsWith('1Z')) label = 'UPS';
    else if (/^9[2-5]/.test(topPfx)) label = 'USPS';
    else if (topPfx) label = topPfx + '...';
    learnedCarrierProfile = { label, type: 'learned', minLen: safeMinLen, maxLen: safeMaxLen, prefixes: commonPrefixes };
  }

  return learnedCarrierProfile;
}

function matchesActiveCarrierPattern(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return false;

  const mode = normalizeCarrierModeValue(preloadCarrierMode);
  if (mode === 'all') return true;

  // Always reject 5-digit/9-digit numeric ZIP codes (e.g. 30024 or 30024-1234) and short sort tags
  if (/^\d{5}(?:-?\d{4})?$/.test(code) || code.length < 8) {
    return false;
  }

  if (mode === 'ontrac') {
    return ONTRAC_TRACKING_REGEX.test(code);
  }

  if (mode === 'speedx') {
    return SPEEDX_TRACKING_REGEX.test(code);
  }

  if (mode === 'gobolt') {
    return GOBOLT_TRACKING_REGEX.test(code);
  }

  // mode === 'auto' (Auto-Match Manifest)
  if (preloadSession && Array.isArray(preloadSession.packages) && preloadSession.packages.some(p => p.barcode === code)) {
    return true;
  }

  if (learnedCarrierProfile.type === 'ontrac') {
    return ONTRAC_TRACKING_REGEX.test(code);
  }
  if (learnedCarrierProfile.type === 'speedx') {
    return SPEEDX_TRACKING_REGEX.test(code);
  }
  if (learnedCarrierProfile.type === 'ontrac_speedx') {
    return ONTRAC_TRACKING_REGEX.test(code) || SPEEDX_TRACKING_REGEX.test(code);
  }

  // Learned generic manifest profile: check length window + prefix or standard carrier formats
  if (code.length < learnedCarrierProfile.minLen || code.length > learnedCarrierProfile.maxLen) {
    return false;
  }
  if (ONTRAC_TRACKING_REGEX.test(code) || SPEEDX_TRACKING_REGEX.test(code) || /^TBA\d{10,}$/i.test(code) || /^1Z[A-Z0-9]{14,}$/i.test(code) || /^9[2-5]\d{18,24}$/.test(code)) {
    return true;
  }
  if (learnedCarrierProfile.prefixes && learnedCarrierProfile.prefixes.length > 0) {
    return learnedCarrierProfile.prefixes.some(pfx => code.startsWith(pfx));
  }
  return code.length >= 10;
}

function setPreloadCarrierMode(mode, silent = false) {
  preloadCarrierMode = normalizeCarrierModeValue(mode);
  updateCarrierPillUI();
  savePreloadSession();
  if (typeof persistUserPrefs === 'function') persistUserPrefs();
  if (!silent) {
    const names = {
      auto: `Carrier filter: Auto-Match (${learnedCarrierProfile.label})`,
      ontrac: 'Carrier filter: OnTrac / LaserShip',
      speedx: 'Carrier filter: SpeedX',
      all: 'Carrier filter off (All Barcodes)'
    };
    showToast(names[preloadCarrierMode] || 'Carrier filter updated', 'ok');
  }
}

function updateCarrierPillUI() {
  const mode = normalizeCarrierModeValue(preloadCarrierMode);
  let pillLabel = 'Carrier: Auto';
  if (mode === 'auto') {
    pillLabel = learnedCarrierProfile && learnedCarrierProfile.label && learnedCarrierProfile.label !== 'Auto'
      ? `Carrier: Auto (${learnedCarrierProfile.label})`
      : 'Carrier: Auto';
  } else if (mode === 'ontrac') {
    pillLabel = 'Carrier: OnTrac';
  } else if (mode === 'speedx') {
    pillLabel = 'Carrier: SpeedX';
  } else {
    pillLabel = 'Carrier: All';
  }

  $('#scannerCarrierPillText').text(pillLabel);
  if (learnedCarrierProfile && learnedCarrierProfile.label) {
    $('#carrierAutoLearnedHint').text(`Detected: ${learnedCarrierProfile.label} (${learnedCarrierProfile.minLen}–${learnedCarrierProfile.maxLen} chars)`);
  }

  $('.carrier-opt-item').removeClass('active');
  $(`.carrier-opt-item[data-carrier="${mode}"]`).addClass('active');
  $('#preloadCarrierFilter').val(mode);
}

function togglePreloadListSortMode() {
  preloadListSortMode = preloadListSortMode === 'recent' ? 'seq' : 'recent';
  updateSortToggleUI();
  savePreloadSession();
  if (typeof persistUserPrefs === 'function') persistUserPrefs();
  renderPreloadTable();
}

function updateSortToggleUI() {
  const isRecent = preloadListSortMode === 'recent';
  const btn = $('#preloadSortToggleBtn');
  btn.toggleClass('recent-active', isRecent);
  $('#preloadSortToggleIcon').attr('class', isRecent ? 'bi bi-clock-history' : 'bi bi-sort-numeric-down');
  $('#preloadSortToggleText').text(isRecent ? 'Recent First' : 'Sort: Seq #');
}

/* -------------------------------------------------- IndexedDB Zero-Prompt Vault, Rolling Session History & MongoDB / ACED SSO Sync -------------------------------------------------- */

const IDB_NAME = 'BarcodeToolVaultDB';
const IDB_VERSION = 1;
const GUEST_DEVICE_KEY = 'aced_barcode_device_id_v1';
const USER_PREFS_LS_KEY = 'aced_barcode_user_prefs_v1';

let userRetentionDays = 3; // 3 | 7 | 10
let acedAuthState = {
  authenticated: false,
  user: null,
  mongoConnected: false,
  hubUrl: 'https://aceddivision.com',
  ssoLoginUrl: '',
  cloudHistory: []
};
let preMergeCheckpointSession = null;
let pendingMergePlan = null;
let cloudSyncDebounceTimer = null;
let pendingOfflineSync = false;

function getApiBasePath() {
  const domEl = document.getElementById('domain');
  const dom = domEl ? (domEl.getAttribute('domain') || '').trim() : '';
  return (dom ? dom.replace(/\/$/, '') : '') + '/api/barcode';
}

function getOrCreateGuestDeviceId() {
  try {
    let id = localStorage.getItem(GUEST_DEVICE_KEY);
    if (!id) {
      id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem(GUEST_DEVICE_KEY, id);
    }
    return id;
  } catch (e) {
    return 'dev_ephemeral_001';
  }
}

function openVaultDB() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = function(evt) {
        const db = evt.target.result;
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv');
        }
        if (!db.objectStoreNames.contains('history')) {
          db.createObjectStore('history', { keyPath: 'sessionId' });
        }
      };
      req.onsuccess = function(evt) { resolve(evt.target.result); };
      req.onerror = function() { resolve(null); };
    } catch (e) {
      resolve(null);
    }
  });
}

async function idbSetKV(key, value) {
  const db = await openVaultDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

async function idbGetKV(key) {
  const db = await openVaultDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('kv', 'readonly');
      const req = tx.objectStore('kv').get(key);
      req.onsuccess = () => resolve(req.result !== undefined ? req.result : null);
      req.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}

async function idbPutHistory(snapshot) {
  const db = await openVaultDB();
  if (!db || !snapshot || !snapshot.sessionId) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('history', 'readwrite');
      tx.objectStore('history').put(snapshot);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

async function idbGetAllHistory() {
  const db = await openVaultDB();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('history', 'readonly');
      const req = tx.objectStore('history').getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    } catch (e) { resolve([]); }
  });
}

async function idbDeleteHistory(sessionId) {
  const db = await openVaultDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('history', 'readwrite');
      tx.objectStore('history').delete(sessionId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

async function purgeExpiredLocalHistory() {
  const all = await idbGetAllHistory();
  const now = Date.now();
  const sorted = all.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    if ((item.expiresAt && now > item.expiresAt) || i >= 30) {
      await idbDeleteHistory(item.sessionId);
    }
  }
}

function buildSessionSnapshotPayload(sessionObj, reasonLabel) {
  if (!sessionObj || !Array.isArray(sessionObj.packages) || !sessionObj.packages.length) return null;
  const now = Date.now();
  const retentionMs = ([3, 7, 10].includes(userRetentionDays) ? userRetentionDays : 3) * 24 * 3600 * 1000;
  const scannedCount = sessionObj.packages.filter(p => p.status === 'prescanned' || getEffectivePkgStatus(p) !== 'blank').length;
  const routeName = (sessionObj.routes && sessionObj.routes[0] && sessionObj.routes[0].fullLabel) || 'Active Route';
  const driverName = (sessionObj.routes && sessionObj.routes[0] && sessionObj.routes[0].driverName) || 'Driver 1';

  return {
    sessionId: 'snap_' + now + '_' + Math.random().toString(36).slice(2, 7),
    sourceSessionId: sessionObj.sessionId || '',
    routeName,
    driverName,
    filename: sessionObj.filename || 'manifest.csv',
    reason: reasonLabel || 'Checkpoint',
    status: 'archived',
    scannedCount,
    totalCount: sessionObj.packages.length,
    routes: JSON.parse(JSON.stringify(sessionObj.routes || [])),
    filters: {
      scanMode: preloadScanMode,
      listSortMode: preloadListSortMode,
      carrierMode: preloadCarrierMode,
      driverFilter: preloadDriverFilter,
      zipLocks: Array.from(preloadZipLocks),
      deltaFilter: preloadDeltaFilter,
      seqFilter: preloadSeqFilter
    },
    packages: JSON.parse(JSON.stringify(sessionObj.packages)),
    createdAt: now,
    updatedAt: now,
    expiresAt: now + retentionMs
  };
}

async function saveHistoryCheckpoint(reasonLabel, isPreMerge = false) {
  if (!preloadSession || !preloadSession.packages || !preloadSession.packages.length) return null;
  const snap = buildSessionSnapshotPayload(preloadSession, reasonLabel);
  if (!snap) return null;

  await idbPutHistory(snap);
  if (isPreMerge) {
    preMergeCheckpointSession = JSON.parse(JSON.stringify(preloadSession));
    await idbSetKV('pre_merge_checkpoint', preMergeCheckpointSession);
    $('#rtUndoLastMergeItem').removeClass('d-none');
  }
  await purgeExpiredLocalHistory();

  // Sync checkpoint asynchronously to MongoDB
  syncToCloudServer({ snapshot: snap });
  return snap;
}

function hydrateSessionObject(parsed) {
  if (!parsed || !Array.isArray(parsed.packages) || !parsed.packages.length) return false;
  if (!parsed.sessionId) {
    parsed.sessionId = 'sess_' + (parsed.timestamp || Date.now()) + '_' + Math.random().toString(36).slice(2, 6);
  }
  if (parsed.sessionRemainderZoneId !== undefined) {
    // Migrate legacy sessionRemainderZoneId only if preloadZoneConfig has no active remainder zone configured yet
    ensureActiveZoneConfig(false);
    const hasConfiguredRemainder = (preloadZoneConfig.zones || []).some(z => Boolean(z.isRemainderZone));
    if (!hasConfiguredRemainder && parsed.sessionRemainderZoneId) {
      const matchZ = (preloadZoneConfig.zones || []).some(z => z.id === parsed.sessionRemainderZoneId);
      if (matchZ) {
        preloadZoneConfig = Object.assign({}, preloadZoneConfig, {
          zones: (preloadZoneConfig.zones || []).map(z => Object.assign({}, z, {
            isRemainderZone: z.id === parsed.sessionRemainderZoneId
          }))
        });
      }
    }
    delete parsed.sessionRemainderZoneId;
  }
  preloadSession = parsed;
  preloadSession.active = true;

  const flt = parsed.filters || parsed;
  if (flt.scanMode) preloadScanMode = flt.scanMode;
  if (flt.listSortMode) preloadListSortMode = flt.listSortMode;
  if (flt.carrierMode) preloadCarrierMode = normalizeCarrierModeValue(flt.carrierMode);
  if (flt.driverFilter) preloadDriverFilter = flt.driverFilter;
  if (Array.isArray(flt.zipLocks)) preloadZipLocks = new Set(flt.zipLocks);
  if (Array.isArray(flt.activeZoneIds)) preloadActiveZoneIds = new Set(flt.activeZoneIds);
  if (flt.deltaFilter) preloadDeltaFilter = Object.assign({ afterTime: '', unexportedOnly: false }, flt.deltaFilter);
  if (flt.seqFilter) preloadSeqFilter = Object.assign({ rangesText: '', excludeText: '', adHocIncludeIds: [] }, flt.seqFilter);

  preloadSession.packages.forEach((p, idx) => {
    if (p.origIndex === undefined) p.origIndex = idx;
    normalizePkgProvenance(p);
    if (!p.fullAddress || !p.cardAddress) {
      const addrObj = parseStructuredAddress(p.primaryAddr || p.address, p.unit, p.city, p.state, p.zip);
      p.addressLine1 = addrObj.addressLine1;
      p.city = addrObj.city;
      p.state = addrObj.state;
      p.zip = addrObj.postalCode;
      p.fullAddress = addrObj.fullAddress;
      p.cardAddress = addrObj.cardAddress;
    }
  });

  if (!preloadSession.routes || !preloadSession.routes.length) {
    preloadSession.routes = [{
      id: 'route_1',
      driverName: parsed.driverName || 'Driver 1',
      routeLabel: 'Route 1',
      fullLabel: parsed.routeName || 'Driver 1 — Route 1',
      shortCode: 'D-R1',
      color: DRIVER_COLORS[0],
      filename: parsed.filename || 'manifest.csv',
      courier: parsed.courier || 'General'
    }];
  }
  applySpatialSlottingToSession();
  return true;
}

function savePreloadSession(skipCloudDebounce = false) {
  try {
    if (preloadSession && preloadSession.active && preloadSession.packages && preloadSession.packages.length) {
      if (!preloadSession.sessionId) {
        preloadSession.sessionId = 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      }
      preloadSession.updatedAt = Date.now();
      preloadSession.scanMode = preloadScanMode;
      preloadSession.listSortMode = preloadListSortMode;
      preloadSession.carrierMode = preloadCarrierMode;
      preloadSession.driverFilter = preloadDriverFilter;
      preloadSession.zipLocks = Array.from(preloadZipLocks);
      preloadSession.activeZoneIds = Array.from(preloadActiveZoneIds);
      preloadSession.deltaFilter = preloadDeltaFilter;
      preloadSession.seqFilter = preloadSeqFilter;

      // 1. Immediate synchronous mirror + IndexedDB write
      try { localStorage.setItem(PRELOAD_STORAGE_KEY, JSON.stringify(preloadSession)); } catch (e) {}
      idbSetKV('active_session', preloadSession);

      // 2. Debounced asynchronous MongoDB sync
      if (!skipCloudDebounce) {
        scheduleCloudSessionSync();
      }
    } else {
      try { localStorage.removeItem(PRELOAD_STORAGE_KEY); } catch (e) {}
      idbSetKV('active_session', null);
    }
  } catch (e) {
    console.warn("Failed to persist preload session", e);
  }
}

function scheduleCloudSessionSync() {
  if (cloudSyncDebounceTimer) clearTimeout(cloudSyncDebounceTimer);
  cloudSyncDebounceTimer = setTimeout(() => {
    syncActiveSessionToCloud();
  }, 1100);
}

function buildActiveCloudPayload() {
  if (!preloadSession || !preloadSession.active || !preloadSession.packages || !preloadSession.packages.length) return null;
  const scannedCount = preloadSession.packages.filter(p => p.status === 'prescanned' || getEffectivePkgStatus(p) !== 'blank').length;
  const routeName = (preloadSession.routes && preloadSession.routes[0] && preloadSession.routes[0].fullLabel) || 'Active Route';
  const driverName = (preloadSession.routes && preloadSession.routes[0] && preloadSession.routes[0].driverName) || 'Driver 1';
  return {
    sessionId: preloadSession.sessionId,
    active: true,
    routeName,
    driverName,
    filename: preloadSession.filename || 'manifest.csv',
    timestamp: preloadSession.timestamp || Date.now(),
    scannedCount,
    routes: preloadSession.routes || [],
    filters: {
      scanMode: preloadScanMode,
      listSortMode: preloadListSortMode,
      carrierMode: preloadCarrierMode,
      driverFilter: preloadDriverFilter,
      zipLocks: Array.from(preloadZipLocks),
      deltaFilter: preloadDeltaFilter,
      seqFilter: preloadSeqFilter
    },
    packages: preloadSession.packages
  };
}

async function syncToCloudServer(extraBody = {}) {
  if (typeof fetch !== 'function') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    pendingOfflineSync = true;
    updateSyncStatusPillUI();
    return;
  }

  try {
    const ledger = loadExportLedger();
    const exportLedgerArr = ledger && ledger.barcodes ? Object.keys(ledger.barcodes) : [];
    const payload = Object.assign({
      guestDeviceId: getOrCreateGuestDeviceId(),
      retentionDays: userRetentionDays,
      exportLedger: exportLedgerArr
    }, extraBody);

    const resp = await fetch(getApiBasePath() + '/session/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-aced-device-id': getOrCreateGuestDeviceId()
      },
      credentials: 'same-origin',
      body: JSON.stringify(payload)
    });

    if (resp.ok) {
      const data = await resp.json();
      acedAuthState.mongoConnected = Boolean(data.mongoConnected);
      pendingOfflineSync = false;
      updateSyncStatusPillUI();
    }
  } catch (e) {
    pendingOfflineSync = true;
    updateSyncStatusPillUI();
  }
}

function syncActiveSessionToCloud() {
  const activePayload = buildActiveCloudPayload();
  if (!activePayload) return;
  syncToCloudServer({ activeSession: activePayload });
}

let localUserPrefsUpdatedAt = 0;

function applyUserPrefsObject(prefs, applySortToActive = false) {
  if (!prefs) return;
  const incomingTs = prefs.updatedAt ? new Date(prefs.updatedAt).getTime() : 0;
  if (Number.isFinite(incomingTs) && incomingTs > localUserPrefsUpdatedAt) {
    localUserPrefsUpdatedAt = incomingTs;
  }
  if ([3, 7, 10].includes(Number(prefs.defaultRetentionDays))) {
    userRetentionDays = Number(prefs.defaultRetentionDays);
  }
  if (prefs.soundEnabled !== undefined) {
    preloadSoundEnabled = Boolean(prefs.soundEnabled);
    const sIcon = document.getElementById('preloadSoundIcon');
    if (sIcon) {
      sIcon.className = preloadSoundEnabled ? 'bi bi-volume-up-fill' : 'bi bi-volume-mute-fill';
      sIcon.style.color = preloadSoundEnabled ? 'var(--accent)' : 'var(--muted)';
    }
  }
  if (prefs.voiceEnabled !== undefined) {
    preloadVoiceEnabled = Boolean(prefs.voiceEnabled);
    $('#preloadVoiceIcon').css('color', preloadVoiceEnabled ? 'var(--accent)' : 'var(--muted)');
  }
  if (prefs.hapticEnabled !== undefined) {
    preloadVibrateEnabled = Boolean(prefs.hapticEnabled);
    const vIcon = document.getElementById('preloadVibrateIcon');
    if (vIcon) {
      vIcon.className = preloadVibrateEnabled ? 'bi bi-phone-vibrate' : 'bi bi-phone';
      vIcon.style.color = preloadVibrateEnabled ? 'var(--accent)' : 'var(--muted)';
    }
  }
  if (prefs.carrierFilter) {
    preloadCarrierMode = normalizeCarrierModeValue(prefs.carrierFilter);
    updateCarrierPillUI();
  }
  if (applySortToActive && (prefs.defaultSortOrder === 'recent' || prefs.defaultSortOrder === 'seq')) {
    preloadListSortMode = prefs.defaultSortOrder;
    updateSortToggleUI();
  }
  if (prefs.zoneConfig && Array.isArray(prefs.zoneConfig.zones) && prefs.zoneConfig.zones.length) {
    preloadZoneConfig = JSON.parse(JSON.stringify(prefs.zoneConfig));
    ensureActiveZoneConfig(false);
    applySpatialSlottingToSession();
  } else {
    ensureActiveZoneConfig(true);
    applySpatialSlottingToSession();
  }
  updateRetentionToggleUI();
  const ws = document.getElementById('routeZonesWorkspace');
  if (ws && ws.style.display !== 'none' && typeof renderAllRzWorkspaceSections === 'function') {
    renderAllRzWorkspaceSections();
  }
}

async function persistUserPrefs() {
  const nowTs = Date.now();
  localUserPrefsUpdatedAt = nowTs;
  const prefsObj = {
    defaultRetentionDays: userRetentionDays,
    carrierFilter: preloadCarrierMode,
    soundEnabled: preloadSoundEnabled,
    voiceEnabled: preloadVoiceEnabled,
    hapticEnabled: preloadVibrateEnabled,
    defaultSortOrder: preloadListSortMode,
    zoneConfig: JSON.parse(JSON.stringify(preloadZoneConfig)),
    updatedAt: nowTs
  };

  try { localStorage.setItem(USER_PREFS_LS_KEY, JSON.stringify(prefsObj)); } catch (e) {}
  idbSetKV('user_prefs', prefsObj);

  if (typeof fetch === 'function' && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      await fetch(getApiBasePath() + '/preferences', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-aced-device-id': getOrCreateGuestDeviceId()
        },
        credentials: 'same-origin',
        body: JSON.stringify(prefsObj)
      });
    } catch (e) {}
  }
}

function setRetentionDaysPreference(days) {
  if (![3, 7, 10].includes(Number(days))) return;
  userRetentionDays = Number(days);
  updateRetentionToggleUI();
  persistUserPrefs();
  showToast(`Session History retention set to ${userRetentionDays} days`, 'ok');
}

function updateRetentionToggleUI() {
  $('#retentionDaysToggleGroup button').removeClass('active');
  $(`#retentionDaysToggleGroup button[data-days="${userRetentionDays}"]`).addClass('active');
}

function updateSyncStatusPillUI() {
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const dot = $('#syncDotEl, #sheetSyncStatusDot');
  dot.removeClass('local offline');

  const timeNow = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (isOffline) {
    dot.addClass('offline');
    $('#syncStateText').text('Offline Local');
    $('#sheetSyncStatusTitle').text('Offline — Saved in Device IndexedDB');
    $('#sheetSyncStatusSub').text('Will auto-sync when connection returns');
  } else if (acedAuthState.mongoConnected) {
    $('#syncStateText').text('Synced ' + timeNow);
    $('#sheetSyncStatusTitle').text('Cloud & IndexedDB Synced');
    $('#sheetSyncStatusSub').text(acedAuthState.authenticated ? ('Synced to MongoDB Atlas as ' + acedAuthState.user.name) : 'Synced (Device Vault + MongoDB)');
  } else {
    dot.addClass('local');
    $('#syncStateText').text('Vault Saved ' + timeNow);
    $('#sheetSyncStatusTitle').text('IndexedDB Zero-Loss Vault Active');
    $('#sheetSyncStatusSub').text('Every scan saved instantaneously on device');
  }

  // Update Header Account / Hub Pill
  if (acedAuthState.authenticated && acedAuthState.user) {
    $('#headerSignInIcon').addClass('d-none');
    $('#headerUserInitials').removeClass('d-none').text(acedAuthState.user.initials || 'AD');
    $('#headerUserLabel').text(acedAuthState.user.name || 'Account');
    $('#acedSignedInPanel').show();
    $('#acedSignedOutPanel').hide();
    $('#sheetUserAvatar').text(acedAuthState.user.initials || 'AD');
    $('#sheetUserName').text(acedAuthState.user.name || 'Operator');
    $('#sheetUserEmail').text(acedAuthState.user.email || acedAuthState.user.userId || 'ACED SSO Active');
  } else {
    $('#headerSignInIcon').removeClass('d-none');
    $('#headerUserInitials').addClass('d-none');
    $('#headerUserLabel').text('Sign In');
    $('#acedSignedInPanel').hide();
    $('#acedSignedOutPanel').show();
  }

  if (acedAuthState.ssoLoginUrl) {
    const callbackUrl = window.location.origin + getApiBasePath() + '/auth/sso-callback?deviceId=' + encodeURIComponent(getOrCreateGuestDeviceId());
    const sep = acedAuthState.ssoLoginUrl.includes('?') ? '&' : '?';
    $('#ssoPortalRedirectLink').attr('href', acedAuthState.ssoLoginUrl + sep + 'redirect=' + encodeURIComponent(callbackUrl));
    $('#ssoPortalBtnWrap').show();
  } else {
    $('#ssoPortalBtnWrap').hide();
  }
}

async function bootstrapCloudAndSso() {
  if (typeof fetch !== 'function') return;
  try {
    const resp = await fetch(getApiBasePath() + '/bootstrap', {
      method: 'GET',
      headers: { 'x-aced-device-id': getOrCreateGuestDeviceId() },
      credentials: 'same-origin'
    });
    if (!resp.ok) return;
    const data = await resp.json();
    if (!data || !data.ok) return;

    acedAuthState.authenticated = Boolean(data.authenticated);
    acedAuthState.user = data.user || null;
    acedAuthState.mongoConnected = Boolean(data.mongoConnected);
    if (data.hubUrl) acedAuthState.hubUrl = data.hubUrl;
    if (data.ssoLoginUrl) acedAuthState.ssoLoginUrl = data.ssoLoginUrl;
    acedAuthState.cloudHistory = Array.isArray(data.history) ? data.history : [];

    if (data.prefs) {
      const remoteTs = data.prefs.updatedAt ? new Date(data.prefs.updatedAt).getTime() : 0;
      const remoteHasConfiguredZones = Boolean(
        data.prefs.zoneConfig &&
        Array.isArray(data.prefs.zoneConfig.zones) &&
        data.prefs.zoneConfig.zones.some(z => (Array.isArray(z.streets) && z.streets.length > 0) || Boolean(z.isRemainderZone))
      );
      const localHasConfiguredZones = Boolean(
        preloadZoneConfig &&
        Array.isArray(preloadZoneConfig.zones) &&
        preloadZoneConfig.zones.some(z => (Array.isArray(z.streets) && z.streets.length > 0) || Boolean(z.isRemainderZone))
      );

      if ((localUserPrefsUpdatedAt > 0 && remoteTs < localUserPrefsUpdatedAt) || (localHasConfiguredZones && !remoteHasConfiguredZones)) {
        // Local device has newer or richer Zone Memory — sync it up to MongoDB instead of overwriting locally
        if (data.mongoConnected) {
          persistUserPrefs();
        }
      } else {
        const noLocalActive = !preloadSession || !preloadSession.active || !preloadSession.packages.length;
        applyUserPrefsObject(data.prefs, noLocalActive);
        idbSetKV('user_prefs', Object.assign({}, data.prefs, { zoneConfig: preloadZoneConfig }));
      }
    } else if (data.mongoConnected) {
      persistUserPrefs();
    }

    // Reconcile Active Session:
    // Case A: Local device has no active session, but MongoDB has an active session -> Auto-restore from Cloud!
    const hasLocal = preloadSession && preloadSession.active && preloadSession.packages && preloadSession.packages.length > 0;
    if (!hasLocal && data.activeSession && Array.isArray(data.activeSession.packages) && data.activeSession.packages.length > 0) {
      if (hydrateSessionObject(data.activeSession)) {
        if (Array.isArray(data.activeSession.exportLedger) && data.activeSession.exportLedger.length) {
          recordBarcodesInSessionLedger(data.activeSession.exportLedger.map(bc => ({ barcode: bc })));
        }
        savePreloadSession(true);
        renderPreloadSessionUI();
        showToast(`Restored active route from Cloud (${preloadSession.packages.length} stops)`, 'ok');
      }
    } else if (hasLocal && data.mongoConnected) {
      // Case B: Local active session exists -> ensure MongoDB is up to date (also completes Guest-to-Account migration!)
      syncActiveSessionToCloud();
    }

    updateSyncStatusPillUI();
  } catch (e) {
    updateSyncStatusPillUI();
  }
}

async function submitOperatorSignIn() {
  const name = ($('#operatorSignInName').val() || '').trim();
  const email = ($('#operatorSignInEmail').val() || '').trim();
  if (!name && !email) {
    showToast('Enter your Name or ACED Email to sign in', 'warn');
    return;
  }

  try {
    const resp = await fetch(getApiBasePath() + '/auth/operator-signin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        name,
        email,
        guestDeviceId: getOrCreateGuestDeviceId()
      })
    });
    const data = await resp.json();
    if (!resp.ok || !data.ok) {
      showToast((data && data.error) || 'Sign-in failed', 'err');
      return;
    }

    acedAuthState.authenticated = true;
    acedAuthState.user = data.user;
    updateSyncStatusPillUI();

    // Migrate & sync current local IndexedDB session + prefs to user account
    await persistUserPrefs();
    syncActiveSessionToCloud();
    await bootstrapCloudAndSso();

    showToast(`Signed in as ${data.user.name} • Session synced!`, 'ok');
  } catch (e) {
    showToast('Network error during sign-in', 'err');
  }
}

async function logoutAcedAccount() {
  try {
    await fetch(getApiBasePath() + '/auth/logout', { method: 'POST', credentials: 'same-origin' });
  } catch (e) {}
  acedAuthState.authenticated = false;
  acedAuthState.user = null;
  updateSyncStatusPillUI();
  showToast('Signed out (local IndexedDB session preserved)', '');
}

function forceManualCloudSync() {
  syncActiveSessionToCloud();
  persistUserPrefs();
  bootstrapCloudAndSso().then(() => {
    showToast(acedAuthState.mongoConnected ? 'Synced with MongoDB Atlas!' : 'Saved in device IndexedDB Vault', 'ok');
  });
}

function checkPreloadStorage() {
  // Zero-prompt architecture: no Resume/Discard trap banner
}

function checkOutageStorage() {
  try {
    const saved = localStorage.getItem(OUTAGE_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && parsed.packages && parsed.packages.length) {
        $('#outageResumeDetails').text(`${parsed.packages.length} package(s) ready in intake`);
        $('#outageResumeBanner').removeClass('d-none').addClass('d-flex').show();
        $('#outageModeBadge').text(parsed.packages.length).show();
        return;
      }
    }
    $('#outageResumeBanner').addClass('d-none').removeClass('d-flex').hide();
  } catch (e) {}
}

function initPreloadScan() {
  initPreloadDropZone();

  $('#preloadScanInput').on('keydown', function(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitPreloadManualScan();
    }
  });

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('online', () => {
      updateSyncStatusPillUI();
      if (pendingOfflineSync) syncActiveSessionToCloud();
    });
    window.addEventListener('offline', () => updateSyncStatusPillUI());
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && cloudSyncDebounceTimer) {
        clearTimeout(cloudSyncDebounceTimer);
        cloudSyncDebounceTimer = null;
        syncActiveSessionToCloud();
      }
    });
  }

  // 1. Load saved local preferences immediately
  try {
    const savedPrefs = localStorage.getItem(USER_PREFS_LS_KEY);
    if (savedPrefs) applyUserPrefsObject(JSON.parse(savedPrefs), true);
  } catch (e) {}

  // 2. Instant Zero-Prompt Auto-Restore from localStorage mirror (0ms paint), then verify IndexedDB
  let restoredSync = false;
  try {
    const saved = localStorage.getItem(PRELOAD_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (hydrateSessionObject(parsed)) {
        restoredSync = true;
        renderPreloadSessionUI();
      }
    }
  } catch (e) {}

  // 3. Check IndexedDB asynchronously (handles >5MB manifests & pre-merge checkpoints) + Cloud Bootstrap
  (async function() {
    try {
      const [idbPrefs, idbActive, idbPreMerge] = await Promise.all([
        idbGetKV('user_prefs'),
        idbGetKV('active_session'),
        idbGetKV('pre_merge_checkpoint')
      ]);

      if (idbPrefs) {
        applyUserPrefsObject(idbPrefs, !restoredSync);
      }

      if (idbPreMerge && Array.isArray(idbPreMerge.packages) && idbPreMerge.packages.length) {
        preMergeCheckpointSession = idbPreMerge;
        $('#rtUndoLastMergeItem').removeClass('d-none');
      }

      if (idbActive && idbActive.active && Array.isArray(idbActive.packages) && idbActive.packages.length) {
        const lsUpdated = (preloadSession && preloadSession.updatedAt) || 0;
        const idbUpdated = idbActive.updatedAt || 0;
        if (!restoredSync || idbUpdated > lsUpdated) {
          if (hydrateSessionObject(idbActive)) {
            renderPreloadSessionUI();
          }
        }
      } else if (restoredSync) {
        // Migrate legacy localStorage session into IndexedDB automatically
        idbSetKV('active_session', preloadSession);
      }

      await purgeExpiredLocalHistory();
      updateSyncStatusPillUI();
      await bootstrapCloudAndSso();
    } catch (e) {
      console.warn("Async Vault init warning:", e);
    }
  })();
}

function initPreloadDropZone() {
  const dropZone = document.getElementById('preloadDropZone');
  const fileInput = document.getElementById('preloadFileInput');
  if (!fileInput) return;

  if (dropZone) {
    ['dragenter', 'dragover'].forEach(eventName => {
      dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.add('dragover');
      }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
      dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.remove('dragover');
      }, false);
    });

    dropZone.addEventListener('drop', (e) => {
      const dt = e.dataTransfer;
      if (dt && dt.files && dt.files.length) {
        handlePreloadFileInput(dt.files[0], false);
      }
    }, false);
  }

  fileInput.addEventListener('change', () => {
    if (fileInput.files && fileInput.files.length) {
      handlePreloadFileInput(fileInput.files[0], false);
      fileInput.value = '';
    }
  });
}

function triggerRefreshManifestUpload() {
  const el = document.getElementById('refreshManifestFileInput');
  if (el) el.click();
}

function handleRefreshManifestFile(file) {
  if (!file) return;
  handlePreloadFileInput(file, true);
}

async function handlePreloadFileInput(file, isRefreshWave = false) {
  if (!file) return;
  const name = file.name || 'manifest.csv';
  const lowerName = name.toLowerCase();
  showToast((isRefreshWave ? 'Refreshing wave from ' : 'Reading ') + name + '...', '');

  if (lowerName.endsWith('.zip')) {
    if (typeof JSZip === 'undefined') {
      showToast('ZIP library failed to load. Check internet connection.', 'err');
      return;
    }
    try {
      const zip = await JSZip.loadAsync(file);
      const manifestEntries = [];
      zip.forEach((relPath, entry) => {
        if (!entry.dir && !relPath.startsWith('__MACOSX/')) {
          const lowerRel = relPath.toLowerCase();
          if (lowerRel.endsWith('.csv') || lowerRel.endsWith('.tsv') || lowerRel.endsWith('.txt') ||
              lowerRel.endsWith('.xlsx') || lowerRel.endsWith('.xls')) {
            manifestEntries.push({ path: relPath, entry });
          }
        }
      });

      if (!manifestEntries.length) {
        showToast('No valid CSV, XLS, or XLSX manifests found inside ZIP archive', 'err');
        return;
      }

      let combinedRows = [];
      let formatDetected = 'ZIP';

      for (const item of manifestEntries) {
        const itemLower = item.path.toLowerCase();
        if (itemLower.endsWith('.xlsx') || itemLower.endsWith('.xls')) {
          if (typeof XLSX === 'undefined') {
            showToast('XLSX engine not ready yet.', 'err');
            return;
          }
          const buffer = await item.entry.async('arraybuffer');
          const wb = XLSX.read(new Uint8Array(buffer), { type: 'array' });
          const rows = extractRowsFromWorkbook(wb);
          if (rows && rows.length) {
            combinedRows = combinedRows.concat(rows);
            formatDetected = 'ZIP (XLSX)';
          }
        } else {
          if (typeof Papa === 'undefined') {
            showToast('CSV parser not available', 'err');
            return;
          }
          const text = await item.entry.async('string');
          const parsed = Papa.parse(text.trim(), { header: true, skipEmptyLines: 'greedy' });
          if (parsed && parsed.data && parsed.data.length) {
            combinedRows = combinedRows.concat(parsed.data);
            formatDetected = 'ZIP (CSV)';
          }
        }
      }

      if (!combinedRows.length) {
        showToast('Extracted files contained no readable rows', 'err');
        return;
      }

      processRawManifestRows(combinedRows, name, formatDetected, null, null, false, isRefreshWave);
    } catch (err) {
      console.error(err);
      showToast('Error extracting ZIP archive: ' + err.message, 'err');
    }
  } else if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
    if (typeof XLSX === 'undefined') {
      showToast('XLSX library is loading. Please try again.', 'err');
      return;
    }
    const reader = new FileReader();
    reader.onload = function(evt) {
      try {
        const data = new Uint8Array(evt.target.result);
        const wb = XLSX.read(data, { type: 'array' });
        const rows = extractRowsFromWorkbook(wb);
        if (!rows || !rows.length) {
          showToast('No rows found in spreadsheet', 'err');
          return;
        }
        processRawManifestRows(rows, name, lowerName.endsWith('.xlsx') ? 'XLSX' : 'XLS', null, null, false, isRefreshWave);
      } catch (err) {
        console.error(err);
        showToast('Failed to parse spreadsheet: ' + err.message, 'err');
      }
    };
    reader.readAsArrayBuffer(file);
  } else {
    const reader = new FileReader();
    reader.onload = function(evt) {
      const text = evt.target.result;
      if (typeof Papa === 'undefined') {
        showToast('CSV parser not available', 'err');
        return;
      }
      const parsed = Papa.parse(text.trim(), { header: true, skipEmptyLines: 'greedy' });
      if (!parsed.data || !parsed.data.length) {
        showToast('No rows found in manifest', 'err');
        return;
      }
      processRawManifestRows(parsed.data, name, 'CSV', null, null, false, isRefreshWave);
    };
    reader.readAsText(file);
  }
}

function extractRowsFromWorkbook(wb) {
  if (!wb || !wb.SheetNames || !wb.SheetNames.length) return [];
  let sheetName = wb.SheetNames.find(n => n.toLowerCase() === 'result');
  if (!sheetName) sheetName = wb.SheetNames.find(n => n.toLowerCase() === 'manifest');
  if (!sheetName) sheetName = wb.SheetNames.find(n => n.toLowerCase() === 'data');
  if (!sheetName) sheetName = wb.SheetNames.find(n => n.toLowerCase() === 'parcels');
  if (!sheetName) sheetName = wb.SheetNames[0];

  const sheet = wb.Sheets[sheetName];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
}

function parsePastedManifest() {
  const text = $('#preloadPasteText').val().trim();
  if (!text) {
    showToast('Please paste CSV or tab-delimited text first', 'warn');
    return;
  }
  if (typeof Papa === 'undefined') {
    showToast('CSV parser not available', 'err');
    return;
  }
  const parsed = Papa.parse(text, { header: true, skipEmptyLines: 'greedy' });
  if (!parsed.data || !parsed.data.length) {
    showToast('No rows parsed from clipboard text', 'err');
    return;
  }
  processRawManifestRows(parsed.data, 'Pasted-Manifest-' + new Date().toLocaleTimeString(), 'Pasted');
}

function normalizeHeaderKey(str) {
  if (str === null || str === undefined) return '';
  return String(str).toLowerCase().trim().replace(/[^a-z0-9]/g, '');
}

function isExcludedSeqHeader(cleanKey) {
  if (!cleanKey) return false;
  const EXCLUDED = [
    'serial', 'serialno', 'serialnumber', 'sn', 'sno', 'srno', 'sr',
    'row', 'rownum', 'rowno', 'index', 'idx',
    'id', 'customeraccountid', 'accountid', 'transittime',
    'itemid', 'parcelid', 'orderid', 'uid', 'uuid', 'barcodeid'
  ];
  return EXCLUDED.some(ex => cleanKey === ex || cleanKey.startsWith(ex + '_') || cleanKey.endsWith('_' + ex));
}

function allocateDriverRoute(driverName, routeLabel, filename, courierName) {
  if (!preloadSession.routes) preloadSession.routes = [];

  const rawDriver = (driverName || '').trim() || ('Driver ' + (preloadSession.routes.length + 1));
  const cleanDriver = rawDriver.charAt(0).toUpperCase() + rawDriver.slice(1);
  const initial = cleanDriver.charAt(0).toUpperCase();

  const existingForDriver = preloadSession.routes.filter(r => r.driverName.toLowerCase() === cleanDriver.toLowerCase());
  const routeNum = existingForDriver.length + 1;

  let assignedRouteLabel = routeLabel && routeLabel.trim() ? routeLabel.trim() : ('Route ' + routeNum);
  let fullLabel = `${cleanDriver} — ${assignedRouteLabel}`;
  let shortCode = `${initial}-R${routeNum}`;

  if (existingForDriver.length === 1 && existingForDriver[0].routeLabel === 'Route 1') {
    existingForDriver[0].fullLabel = `${cleanDriver} — Route 1`;
    existingForDriver[0].shortCode = `${initial}-R1`;
  }

  const colorIndex = preloadSession.routes.length % DRIVER_COLORS.length;
  const color = DRIVER_COLORS[colorIndex];

  const routeObj = {
    id: 'route_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
    driverName: cleanDriver,
    routeLabel: assignedRouteLabel,
    fullLabel,
    shortCode,
    color,
    filename: filename || 'manifest.csv',
    courier: courierName || 'General',
    created: Date.now()
  };

  preloadSession.routes.push(routeObj);
  return routeObj;
}

function processRawManifestRows(rows, filename, fileFormat, customDriverName, customRouteLabel, appendMode = false, isRefreshWave = false) {
  if (!rows || !rows.length) {
    showToast('No valid rows found in manifest', 'err');
    return;
  }

  // Map previous local scans if refreshing wave on active session
  const priorLocalScans = {};
  if (isRefreshWave && preloadSession && Array.isArray(preloadSession.packages)) {
    preloadSession.packages.forEach(p => {
      if (p.barcode && isPkgLocallyScanned(p)) {
        priorLocalScans[p.barcode] = {
          scannedAt: p.scannedAt || Date.now(),
          localScannedAt: p.localScannedAt || new Date(p.scannedAt || Date.now()).toISOString()
        };
      }
    });
  }

  let sampleRow = rows.find(r => r && Object.keys(r).length > 0) || rows[0];
  const keys = Object.keys(sampleRow);

  function findKey(aliases, excludeSeq = false, excludedRawKeys = []) {
    for (const a of aliases) {
      const found = keys.find(k => {
        if (excludedRawKeys.includes(k)) return false;
        const clean = normalizeHeaderKey(k);
        if (excludeSeq && isExcludedSeqHeader(clean)) return false;
        return clean === a;
      });
      if (found) return found;
    }
    for (const a of aliases) {
      const found = keys.find(k => {
        if (excludedRawKeys.includes(k)) return false;
        const clean = normalizeHeaderKey(k);
        if (excludeSeq && isExcludedSeqHeader(clean)) return false;
        if (a.length <= 3) {
          return clean === a || clean.startsWith(a) || clean.endsWith(a);
        }
        return clean.includes(a);
      });
      if (found) return found;
    }
    return null;
  }

  const seqKey = findKey([
    'seqno', 'sequenceno', 'seq', 'sequence', 'sequencenumber',
    'stopnumber', 'stopno', 'stop', 'callsequence', 'routesequence',
    'routingsort', 'seqnum', 'stopnum', 'deliverysequence', 'sortnumber'
  ], true);

  let barcodeKey = findKey([
    'barcode', 'trackingno', 'trackingnumber', 'tracking',
    'packageid', 'packageidentification', 'pkgid', 'tba',
    'lasershipbarcode', 'awb', 'label', 'trackingcode',
    'waybill', 'parcelno', 'parcelid'
  ]);

  if (!barcodeKey) {
    const testSamples = rows.slice(0, 15);
    const patternRegex = /^(?:SPX[A-Z0-9]+|1LS[A-Z0-9]+|L[A-Z]{2}\d+|TBA\d+|C12[A-Z0-9]+|D100[A-Z0-9]+|[A-Z0-9]{10,32})$/i;
    let bestKey = null;
    let bestScore = 0;

    keys.forEach(k => {
      let score = 0;
      testSamples.forEach(r => {
        const val = String(r[k] || '').trim();
        if (patternRegex.test(val)) score++;
      });
      if (score > bestScore && score >= Math.min(3, testSamples.length)) {
        bestScore = score;
        bestKey = k;
      }
    });

    if (bestKey) barcodeKey = bestKey;
  }

  const addressKey = findKey([
    'address', 'streetaddress', 'addressline1', 'address1',
    'deliveryaddress', 'destaddress', 'destination', 'street',
    'fulladdress', 'addr'
  ]);

  const unitKey = findKey([
    'unit', 'addressline2', 'address2', 'apt', 'suite', 'ste',
    'apartment', 'bldg', 'building', 'unitnumber'
  ]);

  const zipKey = findKey(['zipcode', 'zip', 'postalcode', 'postal', 'postcode', 'pincode']);
  const cityKey = findKey(['city', 'town', 'municipality']);
  const stateKey = findKey(['state', 'province', 'st']);

  // Detect Last Event time BEFORE Last Event so 'lastevent' never substring-matches 'lasteventtime'
  const lastEventTimeKey = findKey([
    'lasteventtime', 'lastscantime', 'eventtime', 'eventtimestamp',
    'scantime', 'scantimestamp', 'loadedtime', 'lastupdated', 'updatedat', 'timestamp'
  ]);

  const lastEventKey = findKey([
    'lastevent', 'eventstatus', 'scanstatus', 'loadstatus',
    'packagestatus', 'manifeststatus', 'event', 'status'
  ], false, [lastEventTimeKey, stateKey].filter(Boolean));

  const recipientKey = findKey([
    'recipientname', 'consignee', 'consigneename', 'customer',
    'customername', 'recipient', 'contactname', 'name'
  ]);

  const phoneKey = findKey([
    'recipientphone', 'consigneephone', 'phone', 'contact',
    'telephone', 'tel', 'cell', 'mobile', 'phoneno'
  ]);

  const routeKey = findKey(['route', 'routecode', 'batch', 'batchid', 'routeno', 'routename', 'driverroute']);
  const weightKey = findKey(['weight', 'pkgweight', 'packageweight', 'weightlbs', 'weightkg']);
  const driverColKey = findKey(['drivername', 'driver', 'courier', 'assignedto', 'driverid']);

  // Detect Courier Name
  let courierName = 'Generic';
  const sampleBarcodes = rows.slice(0, 30).map(r => String((barcodeKey && r[barcodeKey]) || Object.values(r)[0] || ''));
  const sampleFilename = (filename || '').toLowerCase();

  if (sampleBarcodes.some(b => b.toUpperCase().startsWith('SPX')) || sampleFilename.includes('speedx') || sampleFilename.includes('route_parcel')) {
    courierName = 'SpeedX';
  } else if (sampleBarcodes.some(b => b.toUpperCase().startsWith('1LS') || b.toUpperCase().startsWith('D100') || b.toUpperCase().startsWith('C12')) || sampleFilename.includes('lasership') || keys.some(k => k.toLowerCase().includes('lasership'))) {
    courierName = 'LaserShip';
  } else if (keys.some(k => normalizeHeaderKey(k) === 'stopnumber') && keys.some(k => normalizeHeaderKey(k) === 'packageid')) {
    courierName = 'Circuit / Spoke';
  } else if (keys.some(k => normalizeHeaderKey(k) === 'stopnumber') && keys.some(k => normalizeHeaderKey(k) === 'streetaddress')) {
    courierName = 'RoadWarrior';
  }

  let targetDriverName = customDriverName;
  if (!targetDriverName && driverColKey && sampleRow[driverColKey]) {
    targetDriverName = String(sampleRow[driverColKey]).trim();
  }
  if (!targetDriverName) {
    if (isRefreshWave && preloadSession && preloadSession.routes && preloadSession.routes[0]) {
      targetDriverName = preloadSession.routes[0].driverName;
    } else if (!appendMode && (!preloadSession.routes || !preloadSession.routes.length)) {
      targetDriverName = 'Driver 1';
    } else {
      targetDriverName = 'Driver ' + ((preloadSession.routes ? preloadSession.routes.length : 0) + 1);
    }
  }

  if (!appendMode) {
    preloadSession = {
      filename: filename,
      timestamp: Date.now(),
      packages: [],
      routes: [],
      courier: courierName,
      active: true
    };
    if (!isRefreshWave) {
      preloadDriverFilter = 'all';
      preloadZipLocks = new Set();
      preloadDeltaFilter = { afterTime: '', unexportedOnly: false };
      preloadSeqFilter = { rangesText: '', excludeText: '', adHocIncludeIds: [] };
      preloadStatusFilter = 'all';
      preloadCarrierMode = 'auto';
      lastUndoRecord = null;
      lastScannedCode = '';
      lastScannedTimestamp = 0;
    }
  }

  const routeObj = allocateDriverRoute(targetDriverName, customRouteLabel, filename, courierName);

  const newPackages = [];
  const startIdOffset = preloadSession.packages ? preloadSession.packages.length : 0;

  rows.forEach((row, idx) => {
    let rawBarcode = (barcodeKey && row[barcodeKey] !== undefined ? String(row[barcodeKey]) : '').trim();
    let rawSeq = (seqKey && row[seqKey] !== undefined ? String(row[seqKey]) : '').trim();
    let primaryAddr = (addressKey && row[addressKey] !== undefined ? String(row[addressKey]) : '').trim();
    let unit = (unitKey && row[unitKey] !== undefined ? String(row[unitKey]) : '').trim();
    let zip = (zipKey && row[zipKey] !== undefined ? String(row[zipKey]) : '').trim();
    let city = (cityKey && row[cityKey] !== undefined ? String(row[cityKey]) : '').trim();
    let state = (stateKey && row[stateKey] !== undefined ? String(row[stateKey]) : '').trim();
    let rawLastEvent = (lastEventKey && row[lastEventKey] !== undefined ? String(row[lastEventKey]) : '').trim();
    let rawLastEventTime = (lastEventTimeKey && row[lastEventTimeKey] !== undefined ? String(row[lastEventTimeKey]) : '').trim();
    let recipient = (recipientKey && row[recipientKey] !== undefined ? String(row[recipientKey]) : '').trim();
    let phone = (phoneKey && row[phoneKey] !== undefined ? String(row[phoneKey]) : '').trim();
    let route = (routeKey && row[routeKey] !== undefined ? String(row[routeKey]) : '').trim();
    let weight = (weightKey && row[weightKey] !== undefined ? String(row[weightKey]) : '').trim();

    if (!rawBarcode && Object.values(row).length) {
      const vals = Object.values(row).map(v => String(v || '').trim()).filter(Boolean);
      const barcodeCandidate = vals.find(v => /^(?:SPX|1LS|L[A-Z]{2}|TBA|[A-Z0-9]{10,32})/i.test(v));
      if (barcodeCandidate) rawBarcode = barcodeCandidate;
    }

    if (rawBarcode) {
      let cleanBarcode = rawBarcode.replace(/["']/g, '').trim().toUpperCase();
      if (cleanBarcode.includes('|')) cleanBarcode = cleanBarcode.split('|')[0].trim();

      const addrInfo = parseStructuredAddress(primaryAddr, unit, city, state, zip);
      const timeInfo = parseManifestTimestamp(rawLastEventTime);
      const preservedLocal = priorLocalScans[cleanBarcode] || null;

      newPackages.push({
        id: 'pkg_' + (startIdOffset + idx + 1),
        barcode: cleanBarcode,
        seq: rawSeq || '?',
        address: addrInfo.fullAddress,
        cardAddress: addrInfo.cardAddress,
        addressLine1: addrInfo.addressLine1,
        primaryAddr: primaryAddr || addrInfo.addressLine1,
        unit: addrInfo.unit,
        zip: addrInfo.postalCode,
        city: addrInfo.city,
        state: addrInfo.state,
        carrierStatus: rawLastEvent,
        carrierEventTime: rawLastEventTime,
        rawLastEvent: rawLastEvent,
        rawLastEventTime: rawLastEventTime,
        eventTimestampMs: timeInfo.timestampMs,
        formattedEventTime: timeInfo.formattedTime,
        eventMinutesOfDay: timeInfo.minutesOfDay,
        eventDateStr: timeInfo.dateStr,
        recipient: recipient,
        phone: phone,
        route: route,
        weight: weight,
        routeId: routeObj.id,
        driverName: routeObj.driverName,
        routeLabel: routeObj.routeLabel,
        fullLabel: routeObj.fullLabel,
        routeShortCode: routeObj.shortCode,
        routeColor: routeObj.color,
        localScanned: Boolean(preservedLocal),
        scannedLocally: Boolean(preservedLocal),
        scannedOnMainApp: Boolean(classifyLastEvent(rawLastEvent) !== 'blank'),
        localScannedAt: preservedLocal ? preservedLocal.localScannedAt : '',
        status: preservedLocal ? 'prescanned' : 'pending',
        scannedAt: preservedLocal ? preservedLocal.scannedAt : null,
        origIndex: startIdOffset + idx
      });
    }
  });

  if (!newPackages.length) {
    showToast('No valid barcodes found in manifest data', 'err');
    return;
  }

  // Infer missing '?' sequences by nearby street match if sequenced manifest
  const nonZeroSeqs = newPackages.filter(p => {
    const s = String(p.seq).trim();
    return s !== '' && s !== '?' && s !== '0' && s !== '0.0' && s !== '00';
  });
  const isUnsequenced = nonZeroSeqs.length === 0;

  if (!isUnsequenced) {
    for (const pkg of newPackages) {
      if (pkg.seq === '?') {
        const targetUpper = (pkg.addressLine1 || pkg.address).toUpperCase();
        const streetMatch = targetUpper.match(/^\s*\d+\s+([A-Z\s]+)/);
        let streetName = "";
        if (streetMatch && streetMatch[1]) {
          streetName = streetMatch[1].split(/(?:APT|UNIT|STE|#|SUITE|FL)\b/)[0].trim();
        } else {
          streetName = targetUpper.replace(/\d+/g, '').trim();
        }

        if (streetName.length >= 4) {
          for (const other of newPackages) {
            const otherSeq = String(other.seq);
            if (otherSeq !== '?' && !otherSeq.includes('.') && (other.addressLine1 || other.address).toUpperCase().includes(streetName)) {
              pkg.seq = otherSeq + '.5';
              break;
            }
          }
        }
      }
    }
  }

  preloadSession.packages = (preloadSession.packages || []).concat(newPackages);
  preloadSession.isUnsequenced = isUnsequenced;
  if (!preloadSession.nextAssignSeq) preloadSession.nextAssignSeq = 1;
  preloadScanMode = isUnsequenced ? 'assign' : 'verify';

  if (!preloadSession.sessionId) {
    preloadSession.sessionId = 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  }
  if (!appendMode && !isRefreshWave) {
    preMergeCheckpointSession = null;
    idbSetKV('pre_merge_checkpoint', null);
    $('#rtUndoLastMergeItem').addClass('d-none');
  }
  if (typeof autoDetectAndActivateManifestRouteProfile === 'function') {
    autoDetectAndActivateManifestRouteProfile(preloadSession.packages, filename, isRefreshWave);
  }
  if (isRefreshWave) {
    preloadSession.lastOnTracSyncAt = Date.now();
  }
  applySpatialSlottingToSession();
  savePreloadSession();
  renderPreloadSessionUI();
  if (!appendMode) {
    saveHistoryCheckpoint('Initial Upload', false);
  }

  // Check if Session Export Ledger detects a Delta Wave!
  const deltaItems = getDeltaNewPackages(preloadSession.packages);
  if (deltaItems.length > 0 && deltaItems.length < preloadSession.packages.length) {
    showToast(`Loaded ${newPackages.length} pkgs • ${deltaItems.length} New (Delta) unexported items detected!`, 'ok');
  } else if (appendMode) {
    showToast(`Added ${newPackages.length} packages to ${routeObj.fullLabel}!`, 'ok');
  } else {
    showToast(`Loaded ${newPackages.length} packages for ${routeObj.fullLabel}`, 'ok');
  }

  setTimeout(() => {
    $('#preloadScanInput').focus();
  }, 200);
}

/* -------------------------------------------------- Add & Split Driver Modals -------------------------------------------------- */

function openAddDriverModal() {
  $('#addDriverNameInput').val('');
  $('#addDriverRouteInput').val('');
  $('#addDriverFileInput').val('');
  $('#addDriverPasteText').val('');
  const modalEl = document.getElementById('addDriverModal');
  if (modalEl) {
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }
}

async function submitAddDriverManifest() {
  const driverName = $('#addDriverNameInput').val().trim();
  if (!driverName) {
    showToast('Please enter a Driver Name', 'warn');
    return;
  }
  const routeLabel = $('#addDriverRouteInput').val().trim();
  const fileInput = document.getElementById('addDriverFileInput');
  const pasteText = $('#addDriverPasteText').val().trim();

  const modalEl = document.getElementById('addDriverModal');
  if (modalEl) {
    const modal = bootstrap.Modal.getInstance(modalEl);
    if (modal) modal.hide();
  }

  if (fileInput && fileInput.files && fileInput.files.length) {
    const file = fileInput.files[0];
    const name = file.name || 'manifest.csv';
    const lowerName = name.toLowerCase();
    showToast('Reading ' + name + ' for ' + driverName + '...', '');

    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      const reader = new FileReader();
      reader.onload = function(evt) {
        try {
          const data = new Uint8Array(evt.target.result);
          const wb = XLSX.read(data, { type: 'array' });
          const rows = extractRowsFromWorkbook(wb);
          processRawManifestRows(rows, name, 'XLSX', driverName, routeLabel, true);
        } catch (err) {
          showToast('Failed to parse Excel: ' + err.message, 'err');
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      const reader = new FileReader();
      reader.onload = function(evt) {
        const parsed = Papa.parse(evt.target.result.trim(), { header: true, skipEmptyLines: 'greedy' });
        processRawManifestRows(parsed.data, name, 'CSV', driverName, routeLabel, true);
      };
      reader.readAsText(file);
    }
  } else if (pasteText) {
    const parsed = Papa.parse(pasteText, { header: true, skipEmptyLines: 'greedy' });
    processRawManifestRows(parsed.data, 'Pasted-' + driverName, 'Pasted', driverName, routeLabel, true);
  } else {
    showToast('Please select a manifest file or paste text', 'warn');
  }
}

function openSplitManifestModal() {
  if (!preloadSession || !preloadSession.packages || !preloadSession.packages.length) {
    showToast('Upload a manifest before splitting across drivers', 'warn');
    return;
  }

  const zipContainer = $('#splitZipContainer');
  zipContainer.empty();

  const zipCounts = {};
  preloadSession.packages.forEach(p => {
    const z = (p.zip || 'Unknown').trim();
    zipCounts[z] = (zipCounts[z] || 0) + 1;
  });

  const sortedZips = Object.keys(zipCounts).sort();
  sortedZips.forEach((z, idx) => {
    zipContainer.append(`
      <div class="d-flex align-items-center gap-2 p-2 border rounded bg-light">
        <span class="badge bg-dark fw-bold font-monospace" style="min-width:70px; font-size:12px;">${escapeHtml(z)}</span>
        <span class="text-muted small" style="min-width:65px;">${zipCounts[z]} pkgs</span>
        <input type="text" class="form-control form-control-sm split-zip-driver-input" data-zip="${escapeHtml(z)}" placeholder="Assign Driver Name (e.g. Maria, John)" value="Driver ${idx + 1}">
      </div>
    `);
  });

  renderSplitCountInputs();

  const modalEl = document.getElementById('splitManifestModal');
  if (modalEl) {
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }
}

function renderSplitCountInputs() {
  const count = parseInt($('#splitDriverCountSelect').val(), 10) || 3;
  const container = $('#splitCountDriversContainer');
  container.empty();

  const total = preloadSession.packages ? preloadSession.packages.length : 0;
  const perDriver = Math.floor(total / count);

  for (let i = 1; i <= count; i++) {
    const approx = i === count ? total - (perDriver * (count - 1)) : perDriver;
    container.append(`
      <div class="d-flex align-items-center gap-2 p-2 border rounded bg-light">
        <span class="badge bg-primary" style="min-width:70px;">Driver ${i}</span>
        <span class="text-muted small" style="min-width:75px;">~${approx} pkgs</span>
        <input type="text" class="form-control form-control-sm split-count-driver-input" data-index="${i}" placeholder="Driver Name" value="Driver ${i}">
      </div>
    `);
  }
}

function submitSplitManifest() {
  if (!preloadSession || !preloadSession.packages) return;

  const isZipTabActive = $('#splitByZipTab').hasClass('active');
  const modalEl = document.getElementById('splitManifestModal');
  if (modalEl) {
    const modal = bootstrap.Modal.getInstance(modalEl);
    if (modal) modal.hide();
  }

  preloadSession.routes = [];

  if (isZipTabActive) {
    const zipMap = {};
    $('.split-zip-driver-input').each(function() {
      const zip = $(this).data('zip');
      const driver = $(this).val().trim() || 'Driver';
      zipMap[zip] = driver;
    });

    const routeMap = {};
    preloadSession.packages.forEach(p => {
      const z = (p.zip || 'Unknown').trim();
      const driver = zipMap[z] || 'Driver 1';
      if (!routeMap[driver]) {
        routeMap[driver] = allocateDriverRoute(driver, null, preloadSession.filename, preloadSession.courier);
      }
      const r = routeMap[driver];
      p.routeId = r.id;
      p.driverName = r.driverName;
      p.routeLabel = r.routeLabel;
      p.fullLabel = r.fullLabel;
      p.routeShortCode = r.shortCode;
      p.routeColor = r.color;
    });
  } else {
    const driverNames = [];
    $('.split-count-driver-input').each(function() {
      driverNames.push($(this).val().trim() || ('Driver ' + ($(this).data('index') || 1)));
    });

    const numDrivers = driverNames.length;
    const total = preloadSession.packages.length;
    const chunkSize = Math.ceil(total / numDrivers);
    const routes = driverNames.map(name => allocateDriverRoute(name, null, preloadSession.filename, preloadSession.courier));

    preloadSession.packages.forEach((p, idx) => {
      const driverIdx = Math.min(Math.floor(idx / chunkSize), numDrivers - 1);
      const r = routes[driverIdx];
      p.routeId = r.id;
      p.driverName = r.driverName;
      p.routeLabel = r.routeLabel;
      p.fullLabel = r.fullLabel;
      p.routeShortCode = r.shortCode;
      p.routeColor = r.color;
    });
  }

  savePreloadSession();
  renderPreloadSessionUI();
  showToast(`Split ${preloadSession.packages.length} packages across ${preloadSession.routes.length} driver routes!`, 'ok');
}

function processPreloadCsvContent(csvText, filename) {
  if (typeof Papa === 'undefined') return;
  const parsed = Papa.parse(csvText.trim(), { header: true, skipEmptyLines: 'greedy' });
  if (parsed.data && parsed.data.length) {
    processRawManifestRows(parsed.data, filename, 'CSV');
  }
}

function resumePreloadSession() {
  if (!preloadSession || !preloadSession.packages || !preloadSession.packages.length) {
    showToast('No active session to resume', 'err');
    return;
  }
  renderPreloadSessionUI();
  showToast('Resumed active preload session', 'ok');
  setTimeout(() => $('#preloadScanInput').focus(), 200);
}

async function startNewManifestWithAutoArchive() {
  if (preloadSession && preloadSession.active && preloadSession.packages && preloadSession.packages.length) {
    await saveHistoryCheckpoint('Archived Route', false);
    syncToCloudServer({ archiveActive: true });
    showToast('Current route archived to Session History • Ready for new manifest', 'ok');
  }
  resetActivePreloadStateToUploadView();
}

function confirmResetPreload(fromBanner) {
  startNewManifestWithAutoArchive();
}

function resetActivePreloadStateToUploadView() {

  stopPreloadCamera();
  preloadSession = { filename: '', timestamp: 0, packages: [], routes: [], active: false };
  localStorage.removeItem(PRELOAD_STORAGE_KEY);

  preloadScanMode = 'verify';
  preloadDriverFilter = 'all';
  preloadZipLocks = new Set();
  preloadDeltaFilter = { afterTime: '', unexportedOnly: false };
  preloadSeqFilter = { rangesText: '', excludeText: '', adHocIncludeIds: [] };
  preloadStatusFilter = 'all';
  preloadListSortMode = 'seq';
  preloadCarrierMode = 'auto';
  lastUndoRecord = null;
  lastScannedCode = '';
  lastScannedTimestamp = 0;
  $('#preloadUndoLastBtn').addClass('d-none');

  $('#preloadResumeBanner').addClass('d-none').removeClass('d-flex');
  $('#preloadActiveSection').hide();
  $('#preloadUploadSection').show();
  $('#preloadFileInput').val('');
  $('#preloadPasteText').val('');
  $('#preloadCardsContainer').empty();
  $('#preloadLastSeq').text('#---');
  $('#preloadLastDriverBadge').hide().empty();
  $('#preloadLastDriverRouteTag').hide().empty();
  $('#preloadLastAddress').text('Scan a package barcode to begin sorting');
  $('#preloadLastBarcode').text('Ready for scanner');
}

/* -------------------------------------------------- Filtering Engine: Sequence Ranges, Delta & Zip Lock -------------------------------------------------- */

function parseSequenceRangesStr(str) {
  if (!str || !String(str).trim()) return [];
  const ranges = [];
  const tokens = String(str).split(/[,;]+/).map(t => t.trim()).filter(Boolean);
  tokens.forEach(tok => {
    const dashMatch = tok.match(/^([0-9]+(?:\.[0-9]+)?)\s*[-–—]\s*([0-9]+(?:\.[0-9]+)?)$/);
    if (dashMatch) {
      let a = parseFloat(dashMatch[1]);
      let b = parseFloat(dashMatch[2]);
      if (Number.isFinite(a) && Number.isFinite(b)) {
        if (a > b) { const tmp = a; a = b; b = tmp; }
        ranges.push({ min: a, max: b, isRange: true });
      }
    } else {
      const single = parseFloat(tok);
      if (Number.isFinite(single)) {
        ranges.push({ min: single, max: single, isRange: false });
      }
    }
  });
  return ranges;
}

function matchesSequenceSpec(pkg, rangesStr, excludeStr, adHocIdSet) {
  if (!pkg) return false;
  if (adHocIdSet && adHocIdSet.has(pkg.id)) return true;

  const exclRanges = parseSequenceRangesStr(excludeStr);
  const seqNum = parseSeqNumeric(pkg.seq);

  if (exclRanges.length > 0 && Number.isFinite(seqNum)) {
    const isExcluded = exclRanges.some(r => {
      if (r.isRange) return seqNum >= r.min && seqNum <= r.max;
      return seqNum === r.min || Math.floor(seqNum) === r.min && String(r.min).indexOf('.') === -1 && String(pkg.seq).trim() === String(r.min);
    });
    if (isExcluded) return false;
  }

  const incRanges = parseSequenceRangesStr(rangesStr);
  if (incRanges.length > 0) {
    if (!Number.isFinite(seqNum)) return false;
    return incRanges.some(r => {
      if (r.isRange) {
        // Note: if upper bound is integer (e.g. 25-66), also include decimal sub-stops of 66 like 66.1 or 66.5!
        const effectiveMax = Number.isInteger(r.max) ? (r.max + 0.9999) : r.max;
        return seqNum >= r.min && seqNum <= effectiveMax;
      }
      return seqNum === r.min;
    });
  }

  // If no ranges typed, but user ONLY added Ad-Hoc stops (and no exclusions), filter to Ad-Hoc stops
  if (adHocIdSet && adHocIdSet.size > 0 && exclRanges.length === 0) {
    return false;
  }

  return true;
}

function parseTimeStrToMinutes(timeStr) {
  if (!timeStr || !timeStr.includes(':')) return null;
  const parts = timeStr.split(':');
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

function format24hTo12h(timeStr) {
  const mins = parseTimeStrToMinutes(timeStr);
  if (mins === null) return timeStr;
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
}

function matchesAfterTimeCutoff(pkg, afterTimeStr) {
  if (!afterTimeStr) return true;
  const cutoffMins = parseTimeStrToMinutes(afterTimeStr);
  if (cutoffMins === null) return true;
  const info = getEffectivePkgTimeInfo(pkg);
  if (info.minutesOfDay === null) return false;
  return info.minutesOfDay >= cutoffMins;
}

function getDeltaNewPackages(pkgList) {
  const list = pkgList || (preloadSession && preloadSession.packages) || [];
  if (!list.length) return [];
  const ledger = loadExportLedger();

  const overlapCount = list.filter(p => isBarcodeInExportLedger(p.barcode, ledger)).length;
  const hasTimeCutoff = Boolean(preloadDeltaFilter && preloadDeltaFilter.afterTime);
  const hasMergedNew = list.some(p => p.isMergedNew);

  if (hasTimeCutoff) {
    return list.filter(p => matchesAfterTimeCutoff(p, preloadDeltaFilter.afterTime) && !isBarcodeInExportLedger(p.barcode, ledger));
  }

  if (hasMergedNew) {
    return list.filter(p => (p.isMergedNew || (overlapCount > 0 && !isBarcodeInExportLedger(p.barcode, ledger))) && !isBarcodeInExportLedger(p.barcode, ledger));
  }

  if (overlapCount > 0) {
    return list.filter(p => !isBarcodeInExportLedger(p.barcode, ledger));
  }

  return [];
}

function isPkgDeltaNew(pkg, ledgerInstance, hasManifestOverlap, hasTimeCutoff) {
  if (!pkg) return false;
  const ledger = ledgerInstance || loadExportLedger();
  if (isBarcodeInExportLedger(pkg.barcode, ledger)) return false;
  if (pkg.isMergedNew) return true;
  if (hasTimeCutoff) return matchesAfterTimeCutoff(pkg, preloadDeltaFilter.afterTime);
  if (hasManifestOverlap) return true;
  return false;
}

function isSeqSplitActive() {
  return Boolean(
    (preloadSeqFilter.rangesText && preloadSeqFilter.rangesText.trim()) ||
    (preloadSeqFilter.excludeText && preloadSeqFilter.excludeText.trim()) ||
    (preloadSeqFilter.adHocIncludeIds && preloadSeqFilter.adHocIncludeIds.length > 0)
  );
}

function isLateWaveFilterActive() {
  return Boolean(preloadDeltaFilter.afterTime || preloadDeltaFilter.unexportedOnly);
}

function isDriversZipFilterActive() {
  return Boolean(preloadDriverFilter !== 'all' || preloadZipLocks.size > 0);
}

// Stage 1: Filter packages by active Route Tools (Drivers/Zip, Sequence Split, Late-Wave Cutoff)
function getRouteFilteredPackages() {
  if (!preloadSession || !preloadSession.packages) return [];
  const ledger = loadExportLedger();
  const adHocSet = new Set(preloadSeqFilter.adHocIncludeIds || []);
  const seqActive = isSeqSplitActive();

  return preloadSession.packages.filter(pkg => {
    if (preloadDriverFilter !== 'all' && pkg.routeId !== preloadDriverFilter) {
      return false;
    }
    if (preloadZipLocks.size > 0 && !preloadZipLocks.has((pkg.zip || '').trim())) {
      return false;
    }
    if (preloadActiveZoneIds.size > 0) {
      const zId = pkg.assignedZoneId || 'unassigned';
      if (!preloadActiveZoneIds.has(zId)) return false;
    }
    if (seqActive && !matchesSequenceSpec(pkg, preloadSeqFilter.rangesText, preloadSeqFilter.excludeText, adHocSet)) {
      return false;
    }
    if (preloadDeltaFilter.afterTime && !matchesAfterTimeCutoff(pkg, preloadDeltaFilter.afterTime)) {
      return false;
    }
    if (preloadDeltaFilter.unexportedOnly && isBarcodeInExportLedger(pkg.barcode, ledger)) {
      return false;
    }
    return true;
  });
}

/* -------------------------------------------------- Intentional Bottom Sheet Helpers -------------------------------------------------- */

function openBottomSheet(sheetId) {
  const el = document.getElementById(sheetId);
  if (!el) return;
  if (typeof bootstrap !== 'undefined' && bootstrap.Offcanvas) {
    bootstrap.Offcanvas.getOrCreateInstance(el).show();
  }
}

function closeBottomSheet(sheetId) {
  const el = document.getElementById(sheetId);
  if (!el) return;
  if (typeof bootstrap !== 'undefined' && bootstrap.Offcanvas) {
    const inst = bootstrap.Offcanvas.getInstance(el);
    if (inst) inst.hide();
  }
}

function openRouteToolSheet(toolName) {
  if (toolName === 'sessionHistory') {
    renderSessionHistoryVault();
    openBottomSheet('sessionHistorySheet');
    return;
  }
  if (toolName === 'accountHub') {
    updateSyncStatusPillUI();
    openBottomSheet('acedAccountSheet');
    return;
  }
  if (toolName === 'routeZones') {
    openRouteZonesWorkspace();
    return;
  }
  if (!preloadSession || !preloadSession.packages) return;

  if (toolName === 'lateWave') {
    $('#deltaAfterTimeInput').val(preloadDeltaFilter.afterTime || '');
    $('#deltaUnexportedOnlyCheck').prop('checked', Boolean(preloadDeltaFilter.unexportedOnly));

    // Compute min/max Last Event time hint in manifest
    const times = preloadSession.packages
      .map(p => getEffectivePkgTimeInfo(p))
      .filter(t => t.minutesOfDay !== null)
      .sort((a, b) => a.minutesOfDay - b.minutesOfDay);

    if (times.length > 0) {
      $('#deltaManifestTimeRangeHint').text(
        `Manifest event window: ${times[0].displayTime} – ${times[times.length - 1].displayTime} (${times.length} timestamped)`
      );
    } else {
      $('#deltaManifestTimeRangeHint').text('No Last Event timestamps found in manifest yet (local scans will record timestamps).');
    }

    updateLateWaveLivePreview();
    openBottomSheet('lateWaveSheet');
  } else if (toolName === 'seqBuilder') {
    $('#seqRangesInput').val(preloadSeqFilter.rangesText || '');
    $('#seqExcludeInput').val(preloadSeqFilter.excludeText || '');
    $('#seqAdHocSearchInput').val('');
    $('#seqAdHocResults').hide().empty();
    draftSeqAdHocIds = new Set(preloadSeqFilter.adHocIncludeIds || []);
    renderSeqAdHocChips();
    updateSeqBuilderLivePreview();
    openBottomSheet('seqBuilderSheet');
  } else if (toolName === 'driversZip') {
    populatePreloadDriverDropdown();
    $('#preloadDriverFilter').val(preloadDriverFilter || 'all');
    draftZipLocks = new Set(preloadZipLocks);
    renderDriversSheetZipPills();
    updateDriversZipLivePreview();
    openBottomSheet('driversZipSheet');
  } else if (toolName === 'routeSummary') {
    renderDriversSummaryStrip();
    renderPreloadLiveFeed();
    openBottomSheet('routeSummarySheet');
  }
}

// --- Sheet 1: Late-Wave / Delta Filter Logic ---
function applyDeltaTimePreset(minutesBack) {
  if (!preloadSession || !preloadSession.packages) return;

  // Reference current clock if manifest is from today, or latest manifest timestamp if testing an older file
  let refDate = new Date();
  const validTs = preloadSession.packages.map(p => p.eventTimestampMs).filter(Boolean);
  if (validTs.length > 0) {
    const maxTs = Math.max(...validTs);
    if (Math.abs(Date.now() - maxTs) > 12 * 3600 * 1000) {
      refDate = new Date(maxTs);
    }
  }

  const target = new Date(refDate.getTime() - minutesBack * 60 * 1000);
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  $('#deltaAfterTimeInput').val(`${hh}:${mm}`);
  updateLateWaveLivePreview();
}

function updateLateWaveLivePreview() {
  if (!preloadSession || !preloadSession.packages) return;
  const ledger = loadExportLedger();
  const afterVal = $('#deltaAfterTimeInput').val() || '';
  const unexpOnly = $('#deltaUnexportedOnlyCheck').is(':checked');

  const processedCount = preloadSession.packages.filter(p => isBarcodeInExportLedger(p.barcode, ledger)).length;
  const unexpCount = preloadSession.packages.length - processedCount;
  $('#sheetDeltaNewCount').text(`${unexpCount} pkgs`);
  $('#sheetDeltaProcessedCount').text(`${processedCount} pkgs`);

  const matched = preloadSession.packages.filter(p => {
    if (afterVal && !matchesAfterTimeCutoff(p, afterVal)) return false;
    if (unexpOnly && isBarcodeInExportLedger(p.barcode, ledger)) return false;
    return true;
  });

  $('#lateWavePreviewCount').text(`${matched.length} package${matched.length === 1 ? '' : 's'}`);
}

function resetLateWaveSheetInputs() {
  $('#deltaAfterTimeInput').val('');
  $('#deltaUnexportedOnlyCheck').prop('checked', false);
  updateLateWaveLivePreview();
}

function applyLateWaveFilter() {
  preloadDeltaFilter.afterTime = $('#deltaAfterTimeInput').val() || '';
  preloadDeltaFilter.unexportedOnly = $('#deltaUnexportedOnlyCheck').is(':checked');
  savePreloadSession();
  closeBottomSheet('lateWaveSheet');
  updatePreloadMetrics();
  renderPreloadTable();
  showToast(isLateWaveFilterActive() ? 'Late-Wave / Delta filter applied' : 'Late-Wave filter cleared', 'ok');
}

function sendDeltaWaveDirectlyToAudit() {
  preloadDeltaFilter.afterTime = $('#deltaAfterTimeInput').val() || '';
  savePreloadSession();
  closeBottomSheet('lateWaveSheet');
  setTimeout(() => {
    openPreExportAudit('bulk_display', true);
  }, 220);
}

// --- Sheet 2: Split & Sequence Builder Logic ---
function renderSeqAdHocSearchResults() {
  const q = ($('#seqAdHocSearchInput').val() || '').trim().toLowerCase();
  const box = $('#seqAdHocResults');
  if (!q || !preloadSession || !preloadSession.packages) {
    box.hide().empty();
    return;
  }

  const matches = sortPackagesBySequenceNumeric(
    preloadSession.packages.filter(p => {
      if (draftSeqAdHocIds.has(p.id)) return false;
      const matchSeq = String(p.seq).toLowerCase().includes(q);
      const matchAddr = (p.fullAddress || p.address || '').toLowerCase().includes(q);
      const matchBc = p.barcode.toLowerCase().includes(q);
      return matchSeq || matchAddr || matchBc;
    })
  ).slice(0, 8);

  if (!matches.length) {
    box.html('<div class="p-2 text-muted small text-center">No matching stops found</div>').show();
    return;
  }

  const html = matches.map(p => `
    <div class="adhoc-result-row">
      <div class="text-truncate me-2">
        <strong class="mono text-primary">#${escapeHtml(String(p.seq))}</strong>
        <span class="fw-semibold text-dark ms-1">${escapeHtml(p.cardAddress || p.address)}</span>
      </div>
      <button type="button" class="btn btn-sm btn-outline-primary py-0 px-2 fw-bold flex-shrink-0" style="font-size:11px;" onclick="addSeqAdHocStop('${p.id}')">
        + Add
      </button>
    </div>
  `).join('');

  box.html(html).show();
}

function addSeqAdHocStop(pkgId) {
  draftSeqAdHocIds.add(pkgId);
  $('#seqAdHocSearchInput').val('');
  $('#seqAdHocResults').hide().empty();
  renderSeqAdHocChips();
  updateSeqBuilderLivePreview();
}

function removeSeqAdHocStop(pkgId) {
  draftSeqAdHocIds.delete(pkgId);
  renderSeqAdHocChips();
  updateSeqBuilderLivePreview();
}

function renderSeqAdHocChips() {
  const container = $('#seqAdHocChips');
  container.empty();
  if (!preloadSession || !preloadSession.packages || !draftSeqAdHocIds.size) return;

  draftSeqAdHocIds.forEach(id => {
    const pkg = preloadSession.packages.find(p => p.id === id);
    if (pkg) {
      container.append(`
        <span class="override-stop-chip">
          <span>#${escapeHtml(String(pkg.seq))} · ${escapeHtml((pkg.addressLine1 || pkg.address).slice(0, 22))}</span>
          <button type="button" onclick="removeSeqAdHocStop('${pkg.id}')" title="Remove">&times;</button>
        </span>
      `);
    }
  });
}

function updateSeqBuilderLivePreview() {
  if (!preloadSession || !preloadSession.packages) return;
  const rStr = $('#seqRangesInput').val() || '';
  const eStr = $('#seqExcludeInput').val() || '';
  const hasSpec = Boolean(rStr.trim() || eStr.trim() || draftSeqAdHocIds.size > 0);

  const matched = hasSpec
    ? preloadSession.packages.filter(p => matchesSequenceSpec(p, rStr, eStr, draftSeqAdHocIds))
    : preloadSession.packages;

  $('#seqBuilderPreviewCount').text(`${matched.length} package${matched.length === 1 ? '' : 's'} matched`);
}

function resetSeqBuilderSheetInputs() {
  $('#seqRangesInput').val('');
  $('#seqExcludeInput').val('');
  $('#seqAdHocSearchInput').val('');
  $('#seqAdHocResults').hide().empty();
  draftSeqAdHocIds = new Set();
  renderSeqAdHocChips();
  updateSeqBuilderLivePreview();
}

function applySeqBuilderFilter() {
  preloadSeqFilter.rangesText = ($('#seqRangesInput').val() || '').trim();
  preloadSeqFilter.excludeText = ($('#seqExcludeInput').val() || '').trim();
  preloadSeqFilter.adHocIncludeIds = Array.from(draftSeqAdHocIds);
  savePreloadSession();
  closeBottomSheet('seqBuilderSheet');
  updatePreloadMetrics();
  renderPreloadTable();
  showToast(isSeqSplitActive() ? 'Sequence sub-batch applied' : 'Sequence split cleared', 'ok');
}

// --- Sheet 3: Drivers & Zip Lock Logic ---
function renderDriversSheetZipPills() {
  const container = $('#driversSheetZipPills');
  container.empty();
  if (!preloadSession || !preloadSession.packages) return;

  const zipCounts = {};
  preloadSession.packages.forEach(p => {
    const z = (p.zip || '').trim();
    if (z) zipCounts[z] = (zipCounts[z] || 0) + 1;
  });

  const zips = Object.keys(zipCounts).sort();
  if (!zips.length) {
    container.html('<span class="small text-muted">No zip codes detected in manifest</span>');
    return;
  }

  const allActive = draftZipLocks.size === 0 ? 'active' : '';
  container.append(`
    <button type="button" class="preset-chip ${allActive}" onclick="toggleDraftZipLock('ALL')">
      All Zips (${preloadSession.packages.length})
    </button>
  `);

  zips.forEach(z => {
    const isAct = draftZipLocks.has(z) ? 'active' : '';
    container.append(`
      <button type="button" class="preset-chip mono ${isAct}" onclick="toggleDraftZipLock('${escapeHtml(z)}')">
        ${escapeHtml(z)} (${zipCounts[z]})
      </button>
    `);
  });
}

function toggleDraftZipLock(zipVal) {
  if (zipVal === 'ALL') {
    draftZipLocks.clear();
  } else {
    if (draftZipLocks.has(zipVal)) draftZipLocks.delete(zipVal);
    else draftZipLocks.add(zipVal);
  }
  renderDriversSheetZipPills();
  updateDriversZipLivePreview();
}

function updateDriversZipLivePreview() {
  if (!preloadSession || !preloadSession.packages) return;
  const drv = $('#preloadDriverFilter').val() || 'all';
  const matched = preloadSession.packages.filter(p => {
    if (drv !== 'all' && p.routeId !== drv) return false;
    if (draftZipLocks.size > 0 && !draftZipLocks.has((p.zip || '').trim())) return false;
    return true;
  });
  $('#driversZipPreviewCount').text(`${matched.length} package${matched.length === 1 ? '' : 's'}`);
}

function resetDriversZipSheetInputs() {
  $('#preloadDriverFilter').val('all');
  setPreloadCarrierMode('auto', true);
  draftZipLocks.clear();
  renderDriversSheetZipPills();
  updateDriversZipLivePreview();
}

function applyDriversZipFilter() {
  preloadDriverFilter = $('#preloadDriverFilter').val() || 'all';
  preloadZipLocks = new Set(draftZipLocks);
  savePreloadSession();
  closeBottomSheet('driversZipSheet');
  updatePreloadMetrics();
  renderPreloadTable();
  showToast('Driver & Zip settings applied', 'ok');
}

function editPrimaryActiveFilter() {
  if (isSeqSplitActive()) openRouteToolSheet('seqBuilder');
  else if (isLateWaveFilterActive()) openRouteToolSheet('lateWave');
  else if (isDriversZipFilterActive()) openRouteToolSheet('driversZip');
  else if (preloadActiveZoneIds.size > 0) openRouteZonesWorkspace();
}

function clearAllRouteToolFilters() {
  preloadDeltaFilter = { afterTime: '', unexportedOnly: false };
  preloadSeqFilter = { rangesText: '', excludeText: '', adHocIncludeIds: [] };
  preloadDriverFilter = 'all';
  preloadZipLocks = new Set();
  preloadActiveZoneIds.clear();
  if (preloadStatusFilter === 'delta') preloadStatusFilter = 'all';
  savePreloadSession();
  renderZoneFilterChips();
  updatePreloadMetrics();
  renderPreloadTable();
  showToast('Cleared active filters', '');
}

/* -------------------------------------------------- Live Manifest "Full Sync" & 4-Bucket Delta Merge Engine -------------------------------------------------- */

function triggerSyncMergeUpload() {
  if (!preloadSession || !preloadSession.active || !preloadSession.packages || !preloadSession.packages.length) {
    const f = document.getElementById('preloadFileInput');
    if (f) f.click();
    return;
  }
  const el = document.getElementById('syncMergeFileInput');
  if (el) el.click();
}

// Keep legacy alias pointing to non-destructive Full-Sync Merge
function triggerRefreshManifestUpload() {
  triggerSyncMergeUpload();
}

async function handleSyncMergeFile(file) {
  if (!file) return;
  if (!preloadSession || !preloadSession.active || !preloadSession.packages || !preloadSession.packages.length) {
    handlePreloadFileInput(file, false);
    return;
  }

  const name = file.name || 'updated_manifest.csv';
  const lowerName = name.toLowerCase();
  showToast('Analyzing ' + name + ' for Full-Sync Merge...', '');

  try {
    let incomingRows = [];
    if (lowerName.endsWith('.zip')) {
      if (typeof JSZip === 'undefined') {
        showToast('ZIP library not loaded', 'err');
        return;
      }
      const zip = await JSZip.loadAsync(file);
      const entries = [];
      zip.forEach((relPath, entry) => {
        if (!entry.dir && !relPath.startsWith('__MACOSX/')) {
          const lr = relPath.toLowerCase();
          if (lr.endsWith('.csv') || lr.endsWith('.tsv') || lr.endsWith('.txt') || lr.endsWith('.xlsx') || lr.endsWith('.xls')) {
            entries.push({ path: relPath, entry });
          }
        }
      });
      for (const item of entries) {
        const il = item.path.toLowerCase();
        if (il.endsWith('.xlsx') || il.endsWith('.xls')) {
          const buf = await item.entry.async('arraybuffer');
          const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
          incomingRows = incomingRows.concat(extractRowsFromWorkbook(wb));
        } else {
          const txt = await item.entry.async('string');
          const parsed = Papa.parse(txt.trim(), { header: true, skipEmptyLines: 'greedy' });
          if (parsed && parsed.data) incomingRows = incomingRows.concat(parsed.data);
        }
      }
    } else if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
      incomingRows = extractRowsFromWorkbook(wb);
    } else {
      const txt = await file.text();
      const parsed = Papa.parse(txt.trim(), { header: true, skipEmptyLines: 'greedy' });
      if (parsed && parsed.data) incomingRows = parsed.data;
    }

    if (!incomingRows || !incomingRows.length) {
      showToast('No readable rows found in uploaded file', 'err');
      return;
    }

    openManifestMergePreview(incomingRows, name);
  } catch (err) {
    console.error(err);
    showToast('Failed to read sync file: ' + err.message, 'err');
  }
}

function parseRowsToNormalizedCandidatePackages(rows, filename) {
  if (!rows || !rows.length) return [];
  const sampleRow = rows.find(r => r && Object.keys(r).length > 0) || rows[0];
  const keys = Object.keys(sampleRow);

  function findKey(aliases, excludeSeq = false, excludedRawKeys = []) {
    for (const a of aliases) {
      const found = keys.find(k => {
        if (excludedRawKeys.includes(k)) return false;
        const clean = normalizeHeaderKey(k);
        if (excludeSeq && isExcludedSeqHeader(clean)) return false;
        return clean === a;
      });
      if (found) return found;
    }
    for (const a of aliases) {
      const found = keys.find(k => {
        if (excludedRawKeys.includes(k)) return false;
        const clean = normalizeHeaderKey(k);
        if (excludeSeq && isExcludedSeqHeader(clean)) return false;
        if (a.length <= 3) return clean === a || clean.startsWith(a) || clean.endsWith(a);
        return clean.includes(a);
      });
      if (found) return found;
    }
    return null;
  }

  const seqKey = findKey(['seqno', 'sequenceno', 'seq', 'sequence', 'sequencenumber', 'stopnumber', 'stopno', 'stop', 'callsequence', 'routesequence', 'routingsort', 'seqnum', 'stopnum', 'deliverysequence', 'sortnumber'], true);
  let barcodeKey = findKey(['barcode', 'trackingno', 'trackingnumber', 'tracking', 'packageid', 'packageidentification', 'pkgid', 'tba', 'lasershipbarcode', 'awb', 'label', 'trackingcode', 'waybill', 'parcelno', 'parcelid']);

  if (!barcodeKey) {
    const testSamples = rows.slice(0, 15);
    const patternRegex = /^(?:SPX[A-Z0-9]+|1LS[A-Z0-9]+|L[A-Z]{2}\d+|TBA\d+|C12[A-Z0-9]+|D100[A-Z0-9]+|[A-Z0-9]{10,32})$/i;
    let bestKey = null, bestScore = 0;
    keys.forEach(k => {
      let score = 0;
      testSamples.forEach(r => { if (patternRegex.test(String(r[k] || '').trim())) score++; });
      if (score > bestScore && score >= Math.min(3, testSamples.length)) { bestScore = score; bestKey = k; }
    });
    if (bestKey) barcodeKey = bestKey;
  }

  const addressKey = findKey(['address', 'streetaddress', 'addressline1', 'address1', 'deliveryaddress', 'destaddress', 'destination', 'street', 'fulladdress', 'addr']);
  const unitKey = findKey(['unit', 'addressline2', 'address2', 'apt', 'suite', 'ste', 'apartment', 'bldg', 'building', 'unitnumber']);
  const zipKey = findKey(['zipcode', 'zip', 'postalcode', 'postal', 'postcode', 'pincode']);
  const cityKey = findKey(['city', 'town', 'municipality']);
  const stateKey = findKey(['state', 'province', 'st']);
  const lastEventTimeKey = findKey(['lasteventtime', 'lastscantime', 'eventtime', 'eventtimestamp', 'scantime', 'scantimestamp', 'loadedtime', 'lastupdated', 'updatedat', 'timestamp']);
  const lastEventKey = findKey(['lastevent', 'eventstatus', 'scanstatus', 'loadstatus', 'packagestatus', 'manifeststatus', 'event', 'status'], false, [lastEventTimeKey, stateKey].filter(Boolean));
  const recipientKey = findKey(['recipientname', 'consignee', 'consigneename', 'customer', 'customername', 'recipient', 'contactname', 'name']);
  const phoneKey = findKey(['recipientphone', 'consigneephone', 'phone', 'contact', 'telephone', 'tel', 'cell', 'mobile', 'phoneno']);
  const routeKey = findKey(['route', 'routecode', 'batch', 'batchid', 'routeno', 'routename', 'driverroute']);
  const weightKey = findKey(['weight', 'pkgweight', 'packageweight', 'weightlbs', 'weightkg']);

  const defaultRoute = (preloadSession && preloadSession.routes && preloadSession.routes[0]) || {
    id: 'route_1', driverName: 'Driver 1', routeLabel: 'Route 1', fullLabel: 'Driver 1 — Route 1', shortCode: 'D-R1', color: DRIVER_COLORS[0]
  };

  const mapByBarcode = new Map();
  rows.forEach((row, idx) => {
    let rawBarcode = (barcodeKey && row[barcodeKey] !== undefined ? String(row[barcodeKey]) : '').trim();
    if (!rawBarcode && Object.values(row).length) {
      const vals = Object.values(row).map(v => String(v || '').trim()).filter(Boolean);
      const cand = vals.find(v => /^(?:SPX|1LS|L[A-Z]{2}|TBA|[A-Z0-9]{10,32})/i.test(v));
      if (cand) rawBarcode = cand;
    }
    if (!rawBarcode) return;

    let cleanBarcode = rawBarcode.replace(/["']/g, '').trim().toUpperCase();
    if (cleanBarcode.includes('|')) cleanBarcode = cleanBarcode.split('|')[0].trim();
    if (!cleanBarcode) return;

    const rawSeq = (seqKey && row[seqKey] !== undefined ? String(row[seqKey]) : '').trim();
    const primaryAddr = (addressKey && row[addressKey] !== undefined ? String(row[addressKey]) : '').trim();
    const unit = (unitKey && row[unitKey] !== undefined ? String(row[unitKey]) : '').trim();
    const zip = (zipKey && row[zipKey] !== undefined ? String(row[zipKey]) : '').trim();
    const city = (cityKey && row[cityKey] !== undefined ? String(row[cityKey]) : '').trim();
    const state = (stateKey && row[stateKey] !== undefined ? String(row[stateKey]) : '').trim();
    const rawLastEvent = (lastEventKey && row[lastEventKey] !== undefined ? String(row[lastEventKey]) : '').trim();
    const rawLastEventTime = (lastEventTimeKey && row[lastEventTimeKey] !== undefined ? String(row[lastEventTimeKey]) : '').trim();

    const addrInfo = parseStructuredAddress(primaryAddr, unit, city, state, zip);
    const timeInfo = parseManifestTimestamp(rawLastEventTime);

    mapByBarcode.set(cleanBarcode, {
      id: 'pkg_sync_' + Date.now() + '_' + idx,
      barcode: cleanBarcode,
      seq: rawSeq || '?',
      address: addrInfo.fullAddress,
      cardAddress: addrInfo.cardAddress,
      addressLine1: addrInfo.addressLine1,
      primaryAddr: primaryAddr || addrInfo.addressLine1,
      unit: addrInfo.unit,
      zip: addrInfo.postalCode,
      city: addrInfo.city,
      state: addrInfo.state,
      carrierStatus: rawLastEvent,
      carrierEventTime: rawLastEventTime,
      rawLastEvent,
      rawLastEventTime,
      eventTimestampMs: timeInfo.timestampMs,
      formattedEventTime: timeInfo.formattedTime,
      eventMinutesOfDay: timeInfo.minutesOfDay,
      eventDateStr: timeInfo.dateStr,
      recipient: (recipientKey && row[recipientKey] !== undefined ? String(row[recipientKey]) : '').trim(),
      phone: (phoneKey && row[phoneKey] !== undefined ? String(row[phoneKey]) : '').trim(),
      route: (routeKey && row[routeKey] !== undefined ? String(row[routeKey]) : '').trim(),
      weight: (weightKey && row[weightKey] !== undefined ? String(row[weightKey]) : '').trim(),
      routeId: defaultRoute.id,
      driverName: defaultRoute.driverName,
      routeLabel: defaultRoute.routeLabel,
      fullLabel: defaultRoute.fullLabel,
      routeShortCode: defaultRoute.shortCode,
      routeColor: defaultRoute.color,
      localScanned: false,
      localScannedAt: '',
      status: 'pending',
      scannedAt: null,
      origIndex: idx
    });
  });

  return Array.from(mapByBarcode.values());
}

function computeManifestMergePlan(existingPackages, incomingPackages, filename) {
  const existingByBc = new Map();
  existingPackages.forEach(p => {
    if (p && p.barcode) existingByBc.set(String(p.barcode).trim().toUpperCase(), p);
  });

  const incomingByBc = new Map();
  incomingPackages.forEach(p => {
    if (p && p.barcode) incomingByBc.set(String(p.barcode).trim().toUpperCase(), p);
  });

  const retainedScanned = [];
  const retainedAll = [];
  const newlyAdded = [];
  const removedAll = [];
  const pullOffVan = [];
  const shifted = [];
  const mergedPackages = [];

  // Process incoming rows in order — strictly separating Local BarcodeTool Scans from Carrier Manifest Scans!
  incomingPackages.forEach((inc, idx) => {
    const prev = existingByBc.get(inc.barcode);
    if (prev) {
      const cloned = Object.assign({}, prev);
      normalizePkgProvenance(cloned);

      const oldSeq = String(prev.seq || '?').trim();
      const newSeq = String(inc.seq || '?').trim();
      const oldEvent = getPkgCarrierStatus(prev);
      const newEvent = String(inc.carrierStatus !== undefined ? inc.carrierStatus : (inc.rawLastEvent || '')).trim();
      const newEventTime = String(inc.carrierEventTime !== undefined ? inc.carrierEventTime : (inc.rawLastEventTime || '')).trim();

      let seqChanged = false;
      let eventChanged = false;

      // Preserve custom assigned sequence if incoming manifest has '?' or '0', otherwise apply incoming Seq No
      if (newSeq !== '?' && newSeq !== '' && !(newSeq === '0' && oldSeq !== '0' && oldSeq !== '?')) {
        if (newSeq !== oldSeq) {
          seqChanged = true;
          cloned.seq = newSeq;
        }
      }

      // Strictly update carrierStatus & carrierEventTime from incoming file; NEVER overwrite localScanned!
      if (newEvent !== oldEvent && (newEvent || oldEvent)) {
        eventChanged = true;
      }
      cloned.carrierStatus = newEvent;
      cloned.rawLastEvent = newEvent;
      cloned.scannedOnMainApp = Boolean(classifyLastEvent(newEvent) !== 'blank' || inc.scannedOnMainApp === true);
      cloned.scannedLocally = Boolean(cloned.localScanned || cloned.scannedLocally);

      if (newEventTime) {
        cloned.carrierEventTime = newEventTime;
        cloned.rawLastEventTime = newEventTime;
        cloned.eventTimestampMs = inc.eventTimestampMs;
        cloned.formattedEventTime = inc.formattedEventTime;
        cloned.eventMinutesOfDay = inc.eventMinutesOfDay;
        cloned.eventDateStr = inc.eventDateStr;
      }

      // Refresh address fields if incoming has non-empty address
      if (inc.primaryAddr && inc.primaryAddr !== 'No address specified') {
        cloned.address = inc.address;
        cloned.cardAddress = inc.cardAddress;
        cloned.addressLine1 = inc.addressLine1;
        cloned.primaryAddr = inc.primaryAddr;
        cloned.unit = inc.unit || cloned.unit;
        cloned.zip = inc.zip || cloned.zip;
        cloned.city = inc.city || cloned.city;
        cloned.state = inc.state || cloned.state;
      }

      cloned.origIndex = idx;
      mergedPackages.push(cloned);
      retainedAll.push(cloned);

      if (isPkgLocallyScanned(cloned)) {
        retainedScanned.push(cloned);
      }

      if (seqChanged || eventChanged) {
        shifted.push({
          pkg: cloned,
          oldSeq,
          newSeq: cloned.seq,
          oldEvent: oldEvent || 'Blank',
          newEvent: cloned.carrierStatus || 'Blank',
          seqChanged,
          eventChanged
        });
      }
    } else {
      const incomingCarrierEvent = String(inc.carrierStatus !== undefined ? inc.carrierStatus : (inc.rawLastEvent || '')).trim();
      const incomingCarrierTime = String(inc.carrierEventTime !== undefined ? inc.carrierEventTime : (inc.rawLastEventTime || '')).trim();
      // Newly added stops from carrier file NEVER set localScanned = true!
      const addedPkg = Object.assign({}, inc, {
        carrierStatus: incomingCarrierEvent,
        carrierEventTime: incomingCarrierTime,
        rawLastEvent: incomingCarrierEvent,
        rawLastEventTime: incomingCarrierTime,
        localScanned: false,
        scannedLocally: false,
        scannedOnMainApp: Boolean(classifyLastEvent(incomingCarrierEvent) !== 'blank' || inc.scannedOnMainApp === true),
        localScannedAt: '',
        status: 'pending',
        scannedAt: null,
        isMergedNew: true,
        origIndex: idx
      });
      mergedPackages.push(addedPkg);
      newlyAdded.push(addedPkg);
    }
  });

  // Identify Removed / Dropped stops (and flag any that were ALREADY LOCALLY SCANNED!)
  existingPackages.forEach(prev => {
    const bc = String(prev.barcode || '').trim().toUpperCase();
    if (!incomingByBc.has(bc)) {
      removedAll.push(prev);
      if (isPkgLocallyScanned(prev)) {
        pullOffVan.push(prev);
      }
    }
  });

  const localAppScansCount = mergedPackages.filter(p => isPkgLocallyScanned(p)).length;
  const carrierManifestScansCount = mergedPackages.filter(p => isPkgCarrierScannedOrLoaded(p)).length;

  return {
    filename: filename || 'updated_manifest.csv',
    mergedPackages,
    retainedScanned,
    retainedAll,
    newlyAdded,
    removedAll,
    pullOffVan,
    shifted,
    localAppScansCount,
    carrierManifestScansCount
  };
}

function openManifestMergePreview(incomingRows, filename) {
  const incomingNormalized = parseRowsToNormalizedCandidatePackages(incomingRows, filename);
  if (!incomingNormalized.length) {
    showToast('No valid barcodes found in sync file', 'err');
    return;
  }

  pendingMergePlan = computeManifestMergePlan(preloadSession.packages, incomingNormalized, filename);

  $('#mergePreviewFilename').text(pendingMergePlan.filename);
  $('#mergePreviewTotalBadge').text(`${pendingMergePlan.mergedPackages.length} stops`);
  $('#mergeLocalScansBadge').text(`Local App Scans: ${pendingMergePlan.localAppScansCount}`);
  $('#mergeCarrierScansBadge').text(`Carrier Manifest Scans: ${pendingMergePlan.carrierManifestScansCount}`);

  // Render Red PULL OFF VAN alert if any removed package was already scanned!
  if (pendingMergePlan.pullOffVan.length > 0) {
    $('#mergePullOffCount').text(pendingMergePlan.pullOffVan.length);
    $('#mergePullOffList').html(
      sortPackagesBySequenceNumeric(pendingMergePlan.pullOffVan).map(p => `
        <div class="merge-row-item">
          <div>
            <strong class="mono text-danger">#${escapeHtml(String(p.seq))}</strong>
            <span class="mono fw-bold text-dark ms-1">${escapeHtml(p.barcode)}</span>
            <div class="text-dark fw-semibold" style="font-size:11px;">${escapeHtml(p.cardAddress || p.address)}</div>
          </div>
          <span class="badge bg-danger text-white">PULL OFF</span>
        </div>
      `).join('')
    );
    $('#mergePullOffVanAlert').show();
  } else {
    $('#mergePullOffVanAlert').hide();
  }

  // Bucket 1: Retained
  $('#mergeCountRetained').text(pendingMergePlan.retainedScanned.length);
  $('#mergeRetainedSub').text(`${pendingMergePlan.retainedScanned.length} scanned kept intact (${pendingMergePlan.retainedAll.length} total retained)`);
  $('#mergeListRetained').html(
    pendingMergePlan.retainedScanned.length
      ? sortPackagesBySequenceNumeric(pendingMergePlan.retainedScanned).map(p => `
          <div class="merge-row-item">
            <span class="text-truncate"><strong class="mono text-primary">#${escapeHtml(String(p.seq))}</strong> · ${escapeHtml(p.cardAddress || p.address)}</span>
            <span class="mono text-muted" style="font-size:10.5px;">${escapeHtml(p.barcode)}</span>
          </div>
        `).join('')
      : '<div class="text-muted py-1">0 previously scanned items in retained set.</div>'
  );

  // Bucket 2: Newly Added
  $('#mergeCountAdded').text('+' + pendingMergePlan.newlyAdded.length);
  $('#mergeListAdded').html(
    pendingMergePlan.newlyAdded.length
      ? sortPackagesBySequenceNumeric(pendingMergePlan.newlyAdded).map(p => `
          <div class="merge-row-item">
            <span class="text-truncate"><strong class="mono text-success">#${escapeHtml(String(p.seq))}</strong> · ${escapeHtml(p.cardAddress || p.address)}</span>
            <span class="mono text-muted" style="font-size:10.5px;">${escapeHtml(p.barcode)}</span>
          </div>
        `).join('')
      : '<div class="text-muted py-1">No new packages added in this file.</div>'
  );

  // Bucket 3: Removed / Dropped
  $('#mergeCountRemoved').text('-' + pendingMergePlan.removedAll.length);
  $('#mergeListRemoved').html(
    pendingMergePlan.removedAll.length
      ? sortPackagesBySequenceNumeric(pendingMergePlan.removedAll).map(p => `
          <div class="merge-row-item">
            <span class="text-truncate">
              <strong class="mono text-danger">#${escapeHtml(String(p.seq))}</strong> · ${escapeHtml(p.cardAddress || p.address)}
              ${p.status === 'prescanned' ? '<span class="badge bg-danger ms-1" style="font-size:9.5px;">WAS SCANNED</span>' : ''}
            </span>
            <span class="mono text-muted" style="font-size:10.5px;">${escapeHtml(p.barcode)}</span>
          </div>
        `).join('')
      : '<div class="text-muted py-1">No stops removed.</div>'
  );

  // Bucket 4: Sequence / Status Shifts
  $('#mergeCountShifted').text(pendingMergePlan.shifted.length);
  $('#mergeListShifted').html(
    pendingMergePlan.shifted.length
      ? pendingMergePlan.shifted.map(item => {
          const diffs = [];
          if (item.seqChanged) diffs.push(`Seq #${escapeHtml(item.oldSeq)} → #${escapeHtml(item.newSeq)}`);
          if (item.eventChanged) diffs.push(`${escapeHtml(item.oldEvent)} → ${escapeHtml(item.newEvent)}`);
          return `
            <div class="merge-row-item">
              <span class="text-truncate"><strong class="mono">#${escapeHtml(String(item.pkg.seq))}</strong> · ${escapeHtml(item.pkg.cardAddress || item.pkg.address)}</span>
              <span class="badge bg-warning-subtle text-warning-emphasis border flex-shrink-0" style="font-size:10px;">${diffs.join(' · ')}</span>
            </div>
          `;
        }).join('')
      : '<div class="text-muted py-1">No sequence or event status shifts.</div>'
  );

  $('#commitMergePrimaryBtn').text(`Apply Full-Sync Merge (${pendingMergePlan.mergedPackages.length} stops)`);
  openBottomSheet('mergePreviewSheet');
}

async function commitManifestMerge() {
  if (!pendingMergePlan || !preloadSession) return;

  // 1. Save Pre-Merge Checkpoint to Session History & Undo slot BEFORE applying
  await saveHistoryCheckpoint('Pre-Merge Checkpoint', true);

  // 2. Apply merged state
  preloadSession.packages = pendingMergePlan.mergedPackages;
  preloadSession.filename = pendingMergePlan.filename;
  preloadSession.timestamp = Date.now();

  const addedCnt = pendingMergePlan.newlyAdded.length;
  const droppedCnt = pendingMergePlan.removedAll.length;
  const retainedCnt = pendingMergePlan.retainedScanned.length;
  const pullCnt = pendingMergePlan.pullOffVan.length;

  pendingMergePlan = null;
  closeBottomSheet('mergePreviewSheet');

  preloadSession.lastOnTracSyncAt = Date.now();
  if (typeof autoDetectAndActivateManifestRouteProfile === 'function') {
    autoDetectAndActivateManifestRouteProfile(preloadSession.packages, preloadSession.filename, true);
  }
  applySpatialSlottingToSession();
  savePreloadSession();
  renderPreloadSessionUI();

  if (pullCnt > 0) {
    playPreloadAudio('unknown');
    showToast(`Merged! ⚠️ PULL ${pullCnt} DROPPED PACKAGE(S) OFF VAN! (+${addedCnt} new, ${retainedCnt} scans kept)`, 'warn');
  } else {
    playPreloadAudio('success');
    showToast(`Full-Sync complete: +${addedCnt} new, -${droppedCnt} dropped • ${retainedCnt} scans preserved!`, 'ok');
  }
}

async function undoLastManifestMerge() {
  let checkpoint = preMergeCheckpointSession;
  if (!checkpoint) {
    checkpoint = await idbGetKV('pre_merge_checkpoint');
  }
  if (!checkpoint || !Array.isArray(checkpoint.packages) || !checkpoint.packages.length) {
    showToast('No merge checkpoint available to undo', 'warn');
    return;
  }

  hydrateSessionObject(JSON.parse(JSON.stringify(checkpoint)));
  preMergeCheckpointSession = null;
  await idbSetKV('pre_merge_checkpoint', null);
  $('#rtUndoLastMergeItem').addClass('d-none');

  savePreloadSession();
  renderPreloadSessionUI();
  showToast('Undid merge — restored pre-merge checkpoint!', 'ok');
}

/* -------------------------------------------------- Rolling Session History Vault UI -------------------------------------------------- */

async function renderSessionHistoryVault() {
  updateRetentionToggleUI();
  const container = $('#sessionHistoryListContainer');
  container.html('<div class="text-center py-3 text-muted small">Loading Vault snapshots...</div>');

  await purgeExpiredLocalHistory();
  const localItems = await idbGetAllHistory();

  // Merge local IndexedDB snapshots + MongoDB cloud summaries (deduped by sessionId)
  const combinedMap = new Map();
  localItems.forEach(item => {
    if (item && item.sessionId) {
      combinedMap.set(item.sessionId, Object.assign({ source: 'local' }, item));
    }
  });
  (acedAuthState.cloudHistory || []).forEach(cItem => {
    if (cItem && cItem.sessionId && !combinedMap.has(cItem.sessionId)) {
      combinedMap.set(cItem.sessionId, Object.assign({ source: 'cloud' }, cItem));
    }
  });

  const allSnapshots = Array.from(combinedMap.values()).sort((a, b) => {
    const tA = new Date(a.updatedAt || a.createdAt || 0).getTime();
    const tB = new Date(b.updatedAt || b.createdAt || 0).getTime();
    return tB - tA;
  });

  $('#historyVaultCountBadge').text(`${allSnapshots.length} saved`);

  if (!allSnapshots.length) {
    container.html('<div class="text-center py-4 text-muted small border rounded-3 bg-light">No archived sessions in your retention window yet.<br>Checkpoints save automatically on upload, merge, and new manifest.</div>');
    return;
  }

  const html = allSnapshots.map(snap => {
    const total = Number(snap.totalCount || (snap.packages && snap.packages.length) || 0);
    const scanned = Number(snap.scannedCount || 0);
    const pct = total > 0 ? Math.min(100, Math.round((scanned / total) * 100)) : 0;
    const dt = new Date(snap.updatedAt || snap.createdAt || Date.now());
    const timeLabel = dt.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' · ' + dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const isCurrentActive = preloadSession && preloadSession.active && preloadSession.sessionId === snap.sessionId;

    return `
      <div class="history-vault-card ${isCurrentActive ? 'is-current' : ''}">
        <div class="min-w-0 flex-grow-1">
          <div class="d-flex align-items-center gap-1.5 flex-wrap mb-0.5">
            <strong class="text-dark text-truncate" style="font-size:13px; max-width:190px;">${escapeHtml(snap.routeName || 'Route')}</strong>
            <span class="badge bg-light text-secondary border" style="font-size:9.5px;">${escapeHtml(snap.reason || snap.status || 'Saved')}</span>
            ${snap.source === 'cloud' ? '<i class="bi bi-cloud-check text-primary" style="font-size:11px;" title="Stored in MongoDB Atlas"></i>' : ''}
          </div>
          <div class="text-muted text-truncate" style="font-size:11px;">
            ${escapeHtml(snap.filename || 'manifest.csv')} • ${escapeHtml(timeLabel)}
          </div>
          <div class="d-flex align-items-center gap-2 mt-1">
            <span class="mono fw-bold text-success" style="font-size:11px;">${scanned} / ${total} scanned</span>
            <div class="history-mini-progress">
              <div class="history-mini-progress-fill" style="width:${pct}%;"></div>
            </div>
          </div>
        </div>
        <div class="flex-shrink-0">
          ${isCurrentActive
            ? '<span class="badge bg-primary-subtle text-primary border border-primary-subtle">Current</span>'
            : `<button type="button" class="btn btn-sm primary py-1 px-2.5 fw-bold" style="font-size:11.5px;" onclick="restoreSessionFromVault('${escapeHtml(snap.sessionId)}')">Restore</button>`
          }
        </div>
      </div>
    `;
  }).join('');

  container.html(html);
}

async function restoreSessionFromVault(targetSessionId) {
  if (!targetSessionId) return;

  // Find snapshot in local IndexedDB first, otherwise fetch full snapshot from MongoDB
  const localAll = await idbGetAllHistory();
  let snapDoc = localAll.find(s => s.sessionId === targetSessionId);

  if (!snapDoc || !Array.isArray(snapDoc.packages) || !snapDoc.packages.length) {
    try {
      showToast('Fetching session from MongoDB Cloud...', '');
      const resp = await fetch(getApiBasePath() + '/session/' + encodeURIComponent(targetSessionId), {
        method: 'GET',
        headers: { 'x-aced-device-id': getOrCreateGuestDeviceId() },
        credentials: 'same-origin'
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.ok && data.session) snapDoc = data.session;
      }
    } catch (e) {}
  }

  if (!snapDoc || !Array.isArray(snapDoc.packages) || !snapDoc.packages.length) {
    showToast('Could not load session snapshot packages', 'err');
    return;
  }

  // Safely checkpoint current active session before switching if different
  if (preloadSession && preloadSession.active && preloadSession.packages && preloadSession.packages.length && preloadSession.sessionId !== targetSessionId) {
    await saveHistoryCheckpoint('Auto-Saved Before Restore', false);
  }

  const restoredCopy = JSON.parse(JSON.stringify(snapDoc));
  restoredCopy.sessionId = 'sess_restored_' + Date.now();
  restoredCopy.active = true;

  if (hydrateSessionObject(restoredCopy)) {
    closeBottomSheet('sessionHistorySheet');
    savePreloadSession();
    renderPreloadSessionUI();
    showToast(`Restored "${snapDoc.routeName || snapDoc.filename}" (${snapDoc.packages.length} stops)!`, 'ok');
  }
}


/* -------------------------------------------------- Main Scan View Rendering & Two-Line Cards -------------------------------------------------- */

function toggleManifestQuickSearch() {
  const wrap = $('#preloadQuickSearchWrap');
  if (wrap.is(':visible')) {
    clearManifestQuickSearch();
    wrap.slideUp(140);
  } else {
    wrap.slideDown(140, () => $('#preloadFilterSearch').focus());
  }
}

function clearManifestQuickSearch() {
  $('#preloadFilterSearch').val('');
  renderPreloadTable();
}

function renderPreloadSessionUI() {
  if (!preloadSession || !preloadSession.active) return;

  $('#preloadUploadSection').hide();
  $('#preloadActiveSection').show();

  $('#preloadSessionFilename').text(preloadSession.filename || 'Manifest');
  if (preloadSession.timestamp) {
    $('#preloadSessionTime').text('Loaded ' + new Date(preloadSession.timestamp).toLocaleTimeString());
  }

  if (preloadSession.isUnsequenced) {
    $('#preloadUnsequencedNotice').removeClass('d-none');
  } else {
    $('#preloadUnsequencedNotice').addClass('d-none');
  }

  learnManifestCarrierProfile(preloadSession.packages);
  updateCarrierPillUI();
  updateSortToggleUI();
  if (!lastUndoRecord) $('#preloadUndoLastBtn').addClass('d-none');
  populatePreloadDriverDropdown();
  setPreloadScanMode(preloadScanMode || 'verify', true);
  renderZoneFilterChips();
  updatePreloadMetrics();
  renderPreloadTable();
}

function renderDriversSummaryStrip() {
  const container = $('#preloadDriversSummaryStrip');
  if (!container.length) return;
  container.empty();

  if (!preloadSession.routes || !preloadSession.routes.length) {
    container.html('<span class="text-muted small">Single Route Manifest</span>');
    return;
  }

  preloadSession.routes.forEach(r => {
    const driverPkgs = preloadSession.packages.filter(p => p.routeId === r.id);
    const dTotal = driverPkgs.length;
    const dScanned = driverPkgs.filter(p => getEffectivePkgStatus(p) !== 'blank').length;
    const pct = dTotal > 0 ? Math.round((dScanned / dTotal) * 100) : 0;

    container.append(`
      <div class="driver-mini-card">
        <span class="driver-route-badge" style="background:${r.color};">${escapeHtml(r.shortCode)}</span>
        <div>
          <div class="fw-bold text-dark text-truncate" style="max-width:110px;">${escapeHtml(r.driverName)}</div>
          <div class="text-muted" style="font-size:10px;">${dScanned}/${dTotal} (${pct}%)</div>
        </div>
      </div>
    `);
  });
}

function populatePreloadDriverDropdown() {
  const select = $('#preloadDriverFilter');
  if (!select.length) return;
  select.empty();

  const total = preloadSession.packages ? preloadSession.packages.length : 0;
  select.append(`<option value="all">All Drivers (${total})</option>`);

  if (!preloadSession.routes) return;
  preloadSession.routes.forEach(r => {
    const count = preloadSession.packages.filter(p => p.routeId === r.id).length;
    select.append(`<option value="${r.id}">${escapeHtml(r.fullLabel)} (${count})</option>`);
  });

  select.val(preloadDriverFilter || 'all');
}

function setPreloadScanMode(mode, silent) {
  preloadScanMode = mode;
  $('#modeVerifyBtn').toggleClass('active', mode === 'verify');
  $('#modeAssignBtn').toggleClass('active', mode === 'assign');
  if (mode === 'assign') {
    const nextSeq = preloadSession && preloadSession.nextAssignSeq ? preloadSession.nextAssignSeq : 1;
    $('#preloadAssignCounterBadge').show().text(`Next: #${nextSeq}`);
    if (!silent) showToast('Assign Seq mode: scanning assigns stop numbers 1, 2, 3...', 'ok');
  } else {
    $('#preloadAssignCounterBadge').hide();
    if (!silent) showToast('Verify mode active', '');
  }
}

function updatePreloadMetrics() {
  if (!preloadSession || !preloadSession.packages) return;

  const routeFiltered = getRouteFilteredPackages();
  const total = routeFiltered.length;
  const localScannedCount = routeFiltered.filter(p => isPkgLocallyScanned(p)).length;
  const scannedOrLoaded = routeFiltered.filter(p => getEffectivePkgStatus(p) !== 'blank').length;
  const pending = total - scannedOrLoaded;
  const percent = total > 0 ? Math.round((scannedOrLoaded / total) * 100) : 0;

  // Delta calculation
  const deltaList = getDeltaNewPackages(routeFiltered);
  const deltaCount = deltaList.length;

  // 1. Update Minimalist Top Route Context Strip
  let pillLabel = 'Active Route';
  if (preloadDriverFilter !== 'all' && preloadSession.routes) {
    const foundR = preloadSession.routes.find(r => r.id === preloadDriverFilter);
    if (foundR) pillLabel = foundR.fullLabel;
  } else if (preloadSession.routes && preloadSession.routes.length > 1) {
    pillLabel = `Team Pool (${preloadSession.routes.length})`;
  } else if (preloadSession.routes && preloadSession.routes[0]) {
    pillLabel = preloadSession.routes[0].fullLabel;
  }
  $('#preloadPoolBadge').text(pillLabel);
  $('#preloadSessionMiniInfo').html(`<strong class="text-dark">${total}</strong> Pkgs`);

  if (deltaCount > 0) {
    $('#preloadDeltaPillCount').text(deltaCount);
    $('#preloadDeltaPill').removeClass('d-none');
  } else {
    $('#preloadDeltaPill').addClass('d-none');
  }

  // 2. Update Route Tools Active Indicator Dots & Dismissible Filter Chip Bar
  const seqAct = isSeqSplitActive();
  const waveAct = isLateWaveFilterActive();
  const drvZipAct = isDriversZipFilterActive();
  const zoneAct = preloadActiveZoneIds.size > 0;
  const anyToolActive = seqAct || waveAct || drvZipAct || zoneAct;

  const hasMappedZones = (preloadZoneConfig && Array.isArray(preloadZoneConfig.zones) && preloadZoneConfig.zones.some(z => (z.streets && z.streets.length) || z.isRemainderZone)) || Boolean(preloadSession && preloadSession.sessionRemainderZoneId);
  $('#rtDotSeqBuilder').toggleClass('d-none', !seqAct);
  $('#rtDotLateWave').toggleClass('d-none', !waveAct);
  $('#rtDotDriversZip').toggleClass('d-none', !drvZipAct);
  $('#rtDotRouteZones').toggleClass('d-none', !(zoneAct || hasMappedZones));
  $('#routeToolsActiveBadge').toggleClass('d-none', !anyToolActive);

  if (anyToolActive) {
    const parts = [];
    if (seqAct) {
      let s = preloadSeqFilter.rangesText ? `Seq ${preloadSeqFilter.rangesText}` : 'Custom Stops';
      if (preloadSeqFilter.excludeText) s += ` (-${preloadSeqFilter.excludeText})`;
      if (preloadSeqFilter.adHocIncludeIds && preloadSeqFilter.adHocIncludeIds.length) {
        s += ` +${preloadSeqFilter.adHocIncludeIds.length} add`;
      }
      parts.push(`Active Split: ${s}`);
    }
    if (waveAct) {
      if (preloadDeltaFilter.afterTime) parts.push(`After ${format24hTo12h(preloadDeltaFilter.afterTime)}`);
      if (preloadDeltaFilter.unexportedOnly) parts.push('Unexported Only');
    }
    if (drvZipAct) {
      if (preloadZipLocks.size > 0) parts.push(`Zip ${Array.from(preloadZipLocks).join(', ')}`);
    }
    if (zoneAct) {
      parts.push(getActiveZonesShortSummary());
    }
    $('#preloadActiveFilterSummary').text(`${parts.join(' • ')} (${total} pkgs)`);
    $('#preloadActiveFilterBar').show();
  } else {
    $('#preloadActiveFilterBar').hide();
  }

  // 3. Update Pill Counts & Summary Sheet Stats
  $('#filterCountAll').text(total);
  $('#filterCountLocal').text(localScannedCount);
  $('#filterCountDelta').text(deltaCount);
  $('#filterCountPending').text(pending);
  $('#filterCountScanned').text(scannedOrLoaded);

  $('#preloadTotalCount').text(total);
  $('#preloadScannedCount').text(scannedOrLoaded);
  $('#preloadPendingCount').text(pending);
  $('#preloadProgressPercent').text(percent + '%');
  $('#preloadProgressFill').css('width', percent + '%');
  $('#preloadProgressFraction').text(`${scannedOrLoaded} / ${total}`);

  // Sync active tab class
  $('#preloadFilterStatusGroup button').removeClass('active');
  $(`#preloadFilterStatusGroup button[data-status="${preloadStatusFilter}"]`).addClass('active');

  const timeNow = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  $('#syncStateText').text('Synced ' + timeNow);

  renderPreloadLiveFeed();
}

function renderPreloadLiveFeed() {
  const container = $('#preloadLiveScanFeed');
  if (!container.length) return;

  if (!preloadSession || !preloadSession.packages) {
    container.html('<p class="text-muted small text-center py-2 mb-0">No in-app scans recorded yet</p>');
    return;
  }

  const recentScans = [...preloadSession.packages]
    .filter(p => p.status === 'prescanned' && p.scannedAt)
    .sort((a, b) => b.scannedAt - a.scannedAt)
    .slice(0, 6);

  if (!recentScans.length) {
    container.html('<p class="text-muted small text-center py-2 mb-0">No in-app scans recorded yet</p>');
    $('#preloadLiveScanCount').text('0');
    return;
  }

  $('#preloadLiveScanCount').text(`Last ${recentScans.length}`);

  const html = recentScans.map(pkg => {
    const timeStr = new Date(pkg.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const badgeColor = pkg.routeColor || pkg.color || '#FF5A1F';
    return `
      <div class="scan-row">
        <div class="scan-icon ok">
          <svg viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>
        </div>
        <div class="scan-body">
          <div class="scan-code mono">
            <span class="driver-route-badge" style="background:${badgeColor}; font-size:10px; padding:1px 5px;">${escapeHtml(pkg.routeShortCode || pkg.shortCode || 'R1')}</span>
            ${escapeHtml(pkg.barcode)} · #${escapeHtml(String(pkg.seq))}
          </div>
          <div class="scan-meta">${escapeHtml(pkg.cardAddress || pkg.address)}</div>
        </div>
        <div class="scan-time mono">${timeStr}</div>
      </div>
    `;
  }).join('');

  container.html(html);
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function setPreloadStatusFilter(status) {
  preloadStatusFilter = status;
  $('#preloadFilterStatusGroup button').removeClass('active');
  $(`#preloadFilterStatusGroup button[data-status="${status}"]`).addClass('active');
  renderPreloadTable();
}

function renderPreloadTable() {
  if (!preloadSession || !preloadSession.packages) return;

  const searchTerm = ($('#preloadFilterSearch').val() || '').trim().toLowerCase();
  const container = $('#preloadCardsContainer');
  if (!container.length) return;

  const baseList = getRouteFilteredPackages();
  const ledger = loadExportLedger();
  const hasManifestOverlap = preloadSession.packages.some(p => isBarcodeInExportLedger(p.barcode, ledger));
  const hasTimeCutoff = Boolean(preloadDeltaFilter && preloadDeltaFilter.afterTime);

  let filtered = baseList.filter(pkg => {
    const effStatus = getEffectivePkgStatus(pkg);
    const isNew = isPkgDeltaNew(pkg, ledger, hasManifestOverlap, hasTimeCutoff);

    if (preloadStatusFilter === 'local' && !isPkgLocallyScanned(pkg)) return false;
    if (preloadStatusFilter === 'delta' && !isNew) return false;
    if (preloadStatusFilter === 'pending' && effStatus !== 'blank') return false;
    if (preloadStatusFilter === 'prescanned' && effStatus === 'blank') return false;

    if (searchTerm) {
      const matchSeq = String(pkg.seq).toLowerCase().includes(searchTerm);
      const matchBarcode = pkg.barcode.toLowerCase().includes(searchTerm);
      const matchAddr = (pkg.fullAddress || pkg.address || '').toLowerCase().includes(searchTerm);
      const matchDriver = (pkg.driverName || '').toLowerCase().includes(searchTerm);
      const matchZip = (pkg.zip || '').toLowerCase().includes(searchTerm);
      if (!matchSeq && !matchBarcode && !matchAddr && !matchDriver && !matchZip) return false;
    }
    return true;
  });

  // Display sort: 'recent' puts newest scanned packages at the very top; 'seq' uses strict numeric Seq # ascending
  if (preloadListSortMode === 'recent') {
    const seqSorted = sortPackagesBySequenceNumeric(filtered);
    const scannedPart = seqSorted
      .filter(p => p.status === 'prescanned' && p.scannedAt)
      .sort((a, b) => (b.scannedAt || 0) - (a.scannedAt || 0));
    const restPart = seqSorted.filter(p => !(p.status === 'prescanned' && p.scannedAt));
    filtered = scannedPart.concat(restPart);
  } else {
    filtered = sortPackagesBySequenceNumeric(filtered);
  }

  $('#preloadShowingCount').text(filtered.length);

  if (!filtered.length) {
    let emptyMsg = 'No packages match the current filter.';
    if (preloadStatusFilter === 'delta' && !hasManifestOverlap && !hasTimeCutoff) {
      emptyMsg = 'No prior wave exported today yet. Export a batch first or set a "Scanned After" cutoff in Route Tools → Late-Wave / Delta.';
    }
    container.html(`<div class="text-center py-4 px-3 text-muted small border rounded-3 bg-light">${escapeHtml(emptyMsg)}</div>`);
    return;
  }

  const cardsHtml = filtered.map(pkg => {
    const effStatus = getEffectivePkgStatus(pkg);
    const isNew = isPkgDeltaNew(pkg, ledger, hasManifestOverlap, hasTimeCutoff);
    const timeInfo = getEffectivePkgTimeInfo(pkg);

    const isLocalScanned = isPkgLocallyScanned(pkg);
    const carrierClass = getPkgCarrierClass(pkg);

    let cardStateClass = '';
    let statusBadgeHtml = '';
    if (isLocalScanned) {
      cardStateClass = 'is-scanned';
      statusBadgeHtml = '<span class="pkg-badge local-scan">Local Scan</span>';
    } else if (carrierClass === 'scanned') {
      cardStateClass = 'is-scanned';
      statusBadgeHtml = '<span class="pkg-badge manifest-scanned">Manifest: Scanned</span>';
    } else if (carrierClass === 'loaded') {
      cardStateClass = 'is-loaded';
      statusBadgeHtml = '<span class="pkg-badge manifest-loaded">Manifest: Loaded</span>';
    } else {
      statusBadgeHtml = preloadSession.packages.some(p => getPkgCarrierStatus(p))
        ? '<span class="pkg-badge blank">Blank</span>'
        : '<span class="pkg-badge blank">Pending</span>';
    }

    const newBadgeHtml = isNew ? '<span class="pkg-badge new-tag">New</span>' : '';
    let slotBadgeHtml = '';
    if (pkg.slotBadge) {
      const slotCls = pkg.slotType === 'same_street' ? 'slot-same' : (pkg.slotType === 'zone_order' ? 'slot-order' : 'slot-needs-zone');
      slotBadgeHtml = '<span class="pkg-badge ' + slotCls + '">' + escapeHtml(pkg.slotBadge) + '</span>';
    }
    let zonePillHtml = '';
    if (pkg.assignedZoneId && pkg.assignedZoneId !== 'unassigned') {
      const zObj = (preloadZoneConfig.zones || []).find(z => z.id === pkg.assignedZoneId);
      if (zObj) {
        const drvTxt = zObj.driverName ? ' · ' + zObj.driverName : '';
        const remTag = pkg.assignedViaRemainder ? ' (Rem)' : '';
        zonePillHtml = '<span class="pkg-zone-pill" style="border-color:' + zObj.color + '55;color:' + zObj.color + ';">' + escapeHtml(zObj.name + remTag + drvTxt) + '</span>';
      }
    }
    const assignStreetBtnHtml = pkg.normalizedStreet
      ? '<button type="button" class="pkg-assign-zone-btn" onclick="openAssignStreetToZoneModal(\'' + pkg.id + '\')" title="Assign street to a Zone">' + (pkg.assignedZoneId && pkg.assignedZoneId !== 'unassigned' ? 'Zone' : '+ Zone') + '</button>'
      : '';
    const rawLabel = pkg.rawSeqLabel || pkg.seq;
    const seqDisplay = (rawLabel === '?' || rawLabel === '' || rawLabel === undefined) ? '#--' : `#${rawLabel}`;
    const shortCode = pkg.routeShortCode || pkg.shortCode || 'D-R1';
    const driverName = pkg.driverName || 'Driver 1';
    const routePillText = driverName ? `${shortCode} · ${driverName}` : shortCode;
    const addrLine = pkg.cardAddress || pkg.address;
    const timeDisplay = timeInfo.displayTime ? `<span class="pkg-card-time">• ${escapeHtml(timeInfo.displayTime)}</span>` : '';
    const toggleClass = isLocalScanned ? 'pkg-quick-toggle is-undo' : 'pkg-quick-toggle';
    const toggleLabel = isLocalScanned ? '<i class="bi bi-arrow-counterclockwise"></i> Undo' : '<i class="bi bi-check2"></i>';
    const toggleTitle = isLocalScanned ? 'Revert scan back to Pending' : 'Mark scanned';
    const safeBarcodeAttr = String(pkg.barcode || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");

    return `
      <div class="pkg-mobile-card ${cardStateClass}" id="preload-row-${pkg.id}">
        <div class="pkg-card-header-row">
          <div class="pkg-card-id-group">
            <span class="pkg-seq-num">${escapeHtml(seqDisplay)}</span>
            <span class="pkg-route-pill" title="${escapeHtml(routePillText)}">${escapeHtml(routePillText)}</span>
          </div>
          <div class="pkg-status-badges">
            ${zonePillHtml}
            ${slotBadgeHtml}
            ${newBadgeHtml}
            ${statusBadgeHtml}
          </div>
        </div>
        <div class="pkg-card-addr">${escapeHtml(addrLine)}</div>
        <div class="pkg-card-util-row">
          <div class="pkg-card-meta">
            <i class="bi bi-upc text-muted" style="font-size:12px; flex-shrink:0;"></i>
            <span class="pkg-card-barcode" title="${escapeHtml(pkg.barcode)}">${escapeHtml(pkg.barcode)}</span>
            ${timeDisplay}
          </div>
          <div class="pkg-card-actions">
            ${assignStreetBtnHtml}
            <button type="button" class="pkg-util-btn" onclick="copyPackageBarcode('${safeBarcodeAttr}')" title="Copy tracking barcode">
              <i class="bi bi-copy"></i> Copy
            </button>
            <button type="button" class="${toggleClass}" onclick="togglePreloadManualPackageStatus('${pkg.id}')" title="${toggleTitle}">
              ${toggleLabel}
            </button>
          </div>
        </div>
      </div>
    `;
  });

  container.html(cardsHtml.join(''));
}

/* -------------------------------------------------- Live Barcode Scanning (750ms Debounce, 2.5s Lock, Silent Label-Noise Guard & 1-Tap Undo) -------------------------------------------------- */

function submitPreloadManualScan() {
  const input = $('#preloadScanInput');
  const code = input.val().trim();
  if (!code) return;
  input.val('');
  handlePreloadBarcodeScan(code, 'manual');
  input.focus();
}

function undoLastPreloadScan() {
  if (!lastUndoRecord || !preloadSession || !preloadSession.packages) return;
  const rec = lastUndoRecord;
  const idx = preloadSession.packages.findIndex(p => p.id === rec.pkgId);
  if (idx === -1) {
    lastUndoRecord = null;
    $('#preloadUndoLastBtn').addClass('d-none');
    return;
  }

  const pkg = preloadSession.packages[idx];
  const revertedSeq = pkg.seq;

  if (rec.wasAdHoc) {
    preloadSession.packages.splice(idx, 1);
  } else {
    pkg.localScanned = false;
    pkg.localScannedAt = '';
    pkg.status = 'pending';
    pkg.scannedAt = null;
    if (rec.prevSeq !== undefined && rec.prevSeq !== null) {
      pkg.seq = rec.prevSeq;
    }
  }

  if (rec.prevNextAssignSeq !== undefined && rec.prevNextAssignSeq !== null) {
    preloadSession.nextAssignSeq = rec.prevNextAssignSeq;
    $('#preloadAssignCounterBadge').text(`Next: #${preloadSession.nextAssignSeq}`);
  }

  lastUndoRecord = null;
  lastScannedCode = '';
  lastScannedTimestamp = 0;
  $('#preloadUndoLastBtn').addClass('d-none');
  $('#preloadLastSeq').text('#---');
  $('#preloadSeqStatus').text('Scan reverted');
  $('#preloadLastAddress').text(`Reverted #${revertedSeq} back to Pending`);
  $('#preloadLastBarcode').text('Ready for next scan');
  $('#preloadLastDriverBadge').hide();

  savePreloadSession();
  updatePreloadMetrics();
  renderPreloadTable();
  showToast(`Reverted #${revertedSeq} back to Pending`, '');
}

function handlePreloadBarcodeScan(rawCode, source = 'camera') {
  if (!preloadSession || !preloadSession.packages || !preloadSession.packages.length) {
    if (source === 'manual') showToast('Please upload a manifest first', 'warn');
    return;
  }

  const rawStr = String(rawCode || '').trim();
  if (!rawStr) return;

  const parsedPayload = (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.parseShippingBarcodePayload)
    ? StreetNormalizer.parseShippingBarcodePayload(rawStr)
    : { trackingNumber: rawStr.split('|')[0].trim().toUpperCase() };
  let code = String(parsedPayload.trackingNumber || '').toUpperCase().trim();
  if (!code) return;

  const now = Date.now();

  // 1. Carrier Tracking Format Filter — discard non-carrier label noise without beep; flash subtle 1.5s viewfinder notice
  if (!matchesActiveCarrierPattern(code)) {
    if (source === 'manual') {
      showToast(`Ignored non-carrier code: ${code} (Switch Carrier pill to "All" if needed)`, 'warn');
    } else {
      flashViewfinderIgnoredToast('preloadVfIgnoredToast', 'Ignored non-carrier code');
    }
    return;
  }

  // 2. Global 750ms Post-Scan Cooldown & 2.5s Same-Barcode Suppression (Camera scans)
  if (source === 'camera') {
    if (now < globalScanCooldownUntil) {
      return; // Pause decode callbacks for 750ms while lifting phone away
    }
    if (code === lastScannedCode && (now - lastScannedTimestamp) < SAME_BARCODE_LOCK_MS) {
      return; // Same barcode still in view within 2.5s — ignore completely silently!
    }
  }

  // Validated tracking scan candidate — engage 750ms global cooldown & 2.5s same-barcode lock
  globalScanCooldownUntil = now + GLOBAL_SCAN_COOLDOWN_MS;
  lastScannedCode = code;
  lastScannedTimestamp = now;

  const scanBox = document.getElementById('preloadScanBox');
  if (scanBox) {
    scanBox.classList.remove('flash');
    void scanBox.offsetWidth;
    scanBox.classList.add('flash');
  }

  let pkg = preloadSession.packages.find(p => p.barcode === code);
  let wasAdHoc = false;
  let prevSeq = pkg ? pkg.seq : null;
  let prevNextAssignSeq = preloadSession.nextAssignSeq || 1;

  // Check if package belongs to ANOTHER locked Driver or locked Zip (Mis-Sort against active lock)
  if (pkg) {
    const wrongDriver = preloadDriverFilter !== 'all' && pkg.routeId !== preloadDriverFilter;
    const wrongZip = preloadZipLocks.size > 0 && !preloadZipLocks.has((pkg.zip || '').trim());
    if (wrongDriver || wrongZip) {
      playPreloadAudio('unknown');
      triggerPreloadHaptic();
      lastUndoRecord = null;
      $('#preloadUndoLastBtn').addClass('d-none');
      $('#preloadLastSeq').text('#' + pkg.seq);
      $('#preloadSeqStatus').text(wrongDriver ? 'OTHER DRIVER' : 'OUTSIDE ZIP LOCK');
      $('#preloadLastAddress').text(`Assigned to ${pkg.fullLabel || pkg.driverName || 'Other Route'}${pkg.zip ? ' · Zip ' + pkg.zip : ''}`);
      $('#preloadLastBarcode').text(`${pkg.barcode} · ${pkg.cardAddress || pkg.address}`);
      if (preloadVoiceEnabled) speakText(wrongDriver ? 'Wrong driver route' : 'Wrong zip code');
      showToast(`Mis-sort: #${pkg.seq} belongs to ${pkg.fullLabel || ('Zip ' + pkg.zip)}`, 'err');
      return;
    }
  }

  // Ad-hoc creation when in Assign Seq mode
  if (!pkg && preloadScanMode === 'assign') {
    if (!preloadSession.nextAssignSeq) preloadSession.nextAssignSeq = 1;
    const assignedSeq = String(preloadSession.nextAssignSeq++);
    const defaultRoute = (preloadSession.routes && preloadSession.routes[0]) || {
      id: 'route_1',
      driverName: 'Driver 1',
      routeLabel: 'Route 1',
      fullLabel: 'Driver 1 — Route 1',
      shortCode: 'D-R1',
      color: DRIVER_COLORS[0]
    };

    pkg = {
      id: 'pkg_' + Date.now() + '_' + (preloadSession.packages.length + 1),
      barcode: code,
      seq: assignedSeq,
      address: 'Ad-hoc scanned package',
      cardAddress: 'Ad-hoc scanned package',
      addressLine1: 'Ad-hoc scanned package',
      primaryAddr: 'Ad-hoc scanned package',
      unit: '',
      zip: '',
      city: '',
      state: '',
      routeId: defaultRoute.id,
      driverName: defaultRoute.driverName,
      routeLabel: defaultRoute.routeLabel,
      fullLabel: defaultRoute.fullLabel,
      routeShortCode: defaultRoute.shortCode,
      routeColor: defaultRoute.color,
      carrierStatus: '',
      carrierEventTime: '',
      localScanned: false,
      localScannedAt: '',
      status: 'pending',
      scannedAt: null,
      origIndex: preloadSession.packages.length
    };
    preloadSession.packages.push(pkg);
    wasAdHoc = true;
    $('#preloadAssignCounterBadge').text(`Next: #${preloadSession.nextAssignSeq}`);
  }

  if (pkg) {
    const isAlreadyScanned = isPkgLocallyScanned(pkg);

    if (!isAlreadyScanned && preloadScanMode === 'assign' && (!pkg.seq || pkg.seq === '0' || pkg.seq === '?')) {
      if (!preloadSession.nextAssignSeq) preloadSession.nextAssignSeq = 1;
      pkg.seq = String(preloadSession.nextAssignSeq++);
      $('#preloadAssignCounterBadge').text(`Next: #${preloadSession.nextAssignSeq}`);
    }

    let displaySeq = '#' + pkg.seq;
    let displayAddr = pkg.cardAddress || pkg.address;
    const parsedSeq = Number(pkg.seq);
    if (String(pkg.seq) === '?' || (parsedSeq && !Number.isInteger(parsedSeq))) {
      const baseNum = parseInt(pkg.seq, 10);
      if (!isNaN(baseNum) && String(pkg.seq).endsWith('.5') && pkg.rawLastEvent === undefined) {
        displaySeq = '~' + baseNum;
      }
    } else if (String(pkg.seq) === '0' && preloadScanMode !== 'assign') {
      displaySeq = '#0';
    }

    if (isAlreadyScanned) {
      // Genuine Duplicate Alert (>2.5s after initial scan or after scanning another box in between)
      playPreloadAudio('duplicate');
      triggerPreloadHaptic();
      $('#preloadLastSeq').text(displaySeq);
      $('#preloadSeqStatus').text('ALREADY SCANNED');
      $('#preloadLastAddress').text(displayAddr);
      $('#preloadLastBarcode').text(`${pkg.barcode} · Already scanned`);
      lastUndoRecord = { pkgId: pkg.id, wasAdHoc: false, prevSeq: pkg.seq, prevNextAssignSeq };
      $('#preloadUndoLastBtn').removeClass('d-none');
      showToast(`Already scanned: ${displaySeq} (${pkg.driverName || 'Driver'})`, 'warn');
    } else {
      pkg.localScanned = true;
      pkg.localScannedAt = new Date(now).toISOString();
      pkg.status = 'prescanned';
      pkg.scannedAt = now;

      lastUndoRecord = { pkgId: pkg.id, wasAdHoc, prevSeq, prevNextAssignSeq };
      $('#preloadUndoLastBtn').removeClass('d-none');

      $('#preloadLastSeq').text(displaySeq);
      $('#preloadSeqStatus').text('MATCH · SAVED');

      const routeCount = preloadSession.routes ? preloadSession.routes.length : 1;
      const badgeColor = pkg.routeColor || pkg.color || '#1D63ED';
      if (routeCount > 1) {
        $('#preloadLastDriverBadge').html(`
          <span class="driver-route-badge" style="background:${badgeColor}; font-size:10.5px; padding:2px 7px;">
            ${escapeHtml(pkg.driverName || 'Driver')} (${escapeHtml(pkg.routeShortCode || 'R1')})
          </span>
        `).show();
      } else {
        $('#preloadLastDriverBadge').hide();
      }

      $('#preloadLastAddress').text(displayAddr);
      $('#preloadLastBarcode').text(`${pkg.barcode} · ${new Date(pkg.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);

      playPreloadAudio('success');
      triggerPreloadHaptic();
      if (preloadVoiceEnabled) {
        speakText(`${pkg.driverName || ''} ${pkg.seq}`);
      }
      showToast(`Scanned ${displaySeq} · ${pkg.cardAddress || pkg.barcode}`, 'ok');

      savePreloadSession();
      updatePreloadMetrics();
      renderPreloadTable();

      const row = $(`#preload-row-${pkg.id}`);
      if (row.length) {
        row.addClass('flash-highlight');
        setTimeout(() => row.removeClass('flash-highlight'), 1200);
      }
    }
  } else {
    // Barcode matched valid carrier tracking format, AND is genuinely missing from active manifest -> Mis-Sort Alert!
    playPreloadAudio('unknown');
    triggerPreloadHaptic();
    if (preloadVoiceEnabled) speakText("Warning: Not in manifest");

    lastUndoRecord = null;
    $('#preloadUndoLastBtn').addClass('d-none');
    $('#preloadLastSeq').text('#???');
    $('#preloadSeqStatus').text('NOT IN MANIFEST');
    $('#preloadLastAddress').text('NOT FOUND IN ACTIVE MANIFEST');
    $('#preloadLastBarcode').text(code + ' · Check label');
    showToast(`Mis-sort: ${code} NOT in manifest!`, 'err');
  }
}

function togglePreloadManualPackageStatus(pkgId, refreshAudit = false) {
  if (!preloadSession || !preloadSession.packages) return;
  const pkg = preloadSession.packages.find(p => p.id === pkgId);
  if (!pkg) return;

  if (isPkgLocallyScanned(pkg)) {
    pkg.localScanned = false;
    pkg.localScannedAt = '';
    pkg.status = 'pending';
    pkg.scannedAt = null;
    if (lastUndoRecord && lastUndoRecord.pkgId === pkg.id) {
      lastUndoRecord = null;
      lastScannedCode = '';
      lastScannedTimestamp = 0;
      $('#preloadUndoLastBtn').addClass('d-none');
      $('#preloadLastSeq').text('#---');
      $('#preloadSeqStatus').text('Scan reverted');
    }
    showToast(`Reverted #${pkg.seq} back to Pending`, '');
  } else {
    const nowTs = Date.now();
    pkg.localScanned = true;
    pkg.localScannedAt = new Date(nowTs).toISOString();
    pkg.status = 'prescanned';
    pkg.scannedAt = nowTs;
    lastUndoRecord = { pkgId: pkg.id, wasAdHoc: false, prevSeq: pkg.seq, prevNextAssignSeq: preloadSession.nextAssignSeq || 1 };
    $('#preloadUndoLastBtn').removeClass('d-none');
    $('#preloadLastSeq').text('#' + pkg.seq);
    $('#preloadSeqStatus').text('MATCH · SAVED');
    $('#preloadLastAddress').text(pkg.cardAddress || pkg.address);
    $('#preloadLastBarcode').text(`${pkg.barcode} · ${new Date(pkg.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    playPreloadAudio('success');
    showToast(`Marked #${pkg.seq} Scanned`, 'ok');
  }

  savePreloadSession();
  updatePreloadMetrics();
  renderPreloadTable();
  if (refreshAudit) {
    refreshPreExportAuditUI();
  }
}

/* -------------------------------------------------- Camera Scanner -------------------------------------------------- */

let preloadUserPaused = false;
let preloadTorchOn = false;

function togglePreloadCamera(fromUserAction = false) {
  if (preloadScanning) {
    if (fromUserAction) preloadUserPaused = true;
    stopPreloadCamera();
  } else {
    preloadUserPaused = false;
    startPreloadCamera();
  }
}

async function startPreloadCamera() {
  const wrap = $('#preloadCamWrap');
  const placeholder = $('#preloadCamPlaceholder');
  const status = $('#preloadCamStatus');
  const statusText = $('#preloadCamStatusText');
  const video = document.getElementById('preloadVideo');

  placeholder.hide();
  wrap.show();
  status.show();
  statusText.text('Starting camera...');
  $('#preloadSeqStatus').text('Camera active');

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    statusText.text('Camera access not supported.');
    return;
  }

  try {
    preloadStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    video.srcObject = preloadStream;
    await video.play();
    preloadTorchOn = false;
    const pTrack = preloadStream.getVideoTracks()[0];
    if (pTrack && pTrack.getCapabilities && pTrack.getCapabilities().torch) {
      $('#preloadTorchBtn').removeClass('is-torch-on').show();
      $('#preloadTorchBtn i').attr('class', 'bi bi-lightbulb');
    } else {
      $('#preloadTorchBtn').hide();
    }
  } catch (err) {
    statusText.text('Camera failed: ' + (err.message || err.name));
    return;
  }

  preloadDetector = await createFormatLockedBarcodeDetector(sharedScannerFormatMode);
  preloadZxingReader = !preloadDetector ? createFormatLockedZxingReader(sharedScannerFormatMode) : null;
  syncSharedScannerFilterPillsUI();

  status.hide();
  preloadScanning = true;
  preloadPaused = false;

  if (preloadDetector) {
    loopPreloadCamera();
  } else if (preloadZxingReader) {
    preloadZxingReader.decodeFromVideoElement(video, (result) => {
      if (!preloadScanning || preloadPaused) return;
      if (Date.now() < globalScanCooldownUntil) return;
      if (result && result.getText()) {
        const fmt = result.getBarcodeFormat ? result.getBarcodeFormat() : '';
        if (typeof StreetNormalizer !== 'undefined' && !StreetNormalizer.isDetectedFormatAllowed(fmt, sharedScannerFormatMode)) {
          return;
        }
        handlePreloadBarcodeScan(result.getText(), 'camera');
      }
    });
  }
}

async function togglePreloadTorch() {
  if (!preloadStream) return;
  const track = preloadStream.getVideoTracks()[0];
  if (!track || !track.applyConstraints) return;
  try {
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.torch) {
      preloadTorchOn = !preloadTorchOn;
      await track.applyConstraints({ advanced: [{ torch: preloadTorchOn }] });
      $('#preloadTorchBtn').toggleClass('is-torch-on', preloadTorchOn);
      $('#preloadTorchBtn i').attr('class', preloadTorchOn ? 'bi bi-lightbulb-fill' : 'bi bi-lightbulb');
    }
  } catch (e) {}
}

function stopPreloadCamera() {
  preloadScanning = false;
  preloadTorchOn = false;
  if (preloadZxingReader) {
    try { preloadZxingReader.reset(); } catch(e) {}
    preloadZxingReader = null;
  }
  if (preloadStream) {
    releaseStreamWithTorchOff(preloadStream);
    preloadStream = null;
  }
  const video = document.getElementById('preloadVideo');
  if (video) video.srcObject = null;
  $('#preloadTorchBtn').removeClass('is-torch-on').hide();
  $('#preloadCamWrap').hide();
  $('#preloadCamPlaceholder').show();
  $('#preloadSeqStatus').text('Ready for scan');
}

async function loopPreloadCamera() {
  if (!preloadScanning) return;
  const video = document.getElementById('preloadVideo');

  if (!preloadPaused && Date.now() >= globalScanCooldownUntil && preloadDetector && video && video.readyState >= 2) {
    try {
      const codes = await preloadDetector.detect(video);
      if (codes && codes.length) {
        for (const c of codes) {
          if (c.rawValue) {
            if (typeof StreetNormalizer !== 'undefined' && !StreetNormalizer.isDetectedFormatAllowed(c.format, sharedScannerFormatMode)) {
              continue;
            }
            handlePreloadBarcodeScan(c.rawValue, 'camera');
            if (Date.now() < globalScanCooldownUntil) break;
          }
        }
      }
    } catch (e) {}
  }
  if (preloadScanning) {
    requestAnimationFrame(loopPreloadCamera);
  }
}

/* -------------------------------------------------- Pre-Export Status Audit ("Safety Gate" Drawer) -------------------------------------------------- */

const AUDIT_TARGET_LABELS = {
  bulk_display:  { badge: 'Bulk Display', btn: 'Open Bulk Barcode Display' },
  bulk_task:     { badge: 'Box Scanner',  btn: 'Send to Box Scanner (Bulk Task)' },
  circuit:       { badge: 'Circuit CSV',  btn: 'Download Circuit CSV' },
  copy_barcodes: { badge: 'Clipboard',    btn: 'Copy Sequence Barcodes' },
  roadwarrior:   { badge: 'RoadWarrior',  btn: 'Download RoadWarrior CSV' },
  pdf:           { badge: 'PDF Sheet',    btn: 'Download Printable PDF' },
  xlsx:          { badge: 'Excel Backup', btn: 'Download XLSX Backup' }
};

let currentAuditSourceMode = 'local_only'; // 'local_only' | 'local_unsynced' | 'all_scanned'

function openPreExportAudit(targetType = 'bulk_display', forceDeltaOnly = false) {
  if (!preloadSession || !preloadSession.packages || !preloadSession.packages.length) {
    showToast('No active manifest loaded', 'warn');
    return;
  }

  currentAuditTarget = targetType;
  const meta = AUDIT_TARGET_LABELS[targetType] || AUDIT_TARGET_LABELS.bulk_display;
  $('#auditTargetBadge').text(meta.badge);

  // Smart Context Default:
  // If specific Zone(s) are selected, default to All Scanned (Local OR Carrier) so partner gets every possessed box in their zone.
  // If All Zones in Bulk Display/Clipboard/PDF, default to Local Scans Only for syncing into primary phone.
  const hasZoneSelection = preloadActiveZoneIds.size > 0;
  const defaultSource = (hasZoneSelection || targetType === 'circuit' || targetType === 'roadwarrior' || targetType === 'xlsx')
    ? 'all_scanned'
    : 'local_only';
  setAuditSourceMode(defaultSource, true);
  setAuditStatusPreset('scanned_loaded', true);

  $('#auditOnlyDeltaCheck').prop('checked', Boolean(forceDeltaOnly || preloadStatusFilter === 'delta'));

  renderAuditZoneCheckboxes();
  refreshPreExportAuditUI();
  openBottomSheet('statusAuditSheet');
}

function setAuditSourceMode(mode, skipRefresh = false) {
  currentAuditSourceMode = ['local_only', 'local_unsynced', 'all_scanned', 'all_items'].includes(mode) ? mode : 'local_only';
  $('#auditSourcePillGroup .audit-source-pill').removeClass('active');
  $((`#auditSourcePillGroup .audit-source-pill[data-source="${currentAuditSourceMode}"]`)).addClass('active');

  const hints = {
    local_only: 'Only packages scanned directly on this device (excludes other drivers\' manifest scans).',
    local_unsynced: 'Only local device scans that are still blank/unscanned in the latest carrier manifest.',
    all_scanned: 'Includes both Local Scans and external Carrier Manifest Scanned/Loaded stops (skips unscanned).',
    all_items: 'Includes every stop in the selected Zone(s)/filter regardless of scan status.'
  };
  $('#auditSourceHintText').text(hints[currentAuditSourceMode] || hints.local_only);

  if (!skipRefresh) refreshPreExportAuditUI();
}

function getAuditCandidatePool() {
  const routePool = getRouteFilteredPackages();
  const onlyDelta = $('#auditOnlyDeltaCheck').is(':checked');
  if (!onlyDelta) return routePool;

  const ledger = loadExportLedger();
  return routePool.filter(p => !isBarcodeInExportLedger(p.barcode, ledger));
}

function setAuditStatusPreset(preset, skipRefresh = false) {
  $('.audit-preset-btn').removeClass('active');
  if (preset === 'scanned_loaded') {
    $('#auditPresetScannedLoaded').addClass('active');
    $('#auditIncScanned').prop('checked', true);
    $('#auditIncLoaded').prop('checked', true);
    $('#auditIncBlank').prop('checked', false);
  } else if (preset === 'scanned_only') {
    $('#auditPresetScannedOnly').addClass('active');
    $('#auditIncScanned').prop('checked', true);
    $('#auditIncLoaded').prop('checked', false);
    $('#auditIncBlank').prop('checked', false);
  } else {
    $('#auditPresetAll').addClass('active');
    $('#auditIncScanned').prop('checked', true);
    $('#auditIncLoaded').prop('checked', true);
    $('#auditIncBlank').prop('checked', true);
  }
  if (!skipRefresh) refreshPreExportAuditUI();
}

function onAuditManualCheckChange() {
  const incS = $('#auditIncScanned').is(':checked');
  const incL = $('#auditIncLoaded').is(':checked');
  const incB = $('#auditIncBlank').is(':checked');
  $('.audit-preset-btn').removeClass('active');
  if (incS && incL && !incB) $('#auditPresetScannedLoaded').addClass('active');
  else if (incS && !incL && !incB) $('#auditPresetScannedOnly').addClass('active');
  else if (incS && incL && incB) $('#auditPresetAll').addClass('active');
  refreshPreExportAuditUI();
}

function getAuditedFinalSortedPackages() {
  const pool = getAuditCandidatePool();

  if (currentAuditSourceMode === 'local_only') {
    return sortPackagesBySequenceNumeric(pool.filter(p => isPkgLocallyScanned(p)));
  }

  if (currentAuditSourceMode === 'local_unsynced') {
    return sortPackagesBySequenceNumeric(pool.filter(p => isPkgLocallyScanned(p) && !isPkgCarrierScannedOrLoaded(p)));
  }

  if (currentAuditSourceMode === 'all_items') {
    return sortPackagesBySequenceNumeric(pool);
  }

  // 'all_scanned': combines Local Scans + Carrier Manifest status checkboxes
  const incS = $('#auditIncScanned').is(':checked');
  const incL = $('#auditIncLoaded').is(':checked');
  const incB = $('#auditIncBlank').is(':checked');

  const filtered = pool.filter(p => {
    const st = getEffectivePkgStatus(p);
    if (st === 'scanned') return incS;
    if (st === 'loaded') return incL;
    return incB;
  });

  return sortPackagesBySequenceNumeric(filtered);
}

function refreshPreExportAuditUI() {
  const pool = sortPackagesBySequenceNumeric(getAuditCandidatePool());
  const scannedItems = pool.filter(p => getEffectivePkgStatus(p) === 'scanned');
  const loadedItems = pool.filter(p => getEffectivePkgStatus(p) === 'loaded');
  const blankItems = pool.filter(p => getEffectivePkgStatus(p) === 'blank');

  $('#auditCountScanned').text(scannedItems.length);
  $('#auditCountLoaded').text(loadedItems.length);
  $('#auditCountBlank').text(blankItems.length);

  // Scope description
  const onlyDelta = $('#auditOnlyDeltaCheck').is(':checked');
  let scopeText = isSeqSplitActive()
    ? `Seq Split (${pool.length} stops)`
    : `Active Route (${pool.length} stops)`;
  if (onlyDelta) scopeText = `New / Unexported Wave (${pool.length} stops)`;
  $('#auditScopeDescription').text(scopeText);

  // Mixed-Status Warning Flag: Blank/null rows mixed with Scanned or Loaded rows (or Blank checked)
  const hasMixed = blankItems.length > 0 && (scannedItems.length + loadedItems.length > 0);
  const incBlank = $('#auditIncBlank').is(':checked');

  if (hasMixed || (blankItems.length > 0 && incBlank)) {
    $('#auditMixedWarningTitle').text(
      `Mixed Status Alert: ${blankItems.length} Blank / Unscanned Stop${blankItems.length === 1 ? '' : 's'}`
    );
    const listHtml = blankItems.map(p => `
      <div class="audit-unscanned-item">
        <div class="min-w-0">
          <strong class="mono text-danger">#${escapeHtml(String(p.seq))}</strong>
          <span class="mono fw-semibold text-dark ms-1">${escapeHtml(p.barcode)}</span>
          <div class="text-muted text-truncate" style="font-size:11px; max-width:250px;">${escapeHtml(p.cardAddress || p.address)}</div>
        </div>
        <button type="button" class="btn btn-sm btn-outline-success py-0 px-2 flex-shrink-0" style="font-size:10.5px;" onclick="togglePreloadManualPackageStatus('${p.id}', true)">
          Mark
        </button>
      </div>
    `).join('');
    $('#auditUnscannedList').html(listHtml);
    $('#auditMixedWarningCard').show();
  } else {
    $('#auditMixedWarningCard').hide();
  }

  const finalPkgs = getAuditedFinalSortedPackages();
  $('#auditFinalReadyCount').text(`${finalPkgs.length} stop${finalPkgs.length === 1 ? '' : 's'} ready`);

  const meta = AUDIT_TARGET_LABELS[currentAuditTarget] || AUDIT_TARGET_LABELS.bulk_display;
  const confirmBtn = $('#auditConfirmPrimaryBtn');
  confirmBtn.text(`${meta.btn} (${finalPkgs.length})`);
  confirmBtn.prop('disabled', finalPkgs.length === 0);
}

function copyAuditedSequenceBarcodes() {
  const pkgs = getAuditedFinalSortedPackages();
  if (!pkgs.length) {
    showToast('0 stops selected — adjust status checkboxes above', 'warn');
    return;
  }
  const text = pkgs.map(p => p.barcode).join('\n');
  recordBarcodesInSessionLedger(pkgs);

  navigator.clipboard.writeText(text).then(() => {
    showToast(`Copied ${pkgs.length} sequence-ordered barcodes!`, 'ok');
  }).catch(() => {
    showToast('Clipboard blocked — open Bulk Display to copy manually', 'err');
  });
}

function executeAuditedOutput() {
  const pkgs = getAuditedFinalSortedPackages();
  if (!pkgs.length) {
    showToast('No stops match the selected status checkboxes', 'warn');
    return;
  }

  closeBottomSheet('statusAuditSheet');

  if (currentAuditTarget === 'bulk_display') {
    openBulkBarcodeViewerWithPackages(pkgs);
  } else if (currentAuditTarget === 'bulk_task') {
    sendAuditedPackagesToBulkTask(pkgs);
  } else if (currentAuditTarget === 'copy_barcodes') {
    const text = pkgs.map(p => p.barcode).join('\n');
    recordBarcodesInSessionLedger(pkgs);
    navigator.clipboard.writeText(text).then(() => {
      showToast(`Copied ${pkgs.length} sequence-ordered barcodes!`, 'ok');
    }).catch(() => {
      openBulkBarcodeViewerWithPackages(pkgs);
    });
  } else if (currentAuditTarget === 'circuit') {
    exportAuditedCircuitCsv(pkgs);
  } else if (currentAuditTarget === 'roadwarrior') {
    exportAuditedRoadWarriorCsv(pkgs);
  } else if (currentAuditTarget === 'pdf') {
    recordBarcodesInSessionLedger(pkgs);
    exportPreloadPdf(pkgs);
  } else if (currentAuditTarget === 'xlsx') {
    exportAuditedXlsx(pkgs);
  }
}

/* -------------------------------------------------- Dual Outputs: Bulk Barcode Viewer & Circuit-Ready CSV -------------------------------------------------- */

function openBulkBarcodeViewerWithPackages(pkgs) {
  const sorted = sortPackagesBySequenceNumeric(pkgs);
  currentViewerPackages = sorted;

  // Record in Session Export Ledger
  recordBarcodesInSessionLedger(sorted);

  // Also sync Bulk Task tab textarea so both views stay in sync
  const batchLines = sorted.map(p => `${p.barcode}, Seq #${p.rawSeqLabel || p.seq} | ${p.fullAddress || p.address}`);
  $('#barcodesBatchText').val(batchLines.join('\n'));

  $('#viewerModalCountBadge').text(`${sorted.length} stops`);
  const container = $('#viewerModalCardsContainer');
  container.empty();

  const cardsHtml = sorted.map((p, idx) => {
    const st = getEffectivePkgStatus(p);
    const stBadge = st === 'loaded'
      ? '<span class="pkg-badge loaded">Loaded</span>'
      : (st === 'scanned' ? '<span class="pkg-badge scanned">Scanned</span>' : '<span class="pkg-badge blank">Blank</span>');

    return `
      <div class="viewer-seq-card" onclick="$(this).toggleClass('active-focus')">
        <div class="viewer-seq-header">
          <div class="d-flex align-items-center gap-2">
            <span class="viewer-seq-stamp">Seq #${escapeHtml(String(p.rawSeqLabel || p.seq))}</span>
            <span class="pkg-route-pill">${escapeHtml(p.routeShortCode || p.shortCode || 'D-R1')}</span>
          </div>
          ${stBadge}
        </div>
        <div class="viewer-seq-addr">${escapeHtml(p.fullAddress || p.address)}</div>
        <div class="viewer-barcode-quietzone">
          <canvas id="viewer-bc-${idx}"></canvas>
        </div>
      </div>
    `;
  });

  container.html(cardsHtml.join(''));

  const modalEl = document.getElementById('bulkBarcodeViewerModal');
  if (modalEl && typeof bootstrap !== 'undefined' && bootstrap.Modal) {
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }

  setTimeout(() => {
    sorted.forEach((p, idx) => {
      try {
        JsBarcode(`#viewer-bc-${idx}`, p.barcode, {
          format: 'CODE128',
          width: p.barcode.length > 14 ? 2.1 : 2.4,
          height: 78,
          font: 'Arial',
          fontSize: 15,
          marginTop: 8,
          marginBottom: 8,
          marginLeft: 18,
          marginRight: 18,
          background: '#FFFFFF',
          lineColor: '#000000',
          displayValue: true
        });
      } catch (e) {
        console.warn('Viewer barcode render error', e);
      }
    });
  }, 80);
}

function copyViewerSequenceBarcodes() {
  if (!currentViewerPackages || !currentViewerPackages.length) return;
  const text = currentViewerPackages.map(p => p.barcode).join('\n');
  navigator.clipboard.writeText(text).then(() => {
    showToast(`Copied ${currentViewerPackages.length} sequence barcodes!`, 'ok');
  }).catch(() => {
    showToast('Clipboard copy failed', 'err');
  });
}

function openViewerInBulkTaskTab() {
  stopViewerAutoScroll();
  const modalEl = document.getElementById('bulkBarcodeViewerModal');
  if (modalEl && typeof bootstrap !== 'undefined' && bootstrap.Modal) {
    const inst = bootstrap.Modal.getInstance(modalEl);
    if (inst) inst.hide();
  }
  switchToTab('bulk-task-tab');
  setTimeout(() => processBatch(), 180);
}

function toggleViewerAutoScroll() {
  if (viewerIsAutoScrolling) {
    stopViewerAutoScroll();
  } else {
    viewerIsAutoScrolling = true;
    $('#viewerAutoScrollBtn').html('<i class="bi bi-pause-fill me-0.5"></i>Pause');
    const step = () => {
      if (!viewerIsAutoScrolling) return;
      const body = document.getElementById('viewerModalScrollBody');
      if (!body) { stopViewerAutoScroll(); return; }
      const speed = parseFloat($('#viewerScrollSpeed').val()) || 2.5;
      body.scrollTop += speed;
      if (body.scrollTop + body.clientHeight >= body.scrollHeight - 2) {
        stopViewerAutoScroll();
        return;
      }
      viewerAutoScrollRaf = requestAnimationFrame(step);
    };
    viewerAutoScrollRaf = requestAnimationFrame(step);
  }
}

function stopViewerAutoScroll() {
  viewerIsAutoScrolling = false;
  if (viewerAutoScrollRaf) {
    cancelAnimationFrame(viewerAutoScrollRaf);
    viewerAutoScrollRaf = null;
  }
  $('#viewerAutoScrollBtn').html('<i class="bi bi-play-fill me-0.5"></i>Auto Scroll');
}

function exportAuditedPdfFromViewer() {
  if (!currentViewerPackages || !currentViewerPackages.length) return;
  exportPreloadPdf(currentViewerPackages);
}

// Output B: Circuit-Ready CSV with period-delimited Address decomposition & exact requested headers
function buildRouteManifestFilename(targetApp) {
  const now = new Date();
  const ymd = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  const hhmm = String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0');

  let slug = 'AllZones';
  if (preloadActiveZoneIds.size > 0) {
    const selectedZones = Array.from(preloadActiveZoneIds).map(id => {
      if (id === 'unassigned') return { name: 'Unassigned', driverName: '' };
      return (preloadZoneConfig.zones || []).find(z => z.id === id) || { name: id, driverName: '' };
    });
    const drivers = [...new Set(selectedZones.map(z => (z.driverName || '').trim()).filter(Boolean))];
    const zoneNames = selectedZones.map(z => z.name.replace(/[^A-Za-z0-9]+/g, ''));
    const drvPart = drivers.length ? drivers.map(d => d.replace(/[^A-Za-z0-9]+/g, '')).join('-') + '_' : '';
    slug = drvPart + zoneNames.join('-');
  } else if (preloadDriverFilter !== 'all' && preloadSession && preloadSession.routes) {
    const r = preloadSession.routes.find(rt => rt.id === preloadDriverFilter);
    if (r && r.driverName) {
      slug = r.driverName.replace(/[^A-Za-z0-9]+/g, '') + '_AllZones';
    }
  }
  return targetApp + '_' + slug + '_' + ymd + '_' + hhmm + '_Route_Manifest';
}

function exportAuditedCircuitCsv(pkgs) {
  const sorted = sortPackagesBySequenceNumeric(pkgs);
  recordBarcodesInSessionLedger(sorted);
  const outFilename = buildRouteManifestFilename('Spoke');

  const rows = sorted.map((p, idx) => {
    const addrInfo = parseStructuredAddress(p.primaryAddr || p.address, p.unit, p.city, p.state, p.zip);
    const rawSeq = p.rawSeqLabel || p.seq;
    const seqVal = (rawSeq && rawSeq !== '?') ? rawSeq : (idx + 1);
    const effEvent = p.status === 'prescanned'
      ? (p.rawLastEvent || 'Scanned')
      : (p.rawLastEvent || '');

    return {
      'Seq No': seqVal,
      'Address Line 1': addrInfo.addressLine1,
      'City': addrInfo.city,
      'State': addrInfo.state,
      'Postal Code': addrInfo.postalCode,
      'Full Address': addrInfo.fullAddress,
      'Barcode': p.barcode,
      'Last Event': effEvent,
      'Notes': `Seq #${seqVal} | ${p.barcode}`
    };
  });

  downloadExportFile(rows, outFilename, 'csv');
  showToast(`Exported ${rows.length} sequence-ordered stops for Circuit! Barcodes recorded in Ledger.`, 'ok');
}

function exportAuditedRoadWarriorCsv(pkgs) {
  const sorted = sortPackagesBySequenceNumeric(pkgs);
  recordBarcodesInSessionLedger(sorted);
  const outFilename = buildRouteManifestFilename('RoadWarrior');

  const rows = sorted.map((p, idx) => {
    const addrInfo = parseStructuredAddress(p.primaryAddr || p.address, p.unit, p.city, p.state, p.zip);
    const rawSeq = p.rawSeqLabel || p.seq;
    const seqVal = (rawSeq && rawSeq !== '?') ? rawSeq : (idx + 1);
    return {
      'Stop Number': seqVal,
      'Street Address': addrInfo.addressLine1,
      'City': addrInfo.city,
      'State': addrInfo.state,
      'Postal Code': addrInfo.postalCode,
      'Notes': `Seq #${seqVal} | ${p.barcode}`,
      'Package ID': p.barcode
    };
  });

  downloadExportFile(rows, outFilename, 'csv');
  showToast(`Exported ${rows.length} stops for RoadWarrior!`, 'ok');
}

function exportAuditedXlsx(pkgs) {
  const sorted = sortPackagesBySequenceNumeric(pkgs);
  const stamp = getTodayDateStamp();
  const baseFilename = ((preloadSession && preloadSession.filename) || 'manifest').replace(/\.[^/.]+$/, '');

  const rows = sorted.map((p, idx) => {
    const addrInfo = parseStructuredAddress(p.primaryAddr || p.address, p.unit, p.city, p.state, p.zip);
    const seqVal = (p.seq && p.seq !== '?') ? p.seq : (idx + 1);
    return {
      'Seq No': seqVal,
      'Driver': p.driverName || '',
      'Route': p.fullLabel || '',
      'Barcode': p.barcode,
      'Address Line 1': addrInfo.addressLine1,
      'City': addrInfo.city,
      'State': addrInfo.state,
      'Postal Code': addrInfo.postalCode,
      'Full Address': addrInfo.fullAddress,
      'Last Event': p.rawLastEvent || (p.status === 'prescanned' ? 'Scanned' : ''),
      'Last Event time': p.rawLastEventTime || (p.scannedAt ? new Date(p.scannedAt).toISOString() : ''),
      'Notes': `Seq #${seqVal} | ${p.barcode}`
    };
  });

  downloadExportFile(rows, `${baseFilename}_audited_${stamp}`, 'xlsx');
  showToast(`Exported ${rows.length} stops to Excel`, 'ok');
}

// Legacy compatibility wrappers routed safely through Audit Gate
function exportUniversalManifest(exportType) {
  openPreExportAudit(exportType || 'circuit');
}

function sendAuditedPackagesToBulkTask(pkgs) {
  const sorted = sortPackagesBySequenceNumeric(pkgs || []);
  if (!sorted.length) {
    showToast('No packages selected for Bulk Task', 'warn');
    return;
  }
  recordBarcodesInSessionLedger(sorted);
  const structured = sorted.map(p => ({
    trackingNumber: p.barcode,
    rawSeqLabel: p.rawSeqLabel || p.seq,
    streetAddress: p.addressLine1 || p.primaryAddr || p.cardAddress || p.address,
    city: p.city || '',
    state: p.state || '',
    zip: p.zip || '',
    recipientName: p.recipient || ''
  }));
  window.transferItemsToBulkTask(structured, 'Manifest');
}

function sendPreloadToBulkTask() {
  openPreExportAudit('bulk_task');
}

function downloadExportFile(dataRows, filename, ext) {
  if (ext === 'xlsx' && typeof XLSX !== 'undefined') {
    const ws = XLSX.utils.json_to_sheet(dataRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Stops");
    XLSX.writeFile(wb, `${filename}.xlsx`);
  } else {
    let csv = '';
    if (typeof Papa !== 'undefined') {
      csv = Papa.unparse(dataRows);
    } else {
      if (!dataRows.length) return;
      const headers = Object.keys(dataRows[0]);
      csv = headers.join(',') + '\n';
      dataRows.forEach(r => {
        csv += headers.map(h => `"${String(r[h] || '').replace(/"/g, '""')}"`).join(',') + '\n';
      });
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
}

window.sendScannerToBulkTask = function(barcodesArray) {
  if (!barcodesArray || !barcodesArray.length) return;
  window.transferItemsToBulkTask(barcodesArray, 'Scanner');
};

window.importBuiltManifestFromScanner = function(builtItems) {
  if (!Array.isArray(builtItems) || !builtItems.length) return;
  outageSession = {
    active: true,
    timestamp: Date.now(),
    packages: builtItems.map((it, idx) => ({
      id: 'outage_' + Date.now() + '_' + idx,
      barcode: String(it.trackingNumber || it.barcode || '').toUpperCase(),
      address: it.streetAddress || it.addressLine1 || '',
      addressLine1: it.streetAddress || it.addressLine1 || '',
      unit: it.unit || '',
      city: it.city || '',
      state: it.state || '',
      zip: it.zip || '',
      recipient: it.recipientName || it.recipient || '',
      recipientName: it.recipientName || it.recipient || '',
      courier: it.carrierLabel || detectCourier(it.trackingNumber || it.barcode || ''),
      source: '2D-Payload',
      localScanned: true,
      seq: it.rawSeqLabel || (idx + 1),
      timestamp: Date.now()
    }))
  };
  saveOutageSession();
  switchToTab('preload-scan-tab');
  activateOutageAsLiveManifest();
};

function openPreloadCompleteModal() {
  openPreExportAudit('bulk_display');
}

function copyPreloadScannedList() {
  copyAuditedSequenceBarcodes();
}

function downloadPreloadScannedTxt() {
  const pkgs = sortPackagesBySequenceNumeric(getRouteFilteredPackages().filter(p => getEffectivePkgStatus(p) !== 'blank'));
  if (!pkgs.length) {
    showToast('No scanned barcodes to download', 'warn');
    return;
  }
  const text = pkgs.map(p => p.barcode).join('\n');
  const blob = new Blob([text + '\n'], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sequence-barcodes-${getTodayDateStamp()}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function exportPreloadPdf(explicitPkgs) {
  const targetList = Array.isArray(explicitPkgs) && explicitPkgs.length
    ? sortPackagesBySequenceNumeric(explicitPkgs)
    : sortPackagesBySequenceNumeric(getRouteFilteredPackages().filter(p => getEffectivePkgStatus(p) !== 'blank'));

  if (!targetList.length) {
    showToast('No barcodes selected to export to PDF', 'warn');
    return;
  }

  if (typeof window.jspdf === 'undefined' || typeof JsBarcode === 'undefined') {
    showToast('PDF rendering library not loaded', 'err');
    return;
  }

  setTimeout(() => {
    try {
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ unit: 'pt', format: 'letter' });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margin = 36;
      const usableW = pageW - margin * 2;
      const rowH = 92;
      let y = margin + 30;
      let pageNum = 1;

      function renderHeader() {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(15, 23, 42);
        doc.text(`Audited Sequence Barcodes (${targetList.length} stops)`, margin, margin + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(100, 116, 139);
        const stamp = new Date().toLocaleString();
        doc.text(`Manifest: ${(preloadSession && preloadSession.filename) || 'Route'} · Strict Seq # Order · ${stamp} · Page ${pageNum}`, margin, margin + 26);
        doc.setDrawColor(220, 225, 235);
        doc.setLineWidth(1);
        doc.line(margin, margin + 32, pageW - margin, margin + 32);
      }

      renderHeader();

      targetList.forEach(pkg => {
        if (y + rowH > pageH - margin) {
          doc.addPage();
          pageNum++;
          y = margin + 30;
          renderHeader();
        }

        doc.setFillColor(255, 255, 255);
        doc.roundedRect(margin, y, usableW, rowH - 10, 6, 6, 'F');
        doc.setDrawColor(220, 225, 235);
        doc.roundedRect(margin, y, usableW, rowH - 10, 6, 6, 'D');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.setTextColor(255, 90, 31);
        doc.text(`Seq #${pkg.seq}`, margin + 12, y + 23);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        const maxAddrW = usableW - 265;
        const splitAddress = doc.splitTextToSize(pkg.fullAddress || pkg.address, maxAddrW).slice(0, 3);
        doc.text(splitAddress, margin + 12, y + 39);

        const canvas = document.createElement('canvas');
        try {
          JsBarcode(canvas, pkg.barcode, {
            format: 'CODE128',
            displayValue: true,
            fontSize: 12,
            height: 44,
            margin: 8,
            background: '#FFFFFF',
            lineColor: '#000000',
            textMargin: 2
          });

          const barcodeTargetH = 60;
          const barcodeTargetW = canvas.width * (barcodeTargetH / canvas.height);
          const drawW = Math.min(barcodeTargetW, 235);
          const drawH = canvas.height * (drawW / canvas.width);
          const barcodeX = pageW - margin - drawW - 12;
          const barcodeY = y + (rowH - 10 - drawH) / 2;

          doc.addImage(canvas.toDataURL('image/png'), 'PNG', barcodeX, barcodeY, drawW, drawH);
        } catch (e) {
          doc.setFontSize(10);
          doc.setTextColor(200, 40, 40);
          doc.text(`[${pkg.barcode}]`, pageW - margin - 200, y + 36);
        }

        y += rowH;
      });

      const fileStamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      doc.save(`sequence-barcodes-${fileStamp}.pdf`);
      showToast(`PDF saved: ${targetList.length} sequence-ordered barcode(s)`, 'ok');
    } catch (err) {
      console.error(err);
      showToast('PDF generation failed: ' + err.message, 'err');
    }
  }, 40);
}

// --- Slim-Line OCR & Barcode Reader Logic ---
let ocrStream = null;
let currentOcrTargetId = 'barcodeNumber';
let ocrTorchActive = false;
let ocrModalInstance = null;
let uploadedImgObject = null;
let currentCropPercent = 50;
let detectedBarcodeCandidates = [];

function openSlimOcrReader(targetInputId) {
  if (typeof stopGenLiveCamera === 'function') stopGenLiveCamera();
  currentOcrTargetId = targetInputId || 'barcodeNumber';
  detectedBarcodeCandidates = [];

  // Reset UI
  returnToOcrLiveCamera();
  $('#ocrResultArea').hide();
  $('#ocrActionRow').show();
  $('#ocrDetectedInput').val('');
  $('#ocrCandidateSection').hide();
  $('#ocrCandidateList').empty();
  $('#ocrCamStatus').show();
  $('#ocrCamStatusText').text('Starting camera...');
  $('#ocrTorchBtn').hide();
  ocrTorchActive = false;

  const modalEl = document.getElementById('ocrReaderModal');
  if (window.bootstrap && bootstrap.Modal) {
    ocrModalInstance = bootstrap.Modal.getOrCreateInstance(modalEl);
    ocrModalInstance.show();
  } else {
    $('#ocrReaderModal').modal('show');
  }

  startOcrCamera();
}

async function startOcrCamera() {
  const video = document.getElementById('ocrVideo');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    $('#ocrCamStatusText').text('Camera access not supported on this device.');
    return;
  }

  if (ocrStream) {
    ocrStream.getTracks().forEach(t => t.stop());
    ocrStream = null;
  }

  try {
    ocrStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      },
      audio: false
    });
    video.srcObject = ocrStream;
    await video.play();
    $('#ocrCamStatus').hide();

    // Check torch support
    const track = ocrStream.getVideoTracks()[0];
    if (track && track.getCapabilities && track.getCapabilities().torch) {
      $('#ocrTorchBtn').show();
    }
  } catch (err) {
    console.error('OCR Camera Error:', err);
    $('#ocrCamStatusText').text('Camera access failed: ' + (err.message || err.name));
  }
}

async function toggleOcrTorch() {
  if (!ocrStream) return;
  const track = ocrStream.getVideoTracks()[0];
  if (!track || !track.applyConstraints) return;
  
  ocrTorchActive = !ocrTorchActive;
  try {
    await track.applyConstraints({
      advanced: [{ torch: ocrTorchActive }]
    });
    $('#ocrTorchBtn').toggleClass('btn-warning', ocrTorchActive);
  } catch(e) {
    console.warn('Torch toggle failed:', e);
  }
}

function closeSlimOcrReader() {
  if (ocrStream) {
    ocrStream.getTracks().forEach(t => t.stop());
    ocrStream = null;
  }
  const modalEl = document.getElementById('ocrReaderModal');
  if (window.bootstrap && bootstrap.Modal) {
    const inst = bootstrap.Modal.getInstance(modalEl);
    if (inst) inst.hide();
  } else {
    $('#ocrReaderModal').modal('hide');
  }
}

function resumeOcrCamera() {
  $('#ocrResultArea').slideUp('fast');
  $('#ocrActionRow').slideDown('fast');
  $('#ocrCaptureBtn').prop('disabled', false).html('<i class="bi bi-camera-fill me-2 fs-5"></i><span>Capture & Read</span>');
}

function returnToOcrLiveCamera() {
  $('#ocrUploadContainer').hide();
  $('#ocrLiveCamSection').show();
  $('#ocrActionRow').show();
  $('#ocrResultArea').hide();
  startOcrCamera();
}

// --------------------- Interactive Upload & Cropper ---------------------

function handleOcrImageUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = '';

  // Stop live video to save battery and memory
  if (ocrStream) {
    ocrStream.getTracks().forEach(t => t.stop());
    ocrStream = null;
  }

  $('#ocrLiveCamSection').hide();
  $('#ocrActionRow').hide();
  $('#ocrResultArea').hide();
  $('#ocrUploadContainer').slideDown('fast');

  const img = new Image();
  img.onload = function() {
    uploadedImgObject = img;
    const uploadImgEl = document.getElementById('ocrUploadedImg');
    uploadImgEl.src = img.src;

    // Reset crop slider to 50%
    currentCropPercent = 50;
    $('#ocrCropSlider').val(50);
    updateCropPositionFromSlider(50);
  };
  img.src = URL.createObjectURL(file);
}

function updateCropPositionFromSlider(val) {
  currentCropPercent = parseInt(val, 10);
  const cropBox = $('#ocrUploadCropBox');
  cropBox.css('top', currentCropPercent + '%');
  
  let label = 'Center (' + currentCropPercent + '%)';
  if (currentCropPercent < 35) label = 'Top (' + currentCropPercent + '%)';
  else if (currentCropPercent > 65) label = 'Bottom (' + currentCropPercent + '%)';
  $('#ocrCropPosLabel').text(label);
}

// Scan the interactive crop slit from uploaded image
async function scanSelectedUploadArea() {
  if (!uploadedImgObject) return;

  const btn = $('#ocrScanSelectedBtn');
  btn.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-1"></span>Scanning Slit...');
  $('#ocrResultArea').slideDown('fast');
  $('#ocrResultTypeBadge').text('Extracting...');
  $('#ocrDetectedInput').val('Reading digits from slit...');

  const img = uploadedImgObject;
  const cropCanvas = document.createElement('canvas');
  
  // Height is 18% of image height
  const slitH = Math.max(50, Math.floor(img.height * 0.18));
  const slitW = Math.floor(img.width * 0.94);
  const cropX = Math.floor((img.width - slitW) / 2);
  
  // Vertical position from slider percent
  const centerTargetY = Math.floor(img.height * (currentCropPercent / 100));
  const cropY = Math.max(0, Math.min(img.height - slitH, centerTargetY - Math.floor(slitH / 2)));

  cropCanvas.width = slitW;
  cropCanvas.height = slitH;
  const ctx = cropCanvas.getContext('2d');
  ctx.drawImage(img, cropX, cropY, slitW, slitH, 0, 0, slitW, slitH);

  // Update snippet canvas
  const snip = document.getElementById('ocrSnippetCanvas');
  snip.width = slitW;
  snip.height = slitH;
  snip.getContext('2d').drawImage(cropCanvas, 0, 0);

  await processCroppedOcrImage(cropCanvas);
  btn.prop('disabled', false).html('<i class="bi bi-crop me-1"></i>Scan Selected Slit');
}

// Scan entire uploaded picture for all barcodes & tracking numbers
async function scanEntireUploadImage() {
  if (!uploadedImgObject) return;

  const btn = $('#ocrScanFullBtn');
  btn.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-1"></span>Scanning Full Picture...');
  $('#ocrResultArea').slideDown('fast');
  $('#ocrResultTypeBadge').text('Full Scan...');
  $('#ocrDetectedInput').val('Searching entire image for barcodes & tracking numbers...');

  const img = uploadedImgObject;
  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = img.width;
  fullCanvas.height = img.height;
  const ctx = fullCanvas.getContext('2d');
  ctx.drawImage(img, 0, 0);

  // Show full image preview on snippet canvas
  const snip = document.getElementById('ocrSnippetCanvas');
  snip.width = img.width;
  snip.height = img.height;
  snip.getContext('2d').drawImage(fullCanvas, 0, 0);

  await scanFullImageForCandidates(fullCanvas);
  btn.prop('disabled', false).html('<i class="bi bi-aspect-ratio me-1"></i>Scan Full Picture');
}

// --------------------- Live Video Capture ---------------------

async function captureAndExtractSlimOcr() {
  const video = document.getElementById('ocrVideo');
  const aimBox = document.getElementById('ocrAimBox');
  const snippetCanvas = document.getElementById('ocrSnippetCanvas');
  const captureBtn = $('#ocrCaptureBtn');

  if (!video || !aimBox || video.videoWidth === 0 || video.videoHeight === 0) {
    showToast('Camera feed not ready yet', 'warn');
    return;
  }

  captureBtn.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-2"></span><span>Scanning...</span>');
  $('#ocrResultArea').slideDown('fast');
  $('#ocrResultTypeBadge').text('Extracting...');
  $('#ocrDetectedInput').val('Reading digits...');

  // Compute bounding box of ocrAimBox relative to ocrVideo display area
  const videoRect = video.getBoundingClientRect();
  const boxRect = aimBox.getBoundingClientRect();

  const displayW = videoRect.width;
  const displayH = videoRect.height;
  const nativeW = video.videoWidth;
  const nativeH = video.videoHeight;

  const scale = Math.max(displayW / nativeW, displayH / nativeH);
  const renderedW = nativeW * scale;
  const renderedH = nativeH * scale;
  const offsetX = (renderedW - displayW) / 2;
  const offsetY = (renderedH - displayH) / 2;

  const boxXOnRendered = (boxRect.left - videoRect.left) + offsetX;
  const boxYOnRendered = (boxRect.top - videoRect.top) + offsetY;

  const cropX = Math.max(0, Math.floor(boxXOnRendered / scale));
  const cropY = Math.max(0, Math.floor(boxYOnRendered / scale));
  const cropW = Math.min(nativeW - cropX, Math.floor(boxRect.width / scale));
  const cropH = Math.min(nativeH - cropY, Math.floor(boxRect.height / scale));

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = cropW;
  cropCanvas.height = cropH;
  const ctx = cropCanvas.getContext('2d');
  ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

  snippetCanvas.width = cropW;
  snippetCanvas.height = cropH;
  const snipCtx = snippetCanvas.getContext('2d');
  snipCtx.drawImage(cropCanvas, 0, 0);

  await processCroppedOcrImage(cropCanvas);
  captureBtn.prop('disabled', false).html('<i class="bi bi-camera-fill me-2 fs-5"></i><span>Capture & Read</span>');
}

// --------------------- Decoding & Extraction Core ---------------------

async function decodeBarcodeFromCanvas(canvas) {
  // 1. Native BarcodeDetector
  if ('BarcodeDetector' in window) {
    try {
      const detector = new BarcodeDetector({
        formats: ['code_128', 'code_39', 'code_93', 'ean_13', 'upc_a', 'qr_code', 'data_matrix', 'pdf417']
      });
      const codes = await detector.detect(canvas);
      if (codes && codes.length > 0 && codes[0].rawValue) {
        return codes[0].rawValue;
      }
    } catch(e) {}
  }

  // 2. ZXing low-level Canvas Luminance Source (synchronous & blazing fast)
  if (typeof ZXing !== 'undefined') {
    try {
      const luminanceSource = new ZXing.HTMLCanvasElementLuminanceSource(canvas);
      const binaryBitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(luminanceSource));
      const reader = new ZXing.MultiFormatReader();
      const result = reader.decode(binaryBitmap);
      if (result && result.getText()) {
        return result.getText();
      }
    } catch(e) {}

    // 3. ZXing BrowserMultiFormatReader via Image element
    try {
      const zxReader = new ZXing.BrowserMultiFormatReader();
      const img = new Image();
      img.src = canvas.toDataURL('image/png');
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
      const res = await zxReader.decodeFromImageElement(img);
      if (res && res.getText()) {
        return res.getText();
      }
    } catch(e) {}
  }

  return null;
}

// Process a single cropped strip (Barcode + Tesseract PSM 7)
async function processCroppedOcrImage(cropCanvas) {
  let detectedCode = await decodeBarcodeFromCanvas(cropCanvas);
  let detectionSource = detectedCode ? 'Barcode 100%' : '';
  const candidates = [];

  if (detectedCode) {
    candidates.push({ code: detectedCode, type: 'Barcode' });
  }

  // If no barcode or to find additional tracking digits, run Tesseract OCR
  if (typeof Tesseract !== 'undefined') {
    try {
      const processedCanvas = document.createElement('canvas');
      const targetH = Math.max(120, cropCanvas.height * 2);
      const targetW = Math.round(cropCanvas.width * (targetH / cropCanvas.height));
      processedCanvas.width = targetW;
      processedCanvas.height = targetH;
      const pCtx = processedCanvas.getContext('2d');
      pCtx.drawImage(cropCanvas, 0, 0, targetW, targetH);
      
      const imgData = pCtx.getImageData(0, 0, targetW, targetH);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = 0.299 * d[i] + 0.587 * d[i+1] + 0.114 * d[i+2];
        const binary = v > 135 ? 255 : 0;
        d[i] = binary; d[i+1] = binary; d[i+2] = binary;
      }
      pCtx.putImageData(imgData, 0, 0);

      const res = await Tesseract.recognize(processedCanvas, 'eng', { tessedit_pageseg_mode: '7' });
      const rawOcr = (res && res.data && res.data.text) ? res.data.text.trim() : '';

      if (rawOcr) {
        const extracted = extractBarcodeCandidatesFromText(rawOcr);
        extracted.forEach(item => {
          if (!candidates.find(c => c.code === item.code)) {
            candidates.push(item);
          }
        });
        if (!detectedCode && candidates.length > 0) {
          detectedCode = candidates[0].code;
          detectionSource = candidates[0].type || 'OCR Text Line';
        }
      }
    } catch(err) {
      console.warn('OCR processing error:', err);
    }
  }

  displayDetectedResults(detectedCode, detectionSource, candidates);
}

// Scan entire picture: searches barcodes across the whole image + runs full OCR
async function scanFullImageForCandidates(fullCanvas) {
  const candidates = [];

  // 1. Decode barcode from full image
  const fullBarcode = await decodeBarcodeFromCanvas(fullCanvas);
  if (fullBarcode) {
    candidates.push({ code: fullBarcode, type: 'Barcode' });
  }

  // 2. Decode multiple horizontal strips (in case barcode is elsewhere on label)
  const stripCount = 4;
  const stripH = Math.floor(fullCanvas.height / stripCount);
  for (let s = 0; s < stripCount; s++) {
    const sCanvas = document.createElement('canvas');
    sCanvas.width = fullCanvas.width;
    sCanvas.height = stripH;
    sCanvas.getContext('2d').drawImage(fullCanvas, 0, s * stripH, fullCanvas.width, stripH, 0, 0, fullCanvas.width, stripH);
    const stripCode = await decodeBarcodeFromCanvas(sCanvas);
    if (stripCode && !candidates.find(c => c.code === stripCode)) {
      candidates.push({ code: stripCode, type: 'Barcode' });
    }
  }

  // 3. Run full-image OCR and parse lines for tracking numbers / barcodes
  if (typeof Tesseract !== 'undefined') {
    try {
      const res = await Tesseract.recognize(fullCanvas, 'eng');
      const text = (res && res.data && res.data.text) ? res.data.text : '';
      if (text) {
        const found = extractBarcodeCandidatesFromText(text);
        found.forEach(item => {
          if (!candidates.find(c => c.code === item.code)) {
            candidates.push(item);
          }
        });
      }
    } catch(e) {
      console.warn('Full image OCR error:', e);
    }
  }

  const primaryCode = candidates.length > 0 ? candidates[0].code : null;
  const primaryType = candidates.length > 0 ? candidates[0].type : '';
  displayDetectedResults(primaryCode, primaryType, candidates);
}

// Intelligent extractor: converts text into clean list of candidate barcodes/tracking numbers (no clustered words!)
function extractBarcodeCandidatesFromText(text) {
  if (!text) return [];
  const list = [];
  const seen = new Set();

  function addCandidate(code, carrier) {
    const clean = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (clean.length >= 7 && !seen.has(clean)) {
      seen.add(clean);
      list.push({ code: clean, type: carrier });
    }
  }

  // Known carrier regexes
  const onTracMatches = text.match(/(1LS[A-Za-z0-9]{12}|D100[A-Za-z0-9]{11}|C12[A-Za-z0-9]{12})/gi) || [];
  onTracMatches.forEach(m => addCandidate(m, 'OnTrac'));

  const spxMatches = text.match(/(SPX[A-Za-z0-9]{8,24})/gi) || [];
  spxMatches.forEach(m => addCandidate(m, 'SpeedX'));

  const upsMatches = text.match(/(1Z[A-Za-z0-9]{16})/gi) || [];
  upsMatches.forEach(m => addCandidate(m, 'UPS'));

  const fedexMatches = text.match(/\b(\d{12}|\d{15}|\d{20}|\d{22})\b/g) || [];
  fedexMatches.forEach(m => addCandidate(m, 'FedEx'));

  const uspsMatches = text.match(/\b(9[1-5]\d{20,24}|\d{20,30}|420\d{20,30})\b/g) || [];
  uspsMatches.forEach(m => addCandidate(m, 'USPS'));

  const tbaMatches = text.match(/(TBA[0-9]{12})/gi) || [];
  tbaMatches.forEach(m => addCandidate(m, 'Amazon'));

  // Split lines and tokens to find other clean numbers / barcodes
  const stopWords = new Set(['DELIVERY', 'STREET', 'AVENUE', 'WEIGHT', 'POUNDS', 'CUSTOMER', 'ATLANTA', 'GEORGIA', 'PRIORITY', 'GROUND', 'PACKAGE', 'CARRIER', 'SERVICE', 'ADDRESS', 'SUITE', 'TRACKING', 'NUMBER', 'SHIPTO', 'RETURN']);
  const tokens = text.split(/[\s,\-_|/\\:;\n\r]+/);
  for (const t of tokens) {
    const clean = t.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (clean.length >= 8 && clean.length <= 34) {
      if (!stopWords.has(clean)) {
        // Must contain at least 2 digits to qualify as a barcode or tracking number
        const digitCount = (clean.match(/\d/g) || []).length;
        if (digitCount >= 2 && !seen.has(clean)) {
          addCandidate(clean, 'Tracking #');
        }
      }
    }
  }

  return list;
}

// Display results and candidate pills
function displayDetectedResults(primaryCode, primaryType, candidates) {
  const candidateSec = $('#ocrCandidateSection');
  const candidateList = $('#ocrCandidateList');
  candidateList.empty();

  if (candidates && candidates.length > 0) {
    candidateSec.show();
    candidates.forEach((c, idx) => {
      const isSelected = (c.code === primaryCode) || (idx === 0);
      const activeClass = isSelected ? ' active' : '';
      const badgeText = c.type || 'Code';
      const pill = $('<button type="button" class="ocr-candidate-pill' + activeClass + '" onclick="selectOcrCandidate(\'' + c.code + '\', this)"><i class="bi bi-upc-scan me-1"></i><span>' + c.code + '</span><span class="carrier-badge">' + badgeText + '</span></button>');
      candidateList.append(pill);
    });
  } else {
    candidateSec.hide();
  }

  if (primaryCode) {
    $('#ocrResultTypeBadge').text(primaryType || 'Detected').css('background', 'var(--success)');
    $('#ocrDetectedInput').val(primaryCode);
    showToast('Detected: ' + primaryCode, 'ok');
  } else {
    $('#ocrResultTypeBadge').text('No Barcode Found').css('background', 'var(--warn)');
    $('#ocrDetectedInput').val('').attr('placeholder', 'No barcode found. Adjust slit or try another photo.');
    showToast('Could not find barcode. Adjust slit and tap Scan.', 'warn');
  }
}

function selectOcrCandidate(code, btnEl) {
  $('#ocrDetectedInput').val(code);
  $('.ocr-candidate-pill').removeClass('active');
  if (btnEl) $(btnEl).addClass('active');
  showToast('Selected ' + code, 'ok');
}

function applyOcrResult() {
  const val = $('#ocrDetectedInput').val().trim();
  if (!val) {
    showToast('No text to use', 'warn');
    return;
  }

  closeSlimOcrReader();

  if (['barcodeNumber', 'qrInput', 'genManualInput'].includes(currentOcrTargetId) && typeof openGenManagementSheet === 'function') {
    const fmt = currentOcrTargetId === 'qrInput' ? 'qr' : (genSheetOpen ? genActiveFormat : genCaptureMode);
    openGenManagementSheet(val, fmt);
    showToast('OCR Captured: ' + val, 'ok');
    return;
  }

  const targetInput = $('#' + currentOcrTargetId);
  if (targetInput.length) {
    targetInput.val(val).trigger('input');
    showToast('Inserted ' + val, 'ok');
  }
}

/* ==========================================================================
   Outage Intake Mode (Offline Manifest Builder) Engine
   ========================================================================== */

const OUTAGE_STORAGE_KEY = 'barcodetool_outage_session_v1';
let outageSession = { active: false, timestamp: 0, packages: [] };
let outageScanning = false;
let outageStream = null;
let outageDetector = null;
let outageZxingReader = null;
let outageLastCode = '';
let outageLastCodeTime = 0;
const OUTAGE_REPEAT_WINDOW = 1500; // 1.5-second cooldown
let outageTapOrderActive = false;
let outageTapNextSeq = 1;
let outageOcrProcessing = false;

const US_STREET_REGEX = /\b\d{1,6}\s+(?:[NSEW]|NORTH|SOUTH|EAST|WEST\s+)?[A-Za-z0-9\s.,#-]+?\s+(?:ST|STREET|AVE|AVENUE|RD|ROAD|DR|DRIVE|LN|LANE|CT|COURT|BLVD|BOULEVARD|WAY|PKWY|PARKWAY|CIR|CIRCLE|PL|PLACE|HWY|HIGHWAY|GTWY|GATEWAY|TER|TERRACE|TRL|TRAIL|LOOP|TRACE|RUN|PASS|ROW|PATH|WALK|VIEW|COVE|ISLE|BND|BEND)(?:\s+(?:[NSEW]|NE|NW|SE|SW|NORTH|SOUTH|EAST|WEST))?\b/i;
const US_ZIP_REGEX = /\b\d{5}(?:-\d{4})?\b/;
const US_UNIT_REGEX = /\b(?:APT|UNIT|STE|SUITE|BLDG|RM|ROOM|FL|FLOOR|#)\s*([A-Za-z0-9\-]+)\b/i;

function initOutageSession() {
  try {
    const saved = localStorage.getItem(OUTAGE_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && parsed.packages && parsed.packages.length > 0) {
        outageSession = parsed;
        const total = outageSession.packages.length;
        $('#outageResumeDetails').text(`${total} package(s) ready in intake`);
        $('#outageResumeBanner').removeClass('d-none').addClass('d-flex');
        $('#outageModeBadge').text(total).show();
      }
    }
  } catch(e) {
    console.warn('Error loading outage session:', e);
  }

  // Handle enter key in manual input fields
  $('#outageInputBarcode').on('keydown', function(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('#outageInputAddress').focus();
    }
  });

  $('#outageInputAddress, #outageInputUnit, #outageInputZip').on('keydown', function(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitManualOutagePackage();
    }
  });
}

function saveOutageSession() {
  try {
    if (outageSession && outageSession.packages) {
      outageSession.active = outageSession.packages.length > 0;
      outageSession.timestamp = Date.now();
      localStorage.setItem(OUTAGE_STORAGE_KEY, JSON.stringify(outageSession));
      updateOutageMetrics();
    }
  } catch(e) {
    console.warn('Error saving outage session:', e);
  }
}

function setOutageScannerStatus(isScanning) {
  const badge = $('#outageStatusBadge');
  const nextSeq = (outageSession && outageSession.packages) ? outageSession.packages.length + 1 : 1;
  $('#outageLatestSeqDisplay').text('#' + nextSeq);

  if (isScanning) {
    badge.removeClass('bg-light text-muted border')
         .addClass('bg-success text-white outage-scanning-pulse')
         .html('<span class="spinner-grow spinner-grow-sm me-1" style="width:7px; height:7px;" role="status"></span>SCANNING');
    $('#outageCamStatusText').text('Scanning active — align 1D Barcode or 2D QR in frame');
    $('#outageCamPlaceholder').hide();
    $('#outageCamWrap').show();
  } else {
    badge.removeClass('bg-success text-white outage-scanning-pulse')
         .addClass('bg-light text-muted border')
         .text('STANDBY');
    $('#outageCamStatusText').text('Camera stopped');
    $('#outageCamWrap').hide();
    $('#outageCamPlaceholder').show();
  }
}

function updateOutageMetrics() {
  const total = (outageSession && outageSession.packages) ? outageSession.packages.length : 0;
  
  // Calculate unique stops (sharing address + unit)
  const uniqueStops = new Set();
  if (outageSession && outageSession.packages) {
    outageSession.packages.forEach(p => {
      const key = ((p.address || p.barcode) + '|' + (p.unit || '') + '|' + (p.zip || '')).toLowerCase().trim();
      uniqueStops.add(key);
    });
  }

  $('#outagePkgCount').text(total);
  $('#outageStopCount').text(uniqueStops.size);
  const nextSeq = total + 1;
  $('#outageLatestSeqDisplay').text('#' + nextSeq);

  if (total > 0) {
    $('#outageModeBadge').text(total).show();
    $('#outageResumeDetails').text(`${total} package(s) ready in intake`);
    $('#outageActionsContainer').show();
  } else {
    $('#outageModeBadge').hide();
    $('#outageResumeBanner').addClass('d-none').removeClass('d-flex');
    $('#outageActionsContainer').hide();
  }
}

let outageUserPaused = false;
let outageTorchOn = false;

function switchManifestMode(mode) {
  if (mode === 'outage') {
    // Requirement 3: Automatically set scanner filter to 2D Only + Valid Carriers (Auto) on Build Manifest
    setSharedScannerFormatMode('2d');
    setSharedScannerCarrierFilter('auto');
    $('#manifestModeUploadBtn').removeClass('active');
    $('#manifestModeOutageBtn').addClass('active');
    $('#preloadUploadCard').hide();
    $('#preloadResumeBanner').hide();
    $('#outageResumeBanner').hide();
    $('#outageIntakeCard').show();
    renderOutageTable();
    updateOutageMetrics();
    const mainEl = document.querySelector('.main');
    if (mainEl) mainEl.scrollTop = 0;
    if (!outageUserPaused && !outageScanning) {
      startOutageCamera();
    }
  } else {
    $('#manifestModeOutageBtn').removeClass('active');
    $('#manifestModeUploadBtn').addClass('active');
    $('#outageIntakeCard').hide();
    $('#preloadUploadCard').show();
    if (outageScanning) {
      stopOutageCamera();
    }
    checkPreloadStorage();
    checkOutageStorage();
  }
}

function resumeOutageSession() {
  switchManifestMode('outage');
  showToast('Resumed active Outage Intake session', 'ok');
}

function confirmClearOutageSession(fromBanner = false) {
  const count = (outageSession && outageSession.packages) ? outageSession.packages.length : 0;
  if (count > 0) {
    if (!confirm(`Are you sure you want to finish and clear this outage session? ${count} scanned package(s) will be cleared.`)) {
      return;
    }
  }

  if (outageScanning) {
    stopOutageCamera();
  }

  outageSession = { active: false, timestamp: 0, packages: [] };
  localStorage.removeItem(OUTAGE_STORAGE_KEY);
  outageTapOrderActive = false;
  $('#outageTapStatusIndicator').hide();
  $('#outageTable').removeClass('outage-tap-active');
  $('#outageResumeBanner').addClass('d-none').removeClass('d-flex');
  $('#outageModeBadge').hide();

  // Reset latest card
  $('#outageLatestIndex').text('--');
  $('#outageLatestBarcode').text('READY TO SCAN');
  $('#outageLatestCourier').text('Standby');
  $('#outageLatestAddress').text('Scan box 2D/1D barcode or snap label');
  $('#outageLatestUnit').text('Unit: --');
  $('#outageLatestZip').text('ZIP: --');
  $('#outageDuplicateAlert').hide();
  $('#outageMultiAlert').hide();

  renderOutageTable();
  updateOutageMetrics();
  showToast('Outage intake session cleared', '');

  if (fromBanner) {
    switchManifestMode('upload');
  }
}

// --------------------- Parser & Normalization ---------------------

function extractOutageTrackingNumber(text) {
  if (!text) return null;
  const m = text.match(/(1LS[A-Za-z0-9]{12}|D100[A-Za-z0-9]{11}|C12[A-Za-z0-9]{12}|SPX[A-Za-z0-9]{8,24}|1Z[A-Za-z0-9]{16}|TBA[0-9]{12}|9[1-5]\d{20,24})/i);
  return m ? m[0].toUpperCase() : null;
}

function parseOutageAddressText(raw) {
  if (!raw) return { address: '', unit: '', zip: '' };
  let text = String(raw).replace(/\r/g, ' ').replace(/\n/g, ' ').trim();
  
  let zip = '';
  const zm = text.match(US_ZIP_REGEX);
  if (zm) zip = zm[0].split('-')[0];

  let unit = '';
  const um = text.match(US_UNIT_REGEX);
  if (um) unit = um[0].trim();

  let address = '';
  const sm = text.match(US_STREET_REGEX);
  if (sm) address = sm[0].trim();

  return { address, unit, zip };
}

function parseOutagePayload(rawText) {
  if (!rawText) return null;
  const raw = String(rawText).trim();

  let barcode = '';
  let address = '';
  let unit = '';
  let zip = '';
  let recipient = '';
  let hasAddress = false;

  // 1. JSON parse
  if ((raw.startsWith('{') && raw.endsWith('}')) || (raw.startsWith('[') && raw.endsWith(']'))) {
    try {
      const obj = JSON.parse(raw);
      if (typeof obj === 'object' && obj !== null) {
        barcode = obj.barcode || obj.tracking || obj.trackingNo || obj.trackingNumber || obj.track || obj.id || obj.tba || '';
        address = obj.address || obj.street || obj.streetAddress || obj.addr || (obj.shipTo && (obj.shipTo.address || obj.shipTo.street)) || '';
        unit = obj.unit || obj.apt || obj.suite || (obj.shipTo && obj.shipTo.unit) || '';
        zip = obj.zip || obj.zipCode || obj.postalCode || (obj.shipTo && obj.shipTo.zip) || '';
        recipient = obj.recipient || obj.name || obj.customer || (obj.shipTo && obj.shipTo.name) || '';
        if (address) hasAddress = true;
      }
    } catch(e) {}
  }

  // 2. URL Query Params
  if (!hasAddress && (raw.includes('http://') || raw.includes('https://') || raw.includes('?'))) {
    try {
      const queryIdx = raw.indexOf('?');
      if (queryIdx !== -1) {
        const params = new URLSearchParams(raw.substring(queryIdx));
        barcode = barcode || params.get('tracking') || params.get('barcode') || params.get('id') || params.get('track') || '';
        address = address || params.get('address') || params.get('addr') || params.get('street') || '';
        unit = unit || params.get('unit') || params.get('apt') || '';
        zip = zip || params.get('zip') || params.get('zipcode') || params.get('postal') || '';
        recipient = recipient || params.get('name') || params.get('recipient') || '';
        if (address) hasAddress = true;
      }
    } catch(e) {}
  }

  // 3. Key-Value pairs (e.g. ADDR: ... | ZIP: ... | TRACK: ...)
  if (!hasAddress) {
    const kvPairs = raw.match(/\b(ADDR|ADDRESS|STREET|ST|ZIP|POSTAL|TRACK|TRACKING|BARCODE|PKG|NAME|REC|RECIPIENT|TO|APT|UNIT|SUITE|STE)\s*[:=]\s*([^|\n\r;]+)/gi);
    if (kvPairs && kvPairs.length >= 2) {
      kvPairs.forEach(pair => {
        const parts = pair.split(/[:=]/);
        const key = parts[0].trim().toUpperCase();
        const val = parts.slice(1).join(':').trim();
        if (['ADDR', 'ADDRESS', 'STREET', 'ST'].includes(key) && !address) { address = val; hasAddress = true; }
        else if (['ZIP', 'POSTAL'].includes(key) && !zip) { zip = val; }
        else if (['TRACK', 'TRACKING', 'BARCODE', 'PKG'].includes(key) && !barcode) { barcode = val; }
        else if (['NAME', 'REC', 'RECIPIENT', 'TO'].includes(key) && !recipient) { recipient = val; }
        else if (['APT', 'UNIT', 'SUITE', 'STE'].includes(key) && !unit) { unit = val; }
      });
    }
  }

  // 4. Delimited tokens (| or \t or ~ or ;)
  if (!hasAddress && (raw.includes('|') || raw.includes('\t') || raw.includes('~') || raw.includes(';') || raw.includes('\n'))) {
    const tokens = raw.split(/[|\t~;\n\r]+/).map(t => t.trim()).filter(Boolean);
    for (const t of tokens) {
      if (!barcode) {
        const tc = extractOutageTrackingNumber(t);
        if (tc) barcode = tc;
      }
      if (!zip) {
        const zm = t.match(US_ZIP_REGEX);
        if (zm) zip = zm[0].split('-')[0];
      }
      if (!address) {
        const sm = t.match(US_STREET_REGEX);
        if (sm) {
          address = sm[0].trim();
          hasAddress = true;
        }
      }
      if (!unit) {
        const um = t.match(US_UNIT_REGEX);
        if (um) unit = um[0].trim();
      }
    }
  }

  // 5. Fallback tracking and street extraction
  if (!barcode) {
    barcode = extractOutageTrackingNumber(raw) || raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  }
  if (!hasAddress) {
    const streetMatch = raw.match(US_STREET_REGEX);
    if (streetMatch) {
      address = streetMatch[0].trim();
      hasAddress = true;
    }
    const zipMatch = raw.match(US_ZIP_REGEX);
    if (zipMatch && !zip) zip = zipMatch[0].split('-')[0];
    const unitMatch = raw.match(US_UNIT_REGEX);
    if (unitMatch && !unit) unit = unitMatch[0].trim();
  }

  // Enrich with StreetNormalizer.parseShippingBarcodePayload for ANSI MH10.8.2 PDF417 city/state/zip/recipient/street extraction
  let city = '';
  let state = '';
  if (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.parseShippingBarcodePayload) {
    const sn = StreetNormalizer.parseShippingBarcodePayload(raw);
    if (sn) {
      if (sn.trackingNumber) barcode = sn.trackingNumber;
      if (sn.streetAddress && !address) { address = sn.streetAddress; hasAddress = true; }
      if (sn.unit && !unit) unit = sn.unit;
      if (sn.city) city = sn.city;
      if (sn.state) state = sn.state;
      if (sn.zip && !zip) zip = sn.zip;
      if (sn.recipientName && !recipient) recipient = sn.recipientName;
    }
  }

  barcode = (barcode || '').toUpperCase().trim();
  const courier = detectCourier(barcode);

  return {
    barcode,
    address: (address || '').trim(),
    addressLine1: (address || '').trim(),
    unit: (unit || '').trim(),
    city: (city || '').trim(),
    state: (state || '').trim(),
    zip: (zip || '').trim(),
    recipient: (recipient || '').trim(),
    recipientName: (recipient || '').trim(),
    courier,
    hasAddress: Boolean(hasAddress || address)
  };
}

function normOutageAddress(addr) {
  if (!addr) return '';
  return addr.toLowerCase().replace(/[^a-z0-9]/g, '');
}

// --------------------- Ingestion & Duplicate / Multi-Package Logic ---------------------

async function handleOutageBarcodeScan(rawCode, source = '2D/1D Cam') {
  if (!rawCode) return;
  const parsed = parseOutagePayload(rawCode);
  if (!parsed || !parsed.barcode) {
    showToast('Could not decode barcode from payload', 'warn');
    return;
  }

  // Visual scan flash on viewfinder
  const scanBox = document.getElementById('outageScanBox');
  if (scanBox) {
    scanBox.classList.remove('flash');
    void scanBox.offsetWidth;
    scanBox.classList.add('flash');
  }

  // 1. Duplicate Check
  const existingPkg = outageSession.packages.find(p => p.barcode === parsed.barcode);
  if (existingPkg) {
    playPreloadAudio('duplicate');
    triggerPreloadHaptic();

    // Show duplicate alert box
    $('#outageDuplicateAlert').text(`⚠️ ALREADY IN INTAKE (Duplicate: ${parsed.barcode})`).show();
    $('#outageMultiAlert').hide();

    $('#outageLatestBarcode').text(parsed.barcode);
    $('#outageLatestCourier').text(existingPkg.courier || 'General');
    $('#outageLatestAddress').text(existingPkg.address || 'Address on file');
    $('#outageLatestUnit').text(existingPkg.unit ? 'Unit: ' + existingPkg.unit : 'Unit: --');
    $('#outageLatestZip').text(existingPkg.zip ? 'ZIP: ' + existingPkg.zip : 'ZIP: --');

    if (preloadVoiceEnabled) {
      speakText('Warning: Already in intake');
    }

    showToast(`Duplicate: ${parsed.barcode} is already in intake!`, 'warn');
    return;
  }

  $('#outageDuplicateAlert').hide();

  // 2. Multi-Package Stop Check
  let isMulti = false;
  let multiMatchingStop = null;
  if (parsed.address) {
    const norm = normOutageAddress(parsed.address);
    const match = outageSession.packages.find(p => p.address && normOutageAddress(p.address) === norm);
    if (match) {
      isMulti = true;
      match.multiStop = true;
      multiMatchingStop = match.seq || null;
      $('#outageMultiAlert').text(
        multiMatchingStop ? `📦 Multi-Package Stop (Shares Stop #${multiMatchingStop})` : '📦 Multi-Package Stop (Shares address)'
      ).show();
    } else {
      $('#outageMultiAlert').hide();
    }
  } else {
    $('#outageMultiAlert').hide();
  }

  // 3. Create Complete Manifest Stop Record (2D-First Auto-Population with localScanned: true)
  const newPkg = {
    id: 'outage_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
    barcode: parsed.barcode,
    trackingNumber: parsed.barcode,
    address: parsed.address,
    addressLine1: parsed.addressLine1 || parsed.address,
    unit: parsed.unit,
    city: parsed.city || '',
    state: parsed.state || '',
    zip: parsed.zip,
    recipient: parsed.recipient,
    recipientName: parsed.recipientName || parsed.recipient || '',
    courier: parsed.courier || detectCourier(parsed.barcode),
    source: parsed.hasAddress ? '2D-Payload' : (source === 'Manual' ? 'Manual' : '1D-Barcode'),
    localScanned: true,
    localScannedAt: new Date().toISOString(),
    seq: multiMatchingStop ? multiMatchingStop : null,
    multiStop: isMulti,
    timestamp: Date.now()
  };

  outageSession.packages.unshift(newPkg);
  outageSession.active = true;
  saveOutageSession();

  playPreloadAudio('success');
  triggerPreloadHaptic();

  // Update latest intake card
  $('#outageLatestIndex').text(outageSession.packages.length);
  $('#outageLatestBarcode').text(newPkg.barcode);
  $('#outageLatestCourier').text(newPkg.courier + ' · ' + newPkg.source);
  $('#outageLatestAddress').text(newPkg.address || 'Address pending OCR/Manual fix');
  $('#outageLatestUnit').text(newPkg.unit ? 'Unit: ' + newPkg.unit : 'Unit: --');
  $('#outageLatestZip').text(newPkg.zip ? 'ZIP: ' + newPkg.zip : 'ZIP: --');

  renderOutageTable();

  // 4. Automatic OCR Fallback (if tracking-only 1D barcode was scanned)
  if (!parsed.hasAddress) {
    if (outageScanning && !outageOcrProcessing) {
      showToast(`Barcode ${newPkg.barcode} logged! Reading address from label...`, 'ok');
      runAutoOcrOnOutageFrame(newPkg.id);
    } else {
      showToast(`Barcode ${newPkg.barcode} logged! Tap 'Snap OCR' or speak address.`, 'ok');
    }
  } else {
    showToast(`Intake Stop logged: ${newPkg.address} (${newPkg.barcode})`, 'ok');
    if (preloadVoiceEnabled) {
      speakText(`Intake recorded. ${newPkg.address || newPkg.barcode}`);
    }
  }
}

function submitManualOutagePackage() {
  const barcode = ($('#outageInputBarcode').val() || '').trim().toUpperCase();
  const address = ($('#outageInputAddress').val() || '').trim();
  const unit = ($('#outageInputUnit').val() || '').trim();
  const zip = ($('#outageInputZip').val() || '').trim();

  if (!barcode && !address) {
    showToast('Please enter at least a barcode or address', 'warn');
    return;
  }

  const payload = barcode
    ? `TRACK: ${barcode} | ADDR: ${address} | UNIT: ${unit} | ZIP: ${zip}`
    : `ADDR: ${address} | UNIT: ${unit} | ZIP: ${zip}`;

  handleOutageBarcodeScan(payload, 'Manual');

  // Clear inputs
  $('#outageInputBarcode').val('');
  $('#outageInputAddress').val('');
  $('#outageInputUnit').val('');
  $('#outageInputZip').val('');
  $('#outageInputBarcode').focus();
}

// --------------------- Camera Viewfinder ---------------------

function toggleOutageCamera(fromUserAction = false) {
  if (outageScanning) {
    if (fromUserAction) outageUserPaused = true;
    stopOutageCamera();
  } else {
    outageUserPaused = false;
    startOutageCamera();
  }
}

async function startOutageCamera() {
  const wrap = $('#outageCamWrap');
  const placeholder = $('#outageCamPlaceholder');
  const btnText = $('#outageCamBtnText');
  const status = $('#outageCamStatus');
  const statusText = $('#outageCamStatusText');
  const video = document.getElementById('outageVideo');

  placeholder.hide();
  wrap.show();
  status.show();
  statusText.text('Starting camera...');
  btnText.text('Camera Off');

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    statusText.text('Camera not supported on this browser.');
    return;
  }

  try {
    outageStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    video.srcObject = outageStream;
    await video.play();
    outageTorchOn = false;
    const oTrack = outageStream.getVideoTracks()[0];
    if (oTrack && oTrack.getCapabilities && oTrack.getCapabilities().torch) {
      $('#outageTorchBtn').removeClass('is-torch-on').show();
      $('#outageTorchBtn i').attr('class', 'bi bi-lightbulb');
    } else {
      $('#outageTorchBtn').hide();
    }
  } catch (err) {
    statusText.text('Camera failed: ' + (err.message || err.name));
    return;
  }

  outageDetector = await createFormatLockedBarcodeDetector(sharedScannerFormatMode);
  outageZxingReader = !outageDetector ? createFormatLockedZxingReader(sharedScannerFormatMode) : null;
  syncSharedScannerFilterPillsUI();

  status.hide();
  outageScanning = true;
  $('#outageStatusBadge').text('SCANNING').removeClass('bg-light text-muted').addClass('bg-success text-white');

  if (outageZxingReader) {
    outageZxingReader.decodeFromVideoElement(video, (result) => {
      if (!outageScanning) return;
      if (result && result.getText()) {
        const cVal = result.getText();
        const fmt = result.getBarcodeFormat ? result.getBarcodeFormat() : '';
        const validated = validateCameraScanWithSharedFilters(cVal, fmt, 'outageVfIgnoredToast');
        if (!validated) return;
        const now = Date.now();
        if (validated.trackingNumber === outageLastCode && (now - outageLastCodeTime) < OUTAGE_REPEAT_WINDOW) {
          return;
        }
        outageLastCode = validated.trackingNumber;
        outageLastCodeTime = now;
        handleOutageBarcodeScan(cVal, sharedScannerFormatMode === '2d' ? '2D-Cam' : 'Camera');
      }
    });
  } else {
    loopOutageCamera();
  }
}

async function toggleOutageTorch() {
  if (!outageStream) return;
  const track = outageStream.getVideoTracks()[0];
  if (!track || !track.applyConstraints) return;
  try {
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.torch) {
      outageTorchOn = !outageTorchOn;
      await track.applyConstraints({ advanced: [{ torch: outageTorchOn }] });
      $('#outageTorchBtn').toggleClass('is-torch-on', outageTorchOn);
      $('#outageTorchBtn i').attr('class', outageTorchOn ? 'bi bi-lightbulb-fill' : 'bi bi-lightbulb');
    }
  } catch (e) {}
}

function stopOutageCamera() {
  outageScanning = false;
  outageTorchOn = false;
  if (outageZxingReader) {
    try { outageZxingReader.reset(); } catch(e) {}
    outageZxingReader = null;
  }
  if (outageStream) {
    releaseStreamWithTorchOff(outageStream);
    outageStream = null;
  }
  const video = document.getElementById('outageVideo');
  if (video) video.srcObject = null;
  $('#outageTorchBtn').removeClass('is-torch-on').hide();
  $('#outageStatusBadge').text('PAUSED').removeClass('bg-success text-white').addClass('bg-light text-muted');
  $('#outageCamWrap').hide();
  $('#outageCamPlaceholder').show();
  $('#outageCamBtnText').text('Camera On');
}

async function loopOutageCamera() {
  if (!outageScanning) return;
  const video = document.getElementById('outageVideo');

  if (outageDetector && video && video.readyState >= 2) {
    try {
      const codes = await outageDetector.detect(video);
      if (codes && codes.length) {
        for (const c of codes) {
          if (c.rawValue) {
            const validated = validateCameraScanWithSharedFilters(c.rawValue, c.format || '', 'outageVfIgnoredToast');
            if (!validated) continue;
            const now = Date.now();
            if (validated.trackingNumber === outageLastCode && (now - outageLastCodeTime) < OUTAGE_REPEAT_WINDOW) {
              continue;
            }
            outageLastCode = validated.trackingNumber;
            outageLastCodeTime = now;
            handleOutageBarcodeScan(c.rawValue, sharedScannerFormatMode === '2d' ? '2D-Cam' : 'Camera');
            break;
          }
        }
      }
    } catch (e) {}
  }
  if (outageScanning) {
    requestAnimationFrame(loopOutageCamera);
  }
}

// --------------------- OCR Fallback & Snap Photo ---------------------

async function runAutoOcrOnOutageFrame(pkgId) {
  const pkg = outageSession.packages.find(p => p.id === pkgId);
  if (!pkg || typeof Tesseract === 'undefined') return;

  const video = document.getElementById('outageVideo');
  if (!video || video.readyState < 2) return;

  outageOcrProcessing = true;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

    const res = await Tesseract.recognize(canvas, 'eng');
    const text = (res && res.data && res.data.text) ? res.data.text : '';

    if (text) {
      const addrInfo = parseOutageAddressText(text);
      if (addrInfo.address || addrInfo.zip) {
        pkg.address = addrInfo.address || pkg.address;
        pkg.unit = addrInfo.unit || pkg.unit;
        pkg.zip = addrInfo.zip || pkg.zip;
        pkg.source = 'OCR-Auto';

        saveOutageSession();
        renderOutageTable();

        // Update latest card if matches
        if (outageSession.packages[0] && outageSession.packages[0].id === pkg.id) {
          $('#outageLatestAddress').text(pkg.address);
          $('#outageLatestUnit').text(pkg.unit ? 'Unit: ' + pkg.unit : 'Unit: --');
          $('#outageLatestZip').text(pkg.zip ? 'ZIP: ' + pkg.zip : 'ZIP: --');
          $('#outageLatestCourier').text(pkg.courier + ' · OCR-Auto');
        }

        showToast(`OCR matched: ${pkg.address} (${pkg.zip})`, 'ok');
        if (preloadVoiceEnabled) {
          speakText(`Address found: ${pkg.address}`);
        }
      }
    }
  } catch(e) {
    console.warn('Auto OCR error:', e);
  } finally {
    outageOcrProcessing = false;
  }
}

function snapCurrentVideoOrFileForOcr() {
  const video = document.getElementById('outageVideo');
  if (outageScanning && video && video.readyState >= 2) {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    processOutageImageCanvas(canvas);
  } else {
    $('#outageSnapFileInput').click();
  }
}

function handleOutageSnapFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      canvas.getContext('2d').drawImage(img, 0, 0);
      processOutageImageCanvas(canvas);
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

async function processOutageImageCanvas(canvas) {
  showToast('Reading label photo via Barcode + OCR engine...', '');

  // 1. Try decoding barcode
  let detectedCode = null;
  if (typeof decodeBarcodeFromCanvas === 'function') {
    detectedCode = await decodeBarcodeFromCanvas(canvas);
  }

  // 2. Run OCR for address
  let ocrAddress = { address: '', unit: '', zip: '' };
  if (typeof Tesseract !== 'undefined') {
    try {
      const res = await Tesseract.recognize(canvas, 'eng');
      const text = (res && res.data && res.data.text) ? res.data.text : '';
      ocrAddress = parseOutageAddressText(text);

      // If barcode wasn't decoded from symbology, try finding it in OCR text
      if (!detectedCode) {
        detectedCode = extractOutageTrackingNumber(text);
      }
    } catch(e) {
      console.warn('Snap OCR error:', e);
    }
  }

  if (detectedCode || ocrAddress.address) {
    const payload = `TRACK: ${detectedCode || ''} | ADDR: ${ocrAddress.address} | UNIT: ${ocrAddress.unit} | ZIP: ${ocrAddress.zip}`;
    handleOutageBarcodeScan(payload, 'Snap-OCR');
  } else {
    showToast('Could not extract barcode or address from photo. Please enter manually.', 'warn');
  }
}

// --------------------- Voice-to-Text Input ---------------------

function startVoiceAddressInput(targetInputId) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showToast('Voice-to-text not supported in this browser. Please type.', 'warn');
    return;
  }

  try {
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    showToast('🎙️ Listening... Speak street address, unit, and zip code', '');

    recognition.onresult = function(event) {
      const transcript = event.results[0][0].transcript;
      showToast(`Heard: "${transcript}"`, 'ok');

      const parsed = parseOutageAddressText(transcript);
      if (targetInputId === 'outageInputAddress') {
        $('#outageInputAddress').val(parsed.address || transcript);
        if (parsed.unit) $('#outageInputUnit').val(parsed.unit);
        if (parsed.zip) $('#outageInputZip').val(parsed.zip);
      } else if (targetInputId === 'editOutageAddress') {
        $('#editOutageAddress').val(parsed.address || transcript);
        if (parsed.unit) $('#editOutageUnit').val(parsed.unit);
        if (parsed.zip) $('#editOutageZip').val(parsed.zip);
      } else {
        $('#' + targetInputId).val(transcript);
      }
    };

    recognition.onerror = function(err) {
      showToast('Voice input error: ' + (err.error || 'speech failed'), 'warn');
    };

    recognition.start();
  } catch(e) {
    console.warn('SpeechRecognition error:', e);
    showToast('Failed to start microphone: ' + e.message, 'err');
  }
}

// --------------------- Post-Intake Arrangement & Sequence Builder ---------------------

function parseStreetAndNumber(address) {
  if (!address) return { houseNum: 999999, streetName: '' };
  const clean = address.trim();
  const numMatch = clean.match(/^(\d+)/);
  const houseNum = numMatch ? parseInt(numMatch[1], 10) : 999999;
  let streetName = clean.replace(/^\d+\s*/, '');
  streetName = streetName.replace(/^(?:N|S|E|W|NE|NW|SE|SW|NORTH|SOUTH|EAST|WEST)\.?\s+/i, '');
  return { houseNum, streetName: streetName.toLowerCase() };
}

// Option A: Auto-Group by Zip & Street
function autoGroupOutageByZipAndStreet() {
  if (!outageSession || !outageSession.packages || !outageSession.packages.length) {
    showToast('No packages in intake to arrange', 'warn');
    return;
  }

  // Sort: Zip -> Street Name -> House #
  outageSession.packages.sort((a, b) => {
    const zipA = parseInt(a.zip, 10) || 99999;
    const zipB = parseInt(b.zip, 10) || 99999;
    if (zipA !== zipB) return zipA - zipB;

    const sA = parseStreetAndNumber(a.address);
    const sB = parseStreetAndNumber(b.address);

    const cmpStreet = sA.streetName.localeCompare(sB.streetName);
    if (cmpStreet !== 0) return cmpStreet;

    return sA.houseNum - sB.houseNum;
  });

  // Assign sequential sequence numbers, sharing stop # for exact same address & unit
  let currentSeq = 1;
  const addressToSeq = new Map();

  outageSession.packages.forEach(p => {
    const key = ((p.address || p.barcode) + '|' + (p.unit || '') + '|' + (p.zip || '')).toLowerCase().trim();
    if (addressToSeq.has(key)) {
      p.seq = addressToSeq.get(key);
      p.multiStop = true;
    } else {
      p.seq = currentSeq;
      addressToSeq.set(key, currentSeq);
      currentSeq++;
    }
  });

  saveOutageSession();
  renderOutageTable();

  const totalStops = currentSeq - 1;
  showToast(`Auto-grouped ${outageSession.packages.length} packages across ${totalStops} stops by Zip & Street!`, 'ok');
  if (preloadVoiceEnabled) {
    speakText(`Packages grouped by Zip and Street. Total ${totalStops} stops.`);
  }
}

// Option B: Tap-to-Number Mode
function toggleOutageTapOrderMode() {
  outageTapOrderActive = !outageTapOrderActive;
  const btn = $('#outageTapOrderBtn');
  const indicator = $('#outageTapStatusIndicator');
  const table = $('#outageTable');

  if (outageTapOrderActive) {
    outageTapNextSeq = 1;
    // Clear existing sequence numbers to start fresh tap ordering
    outageSession.packages.forEach(p => p.seq = null);
    saveOutageSession();

    btn.addClass('btn-warning text-dark').removeClass('btn-outline-secondary');
    indicator.text(`Tap Rows in Driving Order (Next: Stop #${outageTapNextSeq})`).show();
    table.addClass('outage-tap-active');
    showToast('Tap-to-Number active! Tap each row in the driving sequence you want.', 'ok');
  } else {
    btn.removeClass('btn-warning text-dark').addClass('btn-outline-secondary');
    indicator.hide();
    table.removeClass('outage-tap-active');
    showToast('Exited Tap-to-Number mode', '');
  }

  renderOutageTable();
}

function handleOutageRowTap(pkgId) {
  if (!outageTapOrderActive) return;
  const pkg = outageSession.packages.find(p => p.id === pkgId);
  if (!pkg) return;

  const assigned = outageTapNextSeq++;
  pkg.seq = assigned;

  // If other packages share exact address, also assign same stop number
  if (pkg.address) {
    const norm = normOutageAddress(pkg.address);
    outageSession.packages.forEach(p => {
      if (p.id !== pkg.id && p.address && normOutageAddress(p.address) === norm && (p.unit || '') === (pkg.unit || '')) {
        p.seq = assigned;
        p.multiStop = true;
        pkg.multiStop = true;
      }
    });
  }

  saveOutageSession();
  renderOutageTable();

  $('#outageTapStatusIndicator').text(`Tap Rows in Driving Order (Next: Stop #${outageTapNextSeq})`);
  playPreloadAudio('success');
  showToast(`Assigned Stop #${assigned} to ${pkg.barcode}`, 'ok');
}

function moveOutagePackage(idx, delta) {
  if (!outageSession || !outageSession.packages) return;
  const targetIdx = idx + delta;
  if (targetIdx < 0 || targetIdx >= outageSession.packages.length) return;

  const temp = outageSession.packages[idx];
  outageSession.packages[idx] = outageSession.packages[targetIdx];
  outageSession.packages[targetIdx] = temp;

  saveOutageSession();
  renderOutageTable();
}

// Option C: Activate as Live Manifest
function activateOutageAsLiveManifest() {
  if (!outageSession || !outageSession.packages || !outageSession.packages.length) {
    showToast('No packages in intake to activate', 'warn');
    return;
  }

  // Ensure all packages have a sequence number
  const unassigned = outageSession.packages.some(p => !p.seq);
  if (unassigned) {
    autoGroupOutageByZipAndStreet();
  }

  // Build standard preloadSession
  preloadSession = {
    filename: 'Outage_Intake_' + new Date().toISOString().slice(0, 10) + '.csv',
    timestamp: Date.now(),
    packages: outageSession.packages.map((p, idx) => ({
      id: p.id || ('pkg_' + Date.now() + '_' + idx),
      barcode: p.barcode,
      seq: String(p.seq || idx + 1),
      address: [p.address, p.unit, p.city, p.state, p.zip].filter(Boolean).join(', '),
      fullAddress: [p.address, p.unit, p.city, p.state, p.zip].filter(Boolean).join(', '),
      cardAddress: [p.address, p.unit, p.zip].filter(Boolean).join(', '),
      addressLine1: [p.addressLine1 || p.address, p.unit].filter(Boolean).join(' '),
      primaryAddr: p.addressLine1 || p.address || '',
      unit: p.unit || '',
      city: p.city || '',
      state: p.state || '',
      zip: p.zip || '',
      recipient: p.recipientName || p.recipient || '',
      carrierStatus: '',
      carrierEventTime: '',
      rawLastEvent: '',
      rawLastEventTime: '',
      localScanned: true,
      localScannedAt: new Date(p.timestamp || Date.now()).toISOString(),
      status: 'prescanned',
      scannedAt: p.timestamp || Date.now(),
      courier: p.courier || detectCourier(p.barcode),
      driverName: 'Driver 1',
      routeId: 'route_1',
      routeLabel: 'Route 1',
      fullLabel: 'Driver 1 — Route 1',
      routeShortCode: 'D-R1',
      shortCode: 'D-R1',
      routeColor: DRIVER_COLORS[0],
      color: DRIVER_COLORS[0],
      origIndex: idx
    })),
    routes: [{
      id: 'route_1',
      driverName: 'Driver 1',
      routeLabel: 'Route 1',
      fullLabel: 'Driver 1 — Route 1',
      shortCode: 'D-R1',
      color: DRIVER_COLORS[0],
      filename: 'Outage Intake Manifest',
      courier: 'Universal'
    }],
    active: true
  };

  if (typeof autoDetectAndActivateManifestRouteProfile === 'function') {
    autoDetectAndActivateManifestRouteProfile(preloadSession.packages, preloadSession.filename, false);
  }
  applySpatialSlottingToSession();
  savePreloadSession();
  renderPreloadSessionUI();

  if (outageScanning) {
    stopOutageCamera();
  }

  showToast(`🎉 Activated ${preloadSession.packages.length} packages into Live Manifest! Ready for vehicle loading scan.`, 'ok');
  if (preloadVoiceEnabled) {
    speakText(`Manifest activated with ${preloadSession.packages.length} packages. Ready to scan and load.`);
  }
}

// --------------------- Navigation Export & Box Scanner Sync ---------------------

function exportOutageManifest(format) {
  if (!outageSession || !outageSession.packages || !outageSession.packages.length) {
    showToast('No packages in intake to export', 'warn');
    return;
  }

  const pkgs = [...outageSession.packages];
  const dateStr = new Date().toISOString().slice(0, 10);

  if (format === 'circuit') {
    // Spoke / Circuit CSV: Address,Postal Code,Order,Recipient,Notes
    const rows = pkgs.map((p, idx) => ({
      'Address': [p.address, p.unit].filter(Boolean).join(' '),
      'Postal Code': p.zip || '',
      'Order': p.seq || (idx + 1),
      'Recipient': p.recipient || '',
      'Notes': p.barcode
    }));
    downloadCsvOrXlsx(rows, `Circuit_Outage_Intake_${dateStr}`, 'csv');
    showToast('Exported Circuit manifest CSV', 'ok');
  } else if (format === 'roadwarrior') {
    // RoadWarrior CSV: Address,Zip,Stop,Client,Phone,Notes
    const rows = pkgs.map((p, idx) => ({
      'Address': [p.address, p.unit].filter(Boolean).join(' '),
      'Zip': p.zip || '',
      'Stop': p.seq || (idx + 1),
      'Client': p.recipient || '',
      'Phone': '',
      'Notes': p.barcode
    }));
    downloadCsvOrXlsx(rows, `RoadWarrior_Outage_Intake_${dateStr}`, 'csv');
    showToast('Exported RoadWarrior manifest CSV', 'ok');
  } else if (format === 'xlsx') {
    const rows = pkgs.map((p, idx) => ({
      'Sequence': p.seq || (idx + 1),
      'Barcode': p.barcode,
      'Address': p.address,
      'Unit': p.unit,
      'Zip': p.zip,
      'Recipient': p.recipient,
      'Carrier': p.courier,
      'Source': p.source
    }));
    downloadCsvOrXlsx(rows, `Outage_Intake_Backup_${dateStr}`, 'xlsx');
    showToast('Downloaded XLSX Backup manifest', 'ok');
  }
}

function syncOutageToBulkTask() {
  if (!outageSession || !outageSession.packages || !outageSession.packages.length) {
    showToast('No packages in Build Manifest to send to Bulk Task', 'warn');
    return;
  }

  const sorted = [...outageSession.packages].sort((a, b) => {
    const nA = parseFloat(a.seq) || 999999;
    const nB = parseFloat(b.seq) || 999999;
    return nA - nB;
  });

  const structured = sorted.map((p, idx) => ({
    trackingNumber: p.barcode,
    rawSeqLabel: p.seq || (idx + 1),
    streetAddress: [p.addressLine1 || p.address, p.unit].filter(Boolean).join(' '),
    city: p.city || '',
    state: p.state || '',
    zip: p.zip || '',
    recipientName: p.recipientName || p.recipient || ''
  }));

  window.transferItemsToBulkTask(structured, 'Build Manifest');
}

// --------------------- Interactive Table Rendering & Modal Editing ---------------------

function renderOutageTable() {
  const tbody = $('#outageTableBody');
  tbody.empty();

  if (!outageSession || !outageSession.packages || !outageSession.packages.length) {
    tbody.html(`
      <tr>
        <td colspan="5" class="text-center py-4 text-muted">
          <i class="bi bi-boxes fs-3 d-block mb-1 text-secondary"></i>
          No packages scanned in outage intake yet.<br>Point camera at 2D/1D label or enter barcode above.
        </td>
      </tr>
    `);
    return;
  }

  outageSession.packages.forEach((pkg, idx) => {
    const seqDisplay = pkg.seq ? `#${pkg.seq}` : `--`;
    const isMultiClass = pkg.multiStop ? 'outage-row-multi' : '';
    const multiBadge = pkg.multiStop ? '<span class="badge bg-warning text-dark ms-1" style="font-size:9.5px;">Multi</span>' : '';
    const sourceBadge = pkg.source ? `<span class="badge bg-light text-muted border ms-1" style="font-size:9.5px;">${escapeHtml(pkg.source)}</span>` : '';

    const tr = $(`
      <tr class="outage-pkg-row ${isMultiClass}" data-pkg-id="${pkg.id}">
        <td>
          <span class="outage-seq-badge bg-primary text-white">${seqDisplay}</span>
        </td>
        <td>
          <span class="font-monospace fw-bold text-dark">${escapeHtml(pkg.barcode)}</span>
          ${multiBadge}
        </td>
        <td>
          <div class="fw-semibold text-dark text-truncate" style="max-width:210px;">
            ${escapeHtml(pkg.address || 'Address pending')} ${pkg.unit ? '<span class="text-muted small">' + escapeHtml(pkg.unit) + '</span>' : ''}
          </div>
          <div class="small text-muted" style="font-size:10.5px;">
            ${pkg.recipient ? '<strong class="text-dark">' + escapeHtml(pkg.recipient) + '</strong> · ' : ''}${pkg.city ? escapeHtml(pkg.city + (pkg.state ? ', ' + pkg.state : '')) + ' · ' : ''}${escapeHtml(pkg.courier || 'General')} ${sourceBadge}
          </div>
        </td>
        <td>
          <span class="font-monospace small">${escapeHtml(pkg.zip || '--')}</span>
        </td>
        <td class="text-end text-nowrap">
          <button class="btn btn-sm btn-outline-secondary py-0 px-1 me-1" style="font-size:11px;" type="button" onclick="event.stopPropagation(); openOutageEditModal('${pkg.id}')" title="Edit row">
            <i class="bi bi-pencil"></i>
          </button>
          <button class="btn btn-sm btn-outline-secondary py-0 px-1" style="font-size:11px;" type="button" onclick="event.stopPropagation(); moveOutagePackage(${idx}, -1)" title="Move Up">
            <i class="bi bi-chevron-up"></i>
          </button>
          <button class="btn btn-sm btn-outline-secondary py-0 px-1" style="font-size:11px;" type="button" onclick="event.stopPropagation(); moveOutagePackage(${idx}, 1)" title="Move Down">
            <i class="bi bi-chevron-down"></i>
          </button>
          <button class="btn btn-sm btn-outline-danger py-0 px-1 ms-1" style="font-size:11px;" type="button" onclick="event.stopPropagation(); deleteOutagePackage('${pkg.id}')" title="Delete">
            <i class="bi bi-x-lg"></i>
          </button>
        </td>
      </tr>
    `);

    tr.on('click', function() {
      if (outageTapOrderActive) {
        handleOutageRowTap(pkg.id);
      }
    });

    tbody.append(tr);
  });
}

function openOutageEditModal(pkgId) {
  const pkg = outageSession.packages.find(p => p.id === pkgId);
  if (!pkg) return;

  $('#editOutagePkgId').val(pkg.id);
  $('#editOutageBarcode').val(pkg.barcode || '');
  $('#editOutageAddress').val(pkg.address || '');
  $('#editOutageUnit').val(pkg.unit || '');
  $('#editOutageZip').val(pkg.zip || '');
  $('#editOutageRecipient').val(pkg.recipient || '');
  $('#editOutageSeq').val(pkg.seq || '');

  const modalEl = document.getElementById('outageEditModal');
  if (modalEl) {
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    modal.show();
  }
}

function saveOutageEditModal() {
  const pkgId = $('#editOutagePkgId').val();
  const pkg = outageSession.packages.find(p => p.id === pkgId);
  if (!pkg) return;

  pkg.barcode = ($('#editOutageBarcode').val() || '').trim().toUpperCase();
  pkg.address = ($('#editOutageAddress').val() || '').trim();
  pkg.unit = ($('#editOutageUnit').val() || '').trim();
  pkg.zip = ($('#editOutageZip').val() || '').trim();
  pkg.recipient = ($('#editOutageRecipient').val() || '').trim();
  
  const seqVal = $('#editOutageSeq').val();
  pkg.seq = seqVal ? parseInt(seqVal, 10) : null;
  pkg.courier = detectCourier(pkg.barcode);

  saveOutageSession();
  renderOutageTable();

  const modalEl = document.getElementById('outageEditModal');
  if (modalEl) {
    const modal = bootstrap.Modal.getInstance(modalEl);
    if (modal) modal.hide();
  }

  showToast('Package details updated', 'ok');
}

function deleteCurrentOutageEditPackage() {
  const pkgId = $('#editOutagePkgId').val();
  deleteOutagePackage(pkgId);
  const modalEl = document.getElementById('outageEditModal');
  if (modalEl) {
    const modal = bootstrap.Modal.getInstance(modalEl);
    if (modal) modal.hide();
  }
}

function deleteOutagePackage(pkgId) {
  const idx = outageSession.packages.findIndex(p => p.id === pkgId);
  if (idx !== -1) {
    outageSession.packages.splice(idx, 1);
    saveOutageSession();
    renderOutageTable();
    showToast('Package removed from intake', '');
  }
}


// ==========================================================================
// Generate Tab: Scan-to-Regenerate Fast Camera Barcode Decoder
// ==========================================================================

let genScanning = false;
let genStream = null;
let genDetector = null;
let genZxingReader = null;
let currentGenScanTarget = 'barcodeNumber';
let currentGenScanMode = 'generate';
let genLastDecoded = '';
let genLastDecodedTime = 0;
let genTorchActive = false;
let genScanCallback = null;
let genModalBound = false;

function handleGenerateTabBarcodeCallback(trackingClean, details) {
  if (!trackingClean) return;
  const upper = String(trackingClean).toUpperCase().trim();
  if (currentGenScanTarget === 'qrInput') {
    $('#qrInput').val((details && details.raw) || trackingClean);
    $('#barcodeNumber').val(upper);
  } else {
    $('#barcodeNumber').val(upper);
    $('#qrInput').val(trackingClean);
  }
  if (details && details.combinedLabel !== undefined) {
    $('#generateStreetClientLabel').val(details.combinedLabel);
  }
  render();
  updateExportModal();
}
window.handleGenerateTabBarcodeCallback = handleGenerateTabBarcodeCallback;

function stopGenerateCameraTracksOnly() {
  genScanning = false;
  if (genZxingReader) {
    try { genZxingReader.reset(); } catch (e) {}
    genZxingReader = null;
  }
  if (genStream) {
    try { genStream.getTracks().forEach(t => t.stop()); } catch (e) {}
    genStream = null;
  }
  const video = document.getElementById('generateVideo');
  if (video) video.srcObject = null;
}

async function openGenerateScanner(targetInputId, onDecodeCallback, scanMode = 'generate') {
  currentGenScanTarget = targetInputId || 'barcodeNumber';
  currentGenScanMode = scanMode || 'generate';
  genScanCallback = typeof onDecodeCallback === 'function' ? onDecodeCallback : null;
  genLastDecoded = '';
  genLastDecodedTime = 0;
  genTorchActive = false;
  $('#genTorchBtn i').attr('class', 'bi bi-lightbulb');

  // Stop any other active camera stream first so mobile devices never block concurrent getUserMedia
  stopGenerateCameraTracksOnly();
  if (typeof preloadScanning !== 'undefined' && preloadScanning && typeof stopPreloadCamera === 'function') {
    stopPreloadCamera();
  }
  if (typeof outageScanning !== 'undefined' && outageScanning && typeof stopOutageCamera === 'function') {
    stopOutageCamera();
  }

  // Resume Web Audio if suspended
  try { getPreloadAudioContext(); } catch (e) {}

  // Show root-level CameraScannerModal (#generateScannerModal) over any active tab
  const modalEl = document.getElementById('generateScannerModal');
  if (modalEl) {
    modalEl.setAttribute('data-scan-mode', currentGenScanMode);
    if (!genModalBound) {
      genModalBound = true;
      modalEl.addEventListener('hidden.bs.modal', function () {
        stopGenerateCameraTracksOnly();
      });
    }
    if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
      bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
  } else {
    $('#generateScannerInline').slideDown(180);
  }

  const video = document.getElementById('generateVideo');
  const statusSpan = $('#generateScannerStatus');
  statusSpan.text('Initializing camera...');

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    statusSpan.text('Camera access not supported on this browser.');
    showToast('Camera access not supported on this browser', 'err');
    return;
  }

  try {
    genStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });
    if (video) {
      video.srcObject = genStream;
      await video.play();
    }

    const track = genStream.getVideoTracks()[0];
    if (track && track.getCapabilities && track.getCapabilities().torch) {
      $('#genTorchBtn').show();
    } else {
      $('#genTorchBtn').hide();
    }
  } catch (err) {
    statusSpan.text('Camera error: ' + (err.message || err.name));
    showToast('Camera permission denied or camera failed', 'err');
    return;
  }

  genDetector = await createFormatLockedBarcodeDetector(sharedScannerFormatMode);
  genZxingReader = !genDetector ? createFormatLockedZxingReader(sharedScannerFormatMode) : null;
  syncSharedScannerFilterPillsUI();

  genScanning = true;
  statusSpan.text(sharedScannerFormatMode === '2d' ? '2D Only · Point lens at PDF417 or QR...' : 'Point lens at barcode...');

  if (genDetector) {
    loopGenerateCamera();
  } else if (genZxingReader && video) {
    genZxingReader.decodeFromVideoElement(video, (result) => {
      if (!genScanning) return;
      if (result && result.getText()) {
        const text = result.getText();
        let fmtName = '';
        try {
          const rawFmt = result.getBarcodeFormat();
          fmtName = (rawFmt !== undefined && rawFmt !== null) ? String(rawFmt) : '';
        } catch (e) {}
        const validated = validateCameraScanWithSharedFilters(text, fmtName, 'genModalVfIgnoredToast');
        if (!validated) return;
        handleGenerateScanResult(text, fmtName);
      }
    });
  } else {
    statusSpan.text('No barcode decoder available in this browser.');
  }
}

async function loopGenerateCamera() {
  if (!genScanning) return;
  const video = document.getElementById('generateVideo');

  if (genDetector && video && video.readyState >= 2) {
    try {
      const codes = await genDetector.detect(video);
      if (codes && codes.length) {
        for (const c of codes) {
          if (c.rawValue) {
            const validated = validateCameraScanWithSharedFilters(c.rawValue, c.format || '', 'genModalVfIgnoredToast');
            if (!validated) continue;
            handleGenerateScanResult(c.rawValue, c.format || '');
            return;
          }
        }
      }
    } catch (e) {}
  }

  if (genScanning) {
    requestAnimationFrame(loopGenerateCamera);
  }
}

function closeGenerateScanner() {
  stopGenerateCameraTracksOnly();
  const modalEl = document.getElementById('generateScannerModal');
  if (modalEl && typeof bootstrap !== 'undefined' && bootstrap.Modal) {
    const inst = bootstrap.Modal.getInstance(modalEl);
    if (inst) inst.hide();
  }
  $('#generateScannerInline').slideUp(180);
}

async function toggleGenTorch() {
  if (!genStream) return;
  const track = genStream.getVideoTracks()[0];
  if (!track) return;
  try {
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.torch) {
      genTorchActive = !genTorchActive;
      await track.applyConstraints({ advanced: [{ torch: genTorchActive }] });
      $('#genTorchBtn i').attr('class', genTorchActive ? 'bi bi-lightbulb-fill text-warning' : 'bi bi-lightbulb');
    }
  } catch (e) {}
}

function handleGenerateScanResult(rawCode, format) {
  if (!rawCode || !genScanning) return;
  const now = Date.now();
  if (rawCode === genLastDecoded && (now - genLastDecodedTime) < 2000) {
    return;
  }
  genLastDecoded = rawCode;
  genLastDecodedTime = now;

  // 1. Audio Confirmation Beep & Haptic Pulse
  playPreloadAudio('success');
  if (navigator.vibrate) {
    try { navigator.vibrate([50]); } catch (e) {}
  }

  // 2. Automatically close camera viewfinder
  closeGenerateScanner();

  // 3. Parse 2D/1D shipping payload & enrich from active manifest
  const rawTrimmed = String(rawCode).trim();
  let trackingClean = rawTrimmed;
  let parsedStreet = '';
  let parsedClient = '';
  let parsedStopLabel = '';

  if (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.parseShippingBarcodePayload) {
    const parsed = StreetNormalizer.parseShippingBarcodePayload(rawTrimmed);
    if (parsed && parsed.trackingBarcode) trackingClean = parsed.trackingBarcode.trim();
    if (parsed && parsed.streetAddress) parsedStreet = parsed.streetAddress.trim();
    if (parsed && parsed.clientName) parsedClient = parsed.clientName.trim();
  } else if (typeof parseOutagePayload === 'function') {
    const parsed = parseOutagePayload(rawTrimmed);
    if (parsed && parsed.barcode) trackingClean = parsed.barcode.trim();
    if (parsed && parsed.address) parsedStreet = parsed.address.trim();
    if (parsed && parsed.recipient) parsedClient = parsed.recipient.trim();
  }

  // Cross-reference against active loaded manifest
  let matchedStopSeq = '';
  if (preloadSession && Array.isArray(preloadSession.packages) && trackingClean) {
    const match = preloadSession.packages.find(p =>
      String(p.barcode || '').toUpperCase().trim() === trackingClean.toUpperCase()
    );
    if (match) {
      parsedStreet = match.addressLine1 || match.normalizedStreet || match.cardAddress || parsedStreet;
      if (match.recipient && !parsedClient) parsedClient = match.recipient;
      const stopSeq = match.rawSeqLabel || match.seq;
      if (stopSeq && stopSeq !== '?') {
        matchedStopSeq = String(stopSeq);
        parsedStopLabel = 'Stop #' + matchedStopSeq + (parsedClient ? ' · ' + parsedClient : '');
      }
    }
  }
  if (!parsedStopLabel && parsedClient) parsedStopLabel = parsedClient;

  const combinedLabel = [parsedStreet, parsedClient && !parsedStopLabel.includes(parsedClient) ? parsedClient : ''].filter(Boolean).join(' - ');
  $('#generateStreetClientLabel').val(combinedLabel);
  $('#generateStopLabelHidden').val(parsedStopLabel);
  $('#generateClientNameHidden').val(parsedClient);

  if (matchedStopSeq) {
    $('#generateManifestMatchHint').text('Stop #' + matchedStopSeq + ' Matched').removeClass('d-none');
  } else {
    $('#generateManifestMatchHint').addClass('d-none');
  }

  if (genScanCallback) {
    const cb = genScanCallback;
    genScanCallback = null;
    try { cb(trackingClean, { street: parsedStreet, client: parsedClient, stopLabel: parsedStopLabel, combinedLabel, raw: rawTrimmed }); } catch (e) {}
  }
  updateExportModal();

  // 4. Auto-detect 2D vs 1D Symbology
  const fmtLower = String(format || '').toLowerCase();
  const isPureQrUrl = rawTrimmed.startsWith('http://') || rawTrimmed.startsWith('https://');
  const is2D = (fmtLower.includes('qr') || isPureQrUrl || (rawTrimmed.startsWith('{') && rawTrimmed.endsWith('}'))) &&
               currentGenScanTarget === 'qrInput';

  if (is2D) {
    switchGenerateMode('qr');
    $('#qrInput').val(rawTrimmed);
    $('#barcodeNumber').val(trackingClean.toUpperCase());
    generateQrCode();
    showToast(`Decoded 2D Code: ${trackingClean || rawTrimmed}`, 'ok');
  } else {
    switchGenerateMode('barcode');
    $('#barcodeNumber').val(trackingClean.toUpperCase());
    $('#qrInput').val(trackingClean);
    render();
    showToast(`Decoded: ${trackingClean.toUpperCase()}${parsedStreet ? ' • ' + parsedStreet : ''}`, 'ok');
  }
}

/* -------------------------------------------------- Dynamic Zones, Full-Screen Workspace, Historical Extraction & Spatial Slotting -------------------------------------------------- */

let rzCurrentTab = 'builder'; // 'builder' | 'memory' | 'drivers'
let rzSelectedSource = 'active'; // 'active' | 'all_saved' | sessionId
let rzUnassignedOnly = true;
let rzCachedHistoryMap = new Map(); // sessionId -> snapshot with packages
let rzExpandedZoneIds = new Set(['zone_a', 'zone_b', 'zone_c']);

function getZoneShortTag(z, idx) {
  if (!z) return '?';
  if (z.shortLabel) return z.shortLabel;
  const m = String(z.name || '').match(/^Zone\s+([A-Z0-9]{1,3})$/i);
  if (m) return m[1].toUpperCase();
  return String(z.name || String.fromCharCode(65 + (idx || 0))).slice(0, 3).toUpperCase();
}

function getActiveZonesShortSummary() {
  if (preloadActiveZoneIds.size === 0) return 'Zones';
  ensureActiveZoneConfig(false);
  const tags = Array.from(preloadActiveZoneIds).map(id => {
    if (id === 'unassigned') return 'Unassigned';
    const idx = (preloadZoneConfig.zones || []).findIndex(z => z.id === id);
    const z = idx >= 0 ? preloadZoneConfig.zones[idx] : null;
    return z ? getZoneShortTag(z, idx) : id;
  });
  return 'Zones: ' + tags.join(', ');
}

function renderZoneFilterChips() {
  ensureActiveZoneConfig(false);
  const btn = $('#manifestZonesDropdownBtn');
  const lbl = $('#manifestZonesPillLabel');
  const menu = $('#manifestZonesDropdownMenu');
  if (!btn.length || !menu.length) return;

  const isFiltered = preloadActiveZoneIds.size > 0;
  btn.toggleClass('zone-active', isFiltered);
  lbl.text(getActiveZonesShortSummary());

  const pkgs = (preloadSession && Array.isArray(preloadSession.packages)) ? preloadSession.packages : [];
  const zones = preloadZoneConfig.zones || [];
  const unassignedCount = pkgs.filter(p => !p.assignedZoneId || p.assignedZoneId === 'unassigned').length;
  const remId = getActiveRemainderZoneId();

  let html = '<div class="px-2 py-1 text-uppercase fw-bold text-muted" style="font-size:10px; letter-spacing:0.04em;">Filter View by Zone</div>';
  html += '<button type="button" class="dropdown-item rounded-2 d-flex align-items-center justify-content-between py-1.5 px-2 ' + (!isFiltered ? 'fw-bold bg-light' : '') + '" onclick="toggleZoneFilterChip(\'all\')">' +
    '<span>All Zones</span><span class="badge bg-secondary-subtle text-dark">' + pkgs.length + '</span></button>';

  zones.forEach((z) => {
    const cnt = pkgs.filter(p => p.assignedZoneId === z.id).length;
    const active = preloadActiveZoneIds.has(z.id);
    const drv = z.driverName ? ' · ' + escapeHtml(z.driverName) : '';
    const remTag = (remId === z.id) ? ' <span class="badge bg-warning-subtle text-warning-emphasis border" style="font-size:9px;">Rem</span>' : '';
    html += '<button type="button" class="dropdown-item rounded-2 d-flex align-items-center justify-content-between py-1.5 px-2 mt-0.5 ' + (active ? 'fw-bold bg-primary-subtle text-primary' : '') + '" onclick="toggleZoneFilterChip(\'' + z.id + '\')">' +
      '<span class="d-flex align-items-center gap-1.5 text-truncate">' +
        '<span style="width:9px;height:9px;border-radius:50%;background:' + z.color + ';flex-shrink:0;"></span>' +
        '<span class="text-truncate">' + escapeHtml(z.name) + drv + '</span>' + remTag +
      '</span>' +
      '<span class="badge bg-light text-dark border ms-1">' + cnt + '</span>' +
    '</button>';
  });

  if (unassignedCount > 0 || preloadActiveZoneIds.has('unassigned')) {
    const uAct = preloadActiveZoneIds.has('unassigned');
    html += '<button type="button" class="dropdown-item rounded-2 d-flex align-items-center justify-content-between py-1.5 px-2 mt-0.5 ' + (uAct ? 'fw-bold bg-warning-subtle text-dark' : '') + '" onclick="toggleZoneFilterChip(\'unassigned\')">' +
      '<span>Unassigned</span><span class="badge bg-warning-subtle text-warning-emphasis">' + unassignedCount + '</span></button>';
  }

  html += '<hr class="dropdown-divider my-1.5">';
  html += '<button type="button" class="dropdown-item rounded-2 py-1.5 px-2 fw-bold text-primary d-flex align-items-center gap-1.5" onclick="openRouteZonesWorkspace()">' +
    '<i class="bi bi-sliders2"></i><span>Route Zones &amp; Streets...</span></button>';

  menu.html(html);
}

function renderAuditZoneCheckboxes() {
  ensureActiveZoneConfig(false);
  const wrap = $('#auditZoneCheckboxesContainer');
  if (!wrap.length) return;

  const pkgs = (preloadSession && Array.isArray(preloadSession.packages)) ? preloadSession.packages : [];
  const zones = preloadZoneConfig.zones || [];
  const unassignedCount = pkgs.filter(p => !p.assignedZoneId || p.assignedZoneId === 'unassigned').length;
  const allChecked = preloadActiveZoneIds.size === 0;
  const remId = getActiveRemainderZoneId();

  let html = '<label class="audit-zone-check-pill ' + (allChecked ? 'is-checked' : '') + '">' +
    '<input type="checkbox" class="form-check-input mt-0" ' + (allChecked ? 'checked' : '') + ' onchange="onAuditZoneCheckboxToggle(\'all\', this.checked)">' +
    '<span>All Zones (' + pkgs.length + ')</span></label>';

  zones.forEach(z => {
    const cnt = pkgs.filter(p => p.assignedZoneId === z.id).length;
    const checked = preloadActiveZoneIds.has(z.id);
    const drv = z.driverName ? ' · ' + escapeHtml(z.driverName) : '';
    const rem = remId === z.id ? ' [Rem]' : '';
    html += '<label class="audit-zone-check-pill ' + (checked ? 'is-checked' : '') + '">' +
      '<input type="checkbox" class="form-check-input mt-0" ' + (checked ? 'checked' : '') + ' onchange="onAuditZoneCheckboxToggle(\'' + z.id + '\', this.checked)">' +
      '<span style="width:8px;height:8px;border-radius:50%;background:' + z.color + ';display:inline-block;"></span>' +
      '<span>' + escapeHtml(z.name + rem) + drv + ' (' + cnt + ')</span></label>';
  });

  if (unassignedCount > 0 || preloadActiveZoneIds.has('unassigned')) {
    const uChecked = preloadActiveZoneIds.has('unassigned');
    html += '<label class="audit-zone-check-pill ' + (uChecked ? 'is-checked' : '') + '">' +
      '<input type="checkbox" class="form-check-input mt-0" ' + (uChecked ? 'checked' : '') + ' onchange="onAuditZoneCheckboxToggle(\'unassigned\', this.checked)">' +
      '<span>Unassigned (' + unassignedCount + ')</span></label>';
  }

  wrap.html(html);
}

function onAuditZoneCheckboxToggle(zoneId) {
  if (zoneId === 'all') {
    preloadActiveZoneIds.clear();
  } else {
    if (preloadActiveZoneIds.has(zoneId)) preloadActiveZoneIds.delete(zoneId);
    else preloadActiveZoneIds.add(zoneId);
  }
  savePreloadSession();
  renderZoneFilterChips();
  renderAuditZoneCheckboxes();
  updatePreloadMetrics();
  renderPreloadTable();

  // Apply smart provenance default when toggling between All Zones vs Specific Zone(s)
  const hasZoneSelection = preloadActiveZoneIds.size > 0;
  const smartSource = (hasZoneSelection || currentAuditTarget === 'circuit' || currentAuditTarget === 'roadwarrior' || currentAuditTarget === 'xlsx')
    ? 'all_scanned'
    : 'local_only';
  setAuditSourceMode(smartSource, true);
  refreshPreExportAuditUI();
}

function copyPackageBarcode(barcode) {
  const val = String(barcode || '').trim();
  if (!val) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(val).then(() => {
      showToast('Copied: ' + val, 'ok');
    }).catch(() => fallbackCopyText(val));
  } else {
    fallbackCopyText(val);
  }
}

function fallbackCopyText(val) {
  try {
    const ta = document.createElement('textarea');
    ta.value = val;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('Copied: ' + val, 'ok');
  } catch (e) {}
}

function toggleZoneFilterChip(zoneId) {
  if (zoneId === 'all') {
    preloadActiveZoneIds.clear();
  } else {
    if (preloadActiveZoneIds.has(zoneId)) preloadActiveZoneIds.delete(zoneId);
    else preloadActiveZoneIds.add(zoneId);
  }
  savePreloadSession();
  renderZoneFilterChips();
  updatePreloadMetrics();
  renderPreloadTable();
}

function pulseRzSavedBadge(label) {
  const pill = $('#rzSavedBadge');
  $('#rzSavedBadgeText').text(label || 'Saved');
  pill.addClass('is-pulsing');
  setTimeout(() => pill.removeClass('is-pulsing'), 320);
}

async function openRouteZonesWorkspace() {
  ensureActiveZoneConfig(true);
  applySpatialSlottingToSession();

  const ws = document.getElementById('routeZonesWorkspace');
  if (!ws) return;
  ws.style.display = 'flex';
  ws.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';

  // Reset range inputs safely on open
  $('#rzRangeStart').val('');
  $('#rzRangeEnd').val('');
  rzSelectedSource = (preloadSession && preloadSession.active && Array.isArray(preloadSession.packages) && preloadSession.packages.length)
    ? 'active'
    : 'all_saved';

  await populateRzManifestSourceSelect();
  populateRzZoneDropdowns();
  renderAllRzWorkspaceSections();
}

function closeRouteZonesWorkspace() {
  const ws = document.getElementById('routeZonesWorkspace');
  if (ws) {
    ws.style.display = 'none';
    ws.setAttribute('aria-hidden', 'true');
  }
  document.body.style.overflow = '';
  renderZoneFilterChips();
  updatePreloadMetrics();
  renderPreloadTable();
}

function switchRzWorkspaceTab(tabName) {
  rzCurrentTab = ['builder', 'memory', 'drivers'].includes(tabName) ? tabName : 'builder';
  $('.rz-subnav-tab').removeClass('active');
  $('.rz-pane').removeClass('is-active');

  // Always refresh all sections directly from live preloadZoneConfig when switching tabs
  renderAllRzWorkspaceSections();

  if (rzCurrentTab === 'memory') {
    $('#rzTabBtnMemory').addClass('active');
    $('#rzPaneMemory').addClass('is-active');
  } else if (rzCurrentTab === 'drivers') {
    $('#rzTabBtnDrivers').addClass('active');
    $('#rzPaneDrivers').addClass('is-active');
  } else {
    $('#rzTabBtnBuilder').addClass('active');
    $('#rzPaneBuilder').addClass('is-active');
  }
}

async function populateRzManifestSourceSelect() {
  const sel = $('#rzSourceSelect');
  if (!sel.length) return;

  rzCachedHistoryMap.clear();
  try {
    const localHistory = await idbGetAllHistory();
    (localHistory || []).forEach(snap => {
      if (snap && snap.sessionId) {
        rzCachedHistoryMap.set(snap.sessionId, snap);
      }
    });
  } catch (e) {}

  (acedAuthState.cloudHistory || []).forEach(cSnap => {
    if (cSnap && cSnap.sessionId && !rzCachedHistoryMap.has(cSnap.sessionId)) {
      rzCachedHistoryMap.set(cSnap.sessionId, Object.assign({ cloudOnly: true }, cSnap));
    }
  });

  const activeCount = (preloadSession && Array.isArray(preloadSession.packages)) ? preloadSession.packages.length : 0;
  let optionsHtml = '<option value="active">Active Manifest (Today)' + (activeCount ? ' • ' + activeCount + ' pkgs' : ' • Empty') + '</option>';

  const sortedSnaps = Array.from(rzCachedHistoryMap.values())
    .filter(s => !(preloadSession && preloadSession.sessionId && s.sessionId === preloadSession.sessionId))
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime());

  sortedSnaps.forEach(snap => {
    const dt = new Date(snap.updatedAt || snap.createdAt || Date.now());
    const dateLbl = dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
    const cnt = Number(snap.totalCount || (snap.packages && snap.packages.length) || 0);
    const title = snap.routeName || snap.filename || 'Manifest';
    optionsHtml += '<option value="' + escapeHtml(snap.sessionId) + '">' +
      escapeHtml(dateLbl + ' — ' + title + ' • ' + cnt + ' pkgs') + '</option>';
  });

  if (sortedSnaps.length > 0 || activeCount > 0) {
    optionsHtml += '<option value="all_saved">All Saved Manifests (Combined Street Pool)</option>';
  }

  if (rzSelectedSource !== 'active' && rzSelectedSource !== 'all_saved' && !rzCachedHistoryMap.has(rzSelectedSource)) {
    rzSelectedSource = 'active';
  }
  sel.html(optionsHtml);
  sel.val(rzSelectedSource);
}

function populateRzZoneDropdowns() {
  ensureActiveZoneConfig(false);
  const zones = preloadZoneConfig.zones || [];
  if (!zones.length) return;

  const prevRangeTarget = $('#rzRangeTargetZone').val();
  const prevInvTarget = $('#rzInverseTargetZone').val();

  const optsHtml = zones.map(z =>
    '<option value="' + escapeHtml(z.id) + '">' +
      escapeHtml(z.name) + (z.driverName ? ' (' + escapeHtml(z.driverName) + ')' : '') +
    '</option>'
  ).join('');

  const rangeSel = $('#rzRangeTargetZone');
  rangeSel.html(optsHtml);
  if (prevRangeTarget && zones.some(z => z.id === prevRangeTarget)) {
    rangeSel.val(prevRangeTarget);
  } else {
    rangeSel.val(zones[0].id); // Always default to zones[0].id (never blank!)
  }

  const invSel = $('#rzInverseTargetZone');
  invSel.html(optsHtml);
  if (prevInvTarget && zones.some(z => z.id === prevInvTarget)) {
    invSel.val(prevInvTarget);
  } else {
    // Default inverse target to Zone B if available, else zones[0]
    const defaultInv = zones[1] ? zones[1].id : zones[0].id;
    invSel.val(defaultInv);
  }
}

async function onRzManifestSourceChange(newSource) {
  rzSelectedSource = newSource || 'active';

  // Safety Reset: ALWAYS clear Start and End range inputs when switching manifest source
  $('#rzRangeStart').val('');
  $('#rzRangeEnd').val('');

  // Fetch cloud snapshot packages on demand if user picked a cloud-only historical session
  if (rzSelectedSource !== 'active' && rzSelectedSource !== 'all_saved') {
    const snap = rzCachedHistoryMap.get(rzSelectedSource);
    if (snap && (!Array.isArray(snap.packages) || !snap.packages.length)) {
      try {
        showToast('Loading historical manifest stops...', '');
        const resp = await fetch(getApiBasePath() + '/session/' + encodeURIComponent(rzSelectedSource), {
          method: 'GET',
          headers: { 'x-aced-device-id': getOrCreateGuestDeviceId() },
          credentials: 'same-origin'
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.ok && data.session && Array.isArray(data.session.packages)) {
            rzCachedHistoryMap.set(rzSelectedSource, data.session);
          }
        }
      } catch (e) {}
    }
  }

  renderRzBuilderPane();
}

function getPackagesForSelectedRzSource() {
  if (rzSelectedSource === 'active') {
    return (preloadSession && Array.isArray(preloadSession.packages)) ? preloadSession.packages : [];
  }
  if (rzSelectedSource !== 'all_saved') {
    const snap = rzCachedHistoryMap.get(rzSelectedSource);
    return (snap && Array.isArray(snap.packages)) ? snap.packages : [];
  }
  return [];
}

function normalizeZoneStreetKey(rawStreet) {
  const s = String(rawStreet || '').trim();
  if (!s) return '';
  if (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.normalizeStreetAddress) {
    const parsed = StreetNormalizer.normalizeStreetAddress(s);
    if (parsed && parsed.normalizedStreet) {
      return parsed.normalizedStreet.trim().toUpperCase();
    }
  }
  return s.toUpperCase();
}

function getStopRangeNumber(pkg) {
  if (!pkg || typeof pkg !== 'object') return null;

  const rawLabel = String(pkg.rawSeqLabel ?? pkg.seq ?? pkg.seqNo ?? '').trim();
  const cleanLabel = rawLabel.replace(/^#+\s*/, '').trim();

  // 1. Check pkg.baseStopNum first
  if (Number.isFinite(pkg.baseStopNum)) {
    const baseStop = Math.trunc(pkg.baseStopNum);
    const numSeq = Number.isFinite(pkg.numericSeq) ? pkg.numericSeq : baseStop;
    return {
      baseStop,
      numericStop: numSeq,
      rawLabel: cleanLabel || String(baseStop)
    };
  }

  // 2. Check pkg.numericSeq next
  if (Number.isFinite(pkg.numericSeq)) {
    const baseStop = Math.trunc(pkg.numericSeq);
    return {
      baseStop,
      numericStop: pkg.numericSeq,
      rawLabel: cleanLabel || String(pkg.numericSeq)
    };
  }

  // 3. Parse rawSeqLabel / seq by stripping '#' and non-numeric prefixes (e.g. "#327.10" -> 327.10, baseStop 327)
  if (!rawLabel || rawLabel === '?' || rawLabel === '--') return null;
  const stripped = rawLabel.replace(/^[^0-9]+/, '');
  const match = stripped.match(/^(\d+)(?:\.(\d+))?/);
  if (!match) return null;

  const baseStop = parseInt(match[1], 10);
  if (!Number.isFinite(baseStop)) return null;
  const subStop = match[2] ? parseInt(match[2], 10) : 0;
  const numericStop = baseStop + (Number.isFinite(subStop) ? (subStop / 10000) : 0);

  return {
    baseStop,
    numericStop,
    rawLabel: cleanLabel || (match[2] ? (match[1] + '.' + match[2]) : match[1])
  };
}

function findDirectZoneForStreet(normStreet) {
  const key = normalizeZoneStreetKey(normStreet);
  if (!key) return null;
  const zones = (preloadZoneConfig && preloadZoneConfig.zones) || [];
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (Array.isArray(z.streets) && z.streets.some(st => normalizeZoneStreetKey(st) === key)) {
      return z;
    }
  }
  return null;
}

function formatInlineStopBadges(stopEntries) {
  if (!stopEntries || !stopEntries.length) return '';
  const uniqueLabels = [];
  const seen = new Set();
  stopEntries.forEach(e => {
    if (!seen.has(e.label)) {
      seen.add(e.label);
      uniqueLabels.push(e);
    }
  });
  if (uniqueLabels.length <= 3) {
    return uniqueLabels.map(u => '#' + u.label).join(', ');
  }
  const firstLbl = uniqueLabels[0].label;
  const lastLbl = uniqueLabels[uniqueLabels.length - 1].label;
  return '#' + firstLbl + '–#' + lastLbl + ' (' + uniqueLabels.length + ')';
}

function extractUniqueStreetEntriesForCurrentSource() {
  ensureActiveZoneConfig(false);

  if (rzSelectedSource === 'all_saved') {
    // Combined Mode: Aggregate unique streets across active + all saved sessions with manifest frequency
    const streetMap = new Map();
    const sourcesToScan = [];
    if (preloadSession && Array.isArray(preloadSession.packages) && preloadSession.packages.length) {
      sourcesToScan.push({ id: preloadSession.sessionId || 'active_now', packages: preloadSession.packages });
    }
    rzCachedHistoryMap.forEach((snap, sId) => {
      if (snap && Array.isArray(snap.packages) && snap.packages.length) {
        if (!preloadSession || sId !== preloadSession.sessionId) {
          sourcesToScan.push({ id: sId, packages: snap.packages });
        }
      }
    });

    sourcesToScan.forEach(src => {
      src.packages.forEach(p => {
        const addr = p.addressLine1 || p.primaryAddr || p.address || '';
        const norm = normalizeZoneStreetKey(p.normalizedStreet || addr);
        if (!norm) return;
        if (!streetMap.has(norm)) {
          streetMap.set(norm, { street: norm, manifestIds: new Set(), totalPkgs: 0, baseStops: [], stopNums: [], stopEntries: [], earliestStop: Infinity });
        }
        const rec = streetMap.get(norm);
        rec.manifestIds.add(src.id);
        rec.totalPkgs += 1;
      });
    });

    return Array.from(streetMap.values()).sort((a, b) => {
      const freqDiff = b.manifestIds.size - a.manifestIds.size;
      if (freqDiff !== 0) return freqDiff;
      return a.street.localeCompare(b.street);
    });
  }

  // Single Manifest Mode (Active Manifest OR Individual Historical Manifest)
  // Never skip any package regardless of assignedViaRemainder or existing zoneId
  const pkgs = getPackagesForSelectedRzSource();
  const streetMap = new Map();

  pkgs.forEach((p, idx) => {
    const addr = p.addressLine1 || p.primaryAddr || p.address || '';
    const norm = normalizeZoneStreetKey(p.normalizedStreet || addr);
    if (!norm) return;

    const stopInfo = getStopRangeNumber(p);
    const num = stopInfo ? stopInfo.numericStop : Infinity;

    if (!streetMap.has(norm)) {
      streetMap.set(norm, {
        street: norm,
        totalPkgs: 0,
        earliestStop: num,
        firstIndex: idx,
        baseStops: [],
        stopNums: [],
        stopEntries: []
      });
    }
    const rec = streetMap.get(norm);
    rec.totalPkgs += 1;
    if (num < rec.earliestStop) rec.earliestStop = num;
    if (stopInfo) {
      rec.baseStops.push(stopInfo.baseStop);
      rec.stopNums.push(stopInfo.numericStop);
      rec.stopEntries.push({
        num: stopInfo.numericStop,
        baseStop: stopInfo.baseStop,
        label: stopInfo.rawLabel
      });
    }
  });

  const arr = Array.from(streetMap.values());
  arr.forEach(r => {
    r.stopEntries.sort((a, b) => a.num - b.num);
  });

  // Sort strictly by earliest stop number in that manifest (preserving route order)
  arr.sort((a, b) => {
    if (a.earliestStop !== b.earliestStop) return a.earliestStop - b.earliestStop;
    return a.firstIndex - b.firstIndex;
  });
  return arr;
}

function getParsedRzRangeBounds() {
  if (rzSelectedSource === 'all_saved') return null;
  const rawStart = String($('#rzRangeStart').val() || '').trim().replace(/^#+\s*/, '');
  const rawEnd = String($('#rzRangeEnd').val() || '').trim().replace(/^#+\s*/, '');
  if (rawStart === '' || rawEnd === '') return null;
  const s = parseFloat(rawStart);
  const e = parseFloat(rawEnd);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
  const minRaw = Math.min(s, e);
  const maxRaw = Math.max(s, e);
  return {
    startNum: Math.trunc(minRaw),
    endNum: Math.trunc(maxRaw),
    minS: Math.trunc(minRaw),
    maxS: Math.trunc(maxRaw)
  };
}

function doesStreetEntryMatchRange(entry, bounds) {
  if (!bounds || !entry) return false;
  if (Array.isArray(entry.baseStops) && entry.baseStops.length > 0) {
    return entry.baseStops.some(baseStop => baseStop >= bounds.startNum && baseStop <= bounds.endNum);
  }
  if (Array.isArray(entry.stopNums) && entry.stopNums.length > 0) {
    return entry.stopNums.some(n => Math.trunc(n) >= bounds.startNum && Math.trunc(n) <= bounds.endNum);
  }
  return false;
}

function onRzRangePreviewInput() {
  updateRzRangeButtonPreview();
  renderRzStreetChecklist();
}

function updateRzRangeButtonPreview() {
  const bounds = getParsedRzRangeBounds();
  const btn = $('#rzRangeCaptureBtn');
  const badge = $('#rzRangeMatchPreviewBadge');
  if (!bounds) {
    btn.text('Capture Streets').removeClass('disabled');
    badge.addClass('d-none');
    return;
  }
  const zones = (preloadZoneConfig && preloadZoneConfig.zones) || [];
  const targetId = $('#rzRangeTargetZone').val() || (zones[0] && zones[0].id);
  const targetZone = zones.find(z => z.id === targetId) || zones[0];
  const targetName = targetZone ? targetZone.name : 'Zone';

  const allEntries = extractUniqueStreetEntriesForCurrentSource();
  const matched = allEntries.filter(e => doesStreetEntryMatchRange(e, bounds));
  if (matched.length === 0) {
    btn.text('No Stops in Range');
    badge.text('0 streets in #' + bounds.startNum + '–#' + bounds.endNum).removeClass('d-none');
  } else {
    btn.text('Capture ' + matched.length + ' Street' + (matched.length === 1 ? '' : 's') + ' → ' + targetName);
    badge.text(matched.length + ' street' + (matched.length === 1 ? '' : 's') + ' in #' + bounds.startNum + '–#' + bounds.endNum).removeClass('d-none');
  }
}

function toggleRzUnassignedOnly() {
  rzUnassignedOnly = !rzUnassignedOnly;
  $('#rzUnassignedOnlyBtn').toggleClass('active', rzUnassignedOnly);
  renderRzStreetChecklist();
}

function renderRzBuilderPane() {
  ensureActiveZoneConfig(false);
  const isCombined = rzSelectedSource === 'all_saved';
  $('#rzRangeCaptureCard').toggleClass('d-none', isCombined);
  $('#rzCombinedModeHint').toggleClass('d-none', !isCombined);

  const allEntries = extractUniqueStreetEntriesForCurrentSource();
  $('#rzSourceMetaBadge').text(allEntries.length + ' unique street' + (allEntries.length === 1 ? '' : 's'));

  const zones = (preloadZoneConfig && preloadZoneConfig.zones) || [];
  const remZoneId = getActiveRemainderZoneId();
  const remZoneObj = remZoneId ? zones.find(z => z.id === remZoneId) : null;

  // Inverse Selection Card (Active Manifest when unassigned streets remain OR Remainder is active)
  const unassignedActiveEntries = rzSelectedSource === 'active'
    ? allEntries.filter(e => !findDirectZoneForStreet(e.street))
    : [];

  if (rzSelectedSource === 'active' && (unassignedActiveEntries.length > 0 || remZoneObj)) {
    $('#rzRemainingStreetsCount').text(unassignedActiveEntries.length);
    $('#rzInverseAssignCard').removeClass('d-none');
    if (remZoneObj) {
      $('#rzActiveRemainderPill').text('Remainder: ' + remZoneObj.name).removeClass('d-none');
      $('#rzClearRemainderBtn').removeClass('d-none');
    } else {
      $('#rzActiveRemainderPill').addClass('d-none');
      $('#rzClearRemainderBtn').addClass('d-none');
    }
  } else {
    $('#rzInverseAssignCard').addClass('d-none');
  }

  updateRzRangeButtonPreview();
  renderRzStreetChecklist(allEntries);
}

function renderRzStreetChecklist(precomputedEntries) {
  const container = $('#rzStreetChecklistContainer');
  if (!container.length) return;

  const entries = Array.isArray(precomputedEntries) ? precomputedEntries : extractUniqueStreetEntriesForCurrentSource();
  const search = ($('#rzStreetSearchInput').val() || '').trim().toLowerCase();
  const bounds = getParsedRzRangeBounds();
  const zones = (preloadZoneConfig && preloadZoneConfig.zones) || [];
  const remZoneId = getActiveRemainderZoneId();
  const remZoneObj = remZoneId ? zones.find(z => z.id === remZoneId) : null;

  const filtered = entries.filter(entry => {
    const directZone = findDirectZoneForStreet(entry.street);
    if (rzUnassignedOnly && directZone) return false;
    if (search) {
      const stopTxt = formatInlineStopBadges(entry.stopEntries).toLowerCase();
      if (!entry.street.toLowerCase().includes(search) && !stopTxt.includes(search)) return false;
    }
    return true;
  });

  if (!entries.length) {
    const emptyHint = rzSelectedSource === 'active'
      ? 'No active manifest loaded yet. Upload a manifest or switch Manifest Source above to saved history.'
      : 'No streets found in the selected manifest source.';
    container.html('<div class="text-center py-4 px-3 text-muted small">' + escapeHtml(emptyHint) + '</div>');
    return;
  }

  if (!filtered.length) {
    container.html('<div class="text-center py-4 px-3 text-muted small">' +
      (rzUnassignedOnly ? 'All streets in this view are assigned to a Zone! Tap "Unassigned Only" above to view all streets.' : 'No streets match your search.') +
    '</div>');
    return;
  }

  const rowsHtml = filtered.map(entry => {
    const directZone = findDirectZoneForStreet(entry.street);
    const inRange = doesStreetEntryMatchRange(entry, bounds);

    let metaHtml = '';
    if (rzSelectedSource === 'all_saved') {
      const mCnt = entry.manifestIds ? entry.manifestIds.size : 1;
      metaHtml += '<span class="rz-stop-badge">Seen in ' + mCnt + ' manifest' + (mCnt === 1 ? '' : 's') + '</span>';
      metaHtml += '<span class="rz-pkg-count">' + entry.totalPkgs + ' total pkgs</span>';
    } else {
      const stopBadgeTxt = formatInlineStopBadges(entry.stopEntries);
      if (stopBadgeTxt) {
        metaHtml += '<span class="rz-stop-badge">' + escapeHtml(stopBadgeTxt) + '</span>';
      }
      metaHtml += '<span class="rz-pkg-count">' + entry.totalPkgs + ' pkg' + (entry.totalPkgs === 1 ? '' : 's') + '</span>';
    }

    if (inRange) {
      metaHtml += '<span class="badge bg-warning text-dark" style="font-size:9.5px;">In Range</span>';
    }

    if (directZone) {
      metaHtml += '<span class="pkg-zone-pill" style="border-color:' + directZone.color + '55;color:' + directZone.color + ';">' + escapeHtml(directZone.name) + '</span>';
    } else if (rzSelectedSource === 'active' && remZoneObj) {
      metaHtml += '<span class="pkg-zone-pill" style="border-color:' + remZoneObj.color + '55;color:' + remZoneObj.color + ';">Remainder → ' + escapeHtml(remZoneObj.name) + '</span>';
    }

    const safeStreetJs = entry.street.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const zoneBtnsHtml = zones.map((z, zIdx) => {
      const tag = getZoneShortTag(z, zIdx);
      const isCurr = directZone && directZone.id === z.id;
      const btnStyle = isCurr
        ? 'background:' + z.color + ';border-color:' + z.color + ';color:#fff;'
        : 'border-color:' + z.color + '66;color:' + z.color + ';';
      return '<button type="button" class="rz-zone-tap-btn ' + (isCurr ? 'is-assigned' : '') + '" style="' + btnStyle + '" onclick="assignSingleStreetToZone(\'' + safeStreetJs + '\', \'' + z.id + '\')" title="Assign to ' + escapeHtml(z.name) + '">' +
        escapeHtml(tag) + '</button>';
    }).join('');

    return '<div class="rz-street-row ' + (inRange ? 'is-range-match' : '') + '">' +
      '<div class="rz-street-info">' +
        '<div class="rz-street-name">' + escapeHtml(entry.street) + '</div>' +
        '<div class="rz-street-sub">' + metaHtml + '</div>' +
      '</div>' +
      '<div class="rz-quick-btns">' + zoneBtnsHtml + '</div>' +
    '</div>';
  }).join('');

  container.html(rowsHtml);
}

/**
 * Immutable helper: moves `orderedStreets` out of any other zone's `streets` array
 * and appends them (deduplicated, in manifest route order) into `targetZoneId`.
 */
function moveStreetsToZoneImmutable(baseCfg, orderedStreets, targetZoneId) {
  const cfg = (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.ensureZoneConfig)
    ? StreetNormalizer.ensureZoneConfig(baseCfg)
    : JSON.parse(JSON.stringify(baseCfg || DEFAULT_ZONE_CONFIG));

  const incomingOrdered = [];
  const incomingSet = new Set();
  (Array.isArray(orderedStreets) ? orderedStreets : []).forEach(st => {
    const norm = normalizeZoneStreetKey(st);
    if (norm && !incomingSet.has(norm)) {
      incomingSet.add(norm);
      incomingOrdered.push(norm);
    }
  });

  if (!incomingOrdered.length) {
    return { nextConfig: cfg, movedOrAddedCount: 0, targetZone: cfg.zones.find(z => z.id === targetZoneId) || null };
  }

  let movedOrAddedCount = 0;
  let updatedTargetZone = null;

  const nextZones = (cfg.zones || []).map(z => {
    const existingNorm = [];
    const seenExisting = new Set();
    (Array.isArray(z.streets) ? z.streets : []).forEach(st => {
      const n = normalizeZoneStreetKey(st);
      if (n && !seenExisting.has(n)) {
        seenExisting.add(n);
        existingNorm.push(n);
      }
    });

    if (z.id !== targetZoneId) {
      // Remove captured streets from every OTHER zone so recapturing cleanly transfers ownership
      const filtered = existingNorm.filter(st => !incomingSet.has(st));
      return Object.assign({}, z, { streets: filtered });
    }

    // Target zone: retain existing streets in order, then append newly captured streets in route order
    const merged = existingNorm.slice();
    incomingOrdered.forEach(st => {
      if (!seenExisting.has(st)) {
        seenExisting.add(st);
        merged.push(st);
        movedOrAddedCount += 1;
      }
    });
    const nextTarget = Object.assign({}, z, { streets: merged });
    updatedTargetZone = nextTarget;
    return nextTarget;
  });

  return {
    nextConfig: Object.assign({}, cfg, { zones: nextZones }),
    movedOrAddedCount,
    capturedCount: incomingOrdered.length,
    targetZone: updatedTargetZone
  };
}

/**
 * Immutable helper: sets `isRemainderZone: z.id === remainderZoneId` across all zones
 * (or clears `isRemainderZone: false` on every zone when `remainderZoneId` is empty/null).
 */
function setExclusiveRemainderZoneImmutable(baseCfg, remainderZoneId) {
  const cfg = (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.ensureZoneConfig)
    ? StreetNormalizer.ensureZoneConfig(baseCfg)
    : JSON.parse(JSON.stringify(baseCfg || DEFAULT_ZONE_CONFIG));

  const activeId = remainderZoneId ? String(remainderZoneId) : '';
  const nextZones = (cfg.zones || []).map(z => Object.assign({}, z, {
    isRemainderZone: Boolean(activeId) && z.id === activeId
  }));
  return Object.assign({}, cfg, { zones: nextZones });
}

function commitZoneConfigUpdate(nextCfg, toastMsg) {
  preloadZoneConfig = (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.ensureZoneConfig)
    ? StreetNormalizer.ensureZoneConfig(nextCfg)
    : JSON.parse(JSON.stringify(nextCfg));

  if (preloadSession && preloadSession.sessionRemainderZoneId !== undefined) {
    delete preloadSession.sessionRemainderZoneId;
  }

  saveZonesAndRefresh(toastMsg);
}

function assignSingleStreetToZone(streetNorm, targetZoneId) {
  ensureActiveZoneConfig(false);
  const norm = normalizeZoneStreetKey(streetNorm);
  if (!norm) return;

  const zones = preloadZoneConfig.zones || [];
  if (!zones.some(z => z.id === targetZoneId)) {
    showToast('Select a valid target zone', 'warn');
    return;
  }

  const res = moveStreetsToZoneImmutable(preloadZoneConfig, [norm], targetZoneId);
  rzExpandedZoneIds.add(targetZoneId);
  const targetName = res.targetZone ? res.targetZone.name : 'Zone';
  const totalCnt = (res.targetZone && res.targetZone.streets) ? res.targetZone.streets.length : 0;
  commitZoneConfigUpdate(res.nextConfig, 'Saved ' + norm + ' to ' + targetName + ' (' + totalCnt + ' total)');
}

function captureStreetsFromStopRange() {
  ensureActiveZoneConfig(true);
  if (rzSelectedSource === 'all_saved') {
    showToast('Select a single manifest first to capture by stop range', 'warn');
    return;
  }

  const bounds = getParsedRzRangeBounds();
  if (!bounds) {
    showToast('Enter valid Start # and End # stop numbers first', 'warn');
    return;
  }

  const zones = preloadZoneConfig.zones || [];
  const targetId = $('#rzRangeTargetZone').val() || (zones[0] && zones[0].id);
  const targetZone = zones.find(z => z.id === targetId) || zones[0];
  if (!targetZone) {
    showToast('No zone available — tap + Zone first', 'err');
    return;
  }

  const entries = extractUniqueStreetEntriesForCurrentSource();
  const matching = entries.filter(e => doesStreetEntryMatchRange(e, bounds));

  if (!matching.length) {
    showToast('No streets found in stops ' + bounds.startNum + '–' + bounds.endNum, 'warn');
    return;
  }

  const orderedStreets = matching.map(e => e.street);
  const res = moveStreetsToZoneImmutable(preloadZoneConfig, orderedStreets, targetZone.id);
  rzExpandedZoneIds.add(targetZone.id);

  $('#rzRangeStart').val('');
  $('#rzRangeEnd').val('');

  const updatedName = res.targetZone ? res.targetZone.name : targetZone.name;
  commitZoneConfigUpdate(
    res.nextConfig,
    'Saved ' + orderedStreets.length + ' street' + (orderedStreets.length === 1 ? '' : 's') + ' to ' + updatedName
  );
}

function applyInverseRemainingZones() {
  ensureActiveZoneConfig(true);
  if (rzSelectedSource !== 'active' || !preloadSession || !Array.isArray(preloadSession.packages) || !preloadSession.packages.length) {
    showToast('Switch to Active Manifest (Today) to assign remaining streets', 'warn');
    return;
  }

  const zones = preloadZoneConfig.zones || [];
  const targetId = $('#rzInverseTargetZone').val() || (zones[0] && zones[0].id);
  const targetZone = zones.find(z => z.id === targetId);
  if (!targetZone) {
    showToast('Select a valid target zone', 'warn');
    return;
  }

  const mode = $('#rzInverseModeSelect').val() || 'today_only';
  const entries = extractUniqueStreetEntriesForCurrentSource();
  const unassigned = entries.filter(e => !findDirectZoneForStreet(e.street));

  if (mode === 'save_memory') {
    if (!unassigned.length) {
      showToast('0 unassigned streets remain in today\'s manifest', 'warn');
      return;
    }
    const orderedUnassigned = unassigned.map(e => e.street);
    const res = moveStreetsToZoneImmutable(preloadZoneConfig, orderedUnassigned, targetZone.id);
    rzExpandedZoneIds.add(targetZone.id);
    const updatedName = res.targetZone ? res.targetZone.name : targetZone.name;
    commitZoneConfigUpdate(
      res.nextConfig,
      'Saved ' + orderedUnassigned.length + ' street' + (orderedUnassigned.length === 1 ? '' : 's') + ' to ' + updatedName
    );
  } else {
    // Today's Split Only: exclusively set targetZone as the sole Remainder Zone (clearing any previous Remainder zone immediately)
    const nextCfg = setExclusiveRemainderZoneImmutable(preloadZoneConfig, targetZone.id);
    commitZoneConfigUpdate(
      nextCfg,
      targetZone.name + ' set as Remainder Zone (' + unassigned.length + ' street' + (unassigned.length === 1 ? '' : 's') + ' routed for today)'
    );
  }
}

function toggleZoneRemainderMode(zoneId, enabled) {
  ensureActiveZoneConfig(false);
  const nextCfg = setExclusiveRemainderZoneImmutable(preloadZoneConfig, enabled ? zoneId : '');
  const targetZ = (nextCfg.zones || []).find(z => z.id === zoneId);
  const msg = enabled && targetZ
    ? (targetZ.name + ' active as Catch-All Remainder Zone')
    : 'Remainder Catch-All Zone cleared';
  commitZoneConfigUpdate(nextCfg, msg);
}

function clearAllRemainderZones() {
  ensureActiveZoneConfig(false);
  const nextCfg = setExclusiveRemainderZoneImmutable(preloadZoneConfig, '');
  commitZoneConfigUpdate(nextCfg, 'Cleared Remainder Zone — unmapped stops are now Unassigned');
}

function renderRzZoneMemoryCards() {
  ensureActiveZoneConfig(false);
  const container = $('#rzZoneMemoryCards');
  if (!container.length) return;

  const zones = preloadZoneConfig.zones || [];
  const remId = getActiveRemainderZoneId();
  const totalStreets = zones.reduce((sum, z) => sum + ((z.streets && z.streets.length) || 0), 0);
  $('#rzMemoryTotalBadge').text(totalStreets);

  const html = zones.map(z => {
    const streets = z.streets || [];
    const isExpanded = rzExpandedZoneIds.has(z.id);
    const isRem = remId === z.id;

    const streetsHtml = streets.length
      ? streets.map((st, idx) =>
          '<div class="zone-street-item mb-1">' +
            '<span class="text-truncate"><span class="text-muted mono me-1">' + (idx + 1) + '.</span>' + escapeHtml(st) + '</span>' +
            '<div class="d-flex align-items-center gap-1 flex-shrink-0">' +
              '<button type="button" class="btn btn-sm btn-light py-0 px-1.5 border" onclick="moveZoneStreet(\'' + z.id + '\', ' + idx + ', -1)" ' + (idx === 0 ? 'disabled' : '') + ' title="Move up"><i class="bi bi-arrow-up"></i></button>' +
              '<button type="button" class="btn btn-sm btn-light py-0 px-1.5 border" onclick="moveZoneStreet(\'' + z.id + '\', ' + idx + ', 1)" ' + (idx === streets.length - 1 ? 'disabled' : '') + ' title="Move down"><i class="bi bi-arrow-down"></i></button>' +
              '<button type="button" class="btn btn-sm btn-outline-danger py-0 px-1.5" onclick="removeZoneStreet(\'' + z.id + '\', ' + idx + ')" title="Remove street"><i class="bi bi-x-lg"></i></button>' +
            '</div>' +
          '</div>'
        ).join('')
      : '<div class="text-muted small py-2 text-center bg-white rounded border">No permanent streets saved in ' + escapeHtml(z.name) + ' yet.</div>';

    return '<div class="rz-card mb-2.5">' +
      '<div class="d-flex align-items-center justify-content-between gap-2">' +
        '<div class="d-flex align-items-center gap-2 flex-grow-1 min-w-0 flex-wrap">' +
          '<span style="width:12px;height:12px;border-radius:50%;background:' + z.color + ';flex-shrink:0;"></span>' +
          '<input type="text" class="form-control form-control-sm fw-bold" style="max-width:140px;" value="' + escapeHtml(z.name) + '" onchange="renameZoneInConfig(\'' + z.id + '\', this.value)">' +
          '<span class="badge bg-light text-dark border">' + streets.length + ' st</span>' +
          (isRem
            ? '<span class="badge bg-warning-subtle text-warning-emphasis border">Remainder</span>' +
              '<button type="button" class="btn btn-sm btn-outline-secondary py-0 px-1.5 fw-semibold" style="font-size:10.5px; height:21px;" onclick="clearAllRemainderZones()" title="Turn off Remainder catch-all">Clear Remainder</button>'
            : '') +
        '</div>' +
        '<div class="d-flex align-items-center gap-1 flex-shrink-0">' +
          '<button type="button" class="btn btn-sm btn-light border py-0.5 px-2" onclick="toggleRzZoneCardExpand(\'' + z.id + '\')">' +
            '<i class="bi bi-chevron-' + (isExpanded ? 'up' : 'down') + '"></i>' +
          '</button>' +
          (zones.length > 1 ? '<button type="button" class="btn btn-sm btn-outline-danger py-0.5 px-2" onclick="deleteZoneFromConfig(\'' + z.id + '\')" title="Delete Zone"><i class="bi bi-trash"></i></button>' : '') +
        '</div>' +
      '</div>' +
      (isExpanded
        ? '<div class="mt-2.5 pt-2 border-top">' +
            '<div class="input-group input-group-sm mb-2">' +
              '<input type="text" id="addStreetInput_' + z.id + '" class="form-control" placeholder="Add street manually (e.g. OAKWOOD DR)" onkeydown="if(event.key===\'Enter\'){event.preventDefault();addStreetToZoneFromInput(\'' + z.id + '\');}">' +
              '<button type="button" class="btn btn-dark fw-bold" onclick="addStreetToZoneFromInput(\'' + z.id + '\')">+ Add</button>' +
            '</div>' +
            '<div style="max-height:220px;overflow-y:auto;">' + streetsHtml + '</div>' +
          '</div>'
        : '') +
    '</div>';
  }).join('');

  container.html(html);
}

function toggleRzZoneCardExpand(zoneId) {
  if (rzExpandedZoneIds.has(zoneId)) rzExpandedZoneIds.delete(zoneId);
  else rzExpandedZoneIds.add(zoneId);
  renderRzZoneMemoryCards();
}

function renderRzDriverAssignmentCards() {
  ensureActiveZoneConfig(false);
  const container = $('#rzDriverAssignmentCards');
  if (!container.length) return;

  const zones = preloadZoneConfig.zones || [];
  const remId = getActiveRemainderZoneId();
  const remZone = remId ? zones.find(z => z.id === remId) : null;
  const pkgs = (preloadSession && Array.isArray(preloadSession.packages)) ? preloadSession.packages : [];

  const remBannerHtml = remZone
    ? '<div class="d-flex align-items-center justify-content-between p-2 mb-2 rounded border bg-warning-subtle">' +
        '<span class="small fw-bold text-dark"><i class="bi bi-funnel-fill text-warning-emphasis me-1"></i>Active Remainder: ' + escapeHtml(remZone.name) + '</span>' +
        '<button type="button" class="btn btn-sm btn-outline-dark py-0 px-2 fw-bold" style="font-size:11px; height:23px;" onclick="clearAllRemainderZones()">Clear Remainder</button>' +
      '</div>'
    : '';

  const html = remBannerHtml + zones.map(z => {
    const isRem = remId === z.id;
    const stopCnt = pkgs.filter(p => p.assignedZoneId === z.id).length;

    return '<div class="rz-card mb-2.5">' +
      '<div class="d-flex align-items-center justify-content-between gap-2 mb-2">' +
        '<div class="d-flex align-items-center gap-2">' +
          '<span style="width:12px;height:12px;border-radius:50%;background:' + z.color + ';flex-shrink:0;"></span>' +
          '<strong class="text-dark" style="font-size:13.5px;">' + escapeHtml(z.name) + '</strong>' +
          '<span class="badge bg-light text-secondary border">' + stopCnt + ' stops today</span>' +
        '</div>' +
        '<div class="form-check form-switch mb-0">' +
          '<input class="form-check-input" type="checkbox" role="switch" id="remSwitch_' + z.id + '" ' + (isRem ? 'checked' : '') + ' onchange="toggleZoneRemainderMode(\'' + z.id + '\', this.checked)">' +
          '<label class="form-check-label small fw-bold ' + (isRem ? 'text-primary' : 'text-muted') + '" for="remSwitch_' + z.id + '" style="font-size:11.5px;">Remainder / Catch-All</label>' +
        '</div>' +
      '</div>' +
      '<div class="d-flex align-items-center gap-2 mb-1.5">' +
        '<input type="text" class="form-control form-control-sm fw-semibold" id="drvInput_' + z.id + '" placeholder="Today\'s Driver Name (e.g., Maria, Avis)" value="' + escapeHtml(z.driverName || '') + '" onchange="setZoneDriverAssignment(\'' + z.id + '\', this.value)">' +
      '</div>' +
      '<div class="d-flex align-items-center gap-1.5 flex-wrap">' +
        '<span class="text-muted" style="font-size:10.5px;">Quick Assign:</span>' +
        '<button type="button" class="btn btn-sm btn-light border py-0 px-2 fw-semibold" style="font-size:11px;" onclick="setZoneDriverAssignment(\'' + z.id + '\', \'Maria\')">Maria</button>' +
        '<button type="button" class="btn btn-sm btn-light border py-0 px-2 fw-semibold" style="font-size:11px;" onclick="setZoneDriverAssignment(\'' + z.id + '\', \'Avis\')">Avis</button>' +
        (z.driverName ? '<button type="button" class="btn btn-sm btn-link text-danger py-0 px-1 text-decoration-none" style="font-size:11px;" onclick="setZoneDriverAssignment(\'' + z.id + '\', \'\')">Clear</button>' : '') +
      '</div>' +
    '</div>';
  }).join('');

  container.html(html);
}

function renderAllRzWorkspaceSections() {
  if (typeof populateRzRouteProfileSelect === 'function') {
    populateRzRouteProfileSelect();
  }
  populateRzZoneDropdowns();
  renderRzBuilderPane();
  renderRzZoneMemoryCards();
  renderRzDriverAssignmentCards();
}

function renderRouteZonesSheet() {
  renderAllRzWorkspaceSections();
}

function saveZonesAndRefresh(toastMsg) {
  ensureActiveZoneConfig(false);
  if (preloadSession && preloadSession.sessionRemainderZoneId !== undefined) {
    delete preloadSession.sessionRemainderZoneId;
  }
  applySpatialSlottingToSession();
  persistUserPrefs();
  savePreloadSession();
  renderAllRzWorkspaceSections();
  renderZoneFilterChips();
  renderAuditZoneCheckboxes();
  updatePreloadMetrics();
  renderPreloadTable();
  pulseRzSavedBadge('Saved');
  if (toastMsg) {
    showToast(toastMsg, 'ok');
  }
}

function reslotActiveManifestNow() {
  if (!preloadSession || !Array.isArray(preloadSession.packages) || !preloadSession.packages.length) {
    showToast('No active manifest loaded to re-slot', 'warn');
    return;
  }
  applySpatialSlottingToSession();
  savePreloadSession();
  renderAllRzWorkspaceSections();
  renderZoneFilterChips();
  updatePreloadMetrics();
  renderPreloadTable();
  pulseRzSavedBadge('Re-Slotted');
  const slottedCnt = preloadSession.packages.filter(p => p.slotType === 'same_street' || p.slotType === 'zone_order').length;
  showToast('Re-slotted ' + preloadSession.packages.length + ' stops (' + slottedCnt + ' spatially anchored)', 'ok');
}

function setZoneDriverAssignment(zoneId, driverName) {
  ensureActiveZoneConfig(false);
  const nextDriver = String(driverName || '').trim();
  const target = (preloadZoneConfig.zones || []).find(x => x.id === zoneId);
  if (!target) return;
  const nextCfg = Object.assign({}, preloadZoneConfig, {
    zones: (preloadZoneConfig.zones || []).map(z => z.id === zoneId ? Object.assign({}, z, { driverName: nextDriver }) : z)
  });
  commitZoneConfigUpdate(nextCfg, nextDriver ? (target.name + ' assigned to ' + nextDriver) : ('Cleared driver for ' + target.name));
}

function renameZoneInConfig(zoneId, newName) {
  ensureActiveZoneConfig(false);
  const z = (preloadZoneConfig.zones || []).find(x => x.id === zoneId);
  const trimmed = String(newName || '').trim();
  if (!z || !trimmed) {
    showToast('Zone name cannot be empty', 'warn');
    renderRzZoneMemoryCards();
    return;
  }
  const shortMatch = trimmed.match(/^Zone\s+([A-Z0-9]{1,3})$/i);
  const nextShort = shortMatch ? shortMatch[1].toUpperCase() : trimmed.slice(0, 3).toUpperCase();
  const nextCfg = Object.assign({}, preloadZoneConfig, {
    zones: (preloadZoneConfig.zones || []).map(item => item.id === zoneId ? Object.assign({}, item, { name: trimmed, shortLabel: nextShort }) : item)
  });
  commitZoneConfigUpdate(nextCfg, 'Renamed to ' + trimmed);
}

function addZoneToConfig() {
  ensureActiveZoneConfig(false);
  const palette = ['#ec4899', '#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444'];
  const idx = (preloadZoneConfig.zones || []).length;
  const letter = String.fromCharCode(65 + (idx % 26));
  const id = 'zone_' + letter.toLowerCase() + '_' + Date.now().toString(36).slice(-3);
  const newZ = {
    id,
    name: 'Zone ' + letter,
    shortLabel: letter,
    color: palette[idx % palette.length],
    driverName: '',
    isRemainderZone: false,
    streets: []
  };
  const nextCfg = Object.assign({}, preloadZoneConfig, {
    zones: [...(preloadZoneConfig.zones || []), newZ]
  });
  rzExpandedZoneIds.add(id);
  commitZoneConfigUpdate(nextCfg, 'Created ' + newZ.name);
  switchRzWorkspaceTab('memory');
}

function addNewCustomZone() {
  addZoneToConfig();
}

function deleteZoneFromConfig(zoneId) {
  ensureActiveZoneConfig(false);
  if (!preloadZoneConfig.zones || preloadZoneConfig.zones.length <= 1) {
    showToast('At least one zone must remain configured', 'warn');
    return;
  }
  const target = preloadZoneConfig.zones.find(z => z.id === zoneId);
  const nextCfg = Object.assign({}, preloadZoneConfig, {
    zones: preloadZoneConfig.zones.filter(z => z.id !== zoneId)
  });
  preloadActiveZoneIds.delete(zoneId);
  commitZoneConfigUpdate(nextCfg, 'Removed ' + (target ? target.name : 'Zone'));
}

function addStreetToZoneFromInput(zoneId) {
  ensureActiveZoneConfig(false);
  const input = document.getElementById('addStreetInput_' + zoneId);
  if (!input) return;
  const raw = input.value.trim();
  if (!raw) {
    showToast('Type a street name first', 'warn');
    return;
  }
  const norm = normalizeZoneStreetKey(raw);
  const z = (preloadZoneConfig.zones || []).find(x => x.id === zoneId);
  if (!z || !norm) return;

  if ((z.streets || []).some(st => normalizeZoneStreetKey(st) === norm)) {
    input.value = '';
    showToast(norm + ' is already in ' + z.name, 'warn');
    return;
  }

  const res = moveStreetsToZoneImmutable(preloadZoneConfig, [norm], zoneId);
  input.value = '';
  const totalCnt = (res.targetZone && res.targetZone.streets) ? res.targetZone.streets.length : 0;
  commitZoneConfigUpdate(res.nextConfig, 'Saved ' + norm + ' to ' + z.name + ' (' + totalCnt + ' total)');
}

function moveZoneStreet(zoneId, idx, dir) {
  ensureActiveZoneConfig(false);
  const z = (preloadZoneConfig.zones || []).find(x => x.id === zoneId);
  if (!z || !Array.isArray(z.streets)) return;
  const target = idx + dir;
  if (target < 0 || target >= z.streets.length) return;
  const nextStreets = z.streets.slice();
  const tmp = nextStreets[idx];
  nextStreets[idx] = nextStreets[target];
  nextStreets[target] = tmp;
  const nextCfg = Object.assign({}, preloadZoneConfig, {
    zones: (preloadZoneConfig.zones || []).map(item => item.id === zoneId ? Object.assign({}, item, { streets: nextStreets }) : item)
  });
  commitZoneConfigUpdate(nextCfg, 'Updated street order in ' + z.name);
}

function removeZoneStreet(zoneId, idx) {
  ensureActiveZoneConfig(false);
  const z = (preloadZoneConfig.zones || []).find(x => x.id === zoneId);
  if (!z || !Array.isArray(z.streets)) return;
  const nextStreets = z.streets.slice();
  const removed = nextStreets.splice(idx, 1)[0];
  const nextCfg = Object.assign({}, preloadZoneConfig, {
    zones: (preloadZoneConfig.zones || []).map(item => item.id === zoneId ? Object.assign({}, item, { streets: nextStreets }) : item)
  });
  commitZoneConfigUpdate(nextCfg, 'Removed ' + (removed || 'street') + ' from ' + z.name);
}

function openAssignStreetToZoneModal(pkgId) {
  ensureActiveZoneConfig(true);
  if (!preloadSession || !preloadSession.packages) return;
  const pkg = preloadSession.packages.find(p => p.id === pkgId);
  if (!pkg) return;
  pendingAssignZonePkgId = pkgId;
  $('#assignStreetLabelText').text(pkg.normalizedStreet || pkg.cardAddress || pkg.address);
  const zones = (preloadZoneConfig && preloadZoneConfig.zones) || [];
  $('#assignStreetZoneButtons').html(zones.map(z =>
    '<button type="button" class="btn btn-sm text-start fw-bold border d-flex justify-content-between align-items-center" style="border-left:4px solid ' + z.color + ' !important;" onclick="confirmAssignStreetToZone(\'' + z.id + '\')">' +
      '<span>' + escapeHtml(z.name) + (z.driverName ? ' <span class="text-muted fw-normal">(' + escapeHtml(z.driverName) + ')</span>' : '') + '</span>' +
      '<span class="badge bg-light text-muted border">' + ((z.streets && z.streets.length) || 0) + ' st</span>' +
    '</button>'
  ).join(''));
  if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
    bootstrap.Modal.getOrCreateInstance(document.getElementById('assignStreetToZoneModal')).show();
  }
}

function confirmAssignStreetToZone(zoneId) {
  ensureActiveZoneConfig(false);
  if (!pendingAssignZonePkgId || !preloadSession || !preloadSession.packages) return;
  const pkg = preloadSession.packages.find(p => p.id === pendingAssignZonePkgId);
  const z = (preloadZoneConfig.zones || []).find(x => x.id === zoneId);
  if (pkg && z && pkg.normalizedStreet) {
    assignSingleStreetToZone(pkg.normalizedStreet, zoneId);
  }
  pendingAssignZonePkgId = null;
  if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
    const inst = bootstrap.Modal.getInstance(document.getElementById('assignStreetToZoneModal'));
    if (inst) inst.hide();
  }
}

/* ==========================================================================
   Route-Scoped Zone Profiles & 3-Step Linear Export Carousel Controller
   ========================================================================== */

let exportCarouselState = {
  slide: 1,
  maxReachedSlide: 1,
  selectedZoneIds: new Set(),
  hasInitializedZoneSelection: false,
  inverseSplit: false,
  bulkScope: 'all', // 'all' | 'delta'
  csvFormat: 'circuit', // 'circuit' | 'roadwarrior'
  bulkTaskCompleted: false,
  csvCompleted: false,
  lastMergeSummary: null,
  isOpen: false,
  returnedToBulkTask: false
};

function getSortedRouteProfilesList() {
  ensureActiveZoneConfig(false);
  const map = (preloadZoneConfig && preloadZoneConfig.routeProfiles) || {};
  return Object.values(map).sort((a, b) => {
    if (a.routeId === 'default') return 1;
    if (b.routeId === 'default') return -1;
    return String(a.routeId).localeCompare(String(b.routeId), undefined, { numeric: true });
  });
}

function getActiveRouteProfileObj() {
  ensureActiveZoneConfig(false);
  const activeId = (preloadZoneConfig && preloadZoneConfig.activeRouteId) || '334';
  const map = (preloadZoneConfig && preloadZoneConfig.routeProfiles) || {};
  return map[activeId] || getSortedRouteProfilesList()[0] || {
    routeId: activeId,
    routeName: 'Route ' + activeId,
    dominantZips: [],
    zones: preloadZoneConfig.zones || []
  };
}

function autoDetectAndActivateManifestRouteProfile(packages, filename, isRefreshWave) {
  if (typeof StreetNormalizer === 'undefined' || !StreetNormalizer.detectRouteProfileForManifest) return null;
  ensureActiveZoneConfig(false);
  const res = StreetNormalizer.detectRouteProfileForManifest(packages, filename, preloadZoneConfig);
  if (!res || !res.nextConfig) return null;
  preloadZoneConfig = res.nextConfig;
  if (preloadSession) {
    preloadSession.activeRouteId = res.matchedRouteId || preloadZoneConfig.activeRouteId;
  }
  persistUserPrefs();
  if (!isRefreshWave && res.createdNew) {
    const pObj = getActiveRouteProfileObj();
    showToast('Created Route Profile: ' + pObj.routeName, 'ok');
  }
  return res;
}

function populateRzRouteProfileSelect() {
  const sel = $('#rzActiveRouteProfileSelect');
  if (!sel.length) return;
  const profiles = getSortedRouteProfilesList();
  const activeId = (preloadZoneConfig && preloadZoneConfig.activeRouteId) || '334';
  sel.html(profiles.map(p =>
    '<option value="' + escapeHtml(p.routeId) + '">' + escapeHtml(p.routeName) + '</option>'
  ).join(''));
  sel.val(activeId);
}

function onRzRouteProfileChange(nextRouteId) {
  if (!nextRouteId || typeof StreetNormalizer === 'undefined' || !StreetNormalizer.switchActiveRouteProfile) return;
  const nextCfg = StreetNormalizer.switchActiveRouteProfile(preloadZoneConfig, nextRouteId);
  if (preloadSession) {
    preloadSession.activeRouteId = nextCfg.activeRouteId;
  }
  const prof = nextCfg.routeProfiles && nextCfg.routeProfiles[nextCfg.activeRouteId];
  commitZoneConfigUpdate(nextCfg, 'Loaded ' + (prof ? prof.routeName : ('Route ' + nextRouteId)));
}

function promptNewRouteProfileInWorkspace() {
  const rawId = (window.prompt('Enter Route ID (e.g. 338):') || '').trim();
  if (!rawId) return;
  const rawName = (window.prompt('Enter Route Name (e.g. Route ' + rawId + ' • Duluth):', 'Route ' + rawId) || '').trim();
  const rawZips = (window.prompt('Optional dominant ZIP code(s), comma-separated:', '') || '').trim();
  const zips = rawZips.split(',').map(z => z.trim().slice(0, 5)).filter(z => /^\d{5}$/.test(z));
  createAndActivateRouteProfile(rawId, rawName || ('Route ' + rawId), zips);
}

function createAndActivateRouteProfile(routeId, routeName, dominantZips) {
  if (typeof StreetNormalizer === 'undefined' || !StreetNormalizer.upsertRouteProfile) return;
  const cleanId = String(routeId || '').trim().replace(/[^A-Za-z0-9_-]/g, '');
  if (!cleanId) {
    showToast('Enter a valid Route ID', 'warn');
    return;
  }
  const nextCfg = StreetNormalizer.upsertRouteProfile(preloadZoneConfig, {
    routeId: cleanId,
    routeName: String(routeName || ('Route ' + cleanId)).trim(),
    dominantZips: Array.isArray(dominantZips) ? dominantZips : [],
    zones: JSON.parse(JSON.stringify(StreetNormalizer.DEFAULT_ZONES)),
    updatedAt: new Date().toISOString()
  }, true);

  if (preloadSession) {
    preloadSession.activeRouteId = nextCfg.activeRouteId;
  }
  exportCarouselState.hasInitializedZoneSelection = false;
  exportCarouselState.bulkTaskCompleted = false;
  exportCarouselState.csvCompleted = false;

  commitZoneConfigUpdate(nextCfg, 'Created & loaded ' + (routeName || ('Route ' + cleanId)));
  if (exportCarouselState.isOpen) {
    renderExportCarouselAll();
  }
}

function exportRawWarehouseBackupXlsx() {
  if (!preloadSession || !Array.isArray(preloadSession.packages) || !preloadSession.packages.length) {
    showToast('No active manifest loaded', 'warn');
    return;
  }
  exportAuditedXlsx(preloadSession.packages);
}

function openExportCarousel(startSlide) {
  if (!preloadSession || !Array.isArray(preloadSession.packages) || !preloadSession.packages.length) {
    showToast('No active manifest loaded', 'warn');
    return;
  }

  ensureActiveZoneConfig(false);
  applySpatialSlottingToSession();

  const targetSlide = [1, 2, 3].includes(Number(startSlide)) ? Number(startSlide) : 1;
  exportCarouselState.isOpen = true;
  exportCarouselState.returnedToBulkTask = false;
  exportCarouselState.slide = targetSlide;
  exportCarouselState.maxReachedSlide = Math.max(exportCarouselState.maxReachedSlide || 1, targetSlide);

  // Initialize Slide 2 zone selection cleanly on first open if empty
  if (!exportCarouselState.hasInitializedZoneSelection) {
    const breakdown = computeCarouselRouteBreakdown();
    const initialZones = new Set();
    breakdown.zones.forEach(z => {
      if (z.count > 0) initialZones.add(z.id);
    });
    if (breakdown.unzonedCount > 0) {
      initialZones.add('unassigned');
    }
    if (!initialZones.size && breakdown.zones.length) {
      breakdown.zones.forEach(z => initialZones.add(z.id));
    }
    exportCarouselState.selectedZoneIds = initialZones;
    exportCarouselState.inverseSplit = false;
    exportCarouselState.hasInitializedZoneSelection = true;
  }

  renderExportCarouselAll();
  openBottomSheet('exportCarouselSheet');

  const sheetEl = document.getElementById('exportCarouselSheet');
  if (sheetEl && !sheetEl.dataset.ecHiddenBound) {
    sheetEl.dataset.ecHiddenBound = 'true';
    sheetEl.addEventListener('hidden.bs.offcanvas', function () {
      if (!exportCarouselState.returnedToBulkTask) {
        exportCarouselState.isOpen = false;
      }
    });
  }
}

function onExportStepIndicatorClick(slideNum) {
  const target = Number(slideNum);
  if (![1, 2, 3].includes(target)) return;
  if (target <= exportCarouselState.maxReachedSlide || target <= exportCarouselState.slide) {
    if (target === 3) {
      const selInfo = computeCarouselSelectionResult();
      if (selInfo.selectedCount === 0) {
        showToast('Select at least 1 package on Step 2 first', 'warn');
        return;
      }
    }
    goToExportCarouselSlide(target);
  }
}

function goToExportCarouselSlide(slideNum) {
  const next = Number(slideNum);
  if (![1, 2, 3].includes(next)) return;
  if (next === 3) {
    const selInfo = computeCarouselSelectionResult();
    if (selInfo.selectedCount === 0) {
      showToast('Select at least 1 package to continue to export', 'warn');
      return;
    }
  }
  exportCarouselState.slide = next;
  if (next > exportCarouselState.maxReachedSlide) {
    exportCarouselState.maxReachedSlide = next;
  }
  renderExportCarouselAll();
}

function computeCarouselRouteBreakdown() {
  ensureActiveZoneConfig(false);
  const pkgs = (preloadSession && Array.isArray(preloadSession.packages)) ? preloadSession.packages : [];
  if (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.computeRouteZoneBreakdown) {
    return StreetNormalizer.computeRouteZoneBreakdown(pkgs, preloadZoneConfig, {
      outlierGapThreshold: (preloadZoneConfig && preloadZoneConfig.outlierGapThreshold) || 15,
      remainderZoneId: getActiveRemainderZoneId()
    });
  }
  return {
    routeId: preloadZoneConfig.activeRouteId || 'default',
    zones: (preloadZoneConfig.zones || []).map(z => ({ id: z.id, label: z.name, name: z.name, count: 0, packages: [] })),
    unzoned: { id: 'unassigned', label: 'Unzoned', name: 'Unzoned', count: pkgs.length, packages: pkgs },
    sumZones: 0,
    unzonedCount: pkgs.length,
    totalCount: pkgs.length,
    invariantHolds: true
  };
}

function computeCarouselSelectionResult() {
  const breakdown = computeCarouselRouteBreakdown();
  const pkgs = (preloadSession && Array.isArray(preloadSession.packages)) ? preloadSession.packages : [];
  const selectedIds = exportCarouselState.selectedZoneIds;

  const baseIncluded = pkgs.filter(p => selectedIds.has(p.assignedZoneId || 'unassigned'));
  const finalPackages = exportCarouselState.inverseSplit
    ? pkgs.filter(p => !selectedIds.has(p.assignedZoneId || 'unassigned'))
    : baseIncluded;

  const sortedSelected = sortPackagesBySequenceNumeric(finalPackages);
  const localOnlyDelta = computeLocalOnlyDeltaPackages(sortedSelected);

  return {
    breakdown,
    totalCount: pkgs.length,
    selectedCount: sortedSelected.length,
    selectedPackages: sortedSelected,
    localOnlyDelta
  };
}

function renderExportCarouselStepper() {
  const s = exportCarouselState.slide;
  const maxS = exportCarouselState.maxReachedSlide;
  for (let i = 1; i <= 3; i++) {
    const btn = $('#ecStepBtn' + i);
    const num = $('#ecStepNum' + i);
    const isCompleted = i < s || (i === 3 && exportCarouselState.bulkTaskCompleted && exportCarouselState.csvCompleted);
    const isActive = i === s;
    const isLocked = i > maxS && i > s;

    btn.toggleClass('is-active', isActive)
       .toggleClass('is-completed', !isActive && isCompleted)
       .toggleClass('is-locked', isLocked);
    btn.prop('disabled', isLocked);

    if (!isActive && isCompleted) {
      num.html('<i class="bi bi-check-lg"></i>');
    } else {
      num.text(String(i));
    }
  }
  $('#ecStepConn1').toggleClass('is-completed', s > 1);
  $('#ecStepConn2').toggleClass('is-completed', s > 2);

  $('.ec-slide').hide().removeClass('is-visible');
  $('#ecSlide' + s).show().addClass('is-visible');

  if (s === 1) {
    $('#ecCarouselFooter').hide();
    $('#ecFooterSlide2').hide();
    $('#ecFooterSlide3').hide();
  } else if (s === 2) {
    $('#ecCarouselFooter').show();
    $('#ecFooterSlide2').show();
    $('#ecFooterSlide3').hide();
  } else {
    $('#ecCarouselFooter').show();
    $('#ecFooterSlide2').hide();
    $('#ecFooterSlide3').show();
  }
}

function renderExportCarouselSlide1() {
  const pkgs = (preloadSession && Array.isArray(preloadSession.packages)) ? preloadSession.packages : [];
  const mainAppCount = pkgs.filter(p => isPkgCarrierScannedOrLoaded(p)).length;
  const localCount = pkgs.filter(p => isPkgLocallyScanned(p)).length;
  const deltaList = computeLocalOnlyDeltaPackages(pkgs);

  const syncedAt = preloadSession && preloadSession.lastOnTracSyncAt;
  const pill = $('#ecSyncStatusPill');
  if (syncedAt) {
    const dt = new Date(syncedAt);
    const minsAgo = Math.max(0, Math.round((Date.now() - dt.getTime()) / 60000));
    const agoTxt = minsAgo === 0 ? 'just now' : (minsAgo + ' min' + (minsAgo === 1 ? '' : 's') + ' ago');
    pill.text('Synced • ' + pkgs.length + ' Total').addClass('is-synced');
    $('#ecSyncTimestampText').text('Updated ' + agoTxt + ' (' + dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ')');
    $('#ecSlide1SkipOrNextBtn').text('Continue to Zones →');
  } else {
    pill.text('Not Synced • ' + pkgs.length + ' Total').removeClass('is-synced');
    $('#ecSyncTimestampText').text('No OnTrac refresh yet');
    $('#ecSlide1SkipOrNextBtn').text('Skip / Already Synced →');
  }

  $('#ecSyncFilenameText').text((preloadSession && preloadSession.filename) || 'Active Manifest');
  $('#ecCountMainApp').text(mainAppCount);
  $('#ecCountLocal').text(localCount);
  $('#ecCountLocalDelta').text(deltaList.length);

  const banner = $('#ecMergeFeedbackBanner');
  if (exportCarouselState.lastMergeSummary) {
    banner.text(exportCarouselState.lastMergeSummary).removeClass('d-none');
  } else {
    banner.addClass('d-none');
  }
}

function populateCarouselRouteProfileSelect() {
  const sel = $('#ecRouteProfileSelect');
  if (!sel.length) return;
  const profiles = getSortedRouteProfilesList();
  const activeId = (preloadZoneConfig && preloadZoneConfig.activeRouteId) || '334';
  sel.html(profiles.map(p =>
    '<option value="' + escapeHtml(p.routeId) + '">' + escapeHtml(p.routeName) + '</option>'
  ).join(''));
  sel.val(activeId);
}

function renderExportCarouselSlide2() {
  populateCarouselRouteProfileSelect();
  const selRes = computeCarouselSelectionResult();
  const { breakdown, totalCount, selectedCount } = selRes;

  $('#ecInvariantSummary').text((breakdown.sumZones + breakdown.unzonedCount) + ' / ' + totalCount + ' accounted');

  const pillsHtml = [];
  breakdown.zones.forEach(z => {
    const isSel = exportCarouselState.selectedZoneIds.has(z.id);
    const activeEffective = exportCarouselState.inverseSplit ? !isSel : isSel;
    pillsHtml.push(
      '<button type="button" class="ec-zone-pill ' + (isSel ? 'is-selected' : '') + '" onclick="toggleCarouselZonePill(\'' + z.id + '\')" aria-pressed="' + activeEffective + '">' +
        (isSel ? '<i class="bi bi-check-lg"></i>' : '') +
        '<span>' + escapeHtml(z.label || z.name) + ' (' + z.count + ')</span>' +
      '</button>'
    );
  });

  if (breakdown.unzonedCount > 0) {
    const isUnzSel = exportCarouselState.selectedZoneIds.has('unassigned');
    pillsHtml.push(
      '<button type="button" class="ec-zone-pill is-unzoned ' + (isUnzSel ? 'is-selected' : '') + '" onclick="toggleCarouselZonePill(\'unassigned\')">' +
        '<i class="bi bi-exclamation-triangle-fill"></i>' +
        '<span>Unzoned (' + breakdown.unzonedCount + ')</span>' +
      '</button>'
    );
    $('#ecUnzonedWarningText').text(breakdown.unzonedCount + ' unmatched stop' + (breakdown.unzonedCount === 1 ? '' : 's') + ' placed in Unzoned — zero packages dropped.');
    $('#ecUnzonedWarningBox').removeClass('d-none');
  } else {
    $('#ecUnzonedWarningBox').addClass('d-none');
  }

  $('#ecZonePillsContainer').html(pillsHtml.join(''));
  $('#ecInverseSplitToggle').prop('checked', Boolean(exportCarouselState.inverseSplit));
  $('#ecSelectedCountNum').text(selectedCount);
  $('#ecTotalCountNum').text(totalCount);
  $('#ecContinueToSlide3Btn').prop('disabled', selectedCount === 0);
}

function renderExportCarouselSlide3() {
  const selRes = computeCarouselSelectionResult();
  const { selectedCount, localOnlyDelta } = selRes;

  $('#ecSlide3PkgCount').text(selectedCount);
  $('#ecCsvStopCountInline').text(selectedCount);
  $('#ecBulkScopeAllCount').text(selectedCount);
  $('#ecBulkScopeDeltaCount').text(localOnlyDelta.length);

  const selectedNames = Array.from(exportCarouselState.selectedZoneIds).map(id => {
    if (id === 'unassigned') return 'Unzoned';
    const z = (preloadZoneConfig.zones || []).find(item => item.id === id);
    return z ? (z.label || z.name) : id;
  });
  const splitLbl = exportCarouselState.inverseSplit
    ? ('Inverse of ' + (selectedNames.join(', ') || 'None'))
    : (selectedNames.join(', ') || 'None');
  $('#ecSlide3SplitSummary').text(splitLbl);

  $('#ecBulkScopeAllBtn').toggleClass('active', exportCarouselState.bulkScope === 'all');
  $('#ecBulkScopeDeltaBtn').toggleClass('active', exportCarouselState.bulkScope === 'delta');
  $('#ecCsvFmtCircuitBtn').toggleClass('active', exportCarouselState.csvFormat === 'circuit');
  $('#ecCsvFmtRwBtn').toggleClass('active', exportCarouselState.csvFormat === 'roadwarrior');

  const bulkDone = Boolean(exportCarouselState.bulkTaskCompleted);
  $('#ecChecklistCardBulk').toggleClass('is-done', bulkDone);
  $('#ecBulkCheckBadge').toggleClass('is-done', bulkDone).text(bulkDone ? '[✓] Completed' : '[ ] Pending');

  const csvDone = Boolean(exportCarouselState.csvCompleted);
  $('#ecChecklistCardCsv').toggleClass('is-done', csvDone);
  $('#ecCsvCheckBadge').toggleClass('is-done', csvDone).text(csvDone ? '[✓] Completed' : '[ ] Pending');
}

function renderExportCarouselAll() {
  const prof = getActiveRouteProfileObj();
  $('#ecHeaderRouteBadge').text(prof.routeName || ('Route ' + prof.routeId));
  renderExportCarouselStepper();
  renderExportCarouselSlide1();
  renderExportCarouselSlide2();
  renderExportCarouselSlide3();
}

function onCarouselRouteProfileChange(nextRouteId) {
  if (!nextRouteId || typeof StreetNormalizer === 'undefined' || !StreetNormalizer.switchActiveRouteProfile) return;
  const nextCfg = StreetNormalizer.switchActiveRouteProfile(preloadZoneConfig, nextRouteId);
  if (preloadSession) {
    preloadSession.activeRouteId = nextCfg.activeRouteId;
  }
  exportCarouselState.bulkTaskCompleted = false;
  exportCarouselState.csvCompleted = false;

  commitZoneConfigUpdate(nextCfg, 'Switched to ' + ((nextCfg.routeProfiles[nextCfg.activeRouteId] || {}).routeName || nextRouteId));

  // Re-sync selected pills to valid IDs in the newly loaded route profile
  const breakdown = computeCarouselRouteBreakdown();
  const validSet = new Set(breakdown.zones.map(z => z.id));
  validSet.add('unassigned');
  const nextSelected = new Set();
  exportCarouselState.selectedZoneIds.forEach(id => {
    if (validSet.has(id)) nextSelected.add(id);
  });
  if (!nextSelected.size) {
    breakdown.zones.forEach(z => { if (z.count > 0) nextSelected.add(z.id); });
    if (breakdown.unzonedCount > 0) nextSelected.add('unassigned');
  }
  exportCarouselState.selectedZoneIds = nextSelected;
  renderExportCarouselAll();
}

function toggleEcNewRouteForm() {
  $('#ecNewRouteForm').toggleClass('d-none');
}

function createRouteProfileFromCarousel() {
  const id = ($('#ecNewRouteIdInput').val() || '').trim();
  const name = ($('#ecNewRouteNameInput').val() || '').trim();
  const rawZips = ($('#ecNewRouteZipsInput').val() || '').trim();
  if (!id) {
    showToast('Enter a Route ID (e.g. 338)', 'warn');
    return;
  }
  const zips = rawZips.split(',').map(z => z.trim().slice(0, 5)).filter(z => /^\d{5}$/.test(z));
  createAndActivateRouteProfile(id, name || ('Route ' + id), zips);
  $('#ecNewRouteIdInput').val('');
  $('#ecNewRouteNameInput').val('');
  $('#ecNewRouteZipsInput').val('');
  $('#ecNewRouteForm').addClass('d-none');
}

function openZonesWorkspaceFromCarousel() {
  closeBottomSheet('exportCarouselSheet');
  openRouteZonesWorkspace();
}

function toggleCarouselZonePill(zoneId) {
  if (exportCarouselState.selectedZoneIds.has(zoneId)) {
    exportCarouselState.selectedZoneIds.delete(zoneId);
  } else {
    exportCarouselState.selectedZoneIds.add(zoneId);
  }
  exportCarouselState.bulkTaskCompleted = false;
  exportCarouselState.csvCompleted = false;
  renderExportCarouselSlide2();
  renderExportCarouselSlide3();
}

function onCarouselInverseSplitToggle(checked) {
  exportCarouselState.inverseSplit = Boolean(checked);
  exportCarouselState.bulkTaskCompleted = false;
  exportCarouselState.csvCompleted = false;
  renderExportCarouselSlide2();
  renderExportCarouselSlide3();
}

function setCarouselBulkScope(scope) {
  exportCarouselState.bulkScope = scope === 'delta' ? 'delta' : 'all';
  renderExportCarouselSlide3();
}

function setCarouselCsvFormat(fmt) {
  exportCarouselState.csvFormat = fmt === 'roadwarrior' ? 'roadwarrior' : 'circuit';
  renderExportCarouselSlide3();
}

function triggerExportCarouselFilePicker() {
  const el = document.getElementById('ecOnTracSyncFileInput');
  if (el) el.click();
}

async function handleExportCarouselManifestUpload(file) {
  if (!file || !preloadSession) return;
  const name = file.name || 'ontrac_manifest.csv';
  const lower = name.toLowerCase();
  showToast('Syncing ' + name + ' (non-destructive)...', '');

  let rows = [];
  try {
    if (lower.endsWith('.zip') && typeof JSZip !== 'undefined') {
      const zip = await JSZip.loadAsync(file);
      const entries = [];
      zip.forEach((relPath, entry) => {
        if (!entry.dir && !relPath.startsWith('__MACOSX/')) {
          const lr = relPath.toLowerCase();
          if (lr.endsWith('.csv') || lr.endsWith('.tsv') || lr.endsWith('.txt') || lr.endsWith('.xlsx') || lr.endsWith('.xls')) {
            entries.push({ path: relPath, entry });
          }
        }
      });
      for (const item of entries) {
        const il = item.path.toLowerCase();
        if (il.endsWith('.xlsx') || il.endsWith('.xls')) {
          const buf = await item.entry.async('arraybuffer');
          const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
          rows = rows.concat(extractRowsFromWorkbook(wb));
        } else {
          const txt = await item.entry.async('string');
          const parsed = Papa.parse(txt.trim(), { header: true, skipEmptyLines: 'greedy' });
          if (parsed && parsed.data) rows = rows.concat(parsed.data);
        }
      }
    } else if ((lower.endsWith('.xlsx') || lower.endsWith('.xls')) && typeof XLSX !== 'undefined') {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
      rows = extractRowsFromWorkbook(wb);
    } else {
      const txt = await file.text();
      const parsed = Papa.parse(txt.trim(), { header: true, skipEmptyLines: 'greedy' });
      rows = (parsed && parsed.data) || [];
    }
  } catch (err) {
    showToast('Failed to read manifest: ' + (err.message || err), 'err');
    return;
  }

  if (!rows.length) {
    showToast('No readable rows found in uploaded manifest', 'warn');
    return;
  }

  const incomingCandidates = parseRowsToNormalizedCandidatePackages(rows, name);
  if (!incomingCandidates.length) {
    showToast('No valid tracking barcodes found in file', 'warn');
    return;
  }

  // Save pre-merge safety checkpoint, then merge NON-DESTRUCTIVELY (preserving scannedLocally!)
  await saveHistoryCheckpoint('Pre-Sync Checkpoint', true);
  const plan = computeManifestMergePlan(preloadSession.packages, incomingCandidates, name);
  preloadSession.packages = plan.mergedPackages;
  preloadSession.filename = name;
  preloadSession.lastOnTracSyncAt = Date.now();
  preloadSession.timestamp = Date.now();

  autoDetectAndActivateManifestRouteProfile(preloadSession.packages, name, true);
  applySpatialSlottingToSession();
  savePreloadSession();
  renderPreloadSessionUI();

  const localDelta = computeLocalOnlyDeltaPackages(preloadSession.packages).length;
  exportCarouselState.lastMergeSummary =
    'Merged ' + name + ': +' + plan.newlyAdded.length + ' new, ' +
    plan.localAppScansCount + ' local scans preserved, ' +
    localDelta + ' local-only delta.';

  exportCarouselState.bulkTaskCompleted = false;
  exportCarouselState.csvCompleted = false;
  renderExportCarouselAll();
  showToast('OnTrac manifest synced! Local scans preserved.', 'ok');
}

function triggerCarouselBulkTaskAction(shouldLaunchAndScroll) {
  const selRes = computeCarouselSelectionResult();
  const sourcePkgs = exportCarouselState.bulkScope === 'delta'
    ? selRes.localOnlyDelta
    : selRes.selectedPackages;

  if (!sourcePkgs.length) {
    showToast(
      exportCarouselState.bulkScope === 'delta'
        ? '0 Local-Only Delta packages in this split — switch to All Selected'
        : 'No packages selected',
      'warn'
    );
    return;
  }

  const sorted = sortPackagesBySequenceNumeric(sourcePkgs);
  recordBarcodesInSessionLedger(sorted);
  const structured = sorted.map(p => ({
    trackingNumber: p.barcode,
    rawSeqLabel: p.rawSeqLabel || p.seq,
    streetAddress: p.addressLine1 || p.primaryAddr || p.cardAddress || p.address,
    city: p.city || '',
    state: p.state || '',
    zip: p.zip || '',
    recipientName: p.recipient || ''
  }));

  exportCarouselState.bulkTaskCompleted = true;
  renderExportCarouselSlide3();

  if (shouldLaunchAndScroll) {
    exportCarouselState.returnedToBulkTask = true;
    closeBottomSheet('exportCarouselSheet');
    $('#bulkCarouselReturnText').text('Step 1/2 Done (' + sorted.length + ' barcodes queued)');
    $('#bulkCarouselReturnBanner').show();

    window.transferItemsToBulkTask(structured, 'Export Carousel');
    // Enable smooth Auto-Scroll once barcodes render inside dedicated scroller
    setTimeout(() => {
      if (typeof toggleAutoScroll === 'function' && !bulkAutoScrollActive) {
        const scroller = document.getElementById('bulkBarcodeListScroller');
        if (scroller && scroller.scrollHeight > scroller.clientHeight + 2) {
          toggleAutoScroll();
        }
      }
    }, 360);
  } else {
    // Queue in Bulk Task without closing Slide 3
    const lines = structured.map(item => [item.trackingNumber, item.rawSeqLabel ? ('Seq #' + item.rawSeqLabel) : '', item.streetAddress, item.recipientName].filter(Boolean).join(' | '));
    $('#barcodesBatchText').val(lines.join('\n'));
    showToast('Queued ' + sorted.length + ' sequential barcodes in Bulk Task!', 'ok');
  }
}

function returnToExportCarouselStep3() {
  if (typeof pauseBulkAutoScroll === 'function') {
    pauseBulkAutoScroll();
  }
  $('#bulkCarouselReturnBanner').hide();
  exportCarouselState.returnedToBulkTask = false;
  switchToTab('preload-scan-tab');
  setTimeout(() => {
    openExportCarousel(3);
  }, 120);
}

function triggerCarouselCsvAction() {
  const selRes = computeCarouselSelectionResult();
  const sorted = selRes.selectedPackages;
  if (!sorted.length) {
    showToast('No packages selected for CSV export', 'warn');
    return;
  }

  // Temporarily scope active zone slug for filename builder
  const prevZoneSet = new Set(preloadActiveZoneIds);
  preloadActiveZoneIds = new Set(exportCarouselState.selectedZoneIds);
  try {
    if (exportCarouselState.csvFormat === 'roadwarrior') {
      exportAuditedRoadWarriorCsv(sorted);
    } else {
      exportAuditedCircuitCsv(sorted);
    }
  } finally {
    preloadActiveZoneIds = prevZoneSet;
  }

  exportCarouselState.csvCompleted = true;
  renderExportCarouselSlide3();
}

async function logCarouselSessionAndFinish() {
  const selRes = computeCarouselSelectionResult();
  const prof = getActiveRouteProfileObj();
  const zoneLabels = Array.from(exportCarouselState.selectedZoneIds).map(id => {
    if (id === 'unassigned') return 'Unzoned';
    const z = (preloadZoneConfig.zones || []).find(item => item.id === id);
    return z ? (z.label || z.name) : id;
  });

  const snapshot = {
    sessionId: 'export_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    timestamp: new Date().toISOString(),
    updatedAt: Date.now(),
    routeId: prof.routeId,
    routeName: prof.routeName,
    filename: (preloadSession && preloadSession.filename) || 'manifest.csv',
    zonesIncluded: zoneLabels,
    inverseSplit: Boolean(exportCarouselState.inverseSplit),
    packageCount: selRes.selectedCount,
    totalCount: selRes.totalCount,
    scannedCount: selRes.selectedPackages.filter(p => isPkgLocallyScanned(p) || isPkgCarrierScannedOrLoaded(p)).length,
    bulkTaskExported: Boolean(exportCarouselState.bulkTaskCompleted),
    csvExported: Boolean(exportCarouselState.csvCompleted),
    reason: 'Export Split (' + (exportCarouselState.inverseSplit ? 'Inverse' : zoneLabels.join('+')) + ')',
    packages: selRes.selectedPackages.slice()
  };

  try {
    await idbSaveHistorySnapshot(snapshot);
  } catch (e) {}

  exportCarouselState.returnedToBulkTask = false;
  exportCarouselState.isOpen = false;
  $('#bulkCarouselReturnBanner').hide();
  closeBottomSheet('exportCarouselSheet');

  const doneParts = [];
  if (snapshot.bulkTaskExported) doneParts.push('Bulk Task');
  if (snapshot.csvExported) doneParts.push('CSV');
  showToast(
    'Logged ' + prof.routeName + ' split (' + snapshot.packageCount + ' pkgs' + (doneParts.length ? (' • ' + doneParts.join(' + ')) : '') + ')',
    'ok'
  );
}



/* ==========================================================================
   Generate Tab v2 — Two-State Live Capture + Slide-Up Barcode Management Sheet
   ========================================================================== */

let genCaptureMode = 'barcode'; // 'barcode' | 'qr'
let genActiveFormat = 'barcode'; // 'barcode' | 'qr'
let genSheetOpen = false;
let genLiveScanning = false;
let genLiveStream = null;
let genLiveDetector = null;
let genLiveZxing = null;
let genLiveTorchOn = false;
let genLiveLastCode = '';
let genLiveLastTime = 0;
let genTrackingExpanded = false;
let genTrackingFetchedFor = '';

function initGenerateTabV2() {
  // Resume live viewfinder if OCR modal is dismissed without opening State 2
  const ocrModalEl = document.getElementById('ocrReaderModal');
  if (ocrModalEl) {
    ocrModalEl.addEventListener('hidden.bs.modal', function () {
      const genPane = document.getElementById('generate');
      if (genPane && genPane.classList.contains('active') && !genSheetOpen) {
        startGenLiveCamera();
      }
    });
  }

  // Pause/resume camera cleanly on phone screen lock / backgrounding
  document.addEventListener('visibilitychange', function () {
    const genPane = document.getElementById('generate');
    const onGenTab = genPane && genPane.classList.contains('active');
    if (document.hidden) {
      stopGenLiveCamera();
    } else if (onGenTab && !genSheetOpen) {
      startGenLiveCamera();
    }
  });

  // Check URL pre-filled ?tracking=... or initial active Generate tab
  const initialTracking = ($('#barcodeNumber').val() || '').trim();
  const genPane = document.getElementById('generate');
  const isGenActive = genPane && genPane.classList.contains('active');

  if (initialTracking && initialTracking.length > 0) {
    openGenManagementSheet(initialTracking, 'barcode', !isGenActive);
  } else if (isGenActive) {
    startGenLiveCamera();
  }
}

function setGenCaptureMode(mode) {
  genCaptureMode = mode === 'qr' ? 'qr' : 'barcode';
  $('#genCapModeBarcode').toggleClass('active', genCaptureMode === 'barcode');
  $('#genCapModeQr').toggleClass('active', genCaptureMode === 'qr');
  $('#genLiveHelperTitle').text(genCaptureMode === 'qr' ? 'Scan a QR code' : 'Scan a barcode');
  $('#genLiveHelperSub').text(
    genCaptureMode === 'qr'
      ? 'Point your camera at a QR / 2D code or enter text manually'
      : 'Point your camera at the barcode or enter manually'
  );
}

async function startGenLiveCamera() {
  if (genLiveScanning || genSheetOpen) return;
  const genPane = document.getElementById('generate');
  if (!genPane || !genPane.classList.contains('active')) return;

  const video = document.getElementById('genLiveVideo');
  if (!video) return;

  // Ensure exclusive camera access
  if (typeof preloadScanning !== 'undefined' && preloadScanning && typeof stopPreloadCamera === 'function') {
    stopPreloadCamera();
  }
  if (typeof outageScanning !== 'undefined' && outageScanning && typeof stopOutageCamera === 'function') {
    stopOutageCamera();
  }
  stopGenLiveCamera();

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    $('#genLiveHelperSub').text('Camera unavailable on this browser — tap Enter Manually below');
    return;
  }

  try {
    genLiveStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });
    // Guard against tab switch while awaiting permission
    if (genSheetOpen || !genPane.classList.contains('active')) {
      genLiveStream.getTracks().forEach(t => t.stop());
      genLiveStream = null;
      return;
    }
    video.srcObject = genLiveStream;
    await video.play();

    const track = genLiveStream.getVideoTracks()[0];
    if (track && track.getCapabilities && track.getCapabilities().torch) {
      $('#genLiveTorchBtn').show();
    } else {
      $('#genLiveTorchBtn').hide();
    }
  } catch (err) {
    $('#genLiveHelperSub').text('Tap viewfinder to allow camera or use Enter Manually below');
    return;
  }

  genLiveDetector = await createFormatLockedBarcodeDetector(sharedScannerFormatMode);
  genLiveZxing = !genLiveDetector ? createFormatLockedZxingReader(sharedScannerFormatMode) : null;
  syncSharedScannerFilterPillsUI();

  genLiveScanning = true;
  genLiveTorchOn = false;
  $('#genLiveTorchBtn i').attr('class', 'bi bi-lightbulb');

  if (genLiveDetector) {
    loopGenLiveCamera();
  } else if (genLiveZxing) {
    genLiveZxing.decodeFromVideoElement(video, (result) => {
      if (!genLiveScanning || genSheetOpen) return;
      if (result && result.getText()) {
        let fmt = '';
        try {
          const rf = result.getBarcodeFormat();
          fmt = (rf !== undefined && rf !== null) ? String(rf) : '';
        } catch (e) {}
        const validated = validateCameraScanWithSharedFilters(result.getText(), fmt, 'genVfIgnoredToast');
        if (!validated) return;
        onGenLiveDecoded(result.getText(), fmt);
      }
    });
  }
}

async function loopGenLiveCamera() {
  if (!genLiveScanning || genSheetOpen) return;
  const video = document.getElementById('genLiveVideo');
  if (genLiveDetector && video && video.readyState >= 2) {
    try {
      const codes = await genLiveDetector.detect(video);
      if (codes && codes.length) {
        for (const c of codes) {
          if (c.rawValue) {
            const validated = validateCameraScanWithSharedFilters(c.rawValue, c.format || '', 'genVfIgnoredToast');
            if (!validated) continue;
            onGenLiveDecoded(c.rawValue, c.format || '');
            return;
          }
        }
      }
    } catch (e) {}
  }
  if (genLiveScanning && !genSheetOpen) {
    requestAnimationFrame(loopGenLiveCamera);
  }
}

function stopGenLiveCamera() {
  genLiveScanning = false;
  genLiveTorchOn = false;
  if (genLiveZxing) {
    try { genLiveZxing.reset(); } catch (e) {}
    genLiveZxing = null;
  }
  if (genLiveStream) {
    releaseStreamWithTorchOff(genLiveStream);
    genLiveStream = null;
  }
  const video = document.getElementById('genLiveVideo');
  if (video) video.srcObject = null;
  $('#genLiveTorchBtn').removeClass('is-torch-on').hide();
}

function retryGenLiveCameraIfIdle() {
  if (!genLiveScanning && !genSheetOpen) {
    startGenLiveCamera();
  }
}

async function toggleGenLiveTorch() {
  if (!genLiveStream) return;
  const track = genLiveStream.getVideoTracks()[0];
  if (!track) return;
  try {
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.torch) {
      genLiveTorchOn = !genLiveTorchOn;
      await track.applyConstraints({ advanced: [{ torch: genLiveTorchOn }] });
      $('#genLiveTorchBtn').toggleClass('is-torch-on', genLiveTorchOn);
      $('#genLiveTorchBtn i').attr('class', genLiveTorchOn ? 'bi bi-lightbulb-fill' : 'bi bi-lightbulb');
    }
  } catch (e) {}
}

function onGenLiveDecoded(rawCode, format) {
  if (!rawCode || !genLiveScanning) return;
  const now = Date.now();
  if (rawCode === genLiveLastCode && (now - genLiveLastTime) < 1800) return;
  genLiveLastCode = rawCode;
  genLiveLastTime = now;

  try { playPreloadAudio('success'); } catch (e) {}
  if (navigator.vibrate) {
    try { navigator.vibrate([50]); } catch (e) {}
  }

  const fmtLower = String(format || '').toLowerCase();
  const rawTrimmed = String(rawCode).trim();
  const isQrUrl = rawTrimmed.startsWith('http://') || rawTrimmed.startsWith('https://');
  const targetMode = (genCaptureMode === 'qr' || isQrUrl || (fmtLower.includes('qr') && genCaptureMode === 'qr'))
    ? 'qr'
    : 'barcode';

  openGenManagementSheet(rawTrimmed, targetMode);
}

function toggleGenManualEntry() {
  const drawer = $('#genManualExpandWrap');
  const chev = $('#genManualChevron');
  if (drawer.is(':visible')) {
    drawer.slideUp(160);
    chev.removeClass('is-open');
  } else {
    drawer.slideDown(160, function () {
      $('#genManualInput').focus();
    });
    chev.addClass('is-open');
  }
}

function submitGenManualEntry() {
  const rawVal = ($('#genManualInput').val() || '').trim();
  if (!rawVal) {
    showToast('Enter a barcode or text first', 'warn');
    $('#genManualInput').focus();
    return;
  }
  $('#genManualInput').val('');
  $('#genManualExpandWrap').hide();
  $('#genManualChevron').removeClass('is-open');
  openGenManagementSheet(rawVal, genCaptureMode);
}

function enrichGenerateStopInfo(rawInput) {
  const rawTrimmed = String(rawInput || '').trim();
  let trackingClean = rawTrimmed;
  let streetAddr = '';
  let clientName = '';
  let cityStateZip = '';
  let isUrlPayload = rawTrimmed.startsWith('http://') || rawTrimmed.startsWith('https://');

  if (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.parseShippingBarcodePayload) {
    const parsed = StreetNormalizer.parseShippingBarcodePayload(rawTrimmed);
    if (parsed) {
      if (parsed.trackingNumber) trackingClean = parsed.trackingNumber.trim();
      if (parsed.streetAddress) {
        streetAddr = [parsed.streetAddress, parsed.unit].filter(Boolean).join(' ').trim();
      }
      if (parsed.recipientName) clientName = parsed.recipientName.trim();
      const cszParts = [
        parsed.city,
        [parsed.state, parsed.zip].filter(Boolean).join(' ')
      ].filter(Boolean).join(', ');
      if (cszParts) cityStateZip = cszParts;
    }
  } else if (typeof parseOutagePayload === 'function') {
    const parsed = parseOutagePayload(rawTrimmed);
    if (parsed && parsed.barcode) trackingClean = parsed.barcode.trim();
    if (parsed && parsed.address) streetAddr = parsed.address.trim();
    if (parsed && parsed.recipient) clientName = parsed.recipient.trim();
  }

  let matched = false;
  let stopSeq = '';
  if (preloadSession && Array.isArray(preloadSession.packages) && trackingClean) {
    const found = preloadSession.packages.find(p =>
      String(p.barcode || '').toUpperCase().trim() === trackingClean.toUpperCase()
    );
    if (found) {
      matched = true;
      streetAddr = (found.addressLine1 || found.normalizedStreet || found.cardAddress || streetAddr || '').trim();
      if (found.recipient && !clientName) clientName = String(found.recipient).trim();
      const s = found.rawSeqLabel || found.seq;
      if (s !== undefined && s !== null && String(s).trim() !== '' && String(s).trim() !== '?') {
        stopSeq = String(s).trim();
      }
    }
  }

  let subLine = '';
  if (stopSeq && clientName) {
    subLine = 'Stop #' + stopSeq + ' - ' + clientName;
  } else if (stopSeq) {
    subLine = 'Stop #' + stopSeq + (cityStateZip ? ' · ' + cityStateZip : '');
  } else if (clientName && cityStateZip) {
    subLine = clientName + ' · ' + cityStateZip;
  } else if (clientName) {
    subLine = clientName;
  } else if (cityStateZip) {
    subLine = cityStateZip;
  }

  return {
    raw: rawTrimmed,
    qrCleanPayload: isUrlPayload ? rawTrimmed : (trackingClean || rawTrimmed),
    trackingClean: trackingClean || rawTrimmed.slice(0, 32),
    streetAddr: streetAddr ? streetAddr.toUpperCase() : '',
    clientName,
    cityStateZip,
    stopSeq,
    matched,
    subLine
  };
}

function openGenManagementSheet(rawValue, preferredFormat = 'barcode', skipCameraStop = false) {
  if (!rawValue) return;
  if (!skipCameraStop) stopGenLiveCamera();

  const info = enrichGenerateStopInfo(rawValue);
  const upperTracking = info.trackingClean.toUpperCase();

  // Never dump raw giant 2D PDF417 control strings into Code 128; always populate extracted trackingNumber
  $('#barcodeNumber').val(upperTracking);
  $('#qrInput').val(preferredFormat === 'qr' ? info.qrCleanPayload : upperTracking);
  $('#generateStreetClientLabel').val(info.streetAddr);
  $('#generateStopLabelHidden').val(info.subLine);
  $('#generateClientNameHidden').val(info.clientName);

  // Update Emerald Green Matched Pill vs Neutral Slate Unmatched Pill
  const matchPill = $('#generateManifestMatchHint');
  if (info.matched) {
    const labelTxt = info.stopSeq ? ('✓ Stop #' + info.stopSeq + ' Matched') : '✓ Manifest Matched';
    matchPill.text(labelTxt).removeClass('is-unmatched d-none').addClass('is-matched');
  } else {
    matchPill.text('Unmatched Stop').removeClass('is-matched d-none').addClass('is-unmatched');
  }

  // Reset collapsible tracking history state for new barcode
  genTrackingExpanded = false;
  genTrackingFetchedFor = '';
  $('#genTrackingCollapseBody').hide();
  $('#genTrackingChevron').removeClass('is-open');
  $('#genTrackingToggleLabel').text('View Events');
  $('#genTrackingCountBadge').addClass('d-none');
  $('#trackingDetails').empty();

  genSheetOpen = true;
  $('#genCaptureState').hide();
  $('#genManagementSheet').show();

  switchGenerateMode(preferredFormat);
  updateExportModal();
}

function closeGenManagementSheet() {
  genSheetOpen = false;
  $('#barcodeNumber').val('');
  $('#qrInput').val('');
  $('#barcodeBrand').val('');
  $('#generateStreetClientLabel').val('');
  $('#generateStopLabelHidden').val('');
  $('#generateClientNameHidden').val('');
  $('#trackingDetails').empty();
  $('#genTrackingCollapseBody').hide();
  $('#genTrackingChevron').removeClass('is-open');
  $('#genTrackingToggleLabel').text('View Events');
  $('#genTrackingCountBadge').addClass('d-none');
  genTrackingExpanded = false;
  genTrackingFetchedFor = '';

  $('#genManagementSheet').hide();
  $('#genCaptureState').show();

  const genPane = document.getElementById('generate');
  if (genPane && genPane.classList.contains('active')) {
    startGenLiveCamera();
  }
}

function rescanFromGenSheet() {
  closeGenManagementSheet();
}

function openGenSheetOcr() {
  const target = genActiveFormat === 'qr' ? 'qrInput' : 'barcodeNumber';
  openSlimOcrReader(target);
}

function copyGenActiveBarcode() {
  const val = genActiveFormat === 'qr'
    ? ($('#qrInput').val() || $('#barcodeNumber').val() || '').trim()
    : ($('#barcodeNumber').val() || $('#qrInput').val() || '').trim();
  if (!val) return;
  copyPackageBarcode(val);
}

function onGenStreetLabelInput() {
  syncGenHeroCardText();
  updateExportModal();
}

function clearGenStreetClientLabel() {
  $('#generateStreetClientLabel').val('');
  $('#generateStopLabelHidden').val('');
  $('#generateClientNameHidden').val('');
  syncGenHeroCardText();
  updateExportModal();
  $('#generateStreetClientLabel').focus();
}

function syncGenHeroCardText() {
  const streetVal = ($('#generateStreetClientLabel').val() || '').trim().toUpperCase();
  const subVal = ($('#generateStopLabelHidden').val() || '').trim();
  const trackingVal = genActiveFormat === 'qr'
    ? ($('#barcodeNumber').val() || $('#qrInput').val() || '').trim()
    : ($('#barcodeNumber').val() || '').toUpperCase().trim();

  if (streetVal) {
    $('#genHeroLine1').text(streetVal).show();
  } else {
    $('#genHeroLine1').text('').hide();
  }

  if (subVal) {
    $('#genHeroLine2').text(subVal).show();
  } else {
    $('#genHeroLine2').text('').hide();
  }

  $('#genHeroTrackingText').text(trackingVal);
}

function trackGenPackageAndExpand() {
  const tracking = ($('#barcodeNumber').val() || $('#qrInput').val() || '').trim();
  if (!genTrackingExpanded) {
    genTrackingExpanded = true;
    $('#genTrackingCollapseBody').slideDown(180);
    $('#genTrackingChevron').addClass('is-open');
    $('#genTrackingToggleLabel').text('Hide Events');
  }
  genTrackingFetchedFor = tracking;
  trackPackage();
}

function toggleGenTrackingHistory() {
  const tracking = ($('#barcodeNumber').val() || $('#qrInput').val() || '').trim();
  if (genTrackingExpanded) {
    genTrackingExpanded = false;
    $('#genTrackingCollapseBody').slideUp(160);
    $('#genTrackingChevron').removeClass('is-open');
    $('#genTrackingToggleLabel').text('View Events');
  } else {
    genTrackingExpanded = true;
    $('#genTrackingCollapseBody').slideDown(180);
    $('#genTrackingChevron').addClass('is-open');
    $('#genTrackingToggleLabel').text('Hide Events');
    if (tracking && genTrackingFetchedFor !== tracking) {
      genTrackingFetchedFor = tracking;
      trackPackage();
    }
  }
}

async function exportGenHeroLabelPng() {
  const trackingText = ($('#barcodeNumber').val() || $('#qrInput').val() || '').toUpperCase().trim();
  const qrPayload = ($('#qrInput').val() || trackingText).trim();
  if (!trackingText && !qrPayload) {
    showToast('No barcode to export', 'warn');
    return;
  }

  const streetLine = ($('#generateStreetClientLabel').val() || '').trim().toUpperCase();
  const subLine = ($('#generateStopLabelHidden').val() || '').trim();

  // Render crisp 2x High-DPI graphic canvas first
  const graphicCanvas = document.createElement('canvas');
  if (genActiveFormat === 'qr' && typeof QRCode !== 'undefined') {
    await new Promise((resolve) => {
      QRCode.toCanvas(graphicCanvas, qrPayload, {
        width: 420,
        margin: parseInt($('#qrMargin').val()) || 2,
        color: {
          dark: $('#qrColorDark').val() || '#000000',
          light: $('#qrColorLight').val() || '#FFFFFF'
        },
        errorCorrectionLevel: $('#qrCorrection').val() || 'M'
      }, () => resolve());
    });
  } else if (typeof JsBarcode !== 'undefined') {
    JsBarcode(graphicCanvas, trackingText, {
      format: 'CODE128',
      width: trackingText.length > 18 ? 3.2 : 4.0,
      height: 180,
      marginTop: 12,
      marginBottom: 12,
      marginLeft: 32,
      marginRight: 32,
      background: '#FFFFFF',
      lineColor: '#000000',
      displayValue: false
    });
  }

  const padX = 64;
  const padTop = 48;
  const padBottom = 46;
  const line1H = streetLine ? 44 : 0;
  const line2H = subLine ? 36 : 0;
  const headerGap = (streetLine || subLine) ? 18 : 0;
  const bottomTextH = 44;

  const outW = Math.max(graphicCanvas.width + padX * 2, 720);
  const outH = padTop + line1H + line2H + headerGap + graphicCanvas.height + bottomTextH + padBottom;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext('2d');

  // Pure white high-contrast quiet-zone card
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outW, outH);

  let cursorY = padTop;
  ctx.textAlign = 'center';

  if (streetLine) {
    ctx.fillStyle = '#0F172A';
    ctx.font = '800 33px "IBM Plex Sans", Arial, sans-serif';
    ctx.fillText(streetLine.slice(0, 44), outW / 2, cursorY + 28);
    cursorY += line1H;
  }

  if (subLine) {
    ctx.fillStyle = '#64748B';
    ctx.font = '600 24px "IBM Plex Sans", Arial, sans-serif';
    ctx.fillText(subLine.slice(0, 52), outW / 2, cursorY + 22);
    cursorY += line2H;
  }

  cursorY += headerGap;
  const drawX = Math.round((outW - graphicCanvas.width) / 2);
  ctx.drawImage(graphicCanvas, drawX, cursorY);
  cursorY += graphicCanvas.height;

  // Bottom clean monospace tracking string
  ctx.fillStyle = '#0F172A';
  ctx.font = '600 27px "IBM Plex Mono", Consolas, monospace';
  ctx.fillText((trackingText || qrPayload).slice(0, 48), outW / 2, cursorY + 32);

  const dataUrl = outCanvas.toDataURL('image/png');
  const filename = buildGeneratePngFilename(trackingText || 'QR', streetLine);

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();

  showToast('Exported ' + filename, 'ok');
}


/* ==========================================================================
   Shared Scanner Format Locking (2D Only / 1D Only / All) & Carrier Guard
   ========================================================================== */

const SHARED_SCAN_FORMAT_LS_KEY = 'aced_scanner_format_mode_v1';
const SHARED_SCAN_CARRIER_LS_KEY = 'aced_scanner_carrier_filter_v1';

// Default to '2d' (2D Only) and 'auto' (Valid Carriers Auto) per specification
let sharedScannerFormatMode = (function () {
  try {
    const saved = localStorage.getItem(SHARED_SCAN_FORMAT_LS_KEY);
    if (saved === '1d' || saved === 'all' || saved === '2d') return saved;
  } catch (e) {}
  return '2d';
})();

let sharedScannerCarrierFilter = (function () {
  try {
    const saved = localStorage.getItem(SHARED_SCAN_CARRIER_LS_KEY);
    if (saved && ['auto', 'ontrac', 'speedx', 'gobolt', 'any'].includes(saved)) return saved;
  } catch (e) {}
  return 'auto';
})();

const vfIgnoredToastTimers = {};
let lastIgnoredCodeNotice = '';
let lastIgnoredCodeNoticeAt = 0;

function flashViewfinderIgnoredToast(toastElId, message) {
  const el = document.getElementById(toastElId);
  if (!el) return;
  el.textContent = message || 'Ignored non-carrier code';
  el.classList.add('is-visible');
  if (vfIgnoredToastTimers[toastElId]) {
    clearTimeout(vfIgnoredToastTimers[toastElId]);
  }
  vfIgnoredToastTimers[toastElId] = setTimeout(() => {
    el.classList.remove('is-visible');
  }, 1500);
}

async function createFormatLockedBarcodeDetector(formatMode) {
  if (!('BarcodeDetector' in window)) return null;
  const profile = (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.getScannerFormats)
    ? StreetNormalizer.getScannerFormats(formatMode)
    : { barcodeDetector: ['pdf417', 'qr_code', 'data_matrix', 'aztec'] };

  let desired = profile.barcodeDetector.slice();
  if (typeof BarcodeDetector.getSupportedFormats === 'function') {
    try {
      const supported = await BarcodeDetector.getSupportedFormats();
      if (Array.isArray(supported) && supported.length) {
        const supSet = new Set(supported.map(s => String(s).toLowerCase()));
        desired = desired.filter(f => supSet.has(f));
      }
    } catch (e) {}
  }

  if (!desired.length) return null;
  try {
    return new BarcodeDetector({ formats: desired });
  } catch (e) {
    // Fallback without maxicode if browser threw on an unknown enum name
    const safeSub = desired.filter(f => f !== 'maxicode');
    if (!safeSub.length) return null;
    try {
      return new BarcodeDetector({ formats: safeSub });
    } catch (e2) {
      return null;
    }
  }
}

function createFormatLockedZxingReader(formatMode) {
  if (typeof ZXing === 'undefined' || !ZXing.BrowserMultiFormatReader) return null;
  const profile = (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.getScannerFormats)
    ? StreetNormalizer.getScannerFormats(formatMode)
    : { zxing: ['PDF_417', 'QR_CODE', 'DATA_MATRIX', 'AZTEC', 'MAXICODE'] };

  try {
    if (ZXing.DecodeHintType && ZXing.BarcodeFormat) {
      const fmtEnums = profile.zxing
        .map(name => ZXing.BarcodeFormat[name])
        .filter(v => v !== undefined && v !== null);
      if (fmtEnums.length) {
        const hints = new Map();
        hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, fmtEnums);
        return new ZXing.BrowserMultiFormatReader(hints);
      }
    }
    return new ZXing.BrowserMultiFormatReader();
  } catch (e) {
    return null;
  }
}

function syncSharedScannerFilterPillsUI() {
  const mode = (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.normalizeScannerFormatMode)
    ? StreetNormalizer.normalizeScannerFormatMode(sharedScannerFormatMode)
    : sharedScannerFormatMode;
  const is2D = mode === '2d';

  // Sync all Format Mode buttons across Generate, Outage/Build Manifest, Preload, and Modal viewfinders
  document.querySelectorAll('[data-shared-fmt]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-shared-fmt') === mode);
  });

  // Sync all shared Carrier Filter <select> pills
  document.querySelectorAll('.vf-shared-carrier-select').forEach(sel => {
    if (sel.value !== sharedScannerCarrierFilter) {
      sel.value = sharedScannerCarrierFilter;
    }
  });

  // Toggle wider horizontal PDF417 aspect-ratio scan guide boxes when 2D Only is active
  ['genLiveViewfinder', 'genLiveGuideBox', 'outageScanBox', 'genModalReticle', 'preloadScanBox'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('is-2d-wide', is2D);
  });

  // Update helper text hints cleanly
  const genTitle = document.getElementById('genLiveHelperTitle');
  const genSub = document.getElementById('genLiveHelperSub');
  if (genTitle && genSub) {
    if (mode === '2d') {
      genTitle.textContent = genCaptureMode === 'qr' ? 'Scan a QR code' : 'Scan 2D PDF417 or QR';
      genSub.textContent = '2D Only active — ignores 1D bars so PDF417 / QR decodes cleanly';
    } else if (mode === '1d') {
      genTitle.textContent = 'Scan 1D Barcode';
      genSub.textContent = '1D Only active — point camera at linear tracking barcode';
    } else {
      genTitle.textContent = 'Scan 1D or 2D Barcode';
      genSub.textContent = 'Point your camera at any barcode or enter manually';
    }
  }

  const outageStatus = document.getElementById('outageCamStatusText');
  if (outageStatus && outageScanning) {
    outageStatus.textContent = mode === '2d'
      ? '2D Only · Align wide PDF417 / QR'
      : (mode === '1d' ? '1D Only · Align linear bars' : 'All Formats · Align 1D / 2D');
  }
}

async function setSharedScannerFormatMode(newMode) {
  sharedScannerFormatMode = (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.normalizeScannerFormatMode)
    ? StreetNormalizer.normalizeScannerFormatMode(newMode)
    : (['2d', '1d', 'all'].includes(newMode) ? newMode : '2d');

  try { localStorage.setItem(SHARED_SCAN_FORMAT_LS_KEY, sharedScannerFormatMode); } catch (e) {}
  syncSharedScannerFilterPillsUI();

  // Broadcast to embedded scanner.html iframe if mounted
  try {
    document.querySelectorAll('iframe').forEach(frame => {
      if (frame.contentWindow && typeof frame.contentWindow.syncFromParentScannerPrefs === 'function') {
        frame.contentWindow.syncFromParentScannerPrefs(sharedScannerFormatMode, sharedScannerCarrierFilter);
      }
    });
  } catch (e) {}

  // Hot-swap active detectors without interrupting getUserMedia video streams!
  if (genLiveScanning) {
    if (genLiveDetector) {
      genLiveDetector = await createFormatLockedBarcodeDetector(sharedScannerFormatMode);
    } else if (genLiveZxing) {
      stopGenLiveCamera();
      startGenLiveCamera();
    }
  }
  if (outageScanning) {
    if (outageDetector) {
      outageDetector = await createFormatLockedBarcodeDetector(sharedScannerFormatMode);
    } else if (outageZxingReader) {
      stopOutageCamera();
      startOutageCamera();
    }
  }
  if (typeof preloadScanning !== 'undefined' && preloadScanning) {
    if (preloadDetector) {
      preloadDetector = await createFormatLockedBarcodeDetector(sharedScannerFormatMode);
    } else if (preloadZxingReader) {
      stopPreloadCamera();
      startPreloadCamera();
    }
  }
  if (genScanning) {
    if (genDetector) {
      genDetector = await createFormatLockedBarcodeDetector(sharedScannerFormatMode);
    }
  }
}

function setSharedScannerCarrierFilter(newCarrier) {
  sharedScannerCarrierFilter = (typeof StreetNormalizer !== 'undefined' && StreetNormalizer.normalizeCarrierFilterValue)
    ? StreetNormalizer.normalizeCarrierFilterValue(newCarrier)
    : (newCarrier || 'auto');

  try { localStorage.setItem(SHARED_SCAN_CARRIER_LS_KEY, sharedScannerCarrierFilter); } catch (e) {}

  // Also keep Preload carrier pill aligned when compatible
  if (typeof setPreloadCarrierMode === 'function') {
    const mappedPreload = sharedScannerCarrierFilter === 'any' ? 'all' : sharedScannerCarrierFilter;
    preloadCarrierMode = normalizeCarrierModeValue(mappedPreload);
    if (typeof updateCarrierPillUI === 'function') updateCarrierPillUI();
  }

  syncSharedScannerFilterPillsUI();

  try {
    document.querySelectorAll('iframe').forEach(frame => {
      if (frame.contentWindow && typeof frame.contentWindow.syncFromParentScannerPrefs === 'function') {
        frame.contentWindow.syncFromParentScannerPrefs(sharedScannerFormatMode, sharedScannerCarrierFilter);
      }
    });
  } catch (e) {}
}

function validateCameraScanWithSharedFilters(rawText, detectedFormat, ignoredToastId) {
  if (!rawText) return null;
  if (typeof StreetNormalizer !== 'undefined') {
    if (!StreetNormalizer.isDetectedFormatAllowed(detectedFormat, sharedScannerFormatMode)) {
      return null; // Strictly exclude disallowed 1D/2D symbologies silently
    }
    const check = StreetNormalizer.isValidCarrierScan(rawText, sharedScannerCarrierFilter);
    if (!check.valid) {
      const now = Date.now();
      if (rawText !== lastIgnoredCodeNotice || (now - lastIgnoredCodeNoticeAt) > 1200) {
        lastIgnoredCodeNotice = rawText;
        lastIgnoredCodeNoticeAt = now;
        flashViewfinderIgnoredToast(ignoredToastId, 'Ignored non-carrier code');
      }
      return null;
    }
    return check;
  }
  return { valid: true, trackingNumber: String(rawText).trim().toUpperCase(), parsed: { trackingNumber: String(rawText).trim().toUpperCase() } };
}

$(document).ready(function () {
  syncSharedScannerFilterPillsUI();
});


/* ==========================================================================
   Unified Camera Lifecycle Controller (Seamless Tab Handoff & Torch Safety)
   ========================================================================== */

let cameraHandoffSeq = 0;

function releaseStreamWithTorchOff(mediaStream) {
  if (!mediaStream) return;
  try {
    const tracks = mediaStream.getTracks ? mediaStream.getTracks() : [];
    tracks.forEach(t => {
      try {
        if (t.kind === 'video' && t.applyConstraints && t.getSettings) {
          const settings = t.getSettings();
          if (settings && settings.torch) {
            t.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
          }
        }
      } catch (e) {}
      try { t.stop(); } catch (e2) {}
    });
  } catch (e) {}
}

async function releaseAllAppCameras() {
  if (typeof genLiveScanning !== 'undefined' && (genLiveScanning || genLiveStream)) {
    stopGenLiveCamera();
  }
  if (typeof genScanning !== 'undefined' && (genScanning || genStream)) {
    closeGenerateScanner();
  }
  if (typeof outageScanning !== 'undefined' && (outageScanning || outageStream)) {
    stopOutageCamera();
  }
  if (typeof preloadScanning !== 'undefined' && (preloadScanning || preloadStream)) {
    stopPreloadCamera();
  }

  // Also await scanner.html iframe camera teardown if active
  const scanIframe = document.getElementById('scannerTabIframe');
  if (scanIframe && scanIframe.contentWindow && typeof scanIframe.contentWindow.stopScannerFrameCamera === 'function') {
    try {
      await scanIframe.contentWindow.stopScannerFrameCamera();
    } catch (e) {}
  }

  // Brief hardware settle tick so mobile OS releases the camera device cleanly before opening next stream
  await new Promise(r => setTimeout(r, 45));
}

async function handoffCameraToActiveTab(cleanTabId) {
  const mySeq = ++cameraHandoffSeq;
  await releaseAllAppCameras();
  if (mySeq !== cameraHandoffSeq || document.hidden) return;

  if (cleanTabId === 'generate') {
    if (!genSheetOpen) {
      await startGenLiveCamera();
    }
    return;
  }

  if (cleanTabId === 'scanner') {
    const scanIframe = document.getElementById('scannerTabIframe');
    if (scanIframe && scanIframe.contentWindow) {
      if (typeof scanIframe.contentWindow.startScannerFrameCamera === 'function') {
        await scanIframe.contentWindow.startScannerFrameCamera();
      } else {
        scanIframe.addEventListener('load', function onScanFrameReady() {
          scanIframe.removeEventListener('load', onScanFrameReady);
          const pane = document.getElementById('scanner');
          if (pane && pane.classList.contains('active') && scanIframe.contentWindow && typeof scanIframe.contentWindow.startScannerFrameCamera === 'function') {
            scanIframe.contentWindow.startScannerFrameCamera();
          }
        });
      }
    }
    return;
  }

  if (cleanTabId === 'preload-scan') {
    if (preloadSession && preloadSession.active && $('#preloadActiveSection').is(':visible')) {
      if (!preloadUserPaused) {
        await startPreloadCamera();
      }
    } else if ($('#outageIntakeCard').is(':visible')) {
      if (!outageUserPaused) {
        await startOutageCamera();
      }
    }
  }
}

document.addEventListener('visibilitychange', function () {
  if (document.hidden) {
    releaseAllAppCameras();
  } else {
    const activePane = document.querySelector('#nav-tabContent .tab-pane.active');
    if (activePane && activePane.id) {
      handoffCameraToActiveTab(activePane.id);
    }
  }
});

