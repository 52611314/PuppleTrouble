import { showLevels, monitorInput } from './visuals.js';
import { demoWav, makeWav, renderTimeline, scheduleClip } from './audio.js';
import { bindStudioUi, paintRange, studioColor } from './studio-ui.js';

const $ = id => document.getElementById(id);
const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(node => [node.id, node]));
const create = (tag, text) => Object.assign(document.createElement(tag), { textContent: text ?? '' });
let statusTimer;
const status = (message, error = false, tone = 'info') => {
  clearTimeout(statusTimer);
  const sheetStatus = ui['sheet-status'];
  const target = ui['segment-sheet'].matches(':modal') && !document.querySelector('#analysis-dialog:modal, #mock-dialog:modal') ? sheetStatus : ui.status;
  const other = target === sheetStatus ? ui.status : sheetStatus;
  other.hidden = true;
  target.hidden = false;
  target.textContent = message;
  target.dataset.tone = error ? 'error' : tone;
  statusTimer = setTimeout(() => { target.hidden = true; }, error ? 6500 : 4500);
};
window.studioExportStatus = status;
const sequence = (...beats) => Array.from({ length: 16 }, (_, index) => beats.includes(index));
const newTracks = () => [
  { steps: sequence(0, 3, 6, 8, 11, 14), gain: 0.8, mute: false, pad: 0 },
  { steps: sequence(0, 4, 8, 12), gain: 0.55, mute: false },
];
const initialProject = name => ({ name, bpm: 64, tail: true, candidates: [], pads: [null, null], tracks: newTracks() });
let project = initialProject('杯声练习');
let asset = null;
let buffer = null;
let context = null;
let playing = null;
let playbackFrame = 0;
let stopMeters;
let waveControl = null;
let selected = -1;
let recorder = null;
let recordingTimer;
let recordClock;
let take = null;
let busy = false;
let pointer = null;

function audioContext() {
  context ??= new AudioContext();
  return context;
}

function toggleControls() {
  const locked = busy || recorder !== null;
  for (const id of ['file', 'demo', 'save', 'restore', 'listen', 'preview', 'analyze', 'add', 'add-segment', 'split', 'merge', 'arrange', 'play', 'export', 'mix-preview', 'preview-tail']) {
    ui[id].disabled = locked || take !== null || (!asset && !['file', 'demo', 'restore'].includes(id));
  }
  for (const control of document.querySelectorAll('[data-action]')) control.disabled = ui[control.dataset.action].disabled;
  ui.record.disabled = busy || take !== null;
  ui.take.disabled = locked || !project.pads.some(Boolean);
  ui.bpm.disabled = take !== null;
  ui.tracks.inert = take !== null;
  if (!locked && !take) {
    ui.split.disabled = selected < 0;
    ui.merge.disabled = selected < 0 || selected >= project.candidates.length - 1;
  }
}

async function action(work) {
  if (busy) return;
  busy = true;
  toggleControls();
  try { await work(); }
  catch (error) { status(error.message || '操作失败，请重试', true); }
  finally { busy = false; toggleControls(); }
}

function range() {
  const start = ui.start.valueAsNumber;
  const end = ui.end.valueAsNumber;
  if (!buffer || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > Math.ceil(buffer.duration * 100) / 100 || end - start < 0.01 || start >= buffer.duration) {
    throw new Error('请设置素材内至少 0.01 秒的选区');
  }
  return { start, end: Math.min(end, buffer.duration) };
}

function select(index) {
  selected = index;
  const region = project.candidates[index];
  if (region) setRange(region.start, region.end);
  renderCandidates();
  toggleControls();
}

function setRange(start, end) {
  ui.start.value = selectionTime(start, Math.floor);
  ui.end.value = selectionTime(end, Math.ceil);
  drawWave();
}

function selectionTime(time, round) {
  return (round(time * 100) / 100).toFixed(2);
}

// Cache the full recording at display resolution while the selection moves.
let waveformCache;
let pendingWave;
function drawWave() {
  if (pendingWave) return;
  pendingWave = requestAnimationFrame(() => {
    pendingWave = null;
    renderWave();
  });
}

