import { bindWorkshops } from './workshops.js';
import { bindTouchRange } from './visuals.js';

const pageNames = {
  overview: '工作台',
  recording: '录音与导入',
  samples: '样本编辑',
  instruments: '乐器与音色',
  arrangement: '编排时间线',
  mixer: '调音台',
  assistant: '创作助手',
  projects: '工程档案',
  delivery: '导出与发布',
};

const $ = id => document.getElementById(id);
const make = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text });
const theme = getComputedStyle(document.documentElement);
export const studioColor = name => theme.getPropertyValue(name).trim();

export function paintRange(input) {
  bindTouchRange(input);
  const min = Number(input.min);
  const max = Number(input.max || 100);
  input.style.setProperty('--range-level', `${100 * (input.valueAsNumber - min) / (max - min)}%`);
}

function soundBurst(control, event) {
  const count = 7;
  const bounds = control.getBoundingClientRect();
  const burst = make('span');
  burst.className = 'sound-burst';
  burst.setAttribute('aria-hidden', 'true');
  const byPointer = event.detail > 0;
  const x = byPointer ? event.clientX : bounds.left + bounds.width / 2;
  const y = byPointer ? event.clientY : bounds.top + bounds.height / 2;
  burst.style.left = x + 'px';
  burst.style.top = y + 'px';
  const host = document.body;
  const bursts = host.querySelectorAll('.sound-burst');
  if (bursts.length >= 4) bursts[0].remove();
  const colors = ['#735199', '#c38cb9', '#fff5d9', '#a18ad1', '#efb1ae'];
  const paletteStart = Math.floor(Math.random() * colors.length);
  const home = control.id === 'platter';
  const spread = home ? 1.2 : 1;
  const drift = 23 * (x < innerWidth / 2 ? 1 : -1);
  const direction = y < 90 ? 1 : -1;
  for (let i = 0; i < count; i++) {
    const dot = make('i');
    burst.append(dot);
    dot.style.background = colors[(i + paletteStart) % colors.length];
    const dx = spread * (drift + (Math.random() - .5) * count * 11);
    const rise = spread * direction * (22 + Math.random() * count * 6);
    const spin = Math.random() * 180 - 90;
    dot.animate([
      { transform: 'scale(.25)', opacity: 0 },
      { transform: `translate(${dx * .45}px, ${rise * .8}px) rotate(${spin}deg)`, opacity: 1, offset: .32 },
      { transform: `translate(${dx * .75}px, ${rise}px) rotate(${spin * 1.6}deg)`, opacity: .88, offset: .58 },
      { transform: `translate(${dx}px, ${rise + 18 * spread}px) rotate(${spin * 2}deg) scale(.3)`, opacity: 0 },
    ], { duration: (320 + Math.random() * 260) * (home ? spread / .75 : 1), easing: 'ease-out' }).onfinish = () => {
      dot.remove();
      if (!burst.childElementCount) burst.remove();
    };
  }
  host.append(burst);
}

function pressInk(button, event) {
  const box = button.getBoundingClientRect();
  const radius = Math.hypot(box.width, box.height);
  button.classList.add('ink-host');
  button.querySelector('.press-ink')?.remove();
  const ink = make('span');
  ink.className = 'press-ink';
  ink.style.width = ink.style.height = radius * 2 + 'px';
  ink.style.left = event.clientX - box.left - radius + 'px';
  ink.style.top = event.clientY - box.top - radius + 'px';
  button.append(ink);
  ink.animate([{transform:'scale(0)',opacity:.18}, {transform:'scale(1)',opacity:0}],
    {duration:380,easing:'cubic-bezier(.2,0,0,1)'}).onfinish = () => {
    ink.remove();
    if (!button.querySelector('.press-ink')) button.classList.remove('ink-host');
  };
}

