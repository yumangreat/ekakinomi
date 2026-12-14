// === カメラ制御と座標変換 ===
(function (MP) {
  function applyViewTransform() {
    const { stage } = MP.dom;
    const { view, CANVAS_W, CANVAS_H } = MP;
    const tx = view.x - CANVAS_W / 2;
    const ty = view.y - CANVAS_H / 2;
    const sx = view.flipped ? -view.scale : view.scale;
    const sy = view.scale;
    stage.style.transform = `translate(${tx}px, ${ty}px) rotate(${view.angle}rad) scale(${sx}, ${sy})`;
  }

  function resetView() {
    const { view, CANVAS_W, CANVAS_H } = MP;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 80;
    view.scale = Math.min((vw - margin) / CANVAS_W, (vh - margin - 60) / CANVAS_H, 1);
    view.x = vw / 2;
    view.y = vh / 2 + 24;
    view.angle = 0;
    view.flipped = false;

    const btnFlip = document.getElementById('btnFlip');
    if (btnFlip) btnFlip.classList.remove('active');
    applyViewTransform();
  }

  // 画面座標(clientX, clientY) → キャンバス内部座標(x, y)
  function screenToCanvas(clientX, clientY) {
    const { view, CANVAS_W, CANVAS_H } = MP;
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

  MP.applyViewTransform = applyViewTransform;
  MP.resetView = resetView;
  MP.screenToCanvas = screenToCanvas;
})(window.MyPaint);
