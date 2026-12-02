# Mermaid Viewer for GitHub

This Chrome extension adds a toolbar to Mermaid diagrams rendered on GitHub.com. It uses GitHub’s existing rendering inside the diagram iframe and runs without a build step.

## Install

1. Open `chrome://extensions` in Chrome and turn on **Developer mode**.
2. Select **Load unpacked** and choose this `github-mermaid-viewer` folder.
3. Open or refresh a GitHub page that displays a Mermaid diagram.

## Controls

- Drag with the left mouse button to pan.
- Use **+**, **−**, or **Ctrl + mouse wheel** to zoom.
- **Colorful** is the default. It gives flowchart nodes distinct fills and highlights participants and notes in sequence diagrams.
- Choose **Original** for the diagram's source colors. **Ocean**, **Forest**, **Amber**, and **Orchid** shift existing colors.
- Select **Reset** to return to the original position and zoom. Choose **Original** to restore the diagram colors.

The toolbar appears once GitHub has rendered the diagram and takes the place of GitHub’s built-in diagram controls. Chrome grants the extension access to the Mermaid renderer at `viewscreen.githubusercontent.com/markdown/mermaid`.

## Smoke test

From this folder, run `node test-viewer.cjs` with Chrome installed and Playwright available to Node.js. If you need Playwright for the test, run `npm install --no-save --package-lock=false playwright` in this folder first. The test loads the unpacked extension in a temporary Chrome session and exercises it in a sandboxed iframe.
