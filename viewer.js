(() => {
  const colorMode = new URLSearchParams(location.search).get('color_mode');
  const zoomStep = 1.25;
  const ctrlWheelMode = 'ctrl-wheel';
  const localSettings = chrome.storage.local;
  const root = document.documentElement;
  const toolbar = document.createElement('div');
  toolbar.className = 'gmv-toolbar';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Mermaid viewer');

  const settings = document.createElement('details');
  settings.className = 'gmv-settings';
  const settingsToggle = document.createElement('summary');
  settingsToggle.setAttribute('aria-label', 'Settings');
  settingsToggle.title = 'Settings';
  settingsToggle.textContent = '⚙︎';
  const settingsPanel = document.createElement('div');
  settingsPanel.className = 'gmv-settings-panel';
  settings.append(settingsToggle, settingsPanel);
  toolbar.append(settings);

  function addSetting(name, choices) {
    const label = document.createElement('label');
    label.textContent = name;
    const select = document.createElement('select');
    select.setAttribute('aria-label', name);
    select.disabled = true;
    for (const [value, text] of choices) {
      select.add(new Option(text, value));
    }
    label.append(select);
    settingsPanel.append(label);
    return select;
  }

  const palette = addSetting('Diagram colors', [
    ['original', 'Original'],
    ['colorful', 'Colorful'],
    ['ocean', 'Ocean'],
    ['forest', 'Forest'],
    ['amber', 'Amber'],
    ['orchid', 'Orchid'],
  ]);
  const wheelZoom = addSetting('Wheel zoom', [
    ['wheel', 'Wheel only'],
    [ctrlWheelMode, 'Ctrl + wheel'],
  ]);
  const settingControls = Object.entries({
    diagramPalette: palette,
    wheelZoomMode: wheelZoom,
  });

  let diagram;
  let scale = 1;
  let x = 0;
  let y = 0;
  let drag;

  function applyPalette() {
    if (!diagram) return;
    diagram.dataset.gmvPalette = palette.value;
  }

  function restoreSetting(control, value) {
    control.value = value ?? '';
    if (control.selectedIndex === -1) control.selectedIndex = 0;
    if (control === palette) applyPalette();
  }

  async function loadSettings() {
    try {
      const saved = await localSettings.get(settingControls.map(([key]) => key));
      for (const [key, control] of settingControls) restoreSetting(control, saved[key]);
    } catch (error) {
      console.warn('Could not read the Mermaid viewer settings.', error);
    } finally {
      for (const [, control] of settingControls) control.disabled = false;
    }
  }

  localSettings.onChanged.addListener((changes) => {
    for (const [key, control] of settingControls) {
      if (changes[key]) restoreSetting(control, changes[key].newValue);
    }
  });
  for (const [key, control] of settingControls) {
    control.addEventListener('change', async () => {
      if (control === palette) applyPalette();
      try {
        await localSettings.set({ [key]: control.value });
      } catch (error) {
        console.warn('Could not save the Mermaid viewer setting.', error);
        await loadSettings();
      }
    });
  }
  loadSettings();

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

  function endDrag() {
    if (!drag) return;
    const { pointerId } = drag;
    drag = undefined;
    root.classList.remove('gmv-dragging');
    if (root.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
  }

  function getDiagramContentBounds() {
    const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    const graphics = diagram.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, line, text, foreignObject, image');
    for (const graphic of graphics) {
      if (graphic.closest('defs, clipPath, mask, marker, pattern, symbol')) continue;
      const style = getComputedStyle(graphic);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = graphic.getBoundingClientRect();
      if (!rect.width && !rect.height) continue;
      bounds.left = Math.min(bounds.left, rect.left);
      bounds.top = Math.min(bounds.top, rect.top);
      bounds.right = Math.max(bounds.right, rect.right);
      bounds.bottom = Math.max(bounds.bottom, rect.bottom);
    }
    return Number.isFinite(bounds.left) ? bounds : diagram.getBoundingClientRect();
  }

  function syncDiagram() {
    const next = document.querySelector('.mermaid > svg[viewBox]')
      ?? document.querySelector('svg[viewBox]:not(svg svg, button svg, [aria-hidden="true"])');
    if (next === diagram) return;
    endDrag();
    diagram = next;
    root.classList.toggle('gmv-active', Boolean(diagram));
    if (!diagram) {
      settings.open = false;
      toolbar.remove();
      return;
    }
    diagram.dataset.gmvColorScheme = colorMode?.startsWith('dark') ? 'dark' : 'light';
    applyPalette();
    resetView();
    document.body.append(toolbar);
  }

  document.addEventListener('pointerdown', (event) => {
    if (settings.open && !settings.contains(event.target)) settings.open = false;
    if (!diagram || drag || event.button !== 0 || toolbar.contains(event.target)
      || event.target.closest('a, button, input, select, textarea, summary, [role="button"], [role="link"]')) return;
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX - x,
      startY: event.clientY - y,
      viewX: x,
      viewY: y,
      contentBounds: getDiagramContentBounds(),
      active: false,
    };
  });

  document.addEventListener('pointermove', (event) => {
    if (drag?.pointerId !== event.pointerId) return;
    if (!event.buttons) {
      endDrag();
      return;
    }
    const nextX = event.clientX - drag.startX;
    const nextY = event.clientY - drag.startY;
    if (!drag.active) {
      // Preserve ordinary clicks on the renderer's own controls.
      if (Math.hypot(nextX - x, nextY - y) < 3) return;
      drag.active = true;
      root.setPointerCapture(event.pointerId);
      root.classList.add('gmv-dragging');
    }
    event.preventDefault();
    const visibleX = Math.min(64, innerWidth / 2);
    const visibleY = Math.min(64, innerHeight / 2);
    const { left, right, top, bottom } = drag.contentBounds;
    const minX = drag.viewX + visibleX - right;
    const maxX = drag.viewX + innerWidth - visibleX - left;
    const minY = drag.viewY + visibleY - bottom;
    const maxY = drag.viewY + innerHeight - visibleY - top;
    x = Math.min(Math.max(nextX, minX), maxX);
    y = Math.min(Math.max(nextY, minY), maxY);
    updateTransform();
  });

  root.addEventListener('pointerleave', (event) => {
    settings.open = false;
    if (drag?.pointerId === event.pointerId && !drag.active) endDrag();
  });

  window.addEventListener('blur', () => {
    settings.open = false;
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