function renderWave() {
  const canvas = ui.wave;
  const brush = canvas.getContext('2d');
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const scale = window.devicePixelRatio || 1;
  if (!buffer) return;
  const start = ui.start.valueAsNumber;
  const end = ui.end.valueAsNumber;
  const valid = Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start < buffer.duration && start < end;
  const showSelection = valid && document.body.dataset.route === 'samples';
  const fromSelection = start / buffer.duration * width;
  const toSelection = Math.min(1, end / buffer.duration) * width;
  ui['wave-selection'].textContent = valid ? `${start.toFixed(2)}–${end.toFixed(2)} s` : '未选择片段';
  ui['clip-name'].textContent = project.candidates[selected]?.label ?? '手动选区';
  ui['clip-length'].textContent = valid ? `${(Math.min(buffer.duration, end) - start).toFixed(2)} 秒` : '未选择';
  if (!width || !height) return;
  const signature = [width, height, scale, showSelection, start, end].join('/');
  if (waveformCache?.buffer === buffer && waveformCache.signature === signature) return;
  if (canvas.width !== Math.round(width * scale)) canvas.width = Math.round(width * scale);
  if (canvas.height !== Math.round(height * scale)) canvas.height = Math.round(height * scale);
  brush.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  brush.clearRect(0, 0, width, height);
  const columns = Math.max(1, Math.floor(width / 3.25));
  if (waveformCache?.buffer !== buffer || waveformCache.peaks.length !== columns) {
    waveformCache = { buffer, peaks: samplePeaks({ start: 0, end: buffer.duration }, columns) };
  }
  waveformCache.signature = signature;
  const selectedColor = studioColor('--selection-ink');
  if (showSelection) {
    brush.fillStyle = '#ded0ee';
    brush.fillRect(fromSelection, 0, toSelection - fromSelection, height);
  }
  brush.lineWidth = 1;
  for (let tick = 1; tick < 16; tick++) {
    const x = width * tick / 16;
    brush.fillStyle = tick % 4 ? '#cec1e1' : '#ac9ac6';
    brush.fillRect(x, 0, 1, tick % 4 ? 5 : 10);
    if (tick % 4 === 0) {
      brush.fillStyle = '#6f548c1a';
      brush.fillRect(x, 10, 1, height - 10);
    }
  }
  brush.fillStyle = '#68528844';
  brush.fillRect(0, height / 2, width, 1);
  const ink = brush.createLinearGradient(0, 0, 0, height);
  ink.addColorStop(0, '#ad94d6');
  ink.addColorStop(.5, '#685192');
  ink.addColorStop(1, '#ad94d6');
  brush.fillStyle = ink;
  drawBars(brush, { left: 0, width, center: height / 2, height: height - 18 },
    waveformCache.peaks, showSelection ? x => x >= fromSelection && x < toSelection ? selectedColor : ink : null);
  if (showSelection) {
    brush.fillStyle = '#64477f';
    for (const edge of [fromSelection, toSelection]) {
      const x = Math.min(width - 2, edge);
      brush.fillRect(x, 0, 2, height);
      const grip = Math.max(2, Math.min(width - 13, x - 4.5));
      brush.beginPath();
      brush.roundRect(grip, height / 2 - 18, 11, 36, 5);
      brush.fill();
      brush.fillStyle = '#fff';
      brush.fillRect(grip + 5, height / 2 - 7, 1.5, 14);
      brush.fillStyle = selectedColor;
    }
  }
}

// Reuse exact maxima for full blocks when the rail or viewport changes width.
const blockSize = 128;
const peakBlocks = new WeakMap();
function samplePeaks(region, columns) {
  const samples = buffer.getChannelData(0);
  const first = Math.min(samples.length - 1, Math.max(0, Math.floor(region.start * buffer.sampleRate)));
  const last = Math.max(first + 1, Math.min(samples.length, Math.ceil(region.end * buffer.sampleRate)));
  const peaks = new Float32Array(columns);
  let blocks = peakBlocks.get(buffer);
  if (!blocks && (last - first) / columns >= blockSize) {
    blocks = new Float32Array(Math.floor(samples.length / blockSize));
    for (let n = 0; n < blocks.length; n++) {
      let peak = 0;
      for (let i = n * blockSize; i < (n + 1) * blockSize; i++) peak = Math.max(peak, Math.abs(samples[i]));
      blocks[n] = peak;
    }
    peakBlocks.set(buffer, blocks);
  }
  for (let column = 0; column < columns; column++) {
    const start = first + Math.floor(column / columns * (last - first));
    const end = first + Math.ceil((column + 1) / columns * (last - first));
    let peak = 0;
    let frame = start;
    if (blocks) {
      while (frame < end && frame % blockSize) peak = Math.max(peak, Math.abs(samples[frame++]));
      while (frame + blockSize <= end) {
        peak = Math.max(peak, blocks[frame / blockSize]);
        frame += blockSize;
      }
    }
    while (frame < end) peak = Math.max(peak, Math.abs(samples[frame++]));
    peaks[column] = Math.sqrt(peak);
  }
  return peaks;
}

