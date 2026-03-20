/* =============================================
   STATE
   ============================================= */
const state = {
  images: [],          // [{ id, file, img, label }]
  borderSize: 40,
  borderColor: '#ffffff',
  borderColor2: '#000000',
  borderStyle: 'solid', // 'solid' | 'gradient-v' | 'gradient-h'
  exportFormat: 'jpeg',
  dragSrcId: null,
  previewRafPending: false,
};

/* =============================================
   CANVAS RENDERING (shared logic)
   ============================================= */

/**
 * Fills the canvas with the border background.
 * borderPx is already in canvas-pixel units.
 */
function fillBorderBackground(ctx, w, h, borderPx) {
  if (state.borderStyle === 'solid' || borderPx === 0) {
    ctx.fillStyle = state.borderColor;
    ctx.fillRect(0, 0, w, h);
  } else {
    let grd;
    if (state.borderStyle === 'gradient-v') {
      grd = ctx.createLinearGradient(0, 0, 0, h);
    } else {
      grd = ctx.createLinearGradient(0, 0, w, 0);
    }
    grd.addColorStop(0, state.borderColor);
    grd.addColorStop(1, state.borderColor2);
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, w, h);
  }
}

/**
 * Draws a bordered image onto any canvas context.
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLImageElement} img
 * @param {number} canvasW - total canvas width in px
 * @param {number} canvasH - total canvas height in px
 * @param {number} borderPx - border width in canvas-pixel units
 */
function drawBorderedImage(ctx, img, canvasW, canvasH, borderPx) {
  fillBorderBackground(ctx, canvasW, canvasH, borderPx);
  if (borderPx > 0) {
    const imgW = canvasW - borderPx * 2;
    const imgH = canvasH - borderPx * 2;
    ctx.drawImage(img, borderPx, borderPx, imgW, imgH);
  } else {
    ctx.drawImage(img, 0, 0, canvasW, canvasH);
  }
}

/**
 * Renders a preview of an entry onto its canvas element.
 * The canvas is constrained to a max width; the border is scaled proportionally.
 */
function renderPreview(entry, canvasEl) {
  const img = entry.img;
  const MAX = 560; // max preview canvas width (2x for retina, displayed at 280px via CSS)

  const naturalW = img.naturalWidth;
  const naturalH = img.naturalHeight;

  // Scale so the canvas fits within MAX × MAX
  const scale = Math.min(MAX / naturalW, MAX / naturalH, 1);
  const canvasW = Math.round(naturalW * scale);
  const canvasH = Math.round(naturalH * scale);

  canvasEl.width = canvasW;
  canvasEl.height = canvasH;

  // Scale border proportionally to preview size
  const scaledBorder = Math.round((state.borderSize / naturalW) * canvasW);

  const ctx = canvasEl.getContext('2d');
  drawBorderedImage(ctx, img, canvasW, canvasH, scaledBorder);
}

/**
 * Renders an entry to a full-resolution Blob.
 * @returns {Promise<Blob>}
 */
function renderImageToBlob(entry) {
  return new Promise((resolve, reject) => {
    const img = entry.img;
    const border = state.borderSize;
    const canvasW = img.naturalWidth + border * 2;
    const canvasH = img.naturalHeight + border * 2;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');

    drawBorderedImage(ctx, img, canvasW, canvasH, border);

    const mime = state.exportFormat === 'png' ? 'image/png' : 'image/jpeg';
    const quality = state.exportFormat === 'png' ? undefined : 0.97;
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas toBlob failed'));
    }, mime, quality);
  });
}

/* =============================================
   GRID RENDERING
   ============================================= */
function renderGrid() {
  const grid = document.getElementById('imageGrid');
  const existing = new Map();
  grid.querySelectorAll('.image-card').forEach(el => existing.set(el.dataset.id, el));

  const newIds = new Set(state.images.map(e => e.id));

  // Remove cards no longer in state
  existing.forEach((el, id) => {
    if (!newIds.has(id)) el.remove();
  });

  // Add or reorder cards
  state.images.forEach((entry, i) => {
    let card = existing.get(entry.id);
    if (!card) {
      card = createCard(entry);
    }

    // Update index badge
    card.querySelector('.card-index').textContent = `${i + 1} of ${state.images.length}`;

    // Render preview
    renderPreview(entry, card.querySelector('.preview-canvas'));

    // Append in order
    grid.appendChild(card);
  });

  updateDownloadButton();
}

