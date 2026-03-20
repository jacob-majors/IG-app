/* =============================================
   CONSTANTS
   ============================================= */
const SLIDE_W = 1080;

const FORMATS = {
  '1:1':  { w: 1080, h: 1080 },
  '4:5':  { w: 1080, h: 1350 },
  '4:3':  { w: 1080, h:  810 },
  '9:16': { w: 1080, h: 1920 },
};

const GUIDE_COLOR      = 'rgba(0, 140, 255, 0.9)';
const GUIDE_FILL       = 'rgba(0, 140, 255, 0.06)';
const HANDLE_PX        = 10;   // corner handle size in screen px
const HANDLE_HIT       = 14;   // hit radius in screen px
const MIN_LAYER_SIZE   = 40;   // minimum real px

/* =============================================
   APP MODE
   ============================================= */
let appMode = 'borders';

/* =============================================
   BORDERS STATE
   ============================================= */
const B = {
  images:            [],
  borderSize:        40,
  borderColor:       '#ffffff',
  borderColor2:      '#000000',
  borderStyle:       'solid',
  exportFormat:      'jpeg',
  dragSrcId:         null,
  previewRafPending: false,
};

/* =============================================
   CAROUSEL STATE
   ============================================= */
const C = {
  format:       '1:1',
  slideCount:   3,
  bgColor:      '#000000',
  exportFormat: 'jpeg',
  layers:       [],
  selectedId:   null,
  nextZ:        1,
  scale:        1,
  drag:         { active: false },
  renderPending: false,
};

/* =============================================
   BORDERS — CANVAS RENDERING
   ============================================= */
function bordersDrawImage(ctx, img, canvasW, canvasH, borderPx) {
  if (B.borderStyle === 'solid' || borderPx === 0) {
    ctx.fillStyle = B.borderColor;
    ctx.fillRect(0, 0, canvasW, canvasH);
  } else {
    let grd = B.borderStyle === 'gradient-v'
      ? ctx.createLinearGradient(0, 0, 0, canvasH)
      : ctx.createLinearGradient(0, 0, canvasW, 0);
    grd.addColorStop(0, B.borderColor);
    grd.addColorStop(1, B.borderColor2);
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, canvasW, canvasH);
  }
  if (borderPx > 0) {
    ctx.drawImage(img, borderPx, borderPx, canvasW - borderPx * 2, canvasH - borderPx * 2);
  } else {
    ctx.drawImage(img, 0, 0, canvasW, canvasH);
  }
}

function bordersRenderPreview(entry, canvasEl) {
  const img = entry.img;
  const MAX = 560;
  const scale = Math.min(MAX / img.naturalWidth, MAX / img.naturalHeight, 1);
  const cw = Math.round(img.naturalWidth  * scale);
  const ch = Math.round(img.naturalHeight * scale);
  canvasEl.width  = cw;
  canvasEl.height = ch;
  const scaledBorder = Math.round((B.borderSize / img.naturalWidth) * cw);
  bordersDrawImage(canvasEl.getContext('2d'), img, cw, ch, scaledBorder);
}

function bordersRenderToBlob(entry) {
  return new Promise((resolve, reject) => {
    const img    = entry.img;
    const border = B.borderSize;
    const cw     = img.naturalWidth  + border * 2;
    const ch     = img.naturalHeight + border * 2;
    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    bordersDrawImage(canvas.getContext('2d'), img, cw, ch, border);
    const mime    = B.exportFormat === 'png' ? 'image/png' : 'image/jpeg';
    const quality = B.exportFormat === 'png' ? undefined : 0.97;
    canvas.toBlob(b => b ? resolve(b) : reject(new Error('toBlob failed')), mime, quality);
  });
}

/* =============================================
   BORDERS — GRID
   ============================================= */
function bordersRenderGrid() {
  const grid = document.getElementById('imageGrid');
  const existing = new Map();
  grid.querySelectorAll('.image-card').forEach(el => existing.set(el.dataset.id, el));

  const newIds = new Set(B.images.map(e => e.id));
  existing.forEach((el, id) => { if (!newIds.has(id)) el.remove(); });

  B.images.forEach((entry, i) => {
    let card = existing.get(entry.id);
    if (!card) card = bordersCreateCard(entry);
    card.querySelector('.card-index').textContent = `${i + 1} of ${B.images.length}`;
    bordersRenderPreview(entry, card.querySelector('.preview-canvas'));
    grid.appendChild(card);
  });

  bordersUpdateDownloadBtn();
}

