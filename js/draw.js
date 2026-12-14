// === 描画エンジン（筆圧スタンプ補間）＆ 履歴管理 ===
(function (MP) {
  function getRadius(pointerEvent) {
    // Apple Pencilは筆圧を反映、マウスは固定気味にする
    const p = pointerEvent.pointerType === 'pen'
      ? Math.max(0.05, pointerEvent.pressure || 0.5)
      : 0.7;
    return (MP.state.size * p) / 2;
  }

  function drawStampLine(p0, p1) {
    const { ctx } = MP.dom;
    const { state } = MP;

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

  function saveHistory() {
    const { ctx } = MP.dom;
    const snap = ctx.getImageData(0, 0, MP.CANVAS_W, MP.CANVAS_H);
    MP.history = MP.history.slice(0, MP.historyIndex + 1);
    MP.history.push(snap);
    if (MP.history.length > MP.MAX_HISTORY) {
      MP.history.shift();
    } else {
      MP.historyIndex++;
    }
  }

  function undo() {
    if (MP.historyIndex <= 0) return;
    MP.historyIndex--;
    MP.dom.ctx.putImageData(MP.history[MP.historyIndex], 0, 0);
  }

  function redo() {
    if (MP.historyIndex >= MP.history.length - 1) return;
    MP.historyIndex++;
    MP.dom.ctx.putImageData(MP.history[MP.historyIndex], 0, 0);
  }

  MP.getRadius = getRadius;
  MP.drawStampLine = drawStampLine;
  MP.saveHistory = saveHistory;
  MP.undo = undo;
  MP.redo = redo;
})(window.MyPaint);