export function bindStudioUi(status, drawWave) {
  const nav = $('navigation');
  const scrim = $('scrim');
  const segmentSheet = $('segment-sheet');
  const compact = window.matchMedia('(max-width: 850px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const app = document.querySelector('.app');
  const toggle = $('rail-toggle');
  const focusMode = $('focus-mode');
  focusMode.addEventListener('click', () => {
    const focused = document.body.classList.toggle('focus-editor');
    focusMode.textContent = focused ? '显示导航' : '收起导航';
    focusMode.setAttribute('aria-pressed', focused);
  });
  const rail = nav.querySelector('.rail-nav');
  const indicator = rail.querySelector('.rail-indicator');

  function setRail(collapsed) {
    document.body.classList.toggle('compact-rail', collapsed);
    const label = collapsed ? '展开侧栏' : '收起侧栏';
    toggle.setAttribute('aria-label', label);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.querySelector('.rail-hint').textContent = label;
  }
  try { setRail(localStorage.getItem('studio.compactRail') === 'true'); } catch { setRail(false); }
  toggle.addEventListener('click', () => {
    if (compact.matches) {
      setMenu(nav.dataset.open !== 'true');
      return;
    }
    const collapsed = !document.body.classList.contains('compact-rail');
    const oldWidth = nav.offsetWidth;
    setRail(collapsed);
    // Commit the new width once; animating margins would resize the waveform and EQ every frame.
    if (!reducedMotion.matches) {
      const shift = oldWidth - nav.offsetWidth;
      const main = app.querySelector('main');
      const timing = { id: 'rail-change', duration: 180, easing: 'cubic-bezier(.2,0,0,1)' };
      for (const element of [nav, main]) {
        element.getAnimations().find(a => a.id === timing.id)?.cancel();
      }
      main.animate([{ translate: shift + 'px' }, { translate: '0px' }], timing);
      if (!collapsed) nav.animate([{ clipPath: `inset(0 ${-shift}px 0 0)` }, { clipPath: 'inset(0)' }], timing);
    }
    try { localStorage.setItem('studio.compactRail', String(collapsed)); } catch { /* Optional preference. */ }
  });

  function moveIndicator(animate = false) {
    const link = rail.querySelector('[aria-current=page]');
    if (!link) return;
    const top = link.offsetTop + 'px';
    if (indicator.style.top === top) return;
    const dy = animate ? indicator.getBoundingClientRect().top - link.getBoundingClientRect().top : 0;
    indicator.getAnimations().forEach(animation => animation.cancel());
    indicator.style.top = top;
    if (animate && !reducedMotion.matches && dy) {
      indicator.animate([
        { transform: `translateY(${dy}px)` },
        { transform: `translateY(${dy * .35}px) scale(.94, 1.26)`, offset: .4 },
        { transform: `translateY(${-Math.sign(dy) * 4}px) scale(1.03, .92)`, offset: .76 },
        { transform: 'none' },
      ], { duration: 430, easing: 'cubic-bezier(.28,.6,.3,1)' });
    }
  }
  new ResizeObserver(() => moveIndicator()).observe(rail);
  function setMenu(open, trigger) {
    nav.dataset.open = open;
    scrim.hidden = !open;
    app.inert = open;
    if (compact.matches) {
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? '收起侧栏' : '展开侧栏');
    }
    document.body.classList.toggle('drawer-open', open);
    if (open) {
      const current = nav.querySelector('[aria-current="page"]');
      current?.scrollIntoView({ block: 'nearest' });
      current?.focus({ preventScroll: true });
    }
    if (!open && trigger === 'restore') toggle.focus({ preventScroll: true });
  }

  $('drawer-close').addEventListener('click', () => setMenu(false, 'restore'));
  scrim.addEventListener('click', () => setMenu(false, 'restore'));
  window.dismissStudioOverlay = () => {
    const dialogs = document.querySelectorAll('dialog:modal');
    if (dialogs.length) {
      dialogs[dialogs.length - 1].close();
      return true;
    }
    if (nav.dataset.open !== 'true') return false;
    setMenu(false, 'restore');
    return true;
  };
  function placeSegmentTools() {
    if (!compact.matches && segmentSheet.open) segmentSheet.close();
    movePanel('segment-tools', compact.matches ? 'segment-sheet' : 'segment-sidebar');
  }

  $('open-segments').addEventListener('click', () => {
    $('sheet-status').hidden = true;
    segmentSheet.showModal();
    requestAnimationFrame(() => {
      if (!segmentSheet.open) return;
      const wave = $('wave').getBoundingClientRect();
      const available = window.innerHeight - segmentSheet.offsetHeight;
      const top = Math.max(document.querySelector('.topbar').offsetHeight + 8, available - wave.height - 16);
      if (wave.bottom > available || wave.top < 0) window.scrollBy(0, wave.top - top);
    });
  });
  segmentSheet.addEventListener('click', event => {
    if (event.target !== segmentSheet) return;
    const bounds = segmentSheet.getBoundingClientRect();
    if (event.clientY < bounds.top || event.clientX < bounds.left || event.clientX > bounds.right) segmentSheet.close();
  });
  placeSegmentTools();
  compact.addEventListener('change', () => {
    setMenu(false);
    if (!compact.matches) setRail(document.body.classList.contains('compact-rail'));
    moveIndicator();
    placeSegmentTools();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.dataset.open === 'true') setMenu(false, 'restore');
  });

  const workshops = bindWorkshops(pageNames);
  let visible = document.querySelector('[data-page]:not([hidden])');
  function showPage(focus = false) {
    const [hash, name] = location.hash.slice(1).split('/');
    const route = Object.hasOwn(pageNames, hash) ? hash : 'overview';
    const detail = workshops(route, name);
    const active = detail || document.querySelector(`[data-page="${route}"]`);
    if (segmentSheet.open) segmentSheet.close();
    document.body.dataset.route = route;
    if (visible !== active) {
      if (detail) active.dataset.direction = 'forward';
      else if (visible.classList.contains('workshop')) active.dataset.direction = 'back';
      else delete active.dataset.direction;
      visible.hidden = true;
      active.hidden = false;
      visible = active;
    }
    for (const link of document.querySelectorAll('a[data-route]')) {
      if (link.hash === `#${route}`) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    $('crumb').textContent = pageNames[route] + (detail ? ' / ' + detail.querySelector('h1').textContent : '');
    if (!detail && ['recording', 'samples'].includes(route)) {
      movePanel('source-panel', `${route}-source`);
      $('wave').setAttribute('aria-label', route === 'samples' ? '原声波形，拖动选择片段，或使用下方的起点和终点输入框' : '原声波形');
      drawWave();
    }
    if (route === 'arrangement') movePanel('timeline-panel', 'arrangement-timeline');
    setMenu(false);
    moveIndicator(focus);
    if (focus) {
      window.scrollTo(0, 0);
      const heading = active.querySelector('h1');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }

  window.addEventListener('hashchange', () => showPage(true));
  function openFrom(dialog, trigger) {
    dialog.showModal();
    if (reducedMotion.matches) return;
    const button = trigger.getBoundingClientRect();
    const panel = dialog.getBoundingClientRect();
    const x = button.x + button.width / 2 - panel.x - panel.width / 2;
    const y = button.y + button.height / 2 - panel.y - panel.height / 2;
    dialog.animate([
      { opacity: .25, transform: `translate(${x}px, ${y}px) scale(.55)`, borderRadius: '32px' },
      { opacity: 1, transform: 'none' },
    ], { duration: 310, easing: 'cubic-bezier(.2, 0, 0, 1)' });
  }

  document.addEventListener('pointerdown', event => {
    const target = event.target.closest('button:is(.primary,.tonal,.ws-listen):enabled');
    if (target && event.pointerType !== 'touch' && !reducedMotion.matches && event.button === 0) pressInk(target, event);
  }, { passive: true });

  // Do not fire a button when the finger was starting a scroll. Never debounce
  // two distinct taps: the pads and tap-tempo need both of them.
  let contact;
  document.addEventListener('pointerdown', event => {
    contact = event.pointerType === 'touch' && event.isPrimary
      ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
  }, true);
  document.addEventListener('pointermove', event => {
    if (contact?.id === event.pointerId && Math.hypot(event.clientX-contact.x, event.clientY-contact.y) > 8) {
      contact.moved = true;
    }
  }, { capture: true, passive: true });
  document.addEventListener('click', event => {
    if (event.pointerType !== 'touch') return;
    const dragged = contact?.id === event.pointerId && contact.moved;
    contact = null;
    if (dragged && event.target.closest('button,a,summary,.ws-switch,.switch-label')) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const target = event.target.closest('button:is(.primary,.tonal,.ws-listen):enabled');
    if (target && !reducedMotion.matches) pressInk(target, event);
  }, true);

  document.addEventListener('click', event => {
    const action = event.target.closest('button:enabled, .button');
    if (event.isTrusted && action?.closest('main,dialog') && !reducedMotion.matches &&
        !action.matches('.hit,.step,.tap-button,[data-tab],.keyboard button')) {
      const peak = action.id === 'platter' ? '1.018' : '1.045';
      action.animate([{scale:'1'}, {scale:peak, offset:.38}, {scale:'1'}],
        {duration:155, easing:'ease-in-out'});
    }
    const target = event.target.closest('#rail-toggle, #focus-mode, #drawer-close, #platter');
    if (target && !reducedMotion.matches) soundBurst(target, event);
    const link = event.target.closest('a[href^="#"]');
    if (link && link.hash === location.hash && nav.dataset.open === 'true') setMenu(false, 'restore');
    const current = event.target.closest('button');
    if (!current) return;
    if (current.dataset.tab) {
      if (current.getAttribute('aria-pressed') === 'true') return;
      const group = current.closest('[role=group]');
      const previous = group.querySelector('[aria-pressed=true]');
      for (const tab of group.querySelectorAll('[data-tab]')) {
        const chosen = tab === current;
        tab.setAttribute('aria-pressed', chosen);
        $(tab.dataset.tab).hidden = !chosen;
      }
      if (previous && previous !== current && !reducedMotion.matches) {
        const from = previous.getBoundingClientRect();
        const to = current.getBoundingClientRect();
        const dx = from.left + from.width / 2 - to.left - to.width / 2;
        group.getAnimations({ subtree: true }).filter(a => a.id === 'tab-slide').forEach(a => a.cancel());
        current.animate([
          { transform: `translate(${dx}px, ${from.top - to.top}px) scaleX(${from.width / to.width})` },
          { transform: 'none' },
        ], { id: 'tab-slide', pseudoElement: '::before', duration: 250, easing: 'cubic-bezier(.2,0,0,1)' });
        $(current.dataset.tab).animate([
          { opacity: .3, transform: `translateX(${-Math.sign(dx) * 16}px)` },
          { opacity: 1, transform: 'none' },
        ], { duration: 220, easing: 'cubic-bezier(.2,0,0,1)' });
      }
    }
    if (current.dataset.dialog === 'analysis') openFrom($('analysis-dialog'), current);
    if (current.dataset.mock) {
      $('mock-title').textContent = current.dataset.mock;
      openFrom($('mock-dialog'), current);
    }
    if (current.dataset.action) $(current.dataset.action).click();
  });

  document.querySelectorAll('input[type="range"]').forEach(paintRange);
  document.addEventListener('input', event => {
    if (event.target.matches('input[type="range"]')) paintRange(event.target);
  });

  for (const control of document.querySelectorAll('[data-preview]')) {
    control.addEventListener('change', () => status(`${control.dataset.preview}：该功能正在调试`));
  }
  for (const input of document.querySelectorAll('[data-unit]')) {
    input.addEventListener('input', () => { input.nextElementSibling.textContent = input.value + input.dataset.unit; });
  }
  $('input-device').addEventListener('change', () => {
    if ($('input-device').selectedIndex > 0) status('切换输入设备：该功能正在调试');
  });

  buildKeys(status);
  buildTones();
  buildPianoRoll(status);
  bindTexture(status);
  bindEq();
  let taps = 0;
  $('tap-beat').addEventListener('click', () => {
    taps += 1;
    $('tap-count').textContent = `${taps} 拍`;
  });
  $('tap-reset').addEventListener('click', () => {
    taps = 0;
    $('tap-count').textContent = '0 拍';
  });
  showPage();
}

function movePanel(panelId, slotName) {
  const panel = $(panelId);
  const slot = document.querySelector(`[data-slot="${slotName}"]`);
  if (panel.parentElement !== slot) slot.append(panel);
}

function buildKeys(status) {
  for (const note of ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C♯', 'D♯', 'F♯', 'G♯', 'A♯']) {
    const key = make('button', `${note}4`);
    key.type = 'button';
    if (note.includes('♯')) key.className = 'sharp';
    key.addEventListener('click', () => status(`${note}4 · 采样键盘试听正在调试`));
    $('keyboard').append(key);
  }
}

function buildTones() {
  const tones = [
    ['键盘', '柔和钢琴'], ['拨弦', '尼龙吉他'], ['贝斯', '指弹低音'], ['弓弦', '小提琴'],
    ['木管', '长笛'], ['铜管', '弱音小号'], ['鼓组', '干声鼓组'], ['打击乐', '木块'],
    ['合成器', '暖色铺底'], ['民族与世界乐器', '古筝'], ['人声合唱', '轻声合唱'],
  ];
  for (const [family, name] of tones) {
    const card = make('article');
    card.className = 'tone';
    card.dataset.search = family + name;
    const title = make('div');
    title.append(make('strong', name), make('small', family));
    const actions = make('div');
    actions.className = 'actions';
    for (const [text, action] of [['play_arrow', '试听'], ['+', '加入工程']]) {
      const button = make('button');
      const icon = make('span', text);
      if (text === 'play_arrow') icon.className = 'symbol';
      icon.setAttribute('aria-hidden', 'true');
      button.append(icon);
      button.className = 'small';
      button.type = 'button';
      button.dataset.mock = `${action}「${name}」`;
      button.setAttribute('aria-label', button.dataset.mock);
      actions.append(button);
    }
    card.append(title, actions);
    $('tone-library').append(card);
  }
  $('tone-search').addEventListener('input', event => {
    const term = event.target.value.trim();
    let found = false;
    for (const card of $('tone-library').children) {
      card.hidden = !card.dataset.search.includes(term);
      found ||= !card.hidden;
    }
    $('tones-empty').hidden = found;
  });
}

function buildPianoRoll(status) {
  const notes = ['G4', 'F4', 'E4', 'D4', 'C4'];
  const example = [3, 1, 1, 2, 4, 4, 0, 2];
  const ticks = make('div');
  ticks.className = 'note-row note-ticks';
  ticks.setAttribute('aria-hidden', 'true');
  ticks.append(make('span', '拍'), ...example.map((_, i) => make('span', String(i + 1))));
  $('piano-roll').append(ticks);
  for (const [pitch, label] of notes.entries()) {
    const row = make('div');
    row.className = 'note-row';
    row.append(make('span', label));
    for (const [step, note] of example.entries()) {
      const cell = make('button');
      cell.type = 'button';
      cell.setAttribute('aria-label', `${label} 第 ${step + 1} 格`);
      cell.setAttribute('aria-pressed', pitch === note);
      cell.addEventListener('click', () => {
        cell.setAttribute('aria-pressed', cell.getAttribute('aria-pressed') !== 'true');
        status('旋律试听与写入：该功能正在调试');
      });
      row.append(cell);
    }
    $('piano-roll').append(row);
  }
}

function bindTexture(status) {
  const density = $('texture-density');
  const brightness = $('texture-brightness');
  const canvas = $('texture-pad');
  const brush = canvas.getContext('2d');
  function draw() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    brush.setTransform(w / width, 0, 0, h / height, 0, 0);
    const x = 18 + (width - 36) * density.valueAsNumber / 100;
    const y = 18 + (height - 36) * (1 - brightness.valueAsNumber / 100);
    const wash = brush.createLinearGradient(0, 0, 0, height);
    wash.addColorStop(0, '#f8f5ff');
    wash.addColorStop(1, '#c4b3e6');
    brush.fillStyle = wash;
    brush.fillRect(0, 0, width, height);
    const glow = brush.createRadialGradient(x, y, 0, x, y, height * .64);
    glow.addColorStop(0, '#a88cdeaa');
    glow.addColorStop(1, '#aa8ddd00');
    brush.fillStyle = glow;
    brush.fillRect(0, 0, width, height);

    // Tighter spacing to the right, with the control's crosshair on top.
    brush.fillStyle = '#66499560';
    brush.beginPath();
    for (let col = 12; col < width - 8; col += 19 - 11 * col / width) {
      for (let row = 12; row < height - 8; row += 13) {
        brush.moveTo(col + 1, row);
        brush.arc(col, row, 1, 0, Math.PI * 2);
      }
    }
    brush.fill();
    brush.strokeStyle = '#5f418799';
    brush.lineWidth = 1;
    brush.beginPath();
    brush.moveTo(0, y); brush.lineTo(width, y);
    brush.moveTo(x, 0); brush.lineTo(x, height);
    brush.stroke();
    const disc = (radius, fill) => {
      brush.beginPath();
      brush.arc(x, y, radius, 0, Math.PI * 2);
      brush.fillStyle = fill;
      brush.fill();
    };
    disc(18, '#67439a30');
    brush.save();
    brush.shadowColor = '#39205f75';
    brush.shadowBlur = 5 * ratio;
    brush.shadowOffsetY = 2 * ratio;
    disc(13, '#fff');
    brush.restore();
    const knob = brush.createLinearGradient(x, y - 10, x, y + 10);
    knob.addColorStop(0, '#9574c8');
    knob.addColorStop(1, '#503675');
    disc(10, knob);
    disc(3, '#fff');
    for (const input of [density, brightness]) {
      const value = input.value + '%';
      if (input.nextElementSibling.textContent !== value) input.nextElementSibling.textContent = value;
    }
  }
  let drag;
  function move(event) {
    if (drag?.id !== event.pointerId) return;
    const rect = canvas.getBoundingClientRect();
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (drag.touch && !drag.moved && Math.hypot(dx,dy) < 7) return;
    drag.moved = true;
    density.value = Math.round(drag.touch ? drag.density + dx * 75 / rect.width
      : (event.clientX - rect.left - 18) / (rect.width - 36) * 100);
    brightness.value = Math.round(drag.touch ? drag.brightness - dy * 75 / rect.height
      : (1 - (event.clientY - rect.top - 18) / (rect.height - 36)) * 100);
    paintRange(density);
    paintRange(brightness);
    draw();
  }
  canvas.addEventListener('pointerdown', event => {
    if (drag || event.button !== 0) return;
    drag = { id: event.pointerId, touch: event.pointerType === 'touch', x: event.clientX, y: event.clientY,
      density: density.valueAsNumber, brightness: brightness.valueAsNumber };
    canvas.setPointerCapture(event.pointerId);
    if (!drag.touch) move(event);
  });
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', event => {
    if (drag?.id === event.pointerId && drag.moved) status('纹理实时回放：该功能正在调试');
  });
  canvas.addEventListener('lostpointercapture', event => {
    if (drag?.id === event.pointerId) drag = null;
  });
  for (const input of [density, brightness]) {
    input.addEventListener('input', draw);
    input.addEventListener('change', () => status('纹理实时回放：该功能正在调试'));
  }
  new ResizeObserver(draw).observe(canvas);
  window.addEventListener('resize', draw);
  draw();
}