function bordersCreateCard(entry) {
  const card = document.createElement('div');
  card.className   = 'image-card';
  card.dataset.id  = entry.id;
  card.draggable   = true;

  card.innerHTML = `
    <div class="drag-handle">⠿⠿</div>
    <span class="card-index"></span>
    <canvas class="preview-canvas"></canvas>
    <div class="card-footer">
      <span class="card-filename" title="${entry.label}">${entry.label}</span>
      <button class="btn-icon btn-download" title="Download">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
          <path d="M7 10L3 6h2.5V1h3v5H11L7 10z"/>
          <rect x="1" y="11.5" width="12" height="1.5" rx="0.75"/>
        </svg>
      </button>
      <button class="btn-icon btn-remove" title="Remove">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
          <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
        </svg>
      </button>
    </div>
  `;

  card.querySelector('.btn-download').addEventListener('click', e => {
    e.stopPropagation();
    bordersDownloadSingle(entry);
  });
  card.querySelector('.btn-remove').addEventListener('click', e => {
    e.stopPropagation();
    B.images = B.images.filter(x => x.id !== entry.id);
    bordersRenderGrid();
  });

  bordersSetupCardDrag(card);
  bordersSetupCardTouch(card);
  return card;
}

function bordersRenderAllPreviews() {
  if (B.previewRafPending) return;
  B.previewRafPending = true;
  requestAnimationFrame(() => {
    B.previewRafPending = false;
    document.querySelectorAll('.image-card').forEach(card => {
      const entry = B.images.find(e => e.id === card.dataset.id);
      if (entry) bordersRenderPreview(entry, card.querySelector('.preview-canvas'));
    });
  });
}

function bordersUpdateDownloadBtn() {
  const btn = document.getElementById('downloadAll');
  btn.disabled = B.images.length === 0;
  btn.innerHTML = B.images.length > 0
    ? `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M8 12l-4-4h2.5V2h3v6H12L8 12z"/><rect x="2" y="13" width="12" height="1.5" rx="0.75"/></svg> Download All (${B.images.length}) as ZIP`
    : `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M8 12l-4-4h2.5V2h3v6H12L8 12z"/><rect x="2" y="13" width="12" height="1.5" rx="0.75"/></svg> Download All (ZIP)`;
}

/* =============================================
   BORDERS — ADD / EXPORT
   ============================================= */
