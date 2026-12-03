# Mermaid Viewer for GitHub

This Chrome extension adds a toolbar to Mermaid diagrams rendered on GitHub.com. It uses GitHub’s existing rendering inside the diagram iframe and runs without a build step.

## 安裝

1. 選擇一種方式取得擴充功能檔案。

   - 下載並解壓縮 [最新版原始碼 ZIP](https://github.com/DavidYTLan-cl/github-mermaid-viewer/archive/refs/heads/main.zip)。
   - 或用 Git clone 專案。

     ```bash
     git clone https://github.com/DavidYTLan-cl/github-mermaid-viewer.git
     ```
2. 在 Chrome 網址列輸入 `chrome://extensions`，開啟右上角的 **開發人員模式（Developer mode）**。
3. 點 **載入未封裝項目（Load unpacked）**，選擇含有 `manifest.json` 的資料夾；使用 Git clone 時，選 `github-mermaid-viewer` 資料夾。
4. 開啟或重新整理含有 Mermaid 圖表的 GitHub 頁面。將滑鼠移到圖表區，圖表上方就會顯示獨立的工具列。

安裝後請保留擴充功能資料夾（ZIP 解壓縮或 Git clone 的資料夾），Chrome 會從該位置載入擴充功能。擴充功能需要存取 GitHub 的 Mermaid 繪圖框架 `viewscreen.githubusercontent.com/markdown/mermaid`。

## 使用教學

- 圖表預設保留 **Original** 原有配色。可選 **Colorful**、**Ocean**、**Forest**、**Amber** 或 **Orchid** 套用相應色系；色系會標示流程圖節點、時序圖參與者和備註的邊框，填色保持透明。點工具列的齒輪可浮動展開配色與滾輪設定，圖表位置與尺寸會保持原樣。再點齒輪或點面板外即可收折。
- 在圖表區域按住滑鼠左鍵拖曳，即可**移動圖表**。
- 縮放預設使用 **Wheel only**。將滑鼠移到圖表上，往上滾動可放大，往下滾動可縮小。若希望平常滾輪用來捲動頁面，請點齒輪切換為 **Ctrl + wheel**，按住 **Ctrl** 再滾動即可縮放。兩種模式都以當下的滑鼠位置為中心，也可用 **+** 和 **−**。
- 點 **Reset** 可**重設視圖**，回到圖表原本的位置與縮放比例。

擴充功能使用 `storage` 權限，將配色與滾輪模式存到 Chrome 本機。選擇會套用到同一個 Chrome 設定檔內的各個 Mermaid 圖表。

## Smoke test

From this folder, run `node test-viewer.cjs` with Chrome installed and Playwright available to Node.js. If you need Playwright for the test, run `npm install --no-save --package-lock=false playwright` in this folder first. The test loads the unpacked extension in a temporary Chrome session and exercises it in a sandboxed iframe.
