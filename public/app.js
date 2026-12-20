import { computeDrawPlan } from './src/image-fit.mjs';
import { CELL_COUNT, GRID_SIZE, formatGrid, matchCell, prepareAtlas } from './src/matcher.mjs';

const WORK_SIZE = 512;
const MAX_FILE_BYTES = 60 * 1024 * 1024;
const CROP_HINTS = {
  cover: 'Center-crops the long side. Transparent areas use the background color.',
  contain: 'Fits the whole image inside the square, adding background bars where needed.',
  stretch: 'Stretches the image to fill the square, changing its proportions.',
};

const els = {
  fileInput: document.getElementById('fileInput'),
  chooseBtn: document.getElementById('chooseBtn'),
  sampleBtn: document.getElementById('sampleBtn'),
  dropzone: document.getElementById('dropzone'),
  fileMeta: document.getElementById('fileMeta'),
  cropMode: document.getElementById('cropMode'),
  cropHint: document.getElementById('cropHint'),
  bgColor: document.getElementById('bgColor'),
  bgValue: document.getElementById('bgValue'),
  rematchBtn: document.getElementById('rematchBtn'),
  atlasCount: document.getElementById('atlasCount'),
  methodCandidates: document.getElementById('methodCandidates'),
  sourceCanvas: document.getElementById('sourceCanvas'),
  sourceEmpty: document.getElementById('sourceEmpty'),
  sourceMeta: document.getElementById('sourceMeta'),
  emojiStage: document.getElementById('emojiStage'),
  emojiGrid: document.getElementById('emojiGrid'),
  emojiEmpty: document.getElementById('emojiEmpty'),
  proofFrame: document.getElementById('proofFrame'),
  cellGrid: document.getElementById('cellGrid'),
  cellMeta: document.getElementById('cellMeta'),
  proofMeta: document.getElementById('proofMeta'),
  progressBar: document.getElementById('progressBar'),
  status: document.getElementById('status'),
  statusDot: document.getElementById('statusDot'),
  outputText: document.getElementById('outputText'),
  copyBtn: document.getElementById('copyBtn'),
  downloadTxtBtn: document.getElementById('downloadTxtBtn'),
  downloadPngBtn: document.getElementById('downloadPngBtn'),
  toast: document.getElementById('toast'),
};

const state = {
  atlas: null,
  prepared: null,
  bitmap: null,
  imageName: '',
  imageWidth: 0,
  imageHeight: 0,
  cropMode: 'cover',
  background: '#ffffff',
  cells: [],
  results: [],
  text: '',
  runId: 0,
};

let atlasLoadPromise = null;
let processTimer = null;
let toastTimer = null;
let copyResetTimer = null;
let cellNodes = [];

function setStatus(message, kind = 'ready') {
  els.status.textContent = message;
  els.status.setAttribute('aria-live', kind === 'error' ? 'assertive' : 'polite');
  els.statusDot.className = `status-dot is-${kind}`;
}

function showError(message, error) {
  if (error) console.error(error);
  setStatus(message, 'error');
}

function showToast(message) {
  if (toastTimer) clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add('is-visible');
  toastTimer = setTimeout(() => {
    els.toast.classList.remove('is-visible');
    toastTimer = null;
  }, 2200);
}

function sourceSize(source) {
  const width = source.naturalWidth || source.width || 0;
  const height = source.naturalHeight || source.height || 0;
  if (!width || !height) throw new Error('Image has no dimensions');
  return { width, height };
}