function bordersAddImages(files) {
  const imgs = Array.from(files).filter(f => f.type.startsWith('image/'));
  if (files.length - imgs.length > 0) showToast(`${files.length - imgs.length} file(s) skipped`);
  if (!imgs.length) return;

  let done = 0;
  imgs.forEach(file => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        B.images.push({ id: crypto.randomUUID(), file, img, label: file.name });
        if (++done === imgs.length) bordersRenderGrid();
      };
      img.onerror = () => { showToast(`Failed: ${file.name}`); if (++done === imgs.length) bordersRenderGrid(); };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function bordersGetFilename(entry, i) {
  const ext  = B.exportFormat === 'png' ? 'png' : 'jpg';
  const num  = String(i + 1).padStart(2, '0');
  const base = entry.label.replace(/\.[^.]+$/, '');
  return `carousel_${num}_${base}.${ext}`;
}

async function bordersDownloadSingle(entry) {
  try {
    const blob = await bordersRenderToBlob(entry);
    saveAs(blob, bordersGetFilename(entry, B.images.indexOf(entry)));
  } catch (err) { showToast('Export failed: ' + err.message); }
}

async function bordersDownloadZip() {
  if (!B.images.length) return;
  const btn  = document.getElementById('downloadAll');
  const prog = document.getElementById('exportProgress');
  btn.disabled = true;
  try {
    const zip = new JSZip();
    for (let i = 0; i < B.images.length; i++) {
      prog.textContent = `Generating ${i + 1} of ${B.images.length}…`;
      const blob = await bordersRenderToBlob(B.images[i]);
      zip.file(bordersGetFilename(B.images[i], i), blob);
    }
    prog.textContent = 'Building ZIP…';
    const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    saveAs(zipBlob, 'instagram_carousel.zip');
    prog.textContent = '';
    showToast(`${B.images.length} image${B.images.length > 1 ? 's' : ''} downloaded!`);
  } catch (err) {
    prog.textContent = '';
    showToast('Export failed: ' + err.message);
  } finally {
    btn.disabled = false;
    bordersUpdateDownloadBtn();
  }
}

/* =============================================
   BORDERS — DRAG REORDER (DESKTOP)
   ============================================= */
function bordersSetupCardDrag(card) {
  card.addEventListener('dragstart', e => {
    B.dragSrcId = card.dataset.id;
    card.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
  });
  card.addEventListener('dragend', () => {
    card.classList.remove('dragging');
    document.querySelectorAll('.image-card').forEach(c => c.classList.remove('drag-target'));
    B.dragSrcId = null;
    bordersReorderFromDom();
  });
  card.addEventListener('dragover', e => {
    e.preventDefault();
    if (card.dataset.id === B.dragSrcId) return;
    document.querySelectorAll('.image-card').forEach(c => c.classList.remove('drag-target'));
    card.classList.add('drag-target');
  });
  card.addEventListener('drop', e => {
    e.preventDefault();
    if (!B.dragSrcId || card.dataset.id === B.dragSrcId) return;
    const src = document.querySelector(`.image-card[data-id="${B.dragSrcId}"]`);
    if (!src) return;
    const grid = document.getElementById('imageGrid');
    const cards = Array.from(grid.querySelectorAll('.image-card'));
    cards.indexOf(src) < cards.indexOf(card) ? card.after(src) : card.before(src);
    card.classList.remove('drag-target');
  });
}

function bordersReorderFromDom() {
  const ids = Array.from(document.querySelectorAll('.image-card')).map(c => c.dataset.id);
  B.images.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  B.images.forEach((e, i) => {
    const card = document.querySelector(`.image-card[data-id="${e.id}"]`);
    if (card) card.querySelector('.card-index').textContent = `${i + 1} of ${B.images.length}`;
  });
}

/* =============================================
   BORDERS — TOUCH REORDER (POINTER EVENTS)
   ============================================= */
let pDrag = { active: false, card: null, clone: null, timer: null, offsetX: 0, offsetY: 0 };

function bordersSetupCardTouch(card) {
  card.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || e.pointerType === 'mouse') return;
    const rect = card.getBoundingClientRect();
    pDrag.offsetX = e.clientX - rect.left;
    pDrag.offsetY = e.clientY - rect.top;
    pDrag.card    = card;
    pDrag.active  = true;

    pDrag.timer = setTimeout(() => {
      const clone = card.cloneNode(true);
      clone.className = 'image-card drag-clone';
      clone.style.cssText = `width:${rect.width}px;height:${rect.height}px;left:${e.clientX - pDrag.offsetX}px;top:${e.clientY - pDrag.offsetY}px;`;
      document.body.appendChild(clone);
      pDrag.clone = clone;
      card.classList.add('dragging');
    }, 180);

    card.setPointerCapture(e.pointerId);
    document.addEventListener('pointermove', onTouchMove, { passive: false });
    document.addEventListener('pointerup',   onTouchUp);
    document.addEventListener('pointercancel', onTouchUp);
  });
}

function onTouchMove(e) {
  if (!pDrag.active || !pDrag.clone) return;
  e.preventDefault();
  pDrag.clone.style.left = (e.clientX - pDrag.offsetX) + 'px';
  pDrag.clone.style.top  = (e.clientY - pDrag.offsetY) + 'px';
  pDrag.clone.style.pointerEvents = 'none';
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const t  = el && el.closest('.image-card:not(.dragging)');
  document.querySelectorAll('.image-card').forEach(c => c.classList.remove('drag-target'));
  if (t) t.classList.add('drag-target');
}

function onTouchUp(e) {
  clearTimeout(pDrag.timer);
  document.removeEventListener('pointermove', onTouchMove);
  document.removeEventListener('pointerup',   onTouchUp);
  document.removeEventListener('pointercancel', onTouchUp);
  if (!pDrag.active) return;

  if (pDrag.clone) {
    pDrag.clone.style.pointerEvents = 'none';
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const t  = el && el.closest('.image-card:not(.dragging)');
    if (t && t !== pDrag.card) {
      const grid  = document.getElementById('imageGrid');
      const cards = Array.from(grid.querySelectorAll('.image-card'));
      cards.indexOf(pDrag.card) < cards.indexOf(t) ? t.after(pDrag.card) : t.before(pDrag.card);
    }
    pDrag.clone.remove();
    pDrag.clone = null;
  }

  if (pDrag.card) pDrag.card.classList.remove('dragging');
  document.querySelectorAll('.image-card').forEach(c => c.classList.remove('drag-target'));
  pDrag.active = false;
  pDrag.card   = null;
  bordersReorderFromDom();
}

/* =============================================
   BORDERS — SETUP
   ============================================= */
