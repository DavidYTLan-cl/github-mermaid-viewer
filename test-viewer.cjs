const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const pageUrl = 'https://viewer-fixture.invalid/fixture/repository/blob/main/README.md';
const frameUrl = 'https://viewscreen.githubusercontent.com/markdown/mermaid';
const diagram = `<svg id="mermaid-fixture" viewBox="0 0 400 180" width="400" height="180"
  style="zoom: 0.666667; transition: transform 1s">
  <style>#mermaid-fixture .node rect { fill: #ddd; stroke: #555; }</style>
  <g class="nodes">
    <g class="node"><rect x="20" y="50" width="160" height="70"/><text x="50" y="90" fill="#252525">Start</text><foreignObject x="30" y="100" width="120" height="20"><div xmlns="http://www.w3.org/1999/xhtml"><span class="nodeLabel" style="color: #252525">HTML label</span></div></foreignObject></g>
    <g class="node"><rect x="200" y="50" width="160" height="70"/><text x="230" y="90">Finish</text></g>
  </g>
  <text class="diagram-title" x="20" y="30" fill="#336699">Diagram title</text>
  <line x1="180" x2="200" y1="85" y2="85" stroke="#555"/>
</svg>`;
const sequence = `<svg viewBox="0 0 400 180" width="400" height="180">
  <rect class="actor" x="20" y="5" width="160" height="35" fill="#ddd"/>
  <text class="actor" x="40" y="25" fill="#eee">Browser</text>
  <rect class="note" x="20" y="65" width="160" height="35" fill="#ddd"/>
  <text class="diagram-title" x="200" y="25" fill="#336699">Diagram title</text>
</svg>`;

async function diagramHover(context, frame) {
  const inspection = await context.newCDPSession(frame);
  await inspection.send('DOM.enable');
  await inspection.send('CSS.enable');
  const { root } = await inspection.send('DOM.getDocument');
  const { nodeId } = await inspection.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'html' });
  return (hovered) => inspection.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: hovered ? ['hover'] : [] });
}