async function decodeImageBlob(blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      // Fall through to the <img> decoder for formats the bitmap decoder rejects.
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadAtlas() {
  setStatus('Loading emoji atlas…', 'loading');
  els.emojiEmpty.textContent = 'Loading emoji atlas…';
  const response = await fetch('/data/emoji-atlas.json', { cache: 'no-store' });
  if (!response.ok) throw new Error(`Atlas request failed with ${response.status}`);
  const atlas = await response.json();
  const prepared = prepareAtlas(atlas);
  state.atlas = atlas;
  state.prepared = prepared;
  const count = atlas.meta.candidateCount.toLocaleString('en-US');
  els.atlasCount.textContent = `${count} RGI emoji · ${atlas.meta.pixelsPerEmoji} px each`;
  els.methodCandidates.textContent = count;
  return prepared;
}

async function ensureAtlas() {
  if (state.prepared) return state.prepared;
  if (!atlasLoadPromise) atlasLoadPromise = loadAtlas();
  try {
    return await atlasLoadPromise;
  } catch (error) {
    atlasLoadPromise = null;
    throw error;
  }
}

function buildEmojiGrid() {
  cellNodes = Array.from({ length: CELL_COUNT }, () => {
    const cell = document.createElement('span');
    cell.className = 'emoji-cell';
    return cell;
  });
  els.emojiGrid.replaceChildren(...cellNodes);
}

function resetEmojiGrid() {
  for (const cell of cellNodes) cell.textContent = '';
  els.emojiGrid.setAttribute('aria-label', '8 by 8 emoji grid');
}

function rgbToHex(r, g, b) {
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function renderCells(cells) {
  const fragment = document.createDocumentFragment();
  for (const [r, g, b] of cells) {
    const chip = document.createElement('span');
    chip.className = 'cell-chip';
    chip.style.backgroundColor = `rgb(${r} ${g} ${b})`;
    chip.title = rgbToHex(r, g, b);
    fragment.append(chip);
  }
  els.cellGrid.replaceChildren(fragment);
  els.cellMeta.textContent = '8 × 8';
}

function setOutputEnabled(enabled) {
  els.copyBtn.disabled = !enabled;
  els.downloadTxtBtn.disabled = !enabled;
  els.downloadPngBtn.disabled = !enabled;
}

function clearOutput() {
  state.text = '';
  state.results = [];
  els.outputText.value = '';
  setOutputEnabled(false);
}

function setMatching(matching) {
  els.emojiStage.setAttribute('aria-busy', String(matching));
}

function updateCropHint(mode) {
  els.cropHint.textContent = CROP_HINTS[mode];
}

function updateBackground(value) {
  state.background = value;
  document.documentElement.style.setProperty('--proof-bg', value);
  els.bgValue.textContent = value.toUpperCase();
}

async function processImage() {
  if (!state.bitmap || !state.prepared) return;
  if (processTimer) {
    clearTimeout(processTimer);
    processTimer = null;
  }
  const runId = ++state.runId;
  els.proofFrame.dataset.matchSerial = String(runId);
  els.proofFrame.dataset.matchState = 'matching';
  const context = els.sourceCanvas.getContext('2d', { alpha: false });
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = state.background;
  context.fillRect(0, 0, WORK_SIZE, WORK_SIZE);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  const plan = computeDrawPlan(state.imageWidth, state.imageHeight, WORK_SIZE, state.cropMode);
  context.drawImage(
    state.bitmap,
    plan.sx,
    plan.sy,
    plan.sw,
    plan.sh,
    plan.dx,
    plan.dy,
    plan.dw,
    plan.dh,
  );
  context.restore();

  const small = document.createElement('canvas');
  small.width = GRID_SIZE;
  small.height = GRID_SIZE;
  const smallContext = small.getContext('2d', { willReadFrequently: true });
  smallContext.imageSmoothingEnabled = true;
  smallContext.imageSmoothingQuality = 'high';
  smallContext.drawImage(els.sourceCanvas, 0, 0, GRID_SIZE, GRID_SIZE);
  const pixels = smallContext.getImageData(0, 0, GRID_SIZE, GRID_SIZE).data;
  const cells = [];
  for (let i = 0; i < pixels.length; i += 4) {
    cells.push([pixels[i], pixels[i + 1], pixels[i + 2]]);
  }
  state.cells = cells;
  renderCells(cells);
  resetEmojiGrid();
  clearOutput();
  setMatching(true);
  els.emojiEmpty.classList.add('is-hidden');
  els.progressBar.style.width = '0%';
  setStatus('Matching 0 of 64 cells…', 'loading');

  const emojis = [];
  try {
    for (let i = 0; i < CELL_COUNT; i += 1) {
      if (runId !== state.runId) return;
      const result = matchCell(cells[i], state.prepared);
      emojis.push(result.emoji);
      cellNodes[i].textContent = result.emoji;
      if (i % 4 === 3 || i === CELL_COUNT - 1) {
        const done = i + 1;
        els.progressBar.style.width = `${(done / CELL_COUNT) * 100}%`;
        setStatus(`Matching ${done} of 64 cells…`, 'loading');
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (runId !== state.runId) return;
      }
    }
    state.results = emojis;
    state.text = formatGrid(emojis);
    els.outputText.value = state.text;
    els.proofMeta.textContent = `${state.imageName} · ${state.imageWidth} × ${state.imageHeight} px → 64 emojis`;
    els.emojiGrid.setAttribute('aria-label', `8 by 8 emoji grid for ${state.imageName}`);
    setMatching(false);
    setOutputEnabled(true);
    setStatus('Matched 64 of 64 cells. Copy the grid below.', 'ready');
    els.progressBar.style.width = '100%';
    els.proofFrame.dataset.matchState = 'done';
  } catch (error) {
    if (runId !== state.runId) return;
    setMatching(false);
    els.proofFrame.dataset.matchState = 'error';
    showError('Matching failed. Reload the page and try again.', error);
  }
}

function scheduleProcess() {
  if (!state.bitmap || !state.prepared) return;
  state.runId += 1;
  if (processTimer) clearTimeout(processTimer);
  processTimer = setTimeout(() => {
    processTimer = null;
    processImage();
  }, 120);
}

async function setBitmap(bitmap, name, width, height) {
  if (state.bitmap && state.bitmap !== bitmap && typeof state.bitmap.close === 'function') {
    state.bitmap.close();
  }
  state.bitmap = bitmap;
  state.imageName = name;
  state.imageWidth = width;
  state.imageHeight = height;
  els.fileMeta.textContent = `${name} · ${width}×${height}`;
  els.sourceMeta.textContent = `${width} × ${height}`;
  els.proofMeta.textContent = `${name} · ${width} × ${height} px → 64 cells`;
  els.sourceCanvas.setAttribute('aria-label', `Processed source image: ${name}`);
  els.sourceEmpty.classList.add('is-hidden');
  els.emojiEmpty.classList.add('is-hidden');
  await processImage();
}

async function handleFile(file) {
  if (!file) return;
  if (file.size > MAX_FILE_BYTES) {
    showError('That image is larger than 60 MB. Try a smaller file.');
    return;
  }
  setStatus(`Reading ${file.name}…`, 'loading');
  let bitmap;
  try {
    bitmap = await decodeImageBlob(file);
    const { width, height } = sourceSize(bitmap);
    await ensureAtlas();
    await setBitmap(bitmap, file.name || 'pasted-image', width, height);
  } catch (error) {
    if (bitmap && typeof bitmap.close === 'function') bitmap.close();
    if (file.type && !file.type.startsWith('image/')) {
      showError('That file is not an image. Choose a PNG, JPEG, WebP, or GIF.', error);
    } else {
      showError('Could not decode that image. Try a different file.', error);
    }
  }
}

async function loadSample() {
  try {
    await ensureAtlas();
    const response = await fetch('/samples/sample.png', { cache: 'no-store' });
    if (!response.ok) throw new Error(`Sample request failed with ${response.status}`);
    const bitmap = await decodeImageBlob(await response.blob());
    const { width, height } = sourceSize(bitmap);
    await setBitmap(bitmap, 'sample.png', width, height);
  } catch (error) {
    showError('Could not load the sample image. Choose an image instead.', error);
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function copyGrid() {
  if (!state.text) return;
  try {
    await navigator.clipboard.writeText(state.text);
  } catch {
    els.outputText.focus();
    els.outputText.select();
    if (!document.execCommand('copy')) {
      showToast('Copy failed. Select the text and press Ctrl+C.');
      return;
    }
  }
  showToast('Copied 8 lines × 8 emoji.');
  if (copyResetTimer) clearTimeout(copyResetTimer);
  els.copyBtn.textContent = 'Copied';
  copyResetTimer = setTimeout(() => {
    els.copyBtn.textContent = 'Copy grid';
    copyResetTimer = null;
  }, 1500);
}

function downloadText() {
  if (!state.text) return;
  downloadBlob(new Blob([state.text], { type: 'text/plain;charset=utf-8' }), 'emoji-atlas-8x8.txt');
}

async function downloadPng() {
  if (state.results.length !== CELL_COUNT) return;
  try {
    await document.fonts.load('72px "Emoji Atlas Emoji"');
  } catch {
    // Fall back to the host emoji font if the bundled font cannot be loaded.
  }
  const cell = 96;
  const size = cell * GRID_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  context.fillStyle = state.background;
  context.fillRect(0, 0, size, size);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = `${Math.round(cell * 0.72)}px "Emoji Atlas Emoji", "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  state.results.forEach((emoji, index) => {
    const x = (index % GRID_SIZE + 0.5) * cell;
    const y = (Math.floor(index / GRID_SIZE) + 0.5) * cell;
    context.fillText(emoji, x, y);
  });
  canvas.toBlob((blob) => {
    if (blob) downloadBlob(blob, 'emoji-atlas-8x8.png');
    else showToast('Could not export the PNG.');
  }, 'image/png');
}

function bindEvents() {
  els.chooseBtn.addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) handleFile(file);
  });
  els.sampleBtn.addEventListener('click', loadSample);
  els.rematchBtn.addEventListener('click', processImage);

  els.cropMode.addEventListener('change', () => {
    state.cropMode = els.cropMode.value;
    updateCropHint(state.cropMode);
    scheduleProcess();
  });
  els.bgColor.addEventListener('input', () => {
    updateBackground(els.bgColor.value);
    scheduleProcess();
  });

  els.copyBtn.addEventListener('click', copyGrid);
  els.downloadTxtBtn.addEventListener('click', downloadText);
  els.downloadPngBtn.addEventListener('click', downloadPng);

  for (const eventName of ['dragenter', 'dragover']) {
    els.dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      els.dropzone.classList.add('is-dragover');
    });
  }
  els.dropzone.addEventListener('dragleave', (event) => {
    if (!els.dropzone.contains(event.relatedTarget)) {
      els.dropzone.classList.remove('is-dragover');
    }
  });
  els.dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    els.dropzone.classList.remove('is-dragover');
    const file = event.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  });

  document.addEventListener('dragover', (event) => event.preventDefault());
  document.addEventListener('drop', (event) => event.preventDefault());
  document.addEventListener('paste', (event) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (!item.type.startsWith('image/')) continue;
      const file = item.getAsFile();
      if (file) {
        event.preventDefault();
        handleFile(file);
        break;
      }
    }
  });
}

async function init() {
  buildEmojiGrid();
  bindEvents();
  updateBackground(state.background);
  updateCropHint(state.cropMode);
  try {
    await document.fonts.load('1em "Emoji Atlas Emoji"').catch(() => {});
    await ensureAtlas();
    setStatus('Atlas ready. Loading sample…', 'loading');
    await loadSample();
  } catch (error) {
    els.emojiEmpty.textContent = 'Emoji atlas unavailable.';
    showError('Could not load the emoji atlas. Run npm run build:atlas, then reload.', error);
  }
}

init();
