/**
 * Interactive Canvas Controller for `/_studio` (dev-only).
 * Attaches directly to the same-origin preview `<iframe>` document to enable:
 *   - 60 FPS live CSS custom property & visibility patching (mirrors decoration-renderer.astro)
 *   - Click selection + drag-to-position + 4-corner resize handles + arrow-key nudging
 *   - Strict Desktop vs Mobile breakpoint editing synced to the active viewport
 */

function hasPos(pos) {
  if (!pos || typeof pos !== 'object') return false;
  return (
    pos.offset_x !== undefined ||
    pos.offset_y !== undefined ||
    pos.width !== undefined ||
    pos.anchor !== undefined
  );
}

function positionVars(pos, slot, prefix) {
  const p = `--dec-${prefix}`;
  const out = [];

  if (pos.anchor === 'bottom') {
    out.push([`${p}top`, 'auto']);
    out.push([`${p}bottom`, `${pos.offset_y ?? 0}px`]);
    out.push([`${p}translate`, '0 0']);
  } else if (pos.anchor === 'center') {
    out.push([`${p}top`, `calc(50% + ${pos.offset_y ?? 0}px)`]);
    out.push([`${p}bottom`, 'auto']);
    out.push([`${p}translate`, '0 -50%']);
  } else {
    out.push([`${p}top`, `${pos.offset_y ?? 0}px`]);
    out.push([`${p}bottom`, 'auto']);
    out.push([`${p}translate`, '0 0']);
  }

  if (slot === 'left') {
    out.push([`${p}left`, `${pos.offset_x ?? 0}px`]);
    out.push([`${p}right`, 'auto']);
  } else {
    out.push([`${p}left`, 'auto']);
    out.push([`${p}right`, `${pos.offset_x ?? 0}px`]);
  }

  if (pos.width !== undefined) {
    out.push([`${p}w`, `${pos.width}px`]);
  }

  return out;
}

/**
 * Parse `'block-1:0'`, `'block-1:0:2'`, `'block-1@cat-id:0'`, or `'block-1@cat-id:0:2'`
 * against `theme` state.
 * @param {any} theme
 * @param {string | null | undefined} decorKey
 */
export function resolveDecorTarget(theme, decorKey) {
  if (!theme?.data?.blocks || !decorKey) return null;
  const parts = String(decorKey).split(':');
  if (parts.length < 2) return null;

  const scope = parts[0];
  const dIdx = Number(parts[1]);
  const lIdx = parts.length >= 3 ? Number(parts[2]) : null;
  if (!Number.isInteger(dIdx) || (lIdx !== null && !Number.isInteger(lIdx))) return null;

  const [blockId, categoryId = null] = scope.split('@');
  const blockEntry = theme.data.blocks[blockId];
  if (!blockEntry) return null;

  const list = categoryId
    ? (!Array.isArray(blockEntry) ? blockEntry.categories?.[categoryId]?.decorations : null)
    : (Array.isArray(blockEntry) ? blockEntry : blockEntry?.decorations);

  if (!Array.isArray(list) || !list[dIdx]) return null;

  const dec = list[dIdx];
  if (dec.type === 'image') {
    return { scope, blockId, categoryId, dIdx, lIdx: null, dec, target: dec, slot: dec.slot || 'right' };
  }
  if (dec.type === 'group' && lIdx !== null && Array.isArray(dec.images) && dec.images[lIdx]) {
    return { scope, blockId, categoryId, dIdx, lIdx, dec, target: dec.images[lIdx], slot: dec.slot || 'right' };
  }
  return null;
}

/**
 * Ensure the editable responsive position object exists for `mode` ('desktop' | 'mobile').
 * Editing Desktop normalizes legacy flat fields into `target.desktop`.
 * Editing Mobile clones Desktop/fallback into `target.mobile` without mutating Desktop.
 *
 * @param {any} target
 * @param {'desktop' | 'mobile'} mode
 */
export function ensureEditablePos(target, mode) {
  const flatFallback = {
    anchor: target.anchor ?? 'top',
    offset_x: target.offset_x ?? (mode === 'mobile' ? 0 : -60),
    offset_y: target.offset_y ?? 0,
    width: target.width ?? (mode === 'mobile' ? 180 : 320),
  };

  if (mode === 'desktop') {
    if (!hasPos(target.desktop)) {
      target.desktop = { ...flatFallback };
    } else if (target.desktop.anchor === undefined) {
      target.desktop.anchor = flatFallback.anchor;
    }
    delete target.anchor;
    delete target.offset_x;
    delete target.offset_y;
    delete target.width;
    return target.desktop;
  }

  // mobile
  if (!hasPos(target.mobile)) {
    const baseDesktop = hasPos(target.desktop) ? target.desktop : flatFallback;
    target.mobile = {
      anchor: baseDesktop.anchor ?? 'top',
      offset_x: baseDesktop.offset_x ?? 0,
      offset_y: baseDesktop.offset_y ?? 0,
      width: baseDesktop.width ?? 180,
    };
  }
  return target.mobile;
}