function bindEq() {
  const canvas = $('eq');
  const brush = canvas.getContext('2d');
  const controls = [...document.querySelectorAll('[data-eq]')];
  const labels = ['低频', '中频', '高频'];
  let active = -1;
  let pointerId = null;
  let points = [];
  let initialY, initialValue;
  const top = 18;
  const plotBottom = () => canvas.clientHeight - 27;
  function move(event) {
    if (pointerId !== event.pointerId || active < 0) return;
    const input = controls[active];
    const span = plotBottom() - top;
    const delta = initialY - event.clientY;
    const previous = input.value;
    if (event.pointerType === 'touch') {
      input.value = initialValue + Math.sign(delta) * Math.max(0,Math.abs(delta)-6) * 16 / span;
    } else {
      const y = event.clientY - canvas.getBoundingClientRect().top;
      input.value = Math.round(12 - (y - top) * 24 / span);
    }
    if (previous === input.value) return;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  canvas.addEventListener('pointerdown', event => {
    if (pointerId !== null || event.button !== 0 || !points.length) return;
    const x = event.clientX - canvas.getBoundingClientRect().left;
    active = points.reduce((best, p, i) => Math.abs(p.x - x) < Math.abs(points[best].x - x) ? i : best, 0);
    initialY = event.clientY;
    initialValue = controls[active].valueAsNumber;
    pointerId = event.pointerId;
    canvas.setPointerCapture(pointerId);
    move(event);
  });
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('lostpointercapture', event => {
    if (pointerId !== event.pointerId) return;
    active = -1;
    pointerId = null;
    draw();
  });
  function draw() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
    if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
    brush.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    brush.clearRect(0,0,width,height);
    const left = 44, right = width - 16, bottom = plotBottom();
    const yAt = db => top + (12 - db) / 24 * (bottom - top);
    points = controls.map((input, index) => ({
      x: left + (right - left) * (1 + index * 2) / 6,
      y: yAt(input.valueAsNumber),
    }));
    brush.font = '11px system-ui';
    brush.fillStyle = studioColor('--muted');
    brush.lineWidth = 1;
    for (const db of [12, 6, 0, -6, -12]) {
      const y = yAt(db);
      brush.strokeStyle = db === 0 ? '#b1a5c5' : '#ded8ea';
      brush.beginPath();
      brush.moveTo(left, y); brush.lineTo(right, y); brush.stroke();
      brush.textAlign = 'right';
      brush.fillText(db + ' dB', left - 6, y + 4);
    }
    points.forEach(({x}, index) => {
      brush.strokeStyle = '#ded8ea';
      brush.beginPath();
      brush.moveTo(x, top); brush.lineTo(x, bottom); brush.stroke();
      brush.textAlign = 'center';
      const value = controls[index].valueAsNumber;
      brush.fillText(labels[index] + ' ' + (value > 0 ? '+' : '') + value, x, bottom + 17);
    });
    brush.lineWidth = 2;
    brush.strokeStyle = studioColor('--violet');
    brush.beginPath();
    brush.moveTo(left, points[0].y);
    brush.lineTo(points[0].x, points[0].y);
    for (const [index, point] of points.entries()) {
      const next = points[index + 1];
      if (!next) break;
      const middle = (point.x + next.x) / 2;
      brush.bezierCurveTo(middle, point.y, middle, next.y, next.x, next.y);
    }
    brush.lineTo(right, points.at(-1).y);
    brush.stroke();
    brush.fillStyle = studioColor('--accent');
    for (const [i,point] of points.entries()) {
      brush.beginPath();
      brush.arc(point.x, point.y, active === i ? 8 : 5, 0, 2 * Math.PI);
      brush.fill();
      if (active === i || controls[i].matches(':focus-visible')) {
        brush.beginPath();
        brush.arc(point.x, point.y, 12, 0, 2 * Math.PI);
        brush.stroke();
      }
    }
  }
  new ResizeObserver(draw).observe(canvas);
  window.addEventListener('resize', draw);
  for (const input of controls) {
    for (const type of ['input', 'focus', 'blur']) input.addEventListener(type, draw);
  }
  draw();
}
