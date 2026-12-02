const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const pageUrl = 'https://viewer-fixture.invalid/fixture/repository/blob/main/README.md';
const frameUrl = 'https://viewscreen.githubusercontent.com/markdown/mermaid';
const diagram = `<svg id="mermaid-fixture" viewBox="0 0 400 180" width="400" height="180"
  style="zoom: 0.666667; transition: transform 1s">
  <style>#mermaid-fixture .node rect { fill: #ddd; stroke: #555; }</style>
  <g class="nodes">
    <g class="node"><rect x="20" y="50" width="160" height="70"/><text x="50" y="90" fill="#252525">Start</text></g>
    <g class="node"><rect x="200" y="50" width="160" height="70"/><text x="230" y="90">Finish</text></g>
  </g>
  <line x1="180" x2="200" y1="85" y2="85" stroke="#555"/>
</svg>`;
const sequence = `<svg viewBox="0 0 400 180" width="400" height="180">
  <rect class="actor" x="20" y="5" width="160" height="35" fill="#ddd"/>
  <text class="actor" x="40" y="25" fill="#eee">Browser</text>
  <rect class="note" x="20" y="65" width="160" height="35" fill="#ddd"/>
</svg>`;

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
        <iframe sandbox="allow-scripts allow-same-origin" src="${frameUrl}" width="650" height="220"></iframe>
        <button style="position: absolute; top: 0; right: 0; width: 180px; height: 42px">
          GitHub diagram actions
        </button>
      </div>`,
    }));
    await page.route(`${frameUrl}*`, (route) => route.fulfill({
      contentType: 'text/html',
      body: `<div class="mermaid-viewer-control-panel">
        <button aria-label="A renderer control">
          <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16"></svg>
        </button>
      </div><main class="mermaid"></main>`,
    }));
    await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.frameLocator('iframe').locator('main').waitFor({ state: 'attached' });
    const frame = page.frames().find((candidate) => candidate.url() === frameUrl);
    assert.ok(frame, 'the sandboxed renderer frame loaded');
    const palette = frame.getByRole('combobox', { name: 'Diagram colors' });
    await frame.getByRole('button', { name: 'A renderer control' }).waitFor();
    assert.equal(await palette.count(), 0, 'loading frames have no toolbar');
    await frame.locator('main').evaluate((main, markup) => { main.innerHTML = markup; }, diagram);
    await palette.waitFor({ timeout: 5000 });
    assert.equal(await frame.getByRole('button', { name: 'A renderer control' }).count(), 0);
    const wheelMode = frame.getByRole('combobox', { name: 'Wheel zoom' });
    assert.equal(await wheelMode.inputValue({ timeout: 3000 }), 'wheel', 'direct wheel zoom is the default');

    const svg = frame.locator('#mermaid-fixture');
    const nodeColors = () => svg.locator('.node rect').evaluateAll(
      (rects) => rects.map((rect) => getComputedStyle(rect).fill),
    );
    const readFill = (element) => element.evaluate((node) => getComputedStyle(node).fill);
    assert.equal(await palette.inputValue(), 'colorful', 'new diagrams open in color');
    assert.deepEqual(await nodeColors(), ['rgb(219, 234, 254)', 'rgb(220, 252, 231)']);
    assert.equal(await readFill(svg.locator('text').first()), 'rgb(37, 37, 37)');
    assert.equal(await svg.locator('line').evaluate((line) => getComputedStyle(line).stroke), 'rgb(85, 85, 85)');
    const style = () => svg.evaluate((element) => {
      const { transform, filter } = getComputedStyle(element);
      return { transform, filter };
    });
    assert.equal((await style()).filter, 'none');
    await palette.selectOption('ocean');
    const ocean = (await style()).filter;
    assert.notEqual(ocean, 'none');
    await palette.selectOption('amber');
    assert.notEqual((await style()).filter, ocean);

    const initial = await svg.boundingBox();
    await page.mouse.move(initial.x + 80, initial.y + 85);
    await page.mouse.down();
    await page.mouse.move(initial.x + 145, initial.y + 115);
    await page.mouse.up();
    const panned = await svg.boundingBox();
    assert.ok(Math.abs(panned.x - initial.x - 65) < 0.1, 'horizontal drag tracks the mouse at native zoom');
    assert.ok(Math.abs(panned.y - initial.y - 30) < 0.1, 'vertical drag tracks the mouse at native zoom');

    await frame.getByRole('button', { name: 'Zoom in' }).click();
    assert.ok((await svg.boundingBox()).width > initial.width);
    await frame.getByRole('button', { name: 'Reset view' }).click();
    assert.deepEqual(await svg.boundingBox(), initial);
    assert.equal(await palette.inputValue(), 'amber');
    await palette.selectOption('original');
    assert.equal((await style()).filter, 'none');
    assert.deepEqual(await nodeColors(), ['rgb(221, 221, 221)', 'rgb(221, 221, 221)']);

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
    assert.equal(await palette.count(), 1, 'rerendering keeps one toolbar');
    await frame.getByRole('button', { name: 'Zoom out' }).click();
    assert.ok((await svg.boundingBox()).width < initial.width);

    await frame.getByRole('button', { name: 'Reset view' }).click();
    await wheelMode.selectOption('ctrl-wheel');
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
    await palette.waitFor({ state: 'detached' });

    const darkFrameUrl = `${frameUrl}?color_mode=dark_dimmed`;
    const navigation = page.waitForEvent('framenavigated', { predicate: (candidate) => candidate.url() === darkFrameUrl });
    await page.locator('iframe').evaluate((iframe, url) => { iframe.src = url; }, darkFrameUrl);
    const darkFrame = await navigation;
    await darkFrame.locator('main').evaluate((main, markup) => { main.innerHTML = markup; }, sequence);
    await darkFrame.getByRole('combobox', { name: 'Diagram colors' }).waitFor();
    await darkFrame.waitForFunction(() => document.querySelector('select[aria-label="Wheel zoom"]')?.value === 'ctrl-wheel');
    assert.equal(await readFill(darkFrame.locator('rect.actor')), 'rgb(24, 54, 83)');
    assert.equal(await readFill(darkFrame.locator('rect.note')), 'rgb(69, 46, 18)');
    assert.equal(await readFill(darkFrame.locator('text.actor')), 'rgb(238, 238, 238)');
    console.log('Chrome smoke test passed: palettes, dragging, both wheel modes, saved preference, and reset.');
  } finally {
    await context.close();
  }
}

verifyViewer().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
