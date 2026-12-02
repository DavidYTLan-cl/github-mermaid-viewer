# Mermaid Viewer for GitHub

This Chrome extension adds a toolbar to Mermaid diagrams rendered on GitHub.com. It uses GitHub’s existing rendering inside the diagram iframe and runs without a build step.

## 安裝

1. 下載並解壓縮 [v1.1.0 ZIP](https://github.com/DavidYTLan-cl/github-mermaid-viewer/releases/download/v1.1.0/github-mermaid-viewer-1.1.0.zip)。
2. 在 Chrome 網址列輸入 `chrome://extensions`，開啟右上角的 **開發人員模式（Developer mode）**。
3. 點 **載入未封裝項目（Load unpacked）**，選擇解壓縮後含有 `manifest.json` 的資料夾。
4. 開啟或重新整理含有 Mermaid 圖表的 GitHub 頁面。GitHub 畫完圖表後，新工具列就會出現在圖表左上角。

安裝後請保留解壓縮的資料夾，Chrome 會從該位置載入擴充功能。擴充功能需要存取 GitHub 的 Mermaid 繪圖框架 `viewscreen.githubusercontent.com/markdown/mermaid`。

## 使用教學

- 要**換色**，請使用左上角選單。預設為 **Colorful**，會用不同底色區分流程圖節點，並標示時序圖的參與者和備註。選 **Original** 可還原圖表原本的配色，也可以選 **Ocean**、**Forest**、**Amber** 或 **Orchid** 調整色調。
- 在圖表區域按住滑鼠左鍵拖曳，即可**移動圖表**。
- 點 **+** 或 **−** 即可**縮放**，也可以在圖表區域按住 **Ctrl** 並滾動滑鼠滾輪。
- 點 **Reset** 可**重設視圖**，回到圖表原本的位置與縮放比例。

## Smoke test

From this folder, run `node test-viewer.cjs` with Chrome installed and Playwright available to Node.js. If you need Playwright for the test, run `npm install --no-save --package-lock=false playwright` in this folder first. The test loads the unpacked extension in a temporary Chrome session and exercises it in a sandboxed iframe.