function getEffectiveDesktopPos(target) {
  if (hasPos(target.desktop)) return target.desktop;
  if (hasPos(target)) {
    return {
      anchor: target.anchor,
      offset_x: target.offset_x,
      offset_y: target.offset_y,
      width: target.width,
    };
  }
  return null;
}

/**
 * Mirror `decoration-renderer.astro` responsive CSS vars straight onto the live DOM node.
 */
export function applyDecorationStyleToIframe(doc, theme, decorKey) {
  if (!doc) return;
  const resolved = resolveDecorTarget(theme, decorKey);
  if (!resolved) return;

  const img = doc.querySelector(`[data-studio-dec="${decorKey}"]`);
  if (!img) return;

  const desktopPos = getEffectiveDesktopPos(resolved.target);
  const mobilePos = hasPos(resolved.target.mobile) ? resolved.target.mobile : desktopPos;

  img.classList.add('dec-positioned');
  img.style.removeProperty('top');
  img.style.removeProperty('bottom');
  img.style.removeProperty('left');
  img.style.removeProperty('right');
  img.style.removeProperty('width');
  img.style.removeProperty('transform');

  if (mobilePos) {
    for (const [prop, val] of positionVars(mobilePos, resolved.slot, '')) {
      img.style.setProperty(prop, val);
    }
  }
  if (desktopPos) {
    for (const [prop, val] of positionVars(desktopPos, resolved.slot, 'md-')) {
      img.style.setProperty(prop, val);
    }
  }
}

/**
 * Mirror `decoration-renderer.astro` visibility classes straight onto the container node.
 * `scope` can be `'block-1'` or `'block-1@cat-id'`.
 */
export function applyDecorationVisibilityToIframe(doc, theme, scope, dIdx) {
  if (!doc) return;
  const [blockId, categoryId = null] = String(scope).split('@');
  const blockEntry = theme?.data?.blocks?.[blockId];
  if (!blockEntry) return;
  const list = categoryId
    ? (!Array.isArray(blockEntry) ? blockEntry.categories?.[categoryId]?.decorations : null)
    : (Array.isArray(blockEntry) ? blockEntry : blockEntry?.decorations);
  const item = Array.isArray(list) ? list[dIdx] : null;
  if (!item) return;

  const container = doc.querySelector(`[data-studio-dec-container="${scope}:${dIdx}"]`);
  if (!container) return;

  const mobile = item.show_mobile === true;
  const desktop = item.show_desktop !== false;

  container.classList.remove('hidden', 'block', 'md:hidden', 'md:block', 'min-h-48', 'md:min-h-0');

  if (mobile && desktop) container.classList.add('block');
  else if (mobile && !desktop) container.classList.add('block', 'md:hidden');
  else if (!mobile && desktop) container.classList.add('hidden', 'md:block');
  else container.classList.add('hidden');

  if (mobile) {
    container.classList.add('min-h-48', 'md:min-h-0');
  }
}

