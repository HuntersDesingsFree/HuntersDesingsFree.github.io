(() => {
  if (!document.body) return;

  const existing = document.getElementById('ps-vc-root');
  if (existing) existing.remove();

  const CONFIG = {
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    stickRadius: 52,
    knobRadius: 21
  };

  const BUTTON_DEFS = [
    { idx: 0,  label: '✕',   role: 'face',     key: 'Enter',      code: 'Enter',      keyCode: 13 },
    { idx: 1,  label: '○',   role: 'face',     key: 'Escape',     code: 'Escape',     keyCode: 27 },
    { idx: 2,  label: '□',   role: 'face',     key: 'r',          code: 'KeyR',       keyCode: 82 },
    { idx: 3,  label: '△',   role: 'face',     key: 'e',          code: 'KeyE',       keyCode: 69 },
    { idx: 4,  label: 'L1',  role: 'shoulder', key: 'q',          code: 'KeyQ',       keyCode: 81 },
    { idx: 5,  label: 'R1',  role: 'shoulder', key: 'f',          code: 'KeyF',       keyCode: 70 },
    { idx: 6,  label: 'L2',  role: 'shoulder', key: '1',          code: 'Digit1',     keyCode: 49 },
    { idx: 7,  label: 'R2',  role: 'shoulder', key: '2',          code: 'Digit2',     keyCode: 50 },
    { idx: 8,  label: 'SEL', role: 'system',   key: 'Tab',        code: 'Tab',        keyCode: 9  },
    { idx: 9,  label: 'STRT',role: 'system',   key: 'p',          code: 'KeyP',       keyCode: 80 },
    { idx: 10, label: 'L3',  role: 'stickBtn', key: 'Shift',      code: 'ShiftLeft',  keyCode: 16 },
    { idx: 11, label: 'R3',  role: 'stickBtn', key: 'c',          code: 'KeyC',       keyCode: 67 },
    { idx: 12, label: '▲',   role: 'dpad',     key: 'ArrowUp',    code: 'ArrowUp',    keyCode: 38 },
    { idx: 13, label: '▼',   role: 'dpad',     key: 'ArrowDown',  code: 'ArrowDown',  keyCode: 40 },
    { idx: 14, label: '◀',   role: 'dpad',     key: 'ArrowLeft',  code: 'ArrowLeft',  keyCode: 37 },
    { idx: 15, label: '▶',   role: 'dpad',     key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
    { idx: 16, label: 'PS',  role: 'home',     key: 'Home',       code: 'Home',       keyCode: 36 }
  ];

  const byIdx = Object.fromEntries(BUTTON_DEFS.map(d => [d.idx, d]));
  const elByIdx = {};

  const state = {
    buttons: Array(17).fill(false),
    axes: [0, 0, 0, 0],
    connected: true,
    timestamp: performance.now()
  };

  function buildGamepadSnapshot() {
    return {
      id: 'Wireless Controller (STANDARD GAMEPAD)',
      index: 0,
      connected: state.connected,
      timestamp: state.timestamp,
      mapping: 'standard',
      axes: state.axes.slice(),
      buttons: state.buttons.map(pressed => ({
        pressed,
        touched: pressed,
        value: pressed ? 1.0 : 0.0
      }))
    };
  }

  const origGetGamepads = navigator.getGamepads
    ? navigator.getGamepads.bind(navigator)
    : () => [];

  const patchedGetGamepads = function () {
    let nativeList = [];
    try {
      nativeList = Array.from(origGetGamepads()).filter(Boolean);
    } catch (_) {
      nativeList = [];
    }
    const list = [buildGamepadSnapshot(), ...nativeList];
    list.length = Math.max(4, list.length);
    return list;
  };

  try {
    Object.defineProperty(navigator, 'getGamepads', {
      value: patchedGetGamepads,
      configurable: true,
      writable: true
    });
  } catch (_) {
    navigator.getGamepads = patchedGetGamepads;
  }

  function fireGamepadEvent(type) {
    const pad = buildGamepadSnapshot();
    try {
      if (typeof GamepadEvent === 'function') {
        const ev = new GamepadEvent(type, { gamepad: pad, bubbles: true, cancelable: true });
        window.dispatchEvent(ev);
        return;
      }
    } catch (_) {}
    const fallback = new Event(type, { bubbles: true, cancelable: true });
    fallback.gamepad = pad;
    window.dispatchEvent(fallback);
  }

  // Mehrere kurze Impulse direkt nach dem Start helfen Games, die beim Laden scannen
  fireGamepadEvent('gamepadconnected');
  setTimeout(() => { if (state.connected) fireGamepadEvent('gamepadconnected'); }, 250);
  setTimeout(() => { if (state.connected) fireGamepadEvent('gamepadconnected'); }, 1000);

  function emitKey(type, def) {
    if (!def || !def.key) return;
    const opts = {
      key: def.key,
      code: def.code,
      keyCode: def.keyCode,
      which: def.keyCode,
      bubbles: true,
      cancelable: true
    };
    window.dispatchEvent(new KeyboardEvent(type, opts));
    document.dispatchEvent(new KeyboardEvent(type, opts));
    if (document.activeElement && document.activeElement !== document.body) {
      document.activeElement.dispatchEvent(new KeyboardEvent(type, opts));
    }
  }

  function setVisualActive(idx, active) {
    const el = elByIdx[idx];
    if (!el) return;
    el.dataset.active = active ? '1' : '0';
    el.style.transform = active ? 'scale(0.9)' : 'scale(1)';
    el.style.filter = active ? 'brightness(1.35)' : 'brightness(1)';
    el.style.boxShadow = active
      ? '0 0 0 3px rgba(248, 138, 47, 0.75), 0 4px 14px rgba(0,0,0,0.6)'
      : '0 4px 12px rgba(0,0,0,0.45)';
  }

  function syncDpadToLeftStickIfIdle() {
    const stickMoved = Math.hypot(state.axes[0], state.axes[1]) > 0.08;
    if (!stickMoved) {
      state.axes[0] = (state.buttons[15] ? 1 : 0) - (state.buttons[14] ? 1 : 0);
      state.axes[1] = (state.buttons[13] ? 1 : 0) - (state.buttons[12] ? 1 : 0);
    }
  }

  function setButton(idx, pressed) {
    const prev = Boolean(state.buttons[idx]);
    const next = Boolean(pressed);
    if (prev === next) return;

    state.buttons[idx] = next;
    state.timestamp = performance.now();
    setVisualActive(idx, next);

    if (idx >= 12 && idx <= 15) {
      syncDpadToLeftStickIfIdle();
    }

    emitKey(next ? 'keydown' : 'keyup', byIdx[idx]);
  }

  const root = document.createElement('div');
  root.id = 'ps-vc-root';
  root.style.cssText = `
    position: fixed; inset: 0; pointer-events: none; z-index: 2147483647;
    font-family: system-ui, -apple-system, sans-serif; user-select: none; -webkit-user-select: none;
  `;

  const layer = document.createElement('div');
  layer.id = 'ps-vc-layer';
  layer.style.cssText = `
    position: fixed; inset: 0; pointer-events: none;
    transform-origin: center center; will-change: transform;
  `;

  function applyLayoutTransform() {
    layer.style.transform = `translate(${CONFIG.offsetX}px, ${CONFIG.offsetY}px) scale(${CONFIG.scale})`;
  }
  applyLayoutTransform();

  const menu = document.createElement('div');
  menu.id = 'ps-vc-menu';
  menu.style.cssText = `
    display: none; position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%);
    width: min(310px, 88vw); pointer-events: auto; z-index: 2147483647;
    background: rgba(18, 18, 18, 0.96); color: #f5f5f5;
    border: 1px solid rgba(248, 138, 47, 0.65); border-radius: 12px;
    padding: 14px; box-shadow: 0 12px 32px rgba(0,0,0,0.75);
  `;

  function makeSliderRow(label, min, max, step, initial, unit, onInput) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'margin-bottom: 10px;';

    const top = document.createElement('div');
    top.style.cssText = 'display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px;';

    const title = document.createElement('span');
    title.textContent = label;

    const val = document.createElement('span');
    val.style.color = '#f88a2f';
    val.style.fontWeight = '700';

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(initial);
    input.style.cssText = 'width:100%; accent-color:#f88a2f; cursor:pointer;';

    const renderVal = (v) => { val.textContent = `${v}${unit}`; };
    renderVal(initial);

    input.addEventListener('input', () => {
      const num = Number(input.value);
      renderVal(num);
      onInput(num);
    });

    top.append(title, val);
    wrap.append(top, input);
    return { wrap, input, renderVal };
  }

  const menuTitle = document.createElement('div');
  menuTitle.textContent = 'CONTROLLER EINSTELLUNGEN';
  menuTitle.style.cssText = 'font-size:13px; font-weight:800; color:#f88a2f; margin-bottom:10px; letter-spacing:0.5px;';

  const sScale = makeSliderRow('Größe', 0.6, 1.5, 0.05, CONFIG.scale, 'x', v => {
    CONFIG.scale = v;
    applyLayoutTransform();
  });
  const sX = makeSliderRow('Position X', -250, 250, 5, CONFIG.offsetX, 'px', v => {
    CONFIG.offsetX = v;
    applyLayoutTransform();
  });
  const sY = makeSliderRow('Position Y', -200, 200, 5, CONFIG.offsetY, 'px', v => {
    CONFIG.offsetY = v;
    applyLayoutTransform();
  });

  const btnRow = document.createElement('div');
  btnRow.style.cssText = 'display:flex; gap:8px; margin-top:6px;';

  const resetBtn = document.createElement('button');
  resetBtn.textContent = 'Reset';
  resetBtn.style.cssText = 'flex:1; padding:7px; border-radius:8px; border:1px solid #555; background:#252525; color:#fff; font-size:12px; font-weight:700; cursor:pointer;';
  resetBtn.onclick = () => {
    CONFIG.scale = 1; CONFIG.offsetX = 0; CONFIG.offsetY = 0;
    sScale.input.value = '1'; sScale.renderVal(1);
    sX.input.value = '0'; sX.renderVal(0);
    sY.input.value = '0'; sY.renderVal(0);
    applyLayoutTransform();
  };

  const closeMenuBtn = document.createElement('button');
  closeMenuBtn.textContent = 'Schließen';
  closeMenuBtn.style.cssText = 'flex:1; padding:7px; border-radius:8px; border:none; background:#f88a2f; color:#121212; font-size:12px; font-weight:800; cursor:pointer;';
  closeMenuBtn.onclick = () => { menu.style.display = 'none'; };

  btnRow.append(resetBtn, closeMenuBtn);
  menu.append(menuTitle, sScale.wrap, sX.wrap, sY.wrap, btnRow);

  let lastSelectTap = 0;
  function handleSelectDoubleTap() {
    const now = performance.now();
    if (now - lastSelectTap <= 350) {
      lastSelectTap = 0;
      menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
    } else {
      lastSelectTap = now;
    }
  }

  function createButton(idx, posCss, w, h, radiusCss, bgCss, fontSize = '14px') {
    const btn = document.createElement('button');
    btn.textContent = byIdx[idx].label;
    btn.style.cssText = `
      position: fixed; ${posCss}; width: ${w}; height: ${h};
      pointer-events: auto; touch-action: none; cursor: pointer;
      border: 1.5px solid rgba(255,255,255,0.38); border-radius: ${radiusCss};
      background: ${bgCss}; color: #ffffff; font-size: ${fontSize}; font-weight: 800;
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 4px 12px rgba(0,0,0,0.45);
      transition: transform 0.06s ease, filter 0.06s ease, box-shadow 0.06s ease;
    `;
    elByIdx[idx] = btn;

    let activePointer = null;

    const press = (e) => {
      e.preventDefault();
      if (activePointer !== null) return;
      activePointer = e.pointerId;
      btn.setPointerCapture?.(e.pointerId);
      setButton(idx, true);
      if (idx === 8) handleSelectDoubleTap();
    };

    const release = (e) => {
      if (e.pointerId !== activePointer) return;
      e.preventDefault();
      activePointer = null;
      setButton(idx, false);
    };

    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);

    layer.appendChild(btn);
    return btn;
  }

  function createStick(stickIdx, clickBtnIdx, posCss, label) {
    const r = CONFIG.stickRadius;
    const kr = CONFIG.knobRadius;
    const maxDist = r - kr;

    const base = document.createElement('div');
    base.style.cssText = `
      position: fixed; ${posCss}; width: ${r * 2}px; height: ${r * 2}px;
      pointer-events: auto; touch-action: none; border-radius: 50%;
      background: rgba(18, 22, 30, 0.78);
      border: 2px solid rgba(255, 255, 255, 0.28);
      box-shadow: inset 0 0 14px rgba(0,0,0,0.65), 0 4px 14px rgba(0,0,0,0.45);
      display: flex; align-items: center; justify-content: center;
    `;

    const knob = document.createElement('div');
    knob.textContent = label;
    knob.style.cssText = `
      width: ${kr * 2}px; height: ${kr * 2}px; border-radius: 50%;
      background: rgba(52, 60, 76, 0.95);
      border: 2px solid rgba(248, 138, 47, 0.75);
      color: #fff; font-size: 11px; font-weight: 800;
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 3px 10px rgba(0,0,0,0.5);
      transform: translate3d(0px, 0px, 0px);
      transition: transform 0.08s cubic-bezier(0.2, 0.8, 0.2, 1), background 0.08s ease;
    `;
    elByIdx[clickBtnIdx] = knob;
    base.appendChild(knob);

    let pointerId = null;
    let startTime = 0;
    let hasMoved = false;

    const setStickAxes = (nx, ny, px, py) => {
      knob.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0px)`;
      state.axes[stickIdx * 2] = Number(nx.toFixed(3));
      state.axes[stickIdx * 2 + 1] = Number(ny.toFixed(3));
      state.timestamp = performance.now();
    };

    const snapCenter = () => {
      knob.style.transition = 'transform 0.1s cubic-bezier(0.2, 0.9, 0.25, 1), background 0.08s ease';
      setStickAxes(0, 0, 0, 0);
      if (stickIdx === 0) syncDpadToLeftStickIfIdle();
    };

    const updateFromPointer = (clientX, clientY) => {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);

      if (dist > 4) hasMoved = true;

      if (dist > maxDist && dist > 0) {
        dx = (dx / dist) * maxDist;
        dy = (dy / dist) * maxDist;
      }

      knob.style.transition = 'none';
      setStickAxes(dx / maxDist, dy / maxDist, dx, dy);
    };

    base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (pointerId !== null) return;
      pointerId = e.pointerId;
      startTime = performance.now();
      hasMoved = false;
      base.setPointerCapture?.(e.pointerId);
      knob.style.background = 'rgba(248, 138, 47, 0.92)';
      updateFromPointer(e.clientX, e.clientY);
    });

    base.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      e.preventDefault();
      updateFromPointer(e.clientX, e.clientY);
    });

    const finishStick = (e) => {
      if (e.pointerId !== pointerId) return;
      e.preventDefault();
      const elapsed = performance.now() - startTime;
      const wasTap = !hasMoved && elapsed < 220;
      pointerId = null;
      knob.style.background = 'rgba(52, 60, 76, 0.95)';
      snapCenter();

      if (wasTap) {
        setButton(clickBtnIdx, true);
        setTimeout(() => setButton(clickBtnIdx, false), 95);
      }
    };

    base.addEventListener('pointerup', finishStick);
    base.addEventListener('pointercancel', finishStick);
    base.addEventListener('lostpointercapture', finishStick);

    layer.appendChild(base);
    return base;
  }

  const darkBtn = 'rgba(28, 32, 42, 0.86)';

  // Schultertasten (L2, L1, R1, R2)
  createButton(6, 'left: 16px; top: 14px;',  '52px', '32px', '8px', darkBtn, '12px');
  createButton(4, 'left: 74px; top: 14px;',  '52px', '32px', '8px', darkBtn, '12px');
  createButton(5, 'right: 74px; top: 14px;','52px', '32px', '8px', darkBtn, '12px');
  createButton(7, 'right: 16px; top: 14px;','52px', '32px', '8px', darkBtn, '12px');

  // Systemtasten oben mittig: Select (2x schnell = Menü), PS-Home, Start
  createButton(8,  'left: calc(50% - 96px); top: 14px;', '56px', '30px', '8px', darkBtn, '11px');
  createButton(16, 'left: calc(50% - 17px); top: 12px;', '34px', '34px', '50%', 'rgba(20, 20, 20, 0.92)', '11px');
  createButton(9,  'left: calc(50% + 40px); top: 14px;', '56px', '30px', '8px', darkBtn, '11px');

  // D-Pad (links oben)
  createButton(12, 'left: 72px; bottom: 238px;', '46px', '46px', '50%', darkBtn, '14px');
  createButton(13, 'left: 72px; bottom: 142px;', '46px', '46px', '50%', darkBtn, '14px');
  createButton(14, 'left: 24px; bottom: 190px;', '46px', '46px', '50%', darkBtn, '14px');
  createButton(15, 'left: 120px; bottom: 190px;','46px', '46px', '50%', darkBtn, '14px');

  // Linker Analog-Stick (unten links, Tap = L3)
  createStick(0, 10, 'left: 44px; bottom: 22px;', 'L3');

  // PlayStation Face-Buttons (rechts oben: ✕, ○, □, △)
  createButton(0, 'right: 72px; bottom: 142px;', '48px', '48px', '50%', 'rgba(59, 130, 246, 0.88)', '16px');
  createButton(1, 'right: 24px; bottom: 190px;', '48px', '48px', '50%', 'rgba(239, 68, 68, 0.88)',  '16px');
  createButton(2, 'right: 120px; bottom: 190px;','48px', '48px', '50%', 'rgba(236, 72, 153, 0.88)', '16px');
  createButton(3, 'right: 72px; bottom: 238px;', '48px', '48px', '50%', 'rgba(16, 185, 129, 0.88)', '16px');

  // Rechter Analog-Stick (unten rechts, Tap = R3)
  createStick(1, 11, 'right: 44px; bottom: 22px;', 'R3');

  root.append(layer, menu);
  document.body.appendChild(root);
})();
