const canvas = document.getElementById('drawCanvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const stage = document.getElementById('canvasStage');
const viewport = document.getElementById('viewport');

const CANVAS_W = canvas.width;
const CANVAS_H = canvas.height;

// === 1. アプリの状態 ===
const state = {
  tool: 'pen',       // 'pen' | 'eraser'
  color: '#222222',
  size: 8,
  isDrawing: false,
  activePenId: null,
  lastPoint: null,
};

// カメラ（表示のズーム・移動・回転・反転）
const view = {
  x: 0,
  y: 0,
  scale: 1,
  angle: 0,
  flipped: false,
};

// Undo / Redo 履歴
const MAX_HISTORY = 25;
let history = [];
let historyIndex = -1;

// === 2. カメラ制御と座標変換 ===
function resetView() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 80;
  view.scale = Math.min((vw - margin) / CANVAS_W, (vh - margin - 60) / CANVAS_H, 1);
  view.x = vw / 2;
  view.y = vh / 2 + 24;
  view.angle = 0;
  view.flipped = false;
  document.getElementById('btnFlip').classList.remove('active');
  applyViewTransform();
}

function applyViewTransform() {
  const tx = view.x - CANVAS_W / 2;
  const ty = view.y - CANVAS_H / 2;
  const sx = view.flipped ? -view.scale : view.scale;
  const sy = view.scale;
  stage.style.transform = `translate(${tx}px, ${ty}px) rotate(${view.angle}rad) scale(${sx}, ${sy})`;
}

// 画面座標(clientX, clientY) → キャンバス内部座標(x, y)
function screenToCanvas(clientX, clientY) {
  const px = clientX - view.x;
  const py = clientY - view.y;
  const cos = Math.cos(-view.angle);
  const sin = Math.sin(-view.angle);
  const ux = px * cos - py * sin;
  const uy = px * sin + py * cos;
  const sx = view.flipped ? -view.scale : view.scale;
  const sy = view.scale;
  return {
    x: ux / sx + CANVAS_W / 2,
    y: uy / sy + CANVAS_H / 2,
  };
}

// === 3. 描画エンジン（筆圧スタンプ補間） ===
function getRadius(pointerEvent) {
  // Apple Pencilは筆圧を反映、マウスは固定気味にする
  const p = pointerEvent.pointerType === 'pen'
    ? Math.max(0.05, pointerEvent.pressure || 0.5)
    : 0.7;
  return (state.size * p) / 2;
}

function drawStampLine(p0, p1) {
  ctx.save();
  if (state.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000000';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = state.color;
  }

  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dist = Math.hypot(dx, dy);
  const step = Math.max(0.5, Math.min(p0.r, p1.r) * 0.25);
  const steps = Math.max(1, Math.ceil(dist / step));

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = p0.x + dx * t;
    const y = p0.y + dy * t;
    const r = Math.max(0.4, p0.r + (p1.r - p0.r) * t);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// === 4. Undo / Redo ===
function saveHistory() {
  const snap = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
  history = history.slice(0, historyIndex + 1);
  history.push(snap);
  if (history.length > MAX_HISTORY) {
    history.shift();
  } else {
    historyIndex++;
  }
}

function undo() {
  if (historyIndex <= 0) return;
  historyIndex--;
  ctx.putImageData(history[historyIndex], 0, 0);
}

function redo() {
  if (historyIndex >= history.length - 1) return;
  historyIndex++;
  ctx.putImageData(history[historyIndex], 0, 0);
}

// === 5. 入力処理（パームリジェクション＆2本指ジェスチャー） ===
const activeTouches = new Map();
let prevPinch = null;
let gestureStartTime = 0;
let maxTouchCount = 0;
let maxTouchMove = 0;

function getTwoTouches() {
  const arr = Array.from(activeTouches.values());
  return [arr[0], arr[1]];
}

viewport.addEventListener('pointerdown', (e) => {
  // ペンまたはマウス → 描画開始（指タッチは描画しない＝パームリジェクション）
  if (e.pointerType === 'pen' || e.pointerType === 'mouse') {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (activeTouches.size > 0) return;

    viewport.setPointerCapture(e.pointerId);
    state.isDrawing = true;
    state.activePenId = e.pointerId;

    const pt = screenToCanvas(e.clientX, e.clientY);
    const r = getRadius(e);
    const current = { x: pt.x, y: pt.y, r };
    drawStampLine(current, current);
    state.lastPoint = current;
    return;
  }

  // 指タッチ → ジェスチャー管理
  if (e.pointerType === 'touch') {
    if (state.isDrawing) return; // ペン描画中の手のひらは完全無視

    if (activeTouches.size === 0) {
      gestureStartTime = Date.now();
      maxTouchCount = 0;
      maxTouchMove = 0;
    }

    activeTouches.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
    });
    maxTouchCount = Math.max(maxTouchCount, activeTouches.size);

    if (activeTouches.size === 2) {
      const [t1, t2] = getTwoTouches();
      prevPinch = {
        midX: (t1.x + t2.x) / 2,
        midY: (t1.y + t2.y) / 2,
        dist: Math.hypot(t2.x - t1.x, t2.y - t1.y),
        angle: Math.atan2(t2.y - t1.y, t2.x - t1.x),
      };
    } else {
      prevPinch = null;
    }
  }
});