function bordersSetup() {
  const dz        = document.getElementById('dropZone');
  const fileInput = document.getElementById('fileInput');
  const browseBtn = document.getElementById('browseBtn');

  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop',     e => e.preventDefault());

  dz.addEventListener('dragover',  e => { e.preventDefault(); dz.classList.add('drag-over'); });
  dz.addEventListener('dragleave', e => { if (!dz.contains(e.relatedTarget)) dz.classList.remove('drag-over'); });
  dz.addEventListener('drop',      e => { e.preventDefault(); dz.classList.remove('drag-over'); bordersAddImages(e.dataTransfer.files); });
  dz.addEventListener('click',     e => { if (e.target !== browseBtn) fileInput.click(); });
  browseBtn.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });
  fileInput.addEventListener('change', () => { if (fileInput.files.length) bordersAddImages(fileInput.files); fileInput.value = ''; });

  // Controls
  const sizeEl    = document.getElementById('borderSize');
  const sizeLabel = document.getElementById('borderSizeValue');
  const colorEl   = document.getElementById('borderColor');
  const color2El  = document.getElementById('borderColor2');
  const styleEl   = document.getElementById('borderStyle');
  const fmtEl     = document.getElementById('exportFormat');
  const c2Group   = document.getElementById('color2Group');

  sizeEl.addEventListener('input', () => {
    B.borderSize = parseInt(sizeEl.value, 10);
    sizeLabel.textContent = B.borderSize + 'px';
    bordersRenderAllPreviews();
  });
  colorEl.addEventListener('input',  () => { B.borderColor  = colorEl.value;  bordersRenderAllPreviews(); });
  color2El.addEventListener('input', () => { B.borderColor2 = color2El.value; bordersRenderAllPreviews(); });
  styleEl.addEventListener('change', () => {
    B.borderStyle = styleEl.value;
    c2Group.style.display = B.borderStyle !== 'solid' ? '' : 'none';
    bordersRenderAllPreviews();
  });
  fmtEl.addEventListener('change', () => { B.exportFormat = fmtEl.value; });

  document.querySelectorAll('.preset').forEach(btn => {
    btn.addEventListener('click', () => {
      B.borderColor = btn.dataset.color;
      colorEl.value = btn.dataset.color;
      document.querySelectorAll('.preset').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      bordersRenderAllPreviews();
    });
  });
  document.querySelector(`.preset[data-color="${B.borderColor}"]`)?.classList.add('active');

  document.getElementById('downloadAll').addEventListener('click', bordersDownloadZip);
  bordersUpdateDownloadBtn();
}

/* =============================================
   CAROUSEL — HELPERS
   ============================================= */
function carouselGetFmt()   { return FORMATS[C.format]; }
function carouselTotalW()   { return SLIDE_W * C.slideCount; }
function carouselTotalH()   { return carouselGetFmt().h; }
function carouselGetCanvas(){ return document.getElementById('carouselCanvas'); }

function carouselRecalcScale() {
  const container = document.getElementById('stageContainer');
  if (!container) return;
  const avail  = container.clientWidth - 2; // slight inset for border
  const realW  = carouselTotalW();
  C.scale      = Math.max(0.05, avail / realW);

  const canvas = carouselGetCanvas();
  const w = Math.round(realW * C.scale);
  const h = Math.round(carouselTotalH() * C.scale);
  canvas.width  = w;
  canvas.height = h;
  canvas.style.width  = w + 'px';
  canvas.style.height = h + 'px';
}

/* =============================================
   CAROUSEL — RENDER
   ============================================= */
function carouselScheduleRender() {
  if (C.renderPending) return;
  C.renderPending = true;
  requestAnimationFrame(() => {
    C.renderPending = false;
    carouselRender();
  });
}