function drawBars(brush, bounds, peaks, colorAt = null) {
  const stride = bounds.width / peaks.length;
  const bar = stride * .66;
  for (const [column, peak] of peaks.entries()) {
    const height = Math.max(bar, peak * bounds.height * .9);
    const x = bounds.left + (column + .5) * stride;
    if (colorAt) brush.fillStyle = colorAt(x);
    brush.beginPath();
    brush.roundRect(x - bar / 2, bounds.center - height / 2, bar, height, bar / 2);
    brush.fill();
  }
}

function drawIntroWave() {
  const canvas = ui['intro-wave'];
  const brush = canvas.getContext('2d');
  brush.clearRect(0, 0, canvas.width, canvas.height);
  brush.fillStyle = studioColor('--on-deep');
  drawBars(brush, { left: 8, width: 624, center: 125, height: 142 }, samplePeaks({ start: 0, end: buffer.duration }, 77));
}

function sampleWave(region, color = '--violet') {
  const canvas = create('canvas');
  canvas.className = 'mini-wave';
  canvas.width = 448;
  canvas.height = 152;
  canvas.setAttribute('aria-hidden', 'true');
  const brush = canvas.getContext('2d');
  brush.fillStyle = studioColor(color);
  drawBars(brush, { left: 0, width: canvas.width, center: 76, height: 152 }, samplePeaks(region, 28));
  return canvas;
}

function generateCandidates() {
  const span = buffer.duration / 3;
  const width = Math.min(0.8, span);
  project.candidates = [0, 1, 2].map((part) => {
    const start = part * span;
    return { start, end: start + width, label: `示例 ${part + 1}` };
  }).filter(region => region.end - region.start >= 0.01);
  select(project.candidates.length ? 0 : -1);
}

