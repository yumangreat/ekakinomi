// === アプリ全体の共有状態・DOM参照 ===
window.MyPaint = window.MyPaint || {};

(function (MP) {
  const canvas = document.getElementById('drawCanvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const stage = document.getElementById('canvasStage');
  const viewport = document.getElementById('viewport');

  MP.dom = { canvas, ctx, stage, viewport };
  MP.CANVAS_W = canvas.width;
  MP.CANVAS_H = canvas.height;

  // ツール・描画状態
  MP.state = {
    tool: 'pen',       // 'pen' | 'eraser'
    color: '#222222',
    size: 8,
    isDrawing: false,
    activePenId: null,
    lastPoint: null,
  };

  // カメラ（表示のズーム・移動・回転・反転）
  MP.view = {
    x: 0,
    y: 0,
    scale: 1,
    angle: 0,
    flipped: false,
  };

  // Undo / Redo 履歴
  MP.MAX_HISTORY = 25;
  MP.history = [];
  MP.historyIndex = -1;
})(window.MyPaint);