function carouselRender() {
  const canvas = carouselGetCanvas();
  if (!canvas.width) return;
  const ctx    = canvas.getContext('2d');
  const { scale, layers, selectedId, slideCount, bgColor } = C;
  const W = canvas.width, H = canvas.height;

  // 1 — background
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, W, H);

  // 2 — slide zone tint (alternating subtle bands)
  for (let i = 0; i < slideCount; i++) {
    if (i % 2 === 1) {
      ctx.fillStyle = 'rgba(255,255,255,0.015)';
      ctx.fillRect(Math.round(i * SLIDE_W * scale), 0, Math.round(SLIDE_W * scale), H);
    }
  }

  // 3 — layers sorted by zIndex
  const sorted = [...layers].sort((a, b) => a.zIndex - b.zIndex);
  for (const layer of sorted) {
    ctx.drawImage(
      layer.img,
      Math.round(layer.x * scale),
      Math.round(layer.y * scale),
      Math.round(layer.w * scale),
      Math.round(layer.h * scale)
    );
  }

  // 4 — guide lines at slide boundaries
  ctx.save();
  for (let i = 1; i < slideCount; i++) {
    const gx = Math.round(i * SLIDE_W * scale);

    // Soft fill on each guide
    ctx.fillStyle = GUIDE_FILL;
    const gw = Math.max(1, Math.round(scale * 2));
    ctx.fillRect(gx - gw, 0, gw * 2, H);

    // Guide line
    ctx.strokeStyle = GUIDE_COLOR;
    ctx.lineWidth   = 1.5;
    ctx.setLineDash([8, 5]);
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();

    // Slide label tabs at top
    const label = `Slide ${i + 1}`;
    const tabW  = 56, tabH = 20;
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(0,140,255,0.85)';
    ctx.beginPath();
    ctx.roundRect(gx + 6, 8, tabW, tabH, 4);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font      = `600 10px -apple-system, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(label, gx + 12, 22);
  }

  // "Slide 1" label at the top-left
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(0,140,255,0.85)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 50, 20, 4);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font      = `600 10px -apple-system, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText('Slide 1', 14, 22);

  ctx.restore();

  // 5 — selection handles
  if (selectedId) {
    const sel = layers.find(l => l.id === selectedId);
    if (sel) carouselDrawHandles(ctx, sel, scale);
  }
}

function carouselDrawHandles(ctx, layer, scale) {
  const x = Math.round(layer.x * scale);
  const y = Math.round(layer.y * scale);
  const w = Math.round(layer.w * scale);
  const h = Math.round(layer.h * scale);
  const H = HANDLE_PX;

  ctx.save();
  // Selection box
  ctx.strokeStyle = '#0078ff';
  ctx.lineWidth   = 1.5;
  ctx.setLineDash([]);
  ctx.strokeRect(x, y, w, h);

  // Corner handles
  const corners = [
    [x,     y    ],
    [x + w, y    ],
    [x,     y + h],
    [x + w, y + h],
  ];
  ctx.fillStyle   = '#fff';
  ctx.strokeStyle = '#0078ff';
  ctx.lineWidth   = 1.5;
  for (const [cx, cy] of corners) {
    ctx.fillRect(cx - H/2, cy - H/2, H, H);
    ctx.strokeRect(cx - H/2, cy - H/2, H, H);
  }
  ctx.restore();
}

/* =============================================
   CAROUSEL — HIT TESTING
   ============================================= */
function carouselClientToCanvas(clientX, clientY) {
  const rect = carouselGetCanvas().getBoundingClientRect();
  return { x: clientX - rect.left, y: clientY - rect.top };
}

function carouselHitTest(sx, sy, layer) {
  const { scale } = C;
  const lx = layer.x * scale, ly = layer.y * scale;
  const lw = layer.w * scale, lh = layer.h * scale;
  const R  = HANDLE_HIT;

  if (Math.abs(sx - lx)      <= R && Math.abs(sy - ly)      <= R) return 'resize-nw';
  if (Math.abs(sx - (lx+lw)) <= R && Math.abs(sy - ly)      <= R) return 'resize-ne';
  if (Math.abs(sx - lx)      <= R && Math.abs(sy - (ly+lh)) <= R) return 'resize-sw';
  if (Math.abs(sx - (lx+lw)) <= R && Math.abs(sy - (ly+lh)) <= R) return 'resize-se';
  if (sx >= lx && sx <= lx+lw && sy >= ly && sy <= ly+lh)         return 'move';
  return null;
}

/* =============================================
   CAROUSEL — POINTER EVENTS
   ============================================= */