function button(text, onClick) {
  const node = create('button', text);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

function renderCandidates() {
  const restoreFocus = ui.candidates.contains(document.activeElement);
  ui.candidates.replaceChildren(...project.candidates.map((region, index) => {
    const item = button('', () => select(index));
    const bounds = `${selectionTime(region.start, Math.floor)}–${selectionTime(region.end, Math.ceil)} s`;
    item.append(sampleWave(region), create('strong', region.label), create('small', bounds));
    item.setAttribute('aria-pressed', index === selected);
    return item;
  }));
  if (restoreFocus) ui.candidates.children[selected]?.focus({ preventScroll: true });
}

function renderPads() {
  ui.pads.replaceChildren(...project.pads.map((region, index) => {
    const item = create('div');
    item.className = 'pad';
    const name = index === 0 ? 'A' : 'B';
    let release;
    const play = button('', () => {
      play.classList.add('is-struck');
      clearTimeout(release);
      const clip = project.pads[index];
      const decay = clip ? Math.min(520, 130 + 220 * (clip.end - clip.start)) : 145;
      play.style.setProperty('--decay', decay + 'ms');
      release = setTimeout(() => play.classList.remove('is-struck'), decay);
      action(() => playPad(index));
    });
    play.className = 'hit';
    play.onpointerdown = e => play.style.setProperty('--press', (2 + 4 * (e.pressure || .5)) + 'px');
    play.setAttribute('aria-label', `演奏鼓垫 ${name}`);
    play.append(create('strong', name));
    if (region) play.append(sampleWave(region, index === 0 ? '--on-deep' : '--violet-ink'));
    play.append(create('small', region ? (region.end - region.start).toFixed(2) + ' 秒' : '等待采样'));
    play.disabled = !region;
    const source = create('small', region ? asset.name : '空键位');
    if (region) source.append(create('span', `${region.start.toFixed(2)}–${region.end.toFixed(2)} 秒`));
    const bind = button(`分配到 ${name}`, () => action(() => {
      if (take) throw new Error('请先结束演奏录入');
      project.pads[index] = { ...range() };
      renderPads();
      status(`已将选区分配到鼓垫 ${name}`);
    }));
    bind.disabled = !asset;
    bind.className = 'small';
    item.append(play, source, bind);
    return item;
  }));
}

function renderTracks() {
  ui.tracks.replaceChildren(...project.tracks.map((track, index) => {
    const row = create('div');
    row.className = 'track';
    const controls = create('div');
    controls.className = 'controls';
    const name = index === 0 ? '原声鼓垫' : '基础伴奏';
    const gain = create('input');
    Object.assign(gain, { type: 'range', min: 0, max: 1, step: 0.01, value: track.gain });
    paintRange(gain);
    gain.setAttribute('aria-label', `${name}音量`);
    gain.oninput = () => {
      track.gain = gain.valueAsNumber;
      syncChannel(index);
    };
    const mute = button(track.mute ? '取消静音' : '静音', () => {
      track.mute = !track.mute;
      mute.textContent = track.mute ? '取消静音' : '静音';
      mute.setAttribute('aria-pressed', track.mute);
      syncChannel(index);
    });
    mute.setAttribute('aria-pressed', track.mute);
    controls.append(create('strong', name), gain, mute);
    if (index === 0) {
      const selector = create('select');
      selector.setAttribute('aria-label', '手动拍位使用的鼓垫');
      for (const [padIndex, label] of ['A', 'B'].entries()) {
        const option = create('option', label);
        option.value = padIndex;
        selector.append(option);
      }
      selector.value = track.pad;
      selector.onchange = () => { track.pad = Number(selector.value); };
      controls.append(selector);
    }
    const steps = create('div');
    steps.className = 'steps';
    for (const step of track.steps.keys()) {
      const cell = button(String(step + 1), () => {
        track.steps[step] = !track.steps[step];
        if (!track.steps[step] && track.hits) track.hits[step] = null;
        labelCell();
      });
      const labelCell = () => {
        const recorded = track.hits?.[step];
        const suffix = recorded == null ? '' : ` · 鼓垫 ${['A', 'B'][recorded]}`;
        cell.textContent = `${step + 1}${recorded == null ? '' : ['A', 'B'][recorded]}`;
        cell.setAttribute('aria-label', `${name}第 ${step + 1} 拍${suffix}`);
        cell.setAttribute('aria-pressed', track.steps[step]);
      };
      cell.className = 'step';
      labelCell();
      steps.append(cell);
    }
    row.append(controls, steps);
    return row;
  }));
}

function renderChannels() {
  ui.channels.replaceChildren(...project.tracks.map((track, index) => {
    const item = create('article');
    item.className = 'channel';
    const name = index === 0 ? '原声鼓垫' : '基础伴奏';
    const heading = create('header');
    heading.append(create('strong', name), create('small', index === 0 ? 'CH 01 · 采样' : 'CH 02 · 合成'));
    const meter = create('div');
    meter.className = 'meter';
    meter.setAttribute('aria-hidden', 'true');
    meter.append(create('i'), create('i'));
    const slider = create('input');
    Object.assign(slider, { type: 'range', min: 0, max: 1, step: .01, value: track.gain });
    slider.setAttribute('aria-label', `${name}调音台音量`);
    slider.setAttribute('aria-orientation', 'vertical');
    const mute = button('', () => {
      track.mute = !track.mute;
      syncChannel(index, true);
    });
    slider.addEventListener('input', () => {
      track.gain = slider.valueAsNumber;
      syncChannel(index, true);
    });
    const strip = create('div');
    strip.className = 'channel-strip';
    const scale = create('div');
    scale.className = 'meter-scale';
    scale.setAttribute('aria-hidden', 'true');
    for (const label of ['0', '−12', '−24', '−36', '−48', '−60']) scale.append(create('span', label));
    strip.append(slider, meter, scale);
    item.append(heading, strip, create('output'), mute);
    return item;
  }));
  for (const index of project.tracks.keys()) syncChannel(index);
}

function syncChannel(index, updateTimeline = false) {
  const track = project.tracks[index];
  const channel = ui.channels.children[index];
  if (!channel) return;
  const slider = channel.querySelector('input');
  slider.value = track.gain;
  paintRange(slider);
  channel.querySelector('output').textContent = `${Math.round(track.gain * 100)}%`;
  const mute = channel.querySelector('button');
  mute.textContent = track.mute ? '取消静音' : '静音';
  mute.setAttribute('aria-pressed', track.mute);

  if (!updateTimeline) return;
  const controls = ui.tracks.children[index].querySelector('.controls');
  const timelineSlider = controls.querySelector('input');
  timelineSlider.value = track.gain;
  paintRange(timelineSlider);
  const timelineMute = controls.querySelector('button');
  timelineMute.textContent = mute.textContent;
  timelineMute.setAttribute('aria-pressed', track.mute);
}

function renderProjectName() {
  const name = ui.project.value.trim() || '声音练习';
  ui['summary-name'].textContent = name;
  ui['export-file'].textContent = `${name}.wav`;
}

function renderProject() {
  ui.project.value = project.name;
  ui.bpm.value = project.bpm;
  ui.tail.checked = project.tail;
  ui.asset.textContent = `${asset.name} · ${buffer.duration.toFixed(2)} 秒`;
  ui['wave-channels'].textContent = buffer.numberOfChannels === 1 ? '原声 · 单声道' : '原声 · 首个声道';

  drawIntroWave();
  ui['archive-asset'].textContent = asset.name;
  ui['delivery-asset'].textContent = asset.name;
  ui['wave-times'].replaceChildren(...[0, .25, .5, .75, 1].map(position => create('span', `${(position * buffer.duration).toFixed(1)} s`)));
  ui['summary-tempo'].textContent = project.bpm;
  renderProjectName();
  ui.start.max = ui.end.max = Math.ceil(buffer.duration * 100) / 100;
  select(project.candidates.length ? 0 : -1);
  if (selected < 0) setRange(0, Math.min(0.8, buffer.duration));
  renderPads();
  renderTracks();
  renderChannels();
}

async function loadAsset(blob, name, savedProject) {
  if (blob.size > 30 * 1024 * 1024) throw new Error('请选择小于 30 MB 的音频');
  let decoded;
  try { decoded = await audioContext().decodeAudioData(await blob.arrayBuffer()); }
  catch { throw new Error('无法读取这段音频，请尝试 WAV 或设备支持的格式'); }
  if (decoded.duration < 0.01 || decoded.duration > 60) throw new Error('请选择 0.01–60 秒的音频');
  stopPlayback();
  waveformCache = null;
  buffer = decoded;
  asset = { blob, name };
  project = savedProject ?? initialProject(ui.project.value.trim() || '声音练习');
  if (!savedProject) {
    generateCandidates();
    if (project.candidates[0]) project.pads[0] = { ...project.candidates[0] };
    if (project.candidates[1]) project.pads[1] = { ...project.candidates[1] };
  }
  renderProject();
}

function stopPlayback() {
  if (!playing) return;
  const previous = playing;
  playing = null;
  previous.stop();
  setPlaybackLabels(false);
  clearPlaybackMotion();
}

function setPlaybackLabels(active) {
  ui.play.textContent = active ? '停止播放' : '播放时间线';
  ui.play.setAttribute('aria-pressed', active);
  ui['mix-preview'].textContent = active ? '停止试听' : '▷ 试听当前混音';
  for (const index of project.tracks.keys()) syncChannel(index);
}

function clearPlaybackMotion() {
  stopMeters?.();
  stopMeters = null;
  cancelAnimationFrame(playbackFrame);
  for (const cell of ui.tracks.querySelectorAll('[data-current-beat]')) delete cell.dataset.currentBeat;
  ui['wave-playhead'].hidden = true;
  ui.wave.style.removeProperty('--played');
  ui.wave.style.removeProperty('--play-start');
  if (waveControl) {
    if (waveControl === ui.listen) setPlatterPlaying(false);
    waveControl.textContent = waveControl === ui.listen ? '▷ 听整段' : '▷ 听这一段';
    waveControl.setAttribute('aria-pressed', false);
    if (waveControl === ui.preview) document.querySelector('[data-action="preview"]').textContent = '听这一段';
    waveControl = null;
  }
}

function setPlatterPlaying(active) {
  ui.platter.setAttribute('aria-pressed', active);
  ui.platter.title = active ? '停止试听' : '试听当前音频';
  ui.platter.querySelector('.symbol').textContent = active ? 'close' : 'play_arrow';
}

function followWavePlayback(audio, region, control) {
  const started = audio.currentTime;
  waveControl = control;
  if (control === ui.listen) setPlatterPlaying(true);
  control.textContent = '■ 停止试听';
  control.setAttribute('aria-pressed', true);
  if (control === ui.preview) document.querySelector('[data-action="preview"]').textContent = '停止试听';
  const playhead = ui['wave-playhead'];
  ui.wave.style.setProperty('--play-start', `${100 * region.start / buffer.duration}%`);
  playhead.hidden = false;
  function update() {
    const position = Math.min(region.end, region.start + audio.currentTime - started);
    const progress = `${100 * position / buffer.duration}%`;
    playhead.style.left = progress;
    ui.wave.style.setProperty('--played', progress);
    playbackFrame = requestAnimationFrame(update);
  }
  update();
}

function followTimelinePlayback(audio, started, bpm) {
  let previousBeat = -1;
  function update() {
    const beat = Math.floor((audio.currentTime - started) * bpm / 60);
    if (beat !== previousBeat) {
      for (const row of ui.tracks.querySelectorAll('.steps')) {
        const previous = row.children[previousBeat];
        if (previous) delete previous.dataset.currentBeat;
        const current = row.children[beat];
        if (current) current.dataset.currentBeat = '';
      }
      previousBeat = beat;
    }
    if (beat < 16) playbackFrame = requestAnimationFrame(update);
  }
  update();
}

async function preview(region, control) {
  if (!region) throw new Error('先分配一段原声');
  if (control && waveControl === control) { stopPlayback(); return; }
  const audio = audioContext();
  await audio.resume();
  stopPlayback();
  playing = scheduleClip(audio, audio.destination, buffer, region, audio.currentTime);
  setPlaybackLabels(true);
  monitorPlayback(playing);
  if (control) followWavePlayback(audio, region, control);
}

async function playPad(index) {
  const region = project.pads[index];
  if (!take) return preview(region);
  const { audio, started, beat, track } = take;
  const step = Math.max(0, Math.floor((audio.currentTime - started) / beat));
  if (step >= track.steps.length) return;
  scheduleClip(audio, audio.destination, buffer, region, audio.currentTime);
  if (!take.hasHits) {
    track.steps.fill(false);
    track.hits = track.steps.map(() => null);
    take.hasHits = true;
  }
  track.steps[step] = true;
  track.hits[step] = index;
  renderTracks();
  status(`已录入鼓垫 ${['A', 'B'][index]} · 第 ${step + 1} 拍`);
}

function finishTake() {
  if (!take) return;
  clearTimeout(take.timer);
  for (const tick of take.ticks) tick.stop();
  status(take.hasHits ? '演奏已录入，可以调整拍位或播放' : '本次未录入拍位，保留原有节奏');
  take = null;
  ui.take.textContent = '录入鼓垫演奏';
  ui.take.setAttribute('aria-pressed', 'false');
  toggleControls();
}

async function recordTake() {
  if (take) { finishTake(); return; }
  const beat = 60 / captureProject().bpm;
  const audio = audioContext();
  await audio.resume();
  stopPlayback();
  const track = project.tracks[0];
  const started = audio.currentTime + 0.04;
  const ticks = track.steps.map((_, step) => {
    const tick = audio.createOscillator();
    const volume = audio.createGain();
    const at = started + step * beat;
    tick.frequency.value = step % 4 === 0 ? 1000 : 700;
    volume.gain.setValueAtTime(0.09, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.045);
    tick.connect(volume).connect(audio.destination);
    tick.start(at);
    tick.stop(at + 0.05);
    return tick;
  });
  const timer = setTimeout(finishTake, (beat * track.steps.length + 0.04) * 1000);
  take = { audio, started, beat, track, ticks, timer, hasHits: false };
  ui.take.textContent = '结束演奏录入';
  ui.take.setAttribute('aria-pressed', 'true');
  status('正在录入四小节，跟随节拍点击鼓垫 A 或 B', false, 'recording');
}

function monitorPlayback(source) {
  source.onended = () => {
    if (playing !== source) return;
    playing = null;
    setPlaybackLabels(false);
    clearPlaybackMotion();
  };
}

async function stopRecording() {
  if (recorder?.state === 'recording') recorder.stop();
}
window.stopStudioRecording = stopRecording;

async function record() {
  if (recorder) { await stopRecording(); return; }
  if (!window.isSecureContext) throw new Error('网页录音需要 HTTPS。可以先用手机录音机录下素材，再点「导入音频」');
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('当前环境无法访问麦克风，可以导入音频');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  }
  catch { throw new Error('麦克风不可用或未授权，可以重试或导入音频'); }
  try { recorder = new MediaRecorder(stream); }
  catch (error) { stream.getTracks().forEach(track => track.stop()); throw error; }
  let endMeter;
  const chunks = [];
  recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
  recorder.onerror = () => status('录音中断，请检查麦克风或导入文件', true);
  recorder.onstop = () => {
    endMeter?.();
    clearTimeout(recordingTimer);
    clearInterval(recordClock);
    const mimeType = recorder.mimeType;
    recorder = null;
    stream.getTracks().forEach(track => track.stop());
    ui['record-label'].textContent = '开始录音';
    ui.record.setAttribute('aria-pressed', 'false');
    action(async () => {
      if (!chunks.length) throw new Error('录音过短，请重新录制');
      await loadAsset(new Blob(chunks, { type: mimeType }), '麦克风录音');
      status('录音已加入工程，可以试听和选段', false, 'success');
    });
  };
  try { recorder.start(); }
  catch (error) { recorder = null; stream.getTracks().forEach(track => track.stop()); throw error; }
  try {
    const audio = audioContext();
    audio.resume().catch(() => {});
    endMeter = monitorInput(audio, stream, ui['mic-wave'], ui.record);
  } catch { /* Recording still works without an input graph. */ }
  recordingTimer = setTimeout(stopRecording, 30_000);
  const started = performance.now();
  ui['record-time'].textContent = '00:00';
  recordClock = setInterval(() => {
    const seconds = Math.min(30, Math.floor((performance.now() - started) / 1000));
    ui['record-time'].textContent = `00:${String(seconds).padStart(2, '0')}`;
  }, 200);
  ui['record-label'].textContent = '停止录音';
  ui.record.setAttribute('aria-pressed', 'true');
  status('正在录音，最长 30 秒', false, 'recording');
}

