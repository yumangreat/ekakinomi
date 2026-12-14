# MyPaint Lv.1 ＋ Windows差分更新キット

## フォルダ構成
- `index.html` / `style.css` / `manifest.json` : アプリ画面・見た目・PWA設定
- `js/state.js` : アプリ全体の共有状態・設定値
- `js/view.js` : ズーム・回転・反転・座標変換
- `js/draw.js` : 筆圧スタンプ描画・Undo/Redo履歴
- `js/input.js` : Apple Pencil描画・パームリジェクション・指ジェスチャー
- `js/ui.js` : ツールバー操作・PNG保存・初期化
- `tools/apply_patch.bat` : 次回以降の差分JSONをドラッグ＆ドロップで適用するツール
- `tools/rollback.bat` : 直前のパッチ適用を取り消して元に戻すツール

---

## 1. 初回セットアップ（PC → GitHub Pages → iPad）
1. このフォルダをVS Codeで開く（またはGitHubのリポジトリフォルダに中身をコピー）。
2. GitHubにpushして **Settings → Pages** で公開する。
3. iPadのSafariで公開URLを開き、共有ボタン → **「ホーム画面に追加」** でアプリ化完了。
   - ローカル確認したいだけなら、PCで `python -m http.server 8000` や VS CodeのLive Serverでもすぐ動きます。

---

## 2. 次回以降の修正ワークフロー（コピペ不要）
1. Geminiから受け取った差分ファイル（例：`patch_stabilizer.json`）をダウンロードする。
2. そのファイルを **`tools/apply_patch.bat` のアイコンにドラッグ＆ドロップ**する（ダブルクリックしてファイル選択でもOK）。
3. 自動で「事前チェック → バックアップ → 該当箇所だけ更新」が実行される。
4. 最後に表示される `GitHub へ commit & push しますか？ (Y/N)` で `Y` を押せば、そのままiPad側へ反映完了。
5. もし挙動がおかしくなったら **`tools/rollback.bat`** をダブルクリックで即復元できる。

---

## 3. Geminiの使用量節約＆新チャットへの引き継ぎメモ
新しいチャットで続き（例：手ぶれ補正やレイヤー追加）をお願いするときは、次のように伝えると消費を抑えつつ差分パッチだけで進められます：

> 「MyPaint（`window.MyPaint`構成・`index.html`, `style.css`, `js/state.js`, `js/view.js`, `js/draw.js`, `js/input.js`, `js/ui.js`）に〇〇機能を追加したい。変更対象のファイルだけ添付するので、`apply_patch.ps1` 用の `patch.json` で作って（コードは作ってと言うまで書かないで）」
