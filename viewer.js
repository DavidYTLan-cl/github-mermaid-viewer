(() => {
  const palettes = [
    ['colorful', 'Colorful'],
    ['original', 'Original'],
    ['ocean', 'Ocean'],
    ['forest', 'Forest'],
    ['amber', 'Amber'],
    ['orchid', 'Orchid'],
  ];
  const colorMode = new URLSearchParams(location.search).get('color_mode');
  const zoomStep = 1.25;
  const ctrlWheelMode = 'ctrl-wheel';
  const localSettings = chrome.storage.local;
  const root = document.documentElement;
  const toolbar = document.createElement('div');
  toolbar.className = 'gmv-toolbar';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Mermaid viewer');

  const palette = document.createElement('select');
  palette.setAttribute('aria-label', 'Diagram colors');
  palette.title = 'Diagram colors';
  for (const [value, label] of palettes) {
    palette.add(new Option(label, value));
  }
  const wheelZoom = document.createElement('select');
  wheelZoom.setAttribute('aria-label', 'Wheel zoom');
  wheelZoom.title = 'Wheel zoom';
  wheelZoom.add(new Option('Wheel only', 'wheel'));
  wheelZoom.add(new Option('Ctrl + wheel', ctrlWheelMode));
  wheelZoom.disabled = true;
  toolbar.append(palette, wheelZoom);

  function showWheelZoomMode(mode) {
    wheelZoom.value = mode === ctrlWheelMode ? ctrlWheelMode : 'wheel';
  }

  async function loadWheelZoomMode() {
    try {
      const { wheelZoomMode } = await localSettings.get('wheelZoomMode');
      showWheelZoomMode(wheelZoomMode);
    } catch (error) {
      console.warn('Could not read the wheel zoom preference.', error);
    } finally {
      wheelZoom.disabled = false;
    }
  }

  localSettings.onChanged.addListener(({ wheelZoomMode }) => {
    if (wheelZoomMode) showWheelZoomMode(wheelZoomMode.newValue);
  });
  wheelZoom.addEventListener('change', async () => {
    try {
      await localSettings.set({ wheelZoomMode: wheelZoom.value });
    } catch (error) {
      console.warn('Could not save the wheel zoom preference.', error);
      await loadWheelZoomMode();
    }
  });
  loadWheelZoomMode();

  let diagram;
  let scale = 1;
  let x = 0;
  let y = 0;
  let drag;

  function updateTransform() {
    // GitHub can fit the diagram with CSS zoom. Pan is measured in viewport pixels.
    const cssZoom = diagram.currentCSSZoom || 1;
    const transform = x || y || scale !== 1
      ? `translate(${x / cssZoom}px, ${y / cssZoom}px) scale(${scale})`
      : 'none';
    diagram.style.setProperty('--gmv-transform', transform);
  }

  function resetView() {
    scale = 1;
    x = 0;
    y = 0;
    updateTransform();
  }

  function zoom(factor, clientX, clientY) {
    const nextScale = Math.max(0.25, Math.min(8, scale * factor));
    const ratio = nextScale / scale;
    const bounds = diagram.getBoundingClientRect();
    x += (clientX - bounds.left) * (1 - ratio);
    y += (clientY - bounds.top) * (1 - ratio);
    scale = nextScale;
    updateTransform();
  }

  function addButton(text, label, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', action);
    toolbar.append(button);
  }

  addButton('−', 'Zoom out', () => zoom(1 / zoomStep, innerWidth / 2, innerHeight / 2));
  addButton('+', 'Zoom in', () => zoom(zoomStep, innerWidth / 2, innerHeight / 2));
  addButton('Reset', 'Reset view', resetView);

  function applyPalette() {
    diagram.dataset.gmvPalette = palette.value;
  }
  palette.addEventListener('change', applyPalette);

  function endDrag() {
    if (!drag) return;
    const { pointerId } = drag;
    drag = undefined;
    root.classList.remove('gmv-dragging');
    if (root.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
  }

  function syncDiagram() {
    const next = document.querySelector('.mermaid > svg[viewBox]')
      ?? document.querySelector('svg[viewBox]:not(svg svg, button svg, [aria-hidden="true"])');
    if (next === diagram) return;
    endDrag();
    diagram = next;
    root.classList.toggle('gmv-active', Boolean(diagram));
    if (!diagram) {
      toolbar.remove();
      return;
    }
    diagram.dataset.gmvColorScheme = colorMode?.startsWith('dark') ? 'dark' : 'light';
    resetView();
    applyPalette();
    document.body.append(toolbar);
  }

  document.addEventListener('pointerdown', (event) => {
    if (!diagram || drag || event.button !== 0 || toolbar.contains(event.target)
      || event.target.closest('a, button, input, select, textarea')) return;
    event.preventDefault();
    drag = { pointerId: event.pointerId, startX: event.clientX - x, startY: event.clientY - y };
    root.setPointerCapture(event.pointerId);
    root.classList.add('gmv-dragging');
  });

  document.addEventListener('pointermove', (event) => {
    if (drag?.pointerId !== event.pointerId) return;
    x = event.clientX - drag.startX;
    y = event.clientY - drag.startY;
    updateTransform();
  });

  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    document.addEventListener(name, (event) => {
      if (drag?.pointerId === event.pointerId) endDrag();
    });
  }

  document.addEventListener('wheel', (event) => {
    if (!diagram || wheelZoom.disabled || !event.deltaY || toolbar.contains(event.target)) return;
    if (wheelZoom.value === ctrlWheelMode && !event.ctrlKey) return;
    event.preventDefault();
    zoom(event.deltaY < 0 ? zoomStep : 1 / zoomStep, event.clientX, event.clientY);
  }, { passive: false });

  new MutationObserver(syncDiagram).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['viewBox'],
  });
  syncDiagram();
})();