async function localProject(mode, query) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('puppletrouble-studio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('projects', mode === 'save' ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('projects');
      if (mode === 'list') {
        const list = [];
        const request = store.openCursor(null, 'prev');
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          const { project, asset } = cursor.value;
          if (project?.tracks && asset?.blob) list.push({
            key: cursor.key, name: project.name, bpm: project.bpm
          });
          cursor.continue();
        };
        transaction.oncomplete = () => resolve(list);
        transaction.onabort = () => reject(transaction.error);
        return;
      }
      const request = mode === 'save' ? store.add(query, [Date.now(), crypto.getRandomValues(new Uint32Array(4)).join('-')])
        : store.get(query);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

async function refreshVersions() {
  const entries = await localProject('list');
  const versions = entries.map(item => item.key);
  const latest = create('option', '最近保存');
  latest.value = '';
  ui.versions.replaceChildren(latest, ...versions.map((key,index) => {
    const label = Array.isArray(key) ? new Date(key[0]).toLocaleString('zh-CN', { hour12: false }) : '早期存档';
    const option = create('option', entries[index].name + ' · ' + label);
    option.value = JSON.stringify(key);
    return option;
  }));
  ui['project-empty'].hidden = versions.length > 0;
  ui['version-list'].replaceChildren(...versions.map((key, index) => {
    const item = button('', () => {
      ui.versions.value = JSON.stringify(key);
      ui.restore.click();
    });
    const entry = entries[index];
    const description = create('span');
    const date = Array.isArray(key) ? new Date(key[0]).toLocaleString('zh-CN',{hour12:false}) : '早期存档';
    description.append(create('strong',entry.name), create('small',entry.bpm + ' BPM · ' + date));
    item.append(description, create('span', '重开 ↗'));
    return item;
  }));
  ui['delivery-version'].textContent = versions.length ? '当前编辑，可另存版本' : '当前编辑状态';
  return versions[0];
}