const CANVAS_STYLE_ID = 'dev-studio-canvas-style';
const CANVAS_HUD_ID = 'dev-studio-canvas-hud';
const CANVAS_CSS = `
  body[data-studio-canvas="on"] [data-anim="parallax"] {
    transform: none !important;
    transition: none !important;
  }
  body[data-studio-canvas="on"] [data-studio-dec] {
    pointer-events: auto !important;
    cursor: grab !important;
    outline: 1.5px dashed rgba(252, 173, 47, 0.65);
    outline-offset: 2px;
    user-select: none !important;
    -webkit-user-drag: none !important;
  }
  body[data-studio-canvas="on"] [data-studio-dec]:hover {
    outline: 2px solid #FCAD2F;
  }
  body[data-studio-canvas="on"] [data-studio-dec-selected="1"] {
    outline: 2px solid transparent !important;
    cursor: move !important;
  }
  body[data-studio-canvas="on"] [data-studio-dec-container] {
    outline: 1px dotted rgba(138, 81, 223, 0.45);
  }
  #${CANVAS_HUD_ID} {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 9999;
    display: none;
    font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  }
  body[data-studio-canvas="on"] #${CANVAS_HUD_ID}[data-visible="1"] {
    display: block;
  }
  #${CANVAS_HUD_ID} .hud-box {
    position: fixed;
    box-sizing: border-box;
    pointer-events: none;
    border: 2px solid #FCAD2F;
    border-radius: 2px;
  }
  #${CANVAS_HUD_ID}[data-mode="mobile"] .hud-box {
    border-color: #8A51DF;
  }
  #${CANVAS_HUD_ID} .hud-badge {
    position: absolute;
    left: -2px;
    top: -26px;
    white-space: nowrap;
    padding: 2px 7px;
    border-radius: 5px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.03em;
    color: #140E24;
    background: #FCAD2F;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
    pointer-events: none;
  }
  #${CANVAS_HUD_ID}[data-mode="mobile"] .hud-badge {
    color: #F9ECEB;
    background: #8A51DF;
  }
  #${CANVAS_HUD_ID} .hud-handle {
    position: absolute;
    width: 10px;
    height: 10px;
    background: #F9ECEB;
    border: 2px solid #FCAD2F;
    border-radius: 2px;
    pointer-events: auto;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
  }
  #${CANVAS_HUD_ID}[data-mode="mobile"] .hud-handle {
    border-color: #8A51DF;
  }
  #${CANVAS_HUD_ID} .hud-handle[data-handle="nw"] { left: -5px; top: -5px; cursor: nwse-resize; }
  #${CANVAS_HUD_ID} .hud-handle[data-handle="ne"] { right: -5px; top: -5px; cursor: nesw-resize; }
  #${CANVAS_HUD_ID} .hud-handle[data-handle="sw"] { left: -5px; bottom: -5px; cursor: nesw-resize; }
  #${CANVAS_HUD_ID} .hud-handle[data-handle="se"] { right: -5px; bottom: -5px; cursor: nwse-resize; }
`;

function isTypingTarget(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
}

/**
 * Create the Studio Canvas controller.
 */
