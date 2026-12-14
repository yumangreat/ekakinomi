// === UIボタン連携・書き出し・初期化 ===
(function (MP) {
  const btnPen = document.getElementById('btnPen');
  const btnEraser = document.getElementById('btnEraser');
  const colorPicker = document.getElementById('colorPicker');
  const sizeSlider = document.getElementById('sizeSlider');
  const sizeVal = document.getElementById('sizeVal');
  const btnFlip = document.getElementById('btnFlip');

  btnPen.addEventListener('click', () => {
    MP.state.tool = 'pen';
    btnPen.classList.add('active');
    btnEraser.classList.remove('active');
  });

  btnEraser.addEventListener('click', () => {
    MP.state.tool = 'eraser';
    btnEraser.classList.add('active');
    btnPen.classList.remove('active');
  });

  colorPicker.addEventListener('input', (e) => {
    MP.state.color = e.target.value;
  });

  sizeSlider.addEventListener('input', (e) => {
    MP.state.size = Number(e.target.value);
    sizeVal.textContent = MP.state.size;
  });

  document.getElementById('btnUndo').addEventListener('click', () => MP.undo());
  document.getElementById('btnRedo').addEventListener('click', () => MP.redo());

  btnFlip.addEventListener('click', () => {
    MP.view.flipped = !MP.view.flipped;
    btnFlip.classList.toggle('active', MP.view.flipped);
    MP.applyViewTransform();
  });

  document.getElementById('btnResetView').addEventListener('click', () => MP.resetView());

  // 白背景と合成してPNG書き出し
  document.getElementById('btnSave').addEventListener('click', () => {
    const out = document.createElement('canvas');
    out.width = MP.CANVAS_W;
    out.height = MP.CANVAS_H;
    const octx = out.getContext('2d');
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, MP.CANVAS_W, MP.CANVAS_H);
    octx.drawImage(MP.dom.canvas, 0, 0);

    const link = document.createElement('a');
    link.download = `mypaint-${Date.now()}.png`;
    link.href = out.toDataURL('image/png');
    link.click();
  });

  // 初期化
  MP.resetView();
  MP.saveHistory();
})(window.MyPaint);