function captureProject() {
  const bpm = ui.bpm.valueAsNumber;
  if (!Number.isInteger(bpm) || bpm < 40 || bpm > 160) throw new Error('速度应为 40–160 BPM 的整数');
  project.bpm = bpm;
  project.name = ui.project.value.trim() || '声音练习';
  project.tail = ui.tail.checked;
  return structuredClone(project);
}

function exportWav(blob, name) {
  if (window.StudioHost) {
    return blob.arrayBuffer().then(payload => {
      const bytes = new Uint8Array(payload);
      window.StudioHost.beginExport();
      for (let offset = 0; offset < bytes.length; offset += 16384) {
        const chunk = bytes.subarray(offset, offset + 16384);
        window.StudioHost.appendExport(btoa(String.fromCharCode(...chunk)));
      }
      window.StudioHost.finishExport(name);
    });
  }
  const url = URL.createObjectURL(blob);
  const link = create('a');
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

function on(id, callback) { $(id).addEventListener('click', () => action(callback)); }
on('record', record);
on('take', recordTake);
on('listen', () => preview({ start: 0, end: buffer.duration }, ui.listen));
on('preview', () => preview(range(), ui.preview));
on('demo', async () => { await loadAsset(demoWav(), '合成杯声示例.wav'); status('已载入合成杯声'); });
on('analyze', () => { generateCandidates(); status('已生成示例候选，可手动调整选区', false, 'review'); });
on('add', () => {
  const region = range();
  const label = selected < 0 ? `选区 ${project.candidates.length + 1}` : project.candidates[selected].label;
  if (selected < 0) selected = project.candidates.length;
  project.candidates[selected] = { ...region, label };
  select(selected);
  status('已保存选区', false, 'success');
});
on('add-segment', () => {
  const region = range();
  const next = project.candidates.length;
  project.candidates.push({ ...region, label: `手选 ${next + 1}` });
  select(next);
  status('已加入手选片段');
});
on('split', () => {
  const { start, end } = range();
  if (end - start < 0.02) throw new Error('选区太短，无法拆分');
  const middle = (start + end) / 2;
  project.candidates.splice(selected, 1, { start, end: middle, label: '拆分前段' }, { start: middle, end, label: '拆分后段' });
  select(selected);
  status('已拆成两个候选');
});
on('merge', () => {
  const region = range();
  const next = project.candidates[selected + 1];
  project.candidates.splice(selected, 2, { start: Math.min(region.start, next.start), end: Math.max(region.end, next.end), label: '合并片段' });
  select(selected);
  status('已合并两个候选');
});
on('arrange', () => {
  project.tracks = newTracks();
  renderTracks();
  renderChannels();
  status('已套用可编辑的示例节奏');
});
async function playTimeline() {
  if (playing) { stopPlayback(); return; }
  const audio = audioContext();
  await audio.resume();
  const snapshot = captureProject();
  let stems;
  const rendered = await renderTimeline(buffer, snapshot, tracks => { stems = tracks; });
  const started = audio.currentTime;
  playing = scheduleClip(audio, audio.destination, rendered, { start: 0, end: rendered.duration }, started);
  setPlaybackLabels(true);
  monitorPlayback(playing);
  stopMeters = showLevels(stems, audio, started, [...ui.channels.querySelectorAll('.meter')]);
  followTimelinePlayback(audio, started, snapshot.bpm);
}
on('play', playTimeline);
on('mix-preview', playTimeline);
on('preview-tail', async () => {
  const snapshot = captureProject();
  const audio = audioContext();
  await audio.resume();
  let stems;
  const rendered = await renderTimeline(buffer, snapshot, tracks => { stems = tracks; });
  stopPlayback();
  const offset = Math.max(0, rendered.duration - 4);
  const started = audio.currentTime;
  playing = scheduleClip(audio, audio.destination, rendered, { start: offset, end: rendered.duration }, started);
  stopMeters = showLevels(stems, audio, started, [...ui.channels.querySelectorAll('.meter')], offset);
  setPlaybackLabels(true);
  monitorPlayback(playing);
  status('正在试听末段');
});
on('export', async () => {
  status('正在混音…');
  const snapshot = captureProject();
  const wav = makeWav(await renderTimeline(buffer, snapshot));
  const name = `${snapshot.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')}.wav`;
  await exportWav(wav, name);
  if (window.StudioHost) status('请选择 WAV 保存位置');
  else status('已生成 WAV 下载', false, 'success');
});
on('save', async () => {
  await localProject('save', { asset, project: captureProject() });
  await refreshVersions();
  status('工程已保存到当前设备', false, 'success');
});
on('restore', async () => {
  const key = ui.versions.value ? JSON.parse(ui.versions.value) : await refreshVersions();
  const saved = key && await localProject('get', key);
  if (!saved) throw new Error('当前设备还没有已保存的工程');
  await loadAsset(saved.asset.blob, saved.asset.name, saved.project);
  status('已重开本地工程');
});
ui.file.addEventListener('change', () => {
  const file = ui.file.files[0];
  ui.file.value = '';
  if (file) action(async () => { await loadAsset(file, file.name); status('已导入音频'); });
});
for (const field of [ui.start, ui.end]) field.addEventListener('input', drawWave);
ui.project.addEventListener('input', renderProjectName);
ui.bpm.addEventListener('input', () => { ui['summary-tempo'].textContent = ui.bpm.value || '—'; });
function wavePosition(event) {
  const bounds = ui.wave.getBoundingClientRect();
  return Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) * buffer.duration;
}
ui.wave.addEventListener('pointerdown', event => {
  if (document.body.dataset.route !== 'samples') return;
  if (!buffer || busy || recorder || pointer || event.button !== 0) return;
  const anchor = wavePosition(event);
  const start = ui.start.valueAsNumber;
  const end = ui.end.valueAsNumber;
  const tolerance = (event.pointerType === 'touch' ? 18 : 10) * buffer.duration / ui.wave.getBoundingClientRect().width;
  const startDistance = Math.abs(anchor - start);
  const endDistance = Math.abs(anchor - end);
  let edge = null;
  if (start >= 0 && start < end && end <= Number(ui.end.max) && Math.min(startDistance, endDistance) <= tolerance) {
    edge = startDistance <= endDistance ? 'start' : 'end';
  }
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, anchor, start, end: Math.min(end, buffer.duration), edge };
  ui.wave.setPointerCapture(event.pointerId);
});
ui.wave.addEventListener('pointermove', event => {
  if (pointer?.id !== event.pointerId) return;
  let at = wavePosition(event);
  if (event.pointerType === 'touch') {
    const dx = event.clientX - pointer.x;
    if (!pointer.dragging && (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(event.clientY - pointer.y))) return;
    pointer.dragging = true;
    if (pointer.edge) {
      // Keep the original grip offset, so a thumb landing near the handle cannot shift the cut.
      at = pointer[pointer.edge] + (at - pointer.anchor);
      at = Math.max(0, Math.min(buffer.duration, at));
    }
  } else if (Math.abs(at - pointer.anchor) < 0.01) return;
  if (pointer.edge === 'start') setRange(Math.min(at, pointer.end - 0.01), pointer.end);
  else if (pointer.edge === 'end') setRange(pointer.start, Math.max(at, pointer.start + 0.01));
  else setRange(Math.min(pointer.anchor, at), Math.max(pointer.anchor, at));
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  ui.wave.addEventListener(type, event => { if (pointer?.id === event.pointerId) pointer = null; });
}
window.addEventListener('pagehide', () => { stopRecording(); stopPlayback(); finishTake(); });
bindStudioUi(status, drawWave);
new ResizeObserver(drawWave).observe(ui.wave);
window.addEventListener('resize', drawWave);
action(async () => {
  await loadAsset(demoWav(), '合成杯声示例.wav');
  await refreshVersions();
  ui.status.hidden = true;
});
