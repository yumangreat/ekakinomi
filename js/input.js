// === 入力処理（パームリジェクション＆2本指ジェスチャー） ===
(function (MP) {
  const { viewport } = MP.dom;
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
    const { state } = MP;

    // ペンまたはマウス → 描画開始（指タッチは描画しない＝パームリジェクション）
    if (e.pointerType === 'pen' || e.pointerType === 'mouse') {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (activeTouches.size > 0) return;

      viewport.setPointerCapture(e.pointerId);
      state.isDrawing = true;
      state.activePenId = e.pointerId;

      const pt = MP.screenToCanvas(e.clientX, e.clientY);
      const r = MP.getRadius(e);
      const current = { x: pt.x, y: pt.y, r };
      MP.drawStampLine(current, current);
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
    const { state, view } = MP;

    // ペン・マウス描画
    if (state.isDrawing && e.pointerId === state.activePenId) {
      // 120Hzなど高頻度イベントを漏れなく拾う
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of events) {
        const pt = MP.screenToCanvas(ev.clientX, ev.clientY);
        const current = { x: pt.x, y: pt.y, r: MP.getRadius(ev) };
        MP.drawStampLine(state.lastPoint, current);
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

        MP.applyViewTransform();
        prevPinch = { midX, midY, dist, angle };
      }
    }
  });

  function handlePointerEnd(e) {
    const { state } = MP;

    if (state.isDrawing && e.pointerId === state.activePenId) {
      state.isDrawing = false;
      state.activePenId = null;
      state.lastPoint = null;
      MP.saveHistory();
      return;
    }

    if (e.pointerType === 'touch' && activeTouches.has(e.pointerId)) {
      activeTouches.delete(e.pointerId);
      prevPinch = null;

      // 全ての指が離れたタイミングでタップ判定（2本指Undo / 3本指Redo）
      if (activeTouches.size === 0) {
        const elapsed = Date.now() - gestureStartTime;
        if (elapsed < 280 && maxTouchMove < 18) {
          if (maxTouchCount === 2) MP.undo();
          if (maxTouchCount === 3) MP.redo();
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
})(window.MyPaint);