async function verifyViewer() {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chrome',
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging'],
  });

  try {
    const session = await context.browser().newBrowserCDPSession();
    await session.send('Extensions.loadUnpacked', { path: __dirname });

    const page = context.pages()[0];
    page.setDefaultTimeout(12000);
    await page.route('**/*', (route) => route.abort());
    await page.route(pageUrl, (route) => route.fulfill({
      contentType: 'text/html',
      body: `<div style="position: relative; width: 650px">
        <iframe sandbox="allow-scripts allow-same-origin allow-downloads" src="${frameUrl}" width="650" height="220"></iframe>
        <button style="position: absolute; top: 0; right: 0; width: 180px; height: 42px">
          GitHub diagram actions
        </button>
      </div><button style="position: absolute; left: 690px; top: 120px">Outside diagram</button>`,
    }));
    await page.route(`${frameUrl}*`, (route) => route.fulfill({
      contentType: 'text/html',
      body: `<style>
        body { margin: 0 }
        .mermaid-viewer-control-panel { position: absolute; right: 12px; bottom: 12px }
      </style><div class="mermaid-viewer-control-panel">
        <button class="zoom-in" aria-label="A renderer control">
          <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16"></svg>
        </button>
        <button aria-label="Renderer download">Download</button>
      </div><main class="mermaid"></main>
      <details style="position: absolute; right: 12px; top: 52px">
        <summary aria-label="Full screen">Full screen</summary>
        <span>Expanded diagram</span>
      </details>
      <div title="Download diagram" style="position: absolute; right: 12px; top: 82px">Download</div>`,
    }));
    await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.frameLocator('iframe').locator('main').waitFor({ state: 'attached' });
    const frame = page.frames().find((candidate) => candidate.url() === frameUrl);
    assert.ok(frame, 'the sandboxed renderer frame loaded');
    const settings = frame.locator('summary[aria-label="Settings"]');
    const toolbar = frame.getByRole('group', { name: 'Mermaid viewer' });
    const wheelMode = frame.locator('select[aria-label="Wheel zoom"]');
    const palette = frame.locator('select[aria-label="Diagram colors"]');
    await frame.getByRole('button', { name: 'A renderer control' }).waitFor();
    assert.equal(await settings.count(), 0, 'loading frames have no toolbar');
    await frame.locator('main').evaluate((main, markup) => { main.innerHTML = markup; }, diagram);
    await settings.waitFor({ timeout: 3000 });
    assert.equal(await toolbar.evaluate((element) => getComputedStyle(element).opacity), '0',
      'the toolbar is hidden with the pointer outside the diagram');
    const svg = frame.locator('#mermaid-fixture');
    const initiallyLaidOut = await svg.boundingBox();
    // Pointer moves across this cross-origin CDP fixture can miss the renderer's boundary events.
    const setHover = await diagramHover(context, frame);
    await setHover(true);
    assert.equal(await toolbar.evaluate((element) => getComputedStyle(element).opacity), '1');
    const controls = await toolbar.boundingBox();
    assert.ok(controls.y + controls.height <= initiallyLaidOut.y,
      'the control row has its own space above the diagram');
    assert.deepEqual(await svg.boundingBox(), initiallyLaidOut, 'hover does not move the diagram');
    await setHover(false);
    assert.equal(await toolbar.evaluate((element) => getComputedStyle(element).opacity), '0');
    await setHover(true);
    assert.equal(await frame.getByRole('button', { name: 'A renderer control' }).count(), 0);
    assert.equal(await frame.getByRole('button', { name: 'Renderer download' }).isVisible(), true);
    const fullScreen = frame.locator('summary[aria-label="Full screen"]');
    await fullScreen.click();
    assert.equal(await frame.getByText('Expanded diagram').isVisible(), true, 'the renderer summary still receives clicks');
    await fullScreen.click();
    const download = frame.getByTitle('Download diagram');
    await download.evaluate((control) => {
      control.addEventListener('click', () => {
        const file = document.createElement('a');
        file.download = 'diagram.svg';
        file.href = 'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22/%3E';
        file.click();
      });
    });
    const downloadStarted = page.waitForEvent('download', { timeout: 5000 });
    await download.click();
    assert.equal((await downloadStarted).suggestedFilename(), 'diagram.svg');
    assert.equal(await settings.textContent(), '⚙︎');
    assert.equal(await wheelMode.isVisible(), false, 'settings start collapsed');
    assert.equal(await palette.isVisible(), false, 'the color picker starts collapsed');
    await settings.click();
    assert.equal(await wheelMode.isVisible(), true);
    assert.equal(await palette.isVisible(), true);
    await fullScreen.click();
    assert.equal(await wheelMode.isVisible(), false, 'clicking the diagram outside settings dismisses the panel');
    await fullScreen.click();
    await settings.click();
    await page.getByRole('button', { name: 'Outside diagram' }).click();
    assert.equal(await wheelMode.isVisible(), false, 'clicking the host page dismisses the panel');
    await settings.click();
    assert.equal(await wheelMode.inputValue({ timeout: 3000 }), 'wheel', 'direct wheel zoom is the default');
    assert.equal(await palette.inputValue(), 'original', 'Original is the default');
    assert.equal(await palette.locator('option').count(), 6, 'Custom is not offered');

    assert.deepEqual(await svg.boundingBox(), initiallyLaidOut,
      'opening floating settings does not move or resize the diagram');
    const nodeColors = () => svg.locator('.node rect').evaluateAll(
      (rects) => rects.map((rect) => getComputedStyle(rect).fill),
    );
    const readFill = (element) => element.evaluate((node) => getComputedStyle(node).fill);
    assert.deepEqual(await nodeColors(), ['rgb(221, 221, 221)', 'rgb(221, 221, 221)']);
    assert.equal(await readFill(svg.locator('.node text').first()), 'rgb(37, 37, 37)');
    assert.equal(await svg.locator('line').evaluate((line) => getComputedStyle(line).stroke), 'rgb(85, 85, 85)');
    await palette.selectOption('original');
    assert.deepEqual(await nodeColors(), ['rgb(221, 221, 221)', 'rgb(221, 221, 221)']);
    for (const [option, expected] of Object.entries({
      ocean: ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'],
      forest: ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'],
      amber: ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'],
      orchid: ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'],
    })) {
      await palette.selectOption(option);
      assert.deepEqual(await nodeColors(), expected, `${option} directly recolors diagram nodes`);
    }
    await palette.selectOption('colorful');
    assert.deepEqual(await nodeColors(), ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
    await settings.click();
    assert.equal(await wheelMode.isVisible(), false, 'the panel collapses again');

    await svg.click({ position: { x: 80, y: 85 }, trial: true });
    const initial = await svg.boundingBox();
    await page.mouse.move(initial.x + 80, initial.y + 85);
    await page.mouse.down();
    await page.mouse.move(initial.x + 145, initial.y + 115);
    await page.mouse.up();
    const panned = await svg.boundingBox();
    assert.ok(Math.abs(panned.x - initial.x - 65) < 0.1,
      `horizontal drag tracks the mouse at native zoom (from ${initial.x} to ${panned.x})`);
    assert.ok(Math.abs(panned.y - initial.y - 30) < 0.1, 'vertical drag tracks the mouse at native zoom');

    await frame.getByRole('button', { name: 'Zoom in' }).click();
    assert.ok((await svg.boundingBox()).width > initial.width);
    await frame.getByRole('button', { name: 'Reset view' }).click();
    assert.deepEqual(await svg.boundingBox(), initial);
    assert.deepEqual(await nodeColors(), ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);

    await page.mouse.move(initial.x + 80, initial.y + 85);
    await page.mouse.wheel(0, -120);
    await frame.waitForFunction((width) => document.querySelector('main svg').getBoundingClientRect().width > width, initial.width);
    const wheelZoomed = await svg.boundingBox();
    assert.ok(Math.abs(wheelZoomed.x - (initial.x - 20)) < 1,
      `wheel zoom stays centered under the mouse (from ${initial.x} to ${wheelZoomed.x})`);
    assert.ok(Math.abs(wheelZoomed.y - (initial.y - 85 / 4)) < 1, 'wheel zoom stays centered vertically');
    const zoomOutX = initial.x + 150;
    const zoomOutY = initial.y + 105;
    await page.mouse.move(zoomOutX, zoomOutY);
    await page.mouse.wheel(0, 120);
    await frame.waitForFunction((width) => Math.abs(document.querySelector('main svg').getBoundingClientRect().width - width) < 0.1, initial.width);
    const wheelRestored = await svg.boundingBox();
    assert.ok(Math.abs(wheelRestored.x - (wheelZoomed.x + (zoomOutX - wheelZoomed.x) * 0.2)) < 1,
      'zooming out tracks the new horizontal mouse position');
    assert.ok(Math.abs(wheelRestored.y - (wheelZoomed.y + (zoomOutY - wheelZoomed.y) * 0.2)) < 1,
      'zooming out tracks the new vertical mouse position');
    await page.mouse.wheel(0, -120);
    await frame.waitForFunction((width) => document.querySelector('main svg').getBoundingClientRect().width > width, initial.width);

    await frame.locator('main').evaluate((main, markup) => { main.innerHTML = markup; }, diagram);
    await frame.waitForFunction((width) => document.querySelector('main svg').getBoundingClientRect().width === width, initial.width);
    assert.equal(await wheelMode.count(), 1, 'rerendering keeps one toolbar');
    await frame.getByRole('button', { name: 'Zoom out' }).click();
    assert.ok((await svg.boundingBox()).width < initial.width);

    await frame.getByRole('button', { name: 'Reset view' }).click();
    await settings.click();
    await wheelMode.selectOption('ctrl-wheel');
    await settings.click();
    await frame.evaluate(() => {
      document.addEventListener('wheel', (event) => {
        document.body.dataset.wheelWasHandled = String(event.defaultPrevented);
      }, { once: true });
    });
    await page.mouse.move(initial.x + 80, initial.y + 85);
    await page.mouse.wheel(0, -120);
    await frame.waitForFunction(() => document.body.dataset.wheelWasHandled !== undefined);
    assert.equal(await frame.locator('body').getAttribute('data-wheel-was-handled'), 'false');
    assert.deepEqual(await svg.boundingBox(), initial, 'bare wheel leaves the diagram unchanged in Ctrl mode');
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -120);
    await page.keyboard.up('Control');
    await frame.waitForFunction((width) => document.querySelector('main svg').getBoundingClientRect().width > width, initial.width);

    await frame.locator('main').evaluate((main) => main.replaceChildren());
    await settings.waitFor({ state: 'detached' });

    const darkFrameUrl = `${frameUrl}?color_mode=dark_dimmed`;
    const navigation = page.waitForEvent('framenavigated', { predicate: (candidate) => candidate.url() === darkFrameUrl });
    await page.locator('iframe').evaluate((iframe, url) => { iframe.src = url; }, darkFrameUrl);
    const darkFrame = await navigation;
    await darkFrame.locator('main').evaluate((main, markup) => { main.innerHTML = markup; }, sequence);
    const darkSettings = darkFrame.locator('summary[aria-label="Settings"]');
    await darkSettings.waitFor();
    const setDarkHover = await diagramHover(context, darkFrame);
    await setDarkHover(true);
    assert.equal(await darkFrame.locator('select[aria-label="Wheel zoom"]').isVisible(), false);
    await darkSettings.click();
    await darkFrame.waitForFunction(() => document.querySelector('select[aria-label="Wheel zoom"]')?.value === 'ctrl-wheel');
    const darkPalette = darkFrame.locator('select[aria-label="Diagram colors"]');
    assert.equal(await darkPalette.inputValue(), 'colorful', 'the chosen palette is restored in a new frame');
    assert.equal(await readFill(darkFrame.locator('rect.actor')), 'rgba(0, 0, 0, 0)');
    assert.equal(await readFill(darkFrame.locator('rect.note')), 'rgba(0, 0, 0, 0)');
    console.log('Chrome smoke test passed: hover toolbar, settings, renderer expansion and download, dragging, and zoom modes.');
  } finally {
    await context.close();
  }
}

verifyViewer().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
