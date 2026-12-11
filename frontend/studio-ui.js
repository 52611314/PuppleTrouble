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

export function bindStudioUi(status) {
  const nav = $('navigation');
  const scrim = $('scrim');
  const menu = [$('menu'), $('more')];
  let menuTrigger = null;

  function setMenu(open, trigger) {
    menuTrigger = open ? trigger : menuTrigger;
    nav.dataset.open = open;
    scrim.hidden = !open;
    for (const button of menu) button.setAttribute('aria-expanded', open);
    if (open) nav.querySelector('[aria-current="page"]')?.focus();
    if (!open && trigger === 'restore') menuTrigger?.focus();
  }

  for (const button of menu) button.addEventListener('click', () => setMenu(nav.dataset.open !== 'true', button));
  scrim.addEventListener('click', () => setMenu(false, 'restore'));
  window.matchMedia('(min-width: 851px)').addEventListener('change', event => {
    if (event.matches) setMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.dataset.open === 'true') setMenu(false, 'restore');
  });

  function showPage(focus = false) {
    const hash = location.hash.slice(1);
    const route = Object.hasOwn(pageNames, hash) ? hash : 'overview';
    const active = document.querySelector(`[data-page="${route}"]`);
    for (const page of document.querySelectorAll('[data-page]')) page.hidden = page !== active;
    for (const link of document.querySelectorAll('[data-route]')) {
      if (link.hash === `#${route}`) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    $('crumb').textContent = pageNames[route];
    $('more').dataset.current = !document.querySelector('.mobile-nav [aria-current="page"]');
    const sourceRoute = ['recording', 'samples'].includes(route) ? route : 'overview';
    movePanel('source-panel', `${sourceRoute}-source`);
    movePanel('timeline-panel', route === 'arrangement' ? 'arrangement-timeline' : 'overview-timeline');
    setMenu(false);
    if (focus) {
      window.scrollTo(0, 0);
      const heading = active.querySelector('h1');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }

  window.addEventListener('hashchange', () => showPage(true));
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (link && link.hash === location.hash) setMenu(false);
    const current = event.target.closest('button');
    if (!current) return;
    if (current.dataset.tab) {
      for (const tab of current.closest('[role=group]').querySelectorAll('[data-tab]')) {
        const chosen = tab === current;
        tab.setAttribute('aria-pressed', chosen);
        $(tab.dataset.tab).hidden = !chosen;
      }
    }
    if (current.dataset.dialog === 'analysis') $('analysis-dialog').showModal();
    if (current.dataset.mock) {
      $('mock-title').textContent = current.dataset.mock;
      $('mock-dialog').showModal();
    }
    if (current.dataset.action) $(current.dataset.action).click();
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

  buildKeys();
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

function buildKeys() {
  for (const note of ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C♯', 'D♯', 'F♯', 'G♯', 'A♯']) {
    const key = make('button', `${note}4`);
    key.type = 'button';
    if (note.includes('♯')) key.className = 'sharp';
    key.dataset.mock = `试听 ${note}4`;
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
    for (const [text, action] of [['▷', '试听'], ['＋', '加入工程']]) {
      const button = make('button', text);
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
    const { width, height } = canvas;
    brush.fillStyle = '#182619';
    brush.fillRect(0, 0, width, height);
    const fade = brush.createLinearGradient(0, height, width, 0);
    fade.addColorStop(0, '#405f4933');
    fade.addColorStop(1, '#8da36660');
    brush.fillStyle = fade;
    brush.fillRect(0, 0, width, height);
    drawGrid(brush, width, height, 10, 6);
    const x = Math.max(14, Math.min(width - 14, density.valueAsNumber / 100 * width));
    const y = Math.max(14, Math.min(height - 14, (1 - brightness.valueAsNumber / 100) * height));
    brush.strokeStyle = '#d6ec8790';
    brush.beginPath();
    brush.moveTo(0, y); brush.lineTo(width, y);
    brush.moveTo(x, 0); brush.lineTo(x, height);
    brush.stroke();
    brush.fillStyle = '#d6ec87';
    brush.beginPath();
    brush.arc(x, y, 12, 0, 2 * Math.PI);
    brush.fill();
    for (const input of [density, brightness]) input.nextElementSibling.textContent = `${input.value}%`;
  }
  function move(event) {
    const rect = canvas.getBoundingClientRect();
    density.value = Math.round((event.clientX - rect.left) / rect.width * 100);
    brightness.value = Math.round((1 - (event.clientY - rect.top) / rect.height) * 100);
    draw();
  }
  canvas.addEventListener('pointerdown', event => { canvas.setPointerCapture(event.pointerId); move(event); });
  canvas.addEventListener('pointermove', event => { if (canvas.hasPointerCapture(event.pointerId)) move(event); });
  canvas.addEventListener('pointerup', () => status('纹理实时回放：该功能正在调试'));
  for (const input of [density, brightness]) {
    input.addEventListener('input', draw);
    input.addEventListener('change', () => status('纹理实时回放：该功能正在调试'));
  }
  draw();
}

function bindEq() {
  const canvas = $('eq');
  const brush = canvas.getContext('2d');
  const controls = [...document.querySelectorAll('[data-eq]')];
  function draw() {
    const { width, height } = canvas;
    brush.clearRect(0, 0, width, height);
    drawGrid(brush, width, height, 8, 4);
    const points = controls.map((input, index) => ({
      x: width * (.17 + index * .33),
      y: height / 2 - input.valueAsNumber * height / 32,
    }));
    brush.lineWidth = 2;
    brush.strokeStyle = '#c9e28b';
    brush.beginPath();
    brush.moveTo(0, points[0].y);
    for (const [index, point] of points.entries()) {
      const next = points[index + 1];
      if (!next) break;
      const middle = (point.x + next.x) / 2;
      brush.bezierCurveTo(middle, point.y, middle, next.y, next.x, next.y);
    }
    brush.lineTo(width, points.at(-1).y);
    brush.stroke();
    brush.fillStyle = '#d6ec87';
    for (const point of points) {
      brush.beginPath();
      brush.arc(point.x, point.y, 4, 0, 2 * Math.PI);
      brush.fill();
    }
  }
  for (const input of controls) input.addEventListener('input', draw);
  draw();
}

function drawGrid(brush, width, height, columns, rows) {
  brush.lineWidth = 1;
  brush.strokeStyle = '#a4b59930';
  brush.beginPath();
  for (let col = 1; col < columns; col++) {
    const x = col * width / columns;
    brush.moveTo(x, 0); brush.lineTo(x, height);
  }
  for (let row = 1; row < rows; row++) {
    const y = row * height / rows;
    brush.moveTo(0, y); brush.lineTo(width, y);
  }
  brush.stroke();
}
