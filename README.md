# 膽子小的小窩

Meta Muse AI 空間用的獨立 3D 房間。角色會自動閒逛，也能點選地板、按 WASD 移動，拖曳環視、縮放並調整毛絨。

**交接請先讀 [給 Meta Muse AI 的放置說明](HANDOFF.md)。** 網站原始碼在倉庫根目錄，建置後發布整個 `dist/`。

新建 Space、開發頁面、增加功能或修復 BUG 前必讀 [Space 共用開發規範](SPACE_DEVELOPMENT.md)。派工給 Codex 時請一併提供完整文件。

![膽子小的小窩](docs/room.png)

## 啟動

使用 Node.js 22.20.0 和 npm 10.9.3 測試。從倉庫根目錄執行以下指令。

```sh
npm ci
npm test
npm run build
npm run preview
```

開啟終端機列出的預覽網址。開發時可用 `npm run dev`，預設使用 localhost 的 5173 埠。瀏覽器需支援 WebGL 2。

## 維護位置

- `main.js` 管理載入、視角、操作與 Idle／Walk 動畫。`navigation.js` 處理七組家具碰撞與繞行。
- `room.js`、`daylight.js`、`cinema.js` 處理房間、窗格投影、接觸陰影與後製。`src/textures/` 將 Blender 合批模型對應到 14 組 PBR 材質。
- `fur.js`、`rearCoat.js` 套用角色微絨、後腦與肩背毛流、尾巴形變及背面與側面參考圖。[背面預覽](docs/rear.png)
- `public/` 內含執行所需模型、碰撞資料、貼圖與葉片 UV。所有素材隨網站提供，執行時不需 Blender、外部 CDN 或 API 金鑰。此交接版未包含 Blender 製作工程和素材生成環境。

## 素材來源

Three.js 的 MIT 授權隨成品保留在 [THREE-LICENSE.txt](public/THREE-LICENSE.txt)。房間採用 Poly Haven 的 CC0 素材及自製模型與材質，詳見 [來源清單](docs/ASSETS.md)。