function carouselSetupPointerEvents() {
  const canvas = carouselGetCanvas();

  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    const { x: sx, y: sy } = carouselClientToCanvas(e.clientX, e.clientY);

    // Hit test layers top-to-bottom (highest z first)
    const sorted = [...C.layers].sort((a, b) => b.zIndex - a.zIndex);
    let hit = null, hitMode = null;
    for (const layer of sorted) {
      const mode = carouselHitTest(sx, sy, layer);
      if (mode) { hit = layer; hitMode = mode; break; }
    }

    if (hit) {
      C.selectedId = hit.id;
      C.drag = {
        active:       true,
        mode:         hitMode,
        layerId:      hit.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX:       hit.x,
        startY:       hit.y,
        startW:       hit.w,
        startH:       hit.h,
      };
      canvas.setPointerCapture(e.pointerId);
    } else {
      C.selectedId = null;
    }

    carouselScheduleRender();
    carouselUpdateLayerPanel();
  });

  canvas.addEventListener('pointermove', e => {
    const { drag, scale } = C;

    // Cursor feedback when not dragging
    if (!drag.active) {
      const { x: sx, y: sy } = carouselClientToCanvas(e.clientX, e.clientY);
      const sorted = [...C.layers].sort((a, b) => b.zIndex - a.zIndex);
      let cursor = 'default';
      for (const layer of sorted) {
        const m = carouselHitTest(sx, sy, layer);
        if (m === 'move')                                    { cursor = 'move';        break; }
        if (m === 'resize-nw' || m === 'resize-se')         { cursor = 'nwse-resize'; break; }
        if (m === 'resize-ne' || m === 'resize-sw')         { cursor = 'nesw-resize'; break; }
      }
      canvas.style.cursor = cursor;
      return;
    }

    const dxR = (e.clientX - drag.startClientX) / scale;
    const dyR = (e.clientY - drag.startClientY) / scale;
    const layer = C.layers.find(l => l.id === drag.layerId);
    if (!layer) return;
    const MIN = MIN_LAYER_SIZE;

    if (drag.mode === 'move') {
      layer.x = drag.startX + dxR;
      layer.y = drag.startY + dyR;
    } else if (drag.mode === 'resize-se') {
      layer.w = Math.max(MIN, drag.startW + dxR);
      layer.h = Math.max(MIN, drag.startH + dyR);
    } else if (drag.mode === 'resize-sw') {
      layer.w = Math.max(MIN, drag.startW - dxR);
      layer.x = drag.startX + (drag.startW - layer.w);
      layer.h = Math.max(MIN, drag.startH + dyR);
    } else if (drag.mode === 'resize-ne') {
      layer.w = Math.max(MIN, drag.startW + dxR);
      layer.h = Math.max(MIN, drag.startH - dyR);
      layer.y = drag.startY + (drag.startH - layer.h);
    } else if (drag.mode === 'resize-nw') {
      layer.w = Math.max(MIN, drag.startW - dxR);
      layer.x = drag.startX + (drag.startW - layer.w);
      layer.h = Math.max(MIN, drag.startH - dyR);
      layer.y = drag.startY + (drag.startH - layer.h);
    }

    carouselScheduleRender();
  });

  canvas.addEventListener('pointerup', () => {
    C.drag = { active: false };
  });

  canvas.addEventListener('pointercancel', () => {
    // Restore snapshot
    if (C.drag.active) {
      const layer = C.layers.find(l => l.id === C.drag.layerId);
      if (layer) {
        layer.x = C.drag.startX; layer.y = C.drag.startY;
        layer.w = C.drag.startW; layer.h = C.drag.startH;
      }
    }
    C.drag = { active: false };
    carouselScheduleRender();
  });
}

/* =============================================
   CAROUSEL — DROP ON CANVAS
   ============================================= */
function carouselSetupDrop() {
  const container = document.getElementById('stageContainer');
  const canvas    = carouselGetCanvas();

  container.addEventListener('dragover', e => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    container.classList.add('drop-active');
  });
  container.addEventListener('dragleave', e => {
    if (!container.contains(e.relatedTarget)) container.classList.remove('drop-active');
  });
  container.addEventListener('drop', e => {
    e.preventDefault();
    container.classList.remove('drop-active');
    const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/'));
    if (!files.length) return;

    // Determine target slide from drop position
    const { x: sx } = carouselClientToCanvas(e.clientX, e.clientY);
    const realX      = sx / C.scale;
    const slideIdx   = Math.max(0, Math.min(C.slideCount - 1, Math.floor(realX / SLIDE_W)));

    files.forEach((file, i) => {
      carouselLoadImage(file, (slideIdx + i) % C.slideCount);
    });
  });
}

/* =============================================
   CAROUSEL — LOAD IMAGE AS LAYER
   ============================================= */
function carouselLoadImage(file, slideIndex) {
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      const fmt    = carouselGetFmt();
      const aspect = img.naturalWidth / img.naturalHeight;

      // Cover: scale so image fills the entire slide (no gaps, may overflow edges)
      const slideAspect = SLIDE_W / fmt.h;
      let w, h;
      if (aspect > slideAspect) {
        // Image wider than slide — match height, let width overflow
        h = fmt.h;
        w = Math.round(fmt.h * aspect);
      } else {
        // Image taller than slide — match width, let height overflow
        w = SLIDE_W;
        h = Math.round(SLIDE_W / aspect);
      }

      // Center in target slide
      const x = slideIndex * SLIDE_W + Math.round((SLIDE_W - w) / 2);
      const y = Math.round((fmt.h - h) / 2);

      const maxZ = C.layers.reduce((m, l) => Math.max(m, l.zIndex), 0);
      C.layers.push({ id: crypto.randomUUID(), img, label: file.name, x, y, w, h, zIndex: maxZ + 1 });
      C.selectedId = C.layers[C.layers.length - 1].id;

      carouselScheduleRender();
      carouselUpdateLayerPanel();
      carouselUpdateDropOverlay();
      carouselUpdateExportBtn();
    };
    img.onerror = () => showToast(`Failed to load "${file.name}"`);
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

