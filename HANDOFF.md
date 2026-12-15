# 給 Meta Muse AI｜放置膽子小的小窩

請把本倉庫作為獨立的靜態 3D 房間放進指定空間。保留現有 UI、角色動畫、房間光影與毛絨設定。這個版本不需要登入、後端、宿主資料或排程，不會寫入其他空間。

## 建置與放置

1. 取用 `psycho909/muse-space-room` 的 `main`，記下要部署的 commit。工作目錄是倉庫根目錄。建議用 Node.js 22.20.0。
2. 執行 `npm ci`、`npm test`、`npm run build`。若平台代管建置，建置指令可填 `npm ci && npm test && npm run build`，輸出目錄填 `dist`。
3. 將整個 `dist/` 放到同一個靜態網站目錄，保留 `assets/`、`models/`、`textures/` 和其他檔案。以 HTTPS 提供 `index.html`。支援網站根目錄或含結尾斜線的子目錄，例如 `/spaces/room/`。
4. 需要嵌入既有頁面時，可使用下列範例，將 src 改成實際站點路徑。若宿主僅接收單檔 HTML，請先設置可供該空間存取的靜態網站，再嵌入網址。單獨複製 index.html 無法載入模型。

```html
<iframe title="膽子小的小窩" src="/spaces/room/"
  style="display:block;width:100%;height:100dvh;border:0"></iframe>
```

## 後續開發與派工

每次新建 Space、開發頁面、新增功能或修復 BUG 前，先讀並遵循 [SPACE_DEVELOPMENT.md](SPACE_DEVELOPMENT.md) 全文。派工給 Codex 必須提供同版原檔或全文。可在倉庫根目錄執行 `node scripts/space-brief.mjs 任務.md`，將含指南的工單輸出到終端機。這個工具不會送出工單。私人任務檔請保留在倉庫外。修好通用 BUG 後依指南第 5 節回寫原因、解法及預防措施，第 6 節回報實測證據。

## 宿主驗收

- 確認能執行 JavaScript 模組、WebGL 2、同源 fetch 和 GLB 內嵌貼圖的 blob URL。若宿主限制 iframe 或檔案大小，先核對平台能力。正式 Meta Muse AI 的配額和嵌入權限需在目標空間驗證。
- 整包約 142 MB，角色約 96.3 MB，房間約 20.1 MB。保留檔案大小寫。不要把遺失的 GLB、JSON、BIN 或圖片請求轉回 HTML。更新版本時同步更新整個目錄並清除舊模型與貼圖快取。
- 確認進場可看到白色小怪獸與窗格陽光。關閉自動閒逛，拖曳至背面確認白色短尾。檢查點地移動、鍵盤、碰撞、毛長、垂墜與重設。嵌入後先點畫面讓鍵盤焦點進入房間。
- `npm test` 檢查模型雜湊、骨架、動畫、材質分組、貼圖及避障。若已安裝 Python Playwright 及 Chromium，可在 build 後執行 `python test/space.py`，用本機臨時伺服器驗證桌機及手機尺寸的子目錄 iframe。
- 升級前保留上一版靜態目錄或入口。驗收失敗時將入口切回舊版，避免混用兩版資源。

## 維護注意

網頁載入時才套用背毛與尾巴修正。單獨載入 `monster_ready.glb` 看不到完整效果。請一併保留 `rearCoat.js`、`fur.js`、兩張 monster 參考圖與原骨架。房間 GLB 的三角面順序和 `src/textures/parts.json`、`leaf-uv.bin` 成套使用。更換模型時應重新產生對應資料並更新測試。