function createCard(entry) {
  const card = document.createElement('div');
  card.className = 'image-card';
  card.dataset.id = entry.id;
  card.draggable = true;

  card.innerHTML = `
    <div class="drag-handle">⠿⠿</div>
    <span class="card-index"></span>
    <canvas class="preview-canvas"></canvas>
    <div class="card-footer">
      <span class="card-filename" title="${entry.label}">${entry.label}</span>
      <button class="btn-icon btn-download" title="Download this image">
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

  card.querySelector('.btn-download').addEventListener('click', (e) => {
    e.stopPropagation();
    downloadSingle(entry);
  });

  card.querySelector('.btn-remove').addEventListener('click', (e) => {
    e.stopPropagation();
    removeImage(entry.id);
  });

  setupCardDragEvents(card);
  setupCardPointerEvents(card);

  return card;
}

function renderAllPreviews() {
  if (state.previewRafPending) return;
  state.previewRafPending = true;
  requestAnimationFrame(() => {
    state.previewRafPending = false;
    document.querySelectorAll('.image-card').forEach(card => {
      const entry = state.images.find(e => e.id === card.dataset.id);
      if (entry) renderPreview(entry, card.querySelector('.preview-canvas'));
    });
  });
}

/* =============================================
   IMAGE MANAGEMENT
   ============================================= */
function addImages(files) {
  const imageFiles = Array.from(files).filter(f => f.type.startsWith('image/'));
  const rejected = files.length - imageFiles.length;
  if (rejected > 0) showToast(`${rejected} file(s) skipped — not images`);
  if (imageFiles.length === 0) return;

  let loaded = 0;
  imageFiles.forEach(file => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth > 8000 || img.naturalHeight > 8000) {
          showToast(`"${file.name}" is very large — may be slow to export`);
        }
        state.images.push({
          id: crypto.randomUUID(),
          file,
          img,
          label: file.name,
        });
        loaded++;
        if (loaded === imageFiles.length) renderGrid();
      };
      img.onerror = () => {
        showToast(`Failed to load "${file.name}"`);
        loaded++;
        if (loaded === imageFiles.length) renderGrid();
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function removeImage(id) {
  state.images = state.images.filter(e => e.id !== id);
  renderGrid();
}

function reorderFromDom() {
  const cards = document.querySelectorAll('.image-card');
  const idOrder = Array.from(cards).map(c => c.dataset.id);
  state.images.sort((a, b) => idOrder.indexOf(a.id) - idOrder.indexOf(b.id));
  // Update index badges
  state.images.forEach((entry, i) => {
    const card = document.querySelector(`.image-card[data-id="${entry.id}"]`);
    if (card) card.querySelector('.card-index').textContent = `${i + 1} of ${state.images.length}`;
  });
  updateDownloadButton();
}

/* =============================================
   DESKTOP DRAG-TO-REORDER
   ============================================= */
function setupCardDragEvents(card) {
  card.addEventListener('dragstart', (e) => {
    state.dragSrcId = card.dataset.id;
    card.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', card.dataset.id);
  });

  card.addEventListener('dragend', () => {
    card.classList.remove('dragging');
    document.querySelectorAll('.image-card').forEach(c => c.classList.remove('drag-target'));
    state.dragSrcId = null;
    reorderFromDom();
  });

  card.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (card.dataset.id === state.dragSrcId) return;
    document.querySelectorAll('.image-card').forEach(c => c.classList.remove('drag-target'));
    card.classList.add('drag-target');
  });

  card.addEventListener('drop', (e) => {
    e.preventDefault();
    if (!state.dragSrcId || card.dataset.id === state.dragSrcId) return;
    const srcCard = document.querySelector(`.image-card[data-id="${state.dragSrcId}"]`);
    if (!srcCard) return;

    const grid = document.getElementById('imageGrid');
    const cards = Array.from(grid.querySelectorAll('.image-card'));
    const srcIdx = cards.indexOf(srcCard);
    const dstIdx = cards.indexOf(card);

    if (srcIdx < dstIdx) {
      card.after(srcCard);
    } else {
      card.before(srcCard);
    }
    card.classList.remove('drag-target');
  });
}

/* =============================================
   MOBILE TOUCH REORDER (Pointer Events)
   ============================================= */
let pointerDrag = {
  active: false,
  card: null,
  clone: null,
  startX: 0,
  startY: 0,
  offsetX: 0,
  offsetY: 0,
};

function setupCardPointerEvents(card) {
  card.addEventListener('pointerdown', onPointerDown);
}

function onPointerDown(e) {
  // Only activate on non-button, non-interactive children
  if (e.target.closest('button') || e.target.closest('select') || e.target.closest('input')) return;
  // Only touch/pen (not mouse — mouse uses HTML5 DnD above)
  if (e.pointerType === 'mouse') return;

  const card = e.currentTarget;
  const rect = card.getBoundingClientRect();

  pointerDrag.active = true;
  pointerDrag.card = card;
  pointerDrag.startX = e.clientX;
  pointerDrag.startY = e.clientY;
  pointerDrag.offsetX = e.clientX - rect.left;
  pointerDrag.offsetY = e.clientY - rect.top;

  // Create floating clone after a tiny delay to distinguish tap from drag
  pointerDrag.timer = setTimeout(() => {
    const clone = card.cloneNode(true);
    clone.className = 'image-card drag-clone';
    clone.style.width = rect.width + 'px';
    clone.style.height = rect.height + 'px';
    clone.style.left = (e.clientX - pointerDrag.offsetX) + 'px';
    clone.style.top = (e.clientY - pointerDrag.offsetY) + 'px';
    document.body.appendChild(clone);
    pointerDrag.clone = clone;
    card.classList.add('dragging');
  }, 180);

  card.setPointerCapture(e.pointerId);
  document.addEventListener('pointermove', onPointerMove, { passive: false });
  document.addEventListener('pointerup', onPointerUp);
  document.addEventListener('pointercancel', onPointerUp);
}

function onPointerMove(e) {
  if (!pointerDrag.active) return;
  e.preventDefault();

  if (pointerDrag.clone) {
    pointerDrag.clone.style.left = (e.clientX - pointerDrag.offsetX) + 'px';
    pointerDrag.clone.style.top = (e.clientY - pointerDrag.offsetY) + 'px';

    // Highlight target card
    pointerDrag.clone.style.pointerEvents = 'none';
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const targetCard = el && el.closest('.image-card:not(.dragging)');
    document.querySelectorAll('.image-card').forEach(c => c.classList.remove('drag-target'));
    if (targetCard) targetCard.classList.add('drag-target');
  }
}

function onPointerUp(e) {
  clearTimeout(pointerDrag.timer);
  document.removeEventListener('pointermove', onPointerMove);
  document.removeEventListener('pointerup', onPointerUp);
  document.removeEventListener('pointercancel', onPointerUp);

  if (!pointerDrag.active) return;

  if (pointerDrag.clone) {
    // Find the card under the pointer
    pointerDrag.clone.style.pointerEvents = 'none';
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const targetCard = el && el.closest('.image-card:not(.dragging)');

    if (targetCard && targetCard !== pointerDrag.card) {
      const grid = document.getElementById('imageGrid');
      const cards = Array.from(grid.querySelectorAll('.image-card'));
      const srcIdx = cards.indexOf(pointerDrag.card);
      const dstIdx = cards.indexOf(targetCard);
      if (srcIdx < dstIdx) targetCard.after(pointerDrag.card);
      else targetCard.before(pointerDrag.card);
    }

    pointerDrag.clone.remove();
    pointerDrag.clone = null;
  }

  if (pointerDrag.card) {
    pointerDrag.card.classList.remove('dragging');
  }
  document.querySelectorAll('.image-card').forEach(c => c.classList.remove('drag-target'));

  pointerDrag.active = false;
  pointerDrag.card = null;

  reorderFromDom();
}

/* =============================================
   FILE DROP ZONE
   ============================================= */
function setupDropZone() {
  const dropZone = document.getElementById('dropZone');
  const fileInput = document.getElementById('fileInput');
  const browseBtn = document.getElementById('browseBtn');

  // Prevent browser from navigating to dropped files
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => e.preventDefault());

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });

  dropZone.addEventListener('dragleave', (e) => {
    if (!dropZone.contains(e.relatedTarget)) {
      dropZone.classList.remove('drag-over');
    }
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    addImages(e.dataTransfer.files);
  });

  dropZone.addEventListener('click', (e) => {
    if (e.target !== browseBtn) fileInput.click();
  });

  browseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files.length) addImages(fileInput.files);
    fileInput.value = '';
  });
}

/* =============================================
   CONTROLS
   ============================================= */
function setupControls() {
  const borderSizeEl = document.getElementById('borderSize');
  const borderSizeValue = document.getElementById('borderSizeValue');
  const borderColorEl = document.getElementById('borderColor');
  const borderColor2El = document.getElementById('borderColor2');
  const borderStyleEl = document.getElementById('borderStyle');
  const exportFormatEl = document.getElementById('exportFormat');
  const color2Group = document.getElementById('color2Group');

  borderSizeEl.addEventListener('input', () => {
    state.borderSize = parseInt(borderSizeEl.value, 10);
    borderSizeValue.textContent = state.borderSize + 'px';
    renderAllPreviews();
  });

  borderColorEl.addEventListener('input', () => {
    state.borderColor = borderColorEl.value;
    renderAllPreviews();
  });

  borderColor2El.addEventListener('input', () => {
    state.borderColor2 = borderColor2El.value;
    renderAllPreviews();
  });

  borderStyleEl.addEventListener('change', () => {
    state.borderStyle = borderStyleEl.value;
    const isGradient = state.borderStyle !== 'solid';
    color2Group.style.display = isGradient ? '' : 'none';
    renderAllPreviews();
  });

  exportFormatEl.addEventListener('change', () => {
    state.exportFormat = exportFormatEl.value;
  });

  // Color presets
  document.querySelectorAll('.preset').forEach(btn => {
    btn.addEventListener('click', () => {
      const color = btn.dataset.color;
      state.borderColor = color;
      borderColorEl.value = color;
      document.querySelectorAll('.preset').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderAllPreviews();
    });
  });

  // Init active preset
  document.querySelector(`.preset[data-color="${state.borderColor}"]`)?.classList.add('active');

  document.getElementById('downloadAll').addEventListener('click', downloadAllAsZip);
}

/* =============================================
   EXPORT
   ============================================= */
function getFilename(entry, index) {
  const ext = state.exportFormat === 'png' ? 'png' : 'jpg';
  const num = String(index + 1).padStart(2, '0');
  const base = entry.label.replace(/\.[^.]+$/, '');
  return `carousel_${num}_${base}.${ext}`;
}

async function downloadSingle(entry) {
  try {
    const blob = await renderImageToBlob(entry);
    const idx = state.images.indexOf(entry);
    saveAs(blob, getFilename(entry, idx));
  } catch (err) {
    showToast('Export failed: ' + err.message);
  }
}

async function downloadAllAsZip() {
  if (state.images.length === 0) return;

  const btn = document.getElementById('downloadAll');
  const progressEl = document.getElementById('exportProgress');
  btn.disabled = true;

  try {
    const zip = new JSZip();
    for (let i = 0; i < state.images.length; i++) {
      progressEl.textContent = `Generating ${i + 1} of ${state.images.length}…`;
      const blob = await renderImageToBlob(state.images[i]);
      zip.file(getFilename(state.images[i], i), blob);
    }

    progressEl.textContent = 'Building ZIP…';
    const zipBlob = await zip.generateAsync({
      type: 'blob',
      compression: 'STORE', // images are already compressed
    });

    saveAs(zipBlob, 'instagram_carousel.zip');
    progressEl.textContent = '';
    showToast(`${state.images.length} image${state.images.length > 1 ? 's' : ''} downloaded!`);
  } catch (err) {
    progressEl.textContent = '';
    showToast('Export failed: ' + err.message);
  } finally {
    btn.disabled = false;
    updateDownloadButton();
  }
}

function updateDownloadButton() {
  const btn = document.getElementById('downloadAll');
  btn.disabled = state.images.length === 0;
  if (state.images.length > 0) {
    btn.textContent = '';
    btn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
        <path d="M8 12l-4-4h2.5V2h3v6H12L8 12z"/>
        <rect x="2" y="13" width="12" height="1.5" rx="0.75"/>
      </svg>
      Download All (${state.images.length}) as ZIP
    `;
  } else {
    btn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
        <path d="M8 12l-4-4h2.5V2h3v6H12L8 12z"/>
        <rect x="2" y="13" width="12" height="1.5" rx="0.75"/>
      </svg>
      Download All (ZIP)
    `;
  }
}

/* =============================================
   TOAST NOTIFICATION
   ============================================= */
let toastTimer;
function showToast(msg) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
}

/* =============================================
   INIT
   ============================================= */
document.addEventListener('DOMContentLoaded', () => {
  setupDropZone();
  setupControls();
  updateDownloadButton();
});