/* =============================================
   CAROUSEL — LAYER PANEL
   ============================================= */
function carouselUpdateLayerPanel() {
  const panel = document.getElementById('layerPanel');
  const { selectedId, layers } = C;
  panel.style.display = selectedId ? '' : 'none';
  if (!selectedId || !layers.length) return;

  const layer = layers.find(l => l.id === selectedId);
  if (!layer) return;
  const maxZ  = Math.max(...layers.map(l => l.zIndex));
  const minZ  = Math.min(...layers.map(l => l.zIndex));
  document.getElementById('btnBringFront').disabled = layer.zIndex === maxZ;
  document.getElementById('btnSendBack').disabled   = layer.zIndex === minZ;
}

function carouselDeleteSelected() {
  C.layers    = C.layers.filter(l => l.id !== C.selectedId);
  C.selectedId = null;
  carouselScheduleRender();
  carouselUpdateLayerPanel();
  carouselUpdateDropOverlay();
  carouselUpdateExportBtn();
}

function carouselBringFront() {
  const layer = C.layers.find(l => l.id === C.selectedId);
  if (!layer) return;
  layer.zIndex = Math.max(...C.layers.map(l => l.zIndex)) + 1;
  carouselScheduleRender();
  carouselUpdateLayerPanel();
}

function carouselSendBack() {
  const layer = C.layers.find(l => l.id === C.selectedId);
  if (!layer) return;
  layer.zIndex = Math.min(...C.layers.map(l => l.zIndex)) - 1;
  carouselScheduleRender();
  carouselUpdateLayerPanel();
}

function carouselUpdateDropOverlay() {
  const overlay = document.getElementById('stageDropOverlay');
  overlay.classList.toggle('hidden', C.layers.length > 0);
}

function carouselUpdateExportBtn() {
  document.getElementById('exportCarousel').disabled = C.layers.length === 0;
}

/* =============================================
   CAROUSEL — RULER
   ============================================= */
function carouselUpdateRuler() {
  const ruler  = document.getElementById('slideRuler');
  const canvas = carouselGetCanvas();
  ruler.style.width = canvas.style.width || '100%';
  ruler.innerHTML   = '';
  for (let i = 0; i < C.slideCount; i++) {
    const cell = document.createElement('div');
    cell.className   = 'ruler-cell';
    cell.textContent = `Slide ${i + 1}`;
    ruler.appendChild(cell);
  }
}

/* =============================================
   CAROUSEL — EXPORT
   ============================================= */
async function carouselExport() {
  if (!C.layers.length) return;
  const btn    = document.getElementById('exportCarousel');
  const prog   = document.getElementById('carouselProgress');
  btn.disabled = true;
  try {
    const sorted = [...C.layers].sort((a, b) => a.zIndex - b.zIndex);
    const fmt    = carouselGetFmt();

    for (let i = 0; i < C.slideCount; i++) {
      prog.textContent = `Saving slide ${i + 1} of ${C.slideCount}…`;
      const blob     = await carouselRenderSlideToBlob(i, sorted, fmt);
      const filename = `slide_${String(i + 1).padStart(2, '0')}.png`;
      saveAs(blob, filename);
      // Small gap so browsers don't block multiple downloads
      if (i < C.slideCount - 1) await new Promise(r => setTimeout(r, 400));
    }

    prog.textContent = '';
    showToast(`${C.slideCount} slide${C.slideCount > 1 ? 's' : ''} saved!`);
  } catch (err) {
    prog.textContent = '';
    showToast('Export failed: ' + err.message);
  } finally {
    btn.disabled = false;
    carouselUpdateExportBtn();
  }
}