viewport.addEventListener('pointermove', (e) => {
  // ペン・マウス描画
  if (state.isDrawing && e.pointerId === state.activePenId) {
    // 120Hzなど高頻度イベントを漏れなく拾う
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events) {
      const pt = screenToCanvas(ev.clientX, ev.clientY);
      const current = { x: pt.x, y: pt.y, r: getRadius(ev) };
      drawStampLine(state.lastPoint, current);
      state.lastPoint = current;
    }
    return;
  }

  // 2本指ズーム・回転・移動
  if (e.pointerType === 'touch' && activeTouches.has(e.pointerId)) {
    const t = activeTouches.get(e.pointerId);
    t.x = e.clientX;
    t.y = e.clientY;
    const moved = Math.hypot(t.x - t.startX, t.y - t.startY);
    maxTouchMove = Math.max(maxTouchMove, moved);

    if (activeTouches.size === 2 && prevPinch) {
      const [t1, t2] = getTwoTouches();
      const midX = (t1.x + t2.x) / 2;
      const midY = (t1.y + t2.y) / 2;
      const dist = Math.hypot(t2.x - t1.x, t2.y - t1.y);
      const angle = Math.atan2(t2.y - t1.y, t2.x - t1.x);

      const ds = dist / (prevPinch.dist || 1);
      const da = angle - prevPinch.angle;

      // 2本指の中心を軸に拡大縮小・回転
      const vx = view.x - prevPinch.midX;
      const vy = view.y - prevPinch.midY;
      const cos = Math.cos(da);
      const sin = Math.sin(da);

      view.scale = Math.min(8, Math.max(0.15, view.scale * ds));
      view.angle += da;
      view.x = midX + (vx * cos - vy * sin) * ds;
      view.y = midY + (vy * cos + vx * sin) * ds;

      applyViewTransform();
      prevPinch = { midX, midY, dist, angle };
    }
  }
});

function handlePointerEnd(e) {
  if (state.isDrawing && e.pointerId === state.activePenId) {
    state.isDrawing = false;
    state.activePenId = null;
    state.lastPoint = null;
    saveHistory();
    return;
  }

  if (e.pointerType === 'touch' && activeTouches.has(e.pointerId)) {
    activeTouches.delete(e.pointerId);
    prevPinch = null;

    // 全ての指が離れたタイミングでタップ判定（2本指Undo / 3本指Redo）
    if (activeTouches.size === 0) {
      const elapsed = Date.now() - gestureStartTime;
      if (elapsed < 280 && maxTouchMove < 18) {
        if (maxTouchCount === 2) undo();
        if (maxTouchCount === 3) redo();
      }
    }
  }
}

viewport.addEventListener('pointerup', handlePointerEnd);
viewport.addEventListener('pointercancel', handlePointerEnd);

// iPad Safariのデフォルトピンチ・スクロール誤爆をブロック（ツールバーは除く）
document.addEventListener('touchmove', (e) => {
  if (!e.target.closest('#toolbar')) e.preventDefault();
}, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());

// === 6. UIボタン連携 ===
const btnPen = document.getElementById('btnPen');
const btnEraser = document.getElementById('btnEraser');
const colorPicker = document.getElementById('colorPicker');
const sizeSlider = document.getElementById('sizeSlider');
const sizeVal = document.getElementById('sizeVal');
const btnFlip = document.getElementById('btnFlip');

btnPen.addEventListener('click', () => {
  state.tool = 'pen';
  btnPen.classList.add('active');
  btnEraser.classList.remove('active');
});

btnEraser.addEventListener('click', () => {
  state.tool = 'eraser';
  btnEraser.classList.add('active');
  btnPen.classList.remove('active');
});

colorPicker.addEventListener('input', (e) => {
  state.color = e.target.value;
});

sizeSlider.addEventListener('input', (e) => {
  state.size = Number(e.target.value);
  sizeVal.textContent = state.size;
});

document.getElementById('btnUndo').addEventListener('click', undo);
document.getElementById('btnRedo').addEventListener('click', redo);

btnFlip.addEventListener('click', () => {
  view.flipped = !view.flipped;
  btnFlip.classList.toggle('active', view.flipped);
  applyViewTransform();
});

document.getElementById('btnResetView').addEventListener('click', resetView);

// 白背景と合成してPNG書き出し
document.getElementById('btnSave').addEventListener('click', () => {
  const out = document.createElement('canvas');
  out.width = CANVAS_W;
  out.height = CANVAS_H;
  const octx = out.getContext('2d');
  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  octx.drawImage(canvas, 0, 0);

  const link = document.createElement('a');
  link.download = `mypaint-${Date.now()}.png`;
  link.href = out.toDataURL('image/png');
  link.click();
});

// 初期化
resetView();
saveHistory();