export function createCanvasController({ getIframe, getState, onSelect, onMutate, onCommit }) {
  /** @type {HTMLIFrameElement | null} */
  let attachedIframe = null;
  /** @type {(() => void) | null} */
  let detachListeners = null;
  /** @type {any} */
  let dragState = null;

  function getDoc() {
    try {
      return getIframe()?.contentDocument ?? null;
    } catch {
      return null;
    }
  }

  function ensureHud(doc) {
    let style = doc.getElementById(CANVAS_STYLE_ID);
    if (!style) {
      style = doc.createElement('style');
      style.id = CANVAS_STYLE_ID;
      style.textContent = CANVAS_CSS;
      doc.head.appendChild(style);
    }

    let hud = doc.getElementById(CANVAS_HUD_ID);
    if (!hud) {
      hud = doc.createElement('div');
      hud.id = CANVAS_HUD_ID;
      hud.innerHTML = `
        <div class="hud-box">
          <div class="hud-badge"></div>
          <div class="hud-handle" data-handle="nw"></div>
          <div class="hud-handle" data-handle="ne"></div>
          <div class="hud-handle" data-handle="sw"></div>
          <div class="hud-handle" data-handle="se"></div>
        </div>
      `;
      doc.body.appendChild(hud);
    }
    return hud;
  }

  function updateHud() {
    const doc = getDoc();
    if (!doc || !doc.body) return;

    const { theme, viewportMode, canvasEnabled, selectedDecorKey } = getState();
    doc.body.setAttribute('data-studio-canvas', canvasEnabled ? 'on' : 'off');

    const hud = ensureHud(doc);
    hud.setAttribute('data-mode', viewportMode);

    doc.querySelectorAll('[data-studio-dec-selected="1"]').forEach((node) => {
      node.removeAttribute('data-studio-dec-selected');
    });

    if (!canvasEnabled || !selectedDecorKey) {
      hud.setAttribute('data-visible', '0');
      return;
    }

    const img = doc.querySelector(`[data-studio-dec="${selectedDecorKey}"]`);
    const resolved = resolveDecorTarget(theme, selectedDecorKey);
    if (!img || !resolved) {
      hud.setAttribute('data-visible', '0');
      return;
    }

    const rect = img.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      hud.setAttribute('data-visible', '0');
      return;
    }

    img.setAttribute('data-studio-dec-selected', '1');
    const box = hud.querySelector('.hud-box');
    const badge = hud.querySelector('.hud-badge');
    box.style.left = `${rect.left}px`;
    box.style.top = `${rect.top}px`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;

    const activePos =
      viewportMode === 'mobile'
        ? hasPos(resolved.target.mobile)
          ? resolved.target.mobile
          : getEffectiveDesktopPos(resolved.target)
        : getEffectiveDesktopPos(resolved.target);

    const x = activePos?.offset_x ?? 0;
    const y = activePos?.offset_y ?? 0;
    const w = activePos?.width ?? Math.round(rect.width);
    const label = viewportMode === 'mobile' ? 'MOBILE' : 'DESKTOP';
    badge.textContent = `${label} · X:${x} Y:${y} · ${w}px`;

    // Keep badge inside viewport when element sits near the top edge.
    badge.style.top = rect.top < 30 ? '4px' : '-26px';
    hud.setAttribute('data-visible', '1');
  }

  function handleNudgeKey(e) {
    const { theme, viewportMode, canvasEnabled, selectedDecorKey } = getState();
    if (!canvasEnabled || !selectedDecorKey) return;
    if (isTypingTarget(e.target)) return;

    let stepX = 0;
    let stepY = 0;
    const mag = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowLeft') stepX = -mag;
    else if (e.key === 'ArrowRight') stepX = mag;
    else if (e.key === 'ArrowUp') stepY = -mag;
    else if (e.key === 'ArrowDown') stepY = mag;
    else return;

    const resolved = resolveDecorTarget(theme, selectedDecorKey);
    if (!resolved) return;

    e.preventDefault();
    const pos = ensureEditablePos(resolved.target, viewportMode);
    if (stepX !== 0) {
      pos.offset_x = (pos.offset_x ?? 0) + (resolved.slot === 'left' ? stepX : -stepX);
    }
    if (stepY !== 0) {
      pos.offset_y = (pos.offset_y ?? 0) + (pos.anchor === 'bottom' ? -stepY : stepY);
    }

    const doc = getDoc();
    if (doc) applyDecorationStyleToIframe(doc, theme, selectedDecorKey);
    onMutate(selectedDecorKey, pos, viewportMode);
    updateHud();
    onCommit(selectedDecorKey);
  }

  // Listen on parent Studio window too so keyboard nudging works right after sidebar clicks.
  window.addEventListener('keydown', handleNudgeKey);

  function attach(iframe) {
    if (detachListeners) {
      detachListeners();
      detachListeners = null;
    }
    attachedIframe = iframe;
    if (!iframe) return;

    let doc;
    let win;
    try {
      doc = iframe.contentDocument;
      win = iframe.contentWindow;
    } catch {
      return;
    }
    if (!doc || !win || !doc.head || !doc.body) return;

    ensureHud(doc);
    const { tokenOverrides } = getState();
    if (tokenOverrides && typeof tokenOverrides === 'object') {
      for (const [k, v] of Object.entries(tokenOverrides)) {
        if (k.startsWith('--color-') && typeof v === 'string') {
          doc.documentElement.style.setProperty(k, v);
        }
      }
    }

    const onPointerDown = (e) => {
      const { theme, viewportMode, canvasEnabled } = getState();
      if (!canvasEnabled) return;

      const handleEl = e.target?.closest?.('.hud-handle');
      if (handleEl) {
        const { selectedDecorKey } = getState();
        const resolved = resolveDecorTarget(theme, selectedDecorKey);
        if (!resolved) return;
        const img = doc.querySelector(`[data-studio-dec="${selectedDecorKey}"]`);
        if (!img) return;
        const rect = img.getBoundingClientRect();
        const pos = ensureEditablePos(resolved.target, viewportMode);
        e.preventDefault();
        e.stopPropagation();
        dragState = {
          kind: 'resize',
          handle: handleEl.dataset.handle,
          decorKey: selectedDecorKey,
          mode: viewportMode,
          slot: resolved.slot,
          anchor: pos.anchor ?? 'top',
          startX: e.clientX,
          startY: e.clientY,
          startOffsetX: pos.offset_x ?? 0,
          startOffsetY: pos.offset_y ?? 0,
          startWidth: pos.width ?? Math.round(rect.width),
        };
        return;
      }

      const decEl = e.target?.closest?.('[data-studio-dec]');
      if (decEl) {
        const decorKey = decEl.getAttribute('data-studio-dec');
        const resolved = resolveDecorTarget(theme, decorKey);
        if (!resolved) return;
        e.preventDefault();
        e.stopPropagation();
        const imgRect = decEl.getBoundingClientRect();
        const pos = ensureEditablePos(resolved.target, viewportMode);
        onSelect(decorKey);
        dragState = {
          kind: 'drag',
          decorKey,
          mode: viewportMode,
          slot: resolved.slot,
          anchor: pos.anchor ?? 'top',
          startX: e.clientX,
          startY: e.clientY,
          startOffsetX: pos.offset_x ?? 0,
          startOffsetY: pos.offset_y ?? 0,
          startWidth: pos.width ?? Math.round(imgRect.width),
        };
        updateHud();
        return;
      }

      // Clicking empty space clears selection only if inside canvas and not a form control.
      if (!isTypingTarget(e.target)) {
        onSelect(null);
        updateHud();
      }
    };

    const onPointerMove = (e) => {
      if (!dragState) return;
      const { theme } = getState();
      const resolved = resolveDecorTarget(theme, dragState.decorKey);
      if (!resolved) return;

      e.preventDefault();
      const dx = Math.round(e.clientX - dragState.startX);
      const dy = Math.round(e.clientY - dragState.startY);
      const pos = ensureEditablePos(resolved.target, dragState.mode);

      if (dragState.kind === 'drag') {
        pos.offset_x =
          dragState.slot === 'left' ? dragState.startOffsetX + dx : dragState.startOffsetX - dx;
        pos.offset_y =
          dragState.anchor === 'bottom' ? dragState.startOffsetY - dy : dragState.startOffsetY + dy;
      } else if (dragState.kind === 'resize') {
        const isRightHandle = dragState.handle === 'ne' || dragState.handle === 'se';
        const isLeftHandle = dragState.handle === 'nw' || dragState.handle === 'sw';
        const deltaW = isRightHandle ? dx : -dx;
        const newWidth = Math.max(40, Math.min(900, Math.round(dragState.startWidth + deltaW)));
        const actualDeltaW = newWidth - dragState.startWidth;
        pos.width = newWidth;

        if (dragState.slot === 'left' && isLeftHandle) {
          pos.offset_x = dragState.startOffsetX - actualDeltaW;
        } else if (dragState.slot !== 'left' && isRightHandle) {
          pos.offset_x = dragState.startOffsetX - actualDeltaW;
        }
      }

      applyDecorationStyleToIframe(doc, theme, dragState.decorKey);
      onMutate(dragState.decorKey, pos, dragState.mode);
      updateHud();
    };

    const onPointerUp = () => {
      if (!dragState) return;
      const key = dragState.decorKey;
      dragState = null;
      onCommit(key);
    };

    const onScrollOrResize = () => updateHud();

    doc.addEventListener('pointerdown', onPointerDown, true);
    win.addEventListener('pointermove', onPointerMove, true);
    win.addEventListener('pointerup', onPointerUp, true);
    win.addEventListener('pointercancel', onPointerUp, true);
    win.addEventListener('scroll', onScrollOrResize, { passive: true });
    win.addEventListener('resize', onScrollOrResize, { passive: true });
    doc.addEventListener('keydown', handleNudgeKey);

    detachListeners = () => {
      dragState = null;
      doc.removeEventListener('pointerdown', onPointerDown, true);
      win.removeEventListener('pointermove', onPointerMove, true);
      win.removeEventListener('pointerup', onPointerUp, true);
      win.removeEventListener('pointercancel', onPointerUp, true);
      win.removeEventListener('scroll', onScrollOrResize);
      win.removeEventListener('resize', onScrollOrResize);
      doc.removeEventListener('keydown', handleNudgeKey);
    };

    updateHud();
  }

  return {
    attach,
    updateHud,
    applyDecorationStyle(decorKey) {
      const doc = getDoc();
      if (!doc) return;
      applyDecorationStyleToIframe(doc, getState().theme, decorKey);
      updateHud();
    },
    applyColorTokens(colorsMap) {
      const doc = getDoc();
      if (!doc || !colorsMap || typeof colorsMap !== 'object') return;
      for (const [k, v] of Object.entries(colorsMap)) {
        if (k.startsWith('--color-') && typeof v === 'string') {
          doc.documentElement.style.setProperty(k, v);
        }
      }
    },
    applyDecorationVisibility(scope, dIdx) {
      const doc = getDoc();
      if (!doc) return;
      applyDecorationVisibilityToIframe(doc, getState().theme, scope, dIdx);
      updateHud();
    },
    scrollToDecor(scope, dIdx) {
      const doc = getDoc();
      if (!doc) return;
      const container = doc.querySelector(`[data-studio-dec-container="${scope}:${dIdx}"]`);
      if (container) container.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },
    destroy() {
      if (detachListeners) detachListeners();
      window.removeEventListener('keydown', handleNudgeKey);
      attachedIframe = null;
    },
  };
}