function carouselRenderSlideToBlob(slideIndex, sortedLayers, fmt) {
  return new Promise((resolve, reject) => {
    const canvas  = document.createElement('canvas');
    canvas.width  = SLIDE_W;
    canvas.height = fmt.h;
    const ctx     = canvas.getContext('2d');

    // Background
    ctx.fillStyle = C.bgColor;
    ctx.fillRect(0, 0, SLIDE_W, fmt.h);

    // Offset for this slide
    const offsetX = slideIndex * SLIDE_W;

    for (const layer of sortedLayers) {
      const drawX = layer.x - offsetX;
      const drawY = layer.y;
      // Skip fully out-of-bounds layers (optimization)
      if (drawX + layer.w <= 0 || drawX >= SLIDE_W) continue;
      if (drawY + layer.h <= 0 || drawY >= fmt.h)   continue;
      // canvas.drawImage clips naturally at canvas boundaries
      ctx.drawImage(layer.img, drawX, drawY, layer.w, layer.h);
    }

    canvas.toBlob(b => b ? resolve(b) : reject(new Error('toBlob failed')), 'image/png');
  });
}

/* =============================================
   CAROUSEL — SETUP
   ============================================= */
function carouselSetup() {
  carouselRecalcScale();
  carouselRender();
  carouselUpdateRuler();
  carouselSetupPointerEvents();
  carouselSetupDrop();

  // Format buttons
  document.querySelectorAll('.fmt-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      C.format = btn.dataset.format;
      document.querySelectorAll('.fmt-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      carouselRecalcScale();
      carouselUpdateRuler();
      carouselScheduleRender();
    });
  });

  // Slide stepper
  document.getElementById('slidesMinus').addEventListener('click', () => {
    if (C.slideCount <= 2) return;
    C.slideCount--;
    document.getElementById('slidesDisplay').textContent = C.slideCount;
    carouselRecalcScale();
    carouselUpdateRuler();
    carouselScheduleRender();
  });
  document.getElementById('slidesPlus').addEventListener('click', () => {
    if (C.slideCount >= 10) return;
    C.slideCount++;
    document.getElementById('slidesDisplay').textContent = C.slideCount;
    carouselRecalcScale();
    carouselUpdateRuler();
    carouselScheduleRender();
  });

  // Background color
  const bgColorEl = document.getElementById('carouselBgColor');
  bgColorEl.addEventListener('input', () => {
    C.bgColor = bgColorEl.value;
    carouselScheduleRender();
  });
  document.querySelectorAll('.c-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      C.bgColor      = btn.dataset.color;
      bgColorEl.value = btn.dataset.color;
      document.querySelectorAll('.c-preset').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      carouselScheduleRender();
    });
  });
  document.querySelector(`.c-preset[data-color="${C.bgColor}"]`)?.classList.add('active');

  // Add photos button
  const fileInput = document.getElementById('carouselFileInput');
  document.getElementById('carouselAddPhoto').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files).filter(f => f.type.startsWith('image/'));
    files.forEach((file, i) => carouselLoadImage(file, i % C.slideCount));
    fileInput.value = '';
  });

  // Layer panel buttons
  document.getElementById('btnBringFront').addEventListener('click', carouselBringFront);
  document.getElementById('btnSendBack').addEventListener('click',   carouselSendBack);
  document.getElementById('btnDeleteLayer').addEventListener('click', carouselDeleteSelected);

  // Export
  document.getElementById('exportCarousel').addEventListener('click', carouselExport);

  // Delete key
  document.addEventListener('keydown', e => {
    if (appMode !== 'carousel') return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (C.selectedId && document.activeElement.tagName !== 'INPUT') {
        e.preventDefault();
        carouselDeleteSelected();
      }
    }
  });

  // Window resize
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (appMode === 'carousel') {
        carouselRecalcScale();
        carouselUpdateRuler();
        carouselScheduleRender();
      }
    }, 100);
  });
}

/* =============================================
   MODE SWITCHING
   ============================================= */
function setMode(mode) {
  appMode = mode;
  document.getElementById('bordersPanel').style.display  = mode === 'borders'  ? '' : 'none';
  document.getElementById('carouselPanel').style.display = mode === 'carousel' ? '' : 'none';
  document.querySelectorAll('.mode-tab').forEach(t => t.classList.toggle('active', t.dataset.mode === mode));

  if (mode === 'carousel') {
    // Delay so the panel is visible before measuring
    requestAnimationFrame(() => {
      carouselRecalcScale();
      carouselUpdateRuler();
      carouselScheduleRender();
    });
  }
}

/* =============================================
   TOAST
   ============================================= */
let toastTimer;
function showToast(msg) {
  let toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
}

/* =============================================
   INIT
   ============================================= */
document.addEventListener('DOMContentLoaded', () => {
  bordersSetup();
  carouselSetup();

  document.querySelectorAll('.mode-tab').forEach(tab => {
    tab.addEventListener('click', () => setMode(tab.dataset.mode));
  });
});
