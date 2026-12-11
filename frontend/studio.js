import { demoWav, makeWav, renderTimeline, scheduleClip } from './audio.js';
import { bindStudioUi } from './studio-ui.js';

const $ = id => document.getElementById(id);
const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(node => [node.id, node]));
const create = (tag, text) => Object.assign(document.createElement(tag), { textContent: text ?? '' });
let statusTimer;
const status = (message, error = false) => {
  clearTimeout(statusTimer);
  ui.status.hidden = false;
  ui.status.textContent = message;
  ui.status.dataset.error = error;
  statusTimer = setTimeout(() => { ui.status.hidden = true; }, error ? 6500 : 4500);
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
  for (const control of document.querySelectorAll('[data-action="save"]')) control.disabled = ui.save.disabled;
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
  ui.start.value = (Math.floor(start * 100) / 100).toFixed(2);
  ui.end.value = (Math.ceil(end * 100) / 100).toFixed(2);
  drawWave();
}

function drawWave() {
  const canvas = ui.wave;
  const brush = canvas.getContext('2d');
  const { width, height } = canvas;
  brush.clearRect(0, 0, width, height);
  if (!buffer) return;
  const data = buffer.getChannelData(0);
  const start = ui.start.valueAsNumber;
  const end = ui.end.valueAsNumber;
  const valid = Number.isFinite(start) && Number.isFinite(end) && start < end;
  const fromSelection = Math.max(0, start / buffer.duration) * width;
  const toSelection = Math.min(1, end / buffer.duration) * width;
  ui['wave-selection'].textContent = valid ? `${start.toFixed(2)}–${end.toFixed(2)} s` : '未选择片段';
  brush.strokeStyle = '#344334';
  brush.lineWidth = 1;
  brush.beginPath();
  for (let beat = 0; beat <= 8; beat++) {
    const x = beat * width / 8;
    brush.moveTo(x, 0);
    brush.lineTo(x, height);
  }
  for (const y of [height * .25, height * .5, height * .75]) {
    brush.moveTo(0, y);
    brush.lineTo(width, y);
  }
  brush.stroke();
  if (valid) {
    brush.fillStyle = '#9eb96830';
    brush.fillRect(fromSelection, 0, toSelection - fromSelection, height);
  }
  for (let x = 0; x < width; x += 4) {
    const from = Math.floor(x * data.length / width);
    const to = Math.min(data.length, Math.floor((x + 4) * data.length / width) + 1);
    let peak = 0;
    for (let i = from; i < to; i += 5) peak = Math.max(peak, Math.abs(data[i]));
    const magnitude = Math.max(2, Math.sqrt(peak) * height * .44);
    brush.fillStyle = valid && x >= fromSelection && x <= toSelection ? '#e4edab' : '#8daa69';
    brush.fillRect(x, height * .5 - magnitude, 2.4, magnitude * 2);
  }
  if (valid) {
    brush.fillStyle = '#bad681';
    brush.fillRect(fromSelection, 0, 1.5, height);
    brush.fillRect(toSelection - 1.5, 0, 1.5, height);
  }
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
  ui.candidates.replaceChildren(...project.candidates.map((region, index) => {
    const item = button('', () => select(index));
    item.append(create('strong', region.label), create('small', `${region.start.toFixed(2)}–${region.end.toFixed(2)} s`));
    item.setAttribute('aria-pressed', index === selected);
    return item;
  }));
}

function renderPads() {
  ui.pads.replaceChildren(...project.pads.map((region, index) => {
    const item = create('div');
    item.className = 'pad';
    const name = index === 0 ? 'A' : 'B';
    const play = button('', () => action(() => playPad(index)));
    play.className = 'hit';
    play.setAttribute('aria-label', `演奏鼓垫 ${name}`);
    play.append(create('strong', name), create('small', region ? '▷ 触发采样' : '等待采样'));
    play.disabled = !region;
    const source = create('small', region ? `${asset.name} · ${region.start.toFixed(2)}–${region.end.toFixed(2)} 秒` : '空键位');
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
    const mute = button('', () => {
      track.mute = !track.mute;
      syncChannel(index, true);
    });
    slider.addEventListener('input', () => {
      track.gain = slider.valueAsNumber;
      syncChannel(index, true);
    });
    item.append(heading, meter, slider, create('output'), mute);
    return item;
  }));
  for (const index of project.tracks.keys()) syncChannel(index);
}

function syncChannel(index, updateTimeline = false) {
  const track = project.tracks[index];
  const channel = ui.channels.children[index];
  if (!channel) return;
  channel.querySelector('input').value = track.gain;
  channel.querySelector('output').textContent = `${Math.round(track.gain * 100)}%`;
  const mute = channel.querySelector('button');
  mute.textContent = track.mute ? '取消静音' : '静音';
  mute.setAttribute('aria-pressed', track.mute);
  channel.querySelector('.meter').dataset.playing = !!playing && !track.mute && track.gain > 0;
  if (!updateTimeline) return;
  const controls = ui.tracks.children[index].querySelector('.controls');
  controls.querySelector('input').value = track.gain;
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
}

function setPlaybackLabels(active) {
  ui.play.textContent = active ? '停止播放' : '播放时间线';
  ui['mix-preview'].textContent = active ? '停止试听' : '▷ 试听当前混音';
  for (const index of project.tracks.keys()) syncChannel(index);
}

async function preview(region) {
  if (!region) throw new Error('先分配一段原声');
  const audio = audioContext();
  await audio.resume();
  stopPlayback();
  playing = scheduleClip(audio, audio.destination, buffer, region, audio.currentTime);
  setPlaybackLabels(true);
  monitorPlayback(playing);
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
  status('正在录入四小节，跟随节拍点击鼓垫 A 或 B');
}

function monitorPlayback(source) {
  source.onended = () => {
    if (playing !== source) return;
    playing = null;
    setPlaybackLabels(false);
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
  const chunks = [];
  recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
  recorder.onerror = () => status('录音中断，请检查麦克风或导入文件', true);
  recorder.onstop = () => {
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
      status('录音已加入工程，可以试听和选段');
    });
  };
  try { recorder.start(); }
  catch (error) { recorder = null; stream.getTracks().forEach(track => track.stop()); throw error; }
  recordingTimer = setTimeout(stopRecording, 30_000);
  const started = performance.now();
  ui['record-time'].textContent = '00:00';
  recordClock = setInterval(() => {
    const seconds = Math.min(30, Math.floor((performance.now() - started) / 1000));
    ui['record-time'].textContent = `00:${String(seconds).padStart(2, '0')}`;
  }, 200);
  ui['record-label'].textContent = '停止录音';
  ui.record.setAttribute('aria-pressed', 'true');
  status('正在录音，最长 30 秒');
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
      const request = mode === 'save' ? store.add(query, [Date.now(), crypto.getRandomValues(new Uint32Array(4)).join('-')])
        : mode === 'list' ? store.getAllKeys() : store.get(query);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

async function refreshVersions() {
  const keys = await localProject('list');
  const versions = keys.filter(Array.isArray).reverse();
  if (keys.includes('current')) versions.push('current');
  const latest = create('option', '最近保存');
  latest.value = '';
  ui.versions.replaceChildren(latest, ...versions.map(key => {
    const label = Array.isArray(key) ? new Date(key[0]).toLocaleString('zh-CN', { hour12: false }) : '早期存档';
    const option = create('option', label);
    option.value = JSON.stringify(key);
    return option;
  }));
  ui['project-empty'].hidden = versions.length > 0;
  ui['version-list'].replaceChildren(...versions.map((key, index) => {
    const item = button('', () => {
      ui.versions.value = JSON.stringify(key);
      ui.restore.click();
    });
    item.append(create('span', ui.versions.options[index + 1].textContent), create('span', '重开 ↗'));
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
on('listen', () => preview({ start: 0, end: buffer.duration }));
on('preview', () => preview(range()));
on('demo', async () => { await loadAsset(demoWav(), '合成杯声示例.wav'); status('已载入合成杯声'); });
on('analyze', () => { generateCandidates(); status('已生成示例候选，可手动调整选区'); });
on('add', () => {
  const region = range();
  const label = selected < 0 ? `选区 ${project.candidates.length + 1}` : project.candidates[selected].label;
  if (selected < 0) selected = project.candidates.length;
  project.candidates[selected] = { ...region, label };
  select(selected);
  status('已保存选区');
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
  const rendered = await renderTimeline(buffer, captureProject());
  playing = scheduleClip(audio, audio.destination, rendered, { start: 0, end: rendered.duration }, audio.currentTime);
  setPlaybackLabels(true);
  monitorPlayback(playing);
}
on('play', playTimeline);
on('mix-preview', playTimeline);
on('preview-tail', async () => {
  const snapshot = captureProject();
  const audio = audioContext();
  await audio.resume();
  const rendered = await renderTimeline(buffer, snapshot);
  stopPlayback();
  playing = scheduleClip(audio, audio.destination, rendered, { start: Math.max(0, rendered.duration - 4), end: rendered.duration }, audio.currentTime);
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
  status(window.StudioHost ? '请选择 WAV 保存位置' : '已生成 WAV 下载');
});
on('save', async () => {
  await localProject('save', { asset, project: captureProject() });
  await refreshVersions();
  status('工程已保存到当前设备');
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
  if (!buffer || busy || recorder) return;
  pointer = wavePosition(event);
  ui.wave.setPointerCapture(event.pointerId);
});
ui.wave.addEventListener('pointermove', event => {
  if (pointer === null) return;
  const at = wavePosition(event);
  if (Math.abs(at - pointer) >= 0.01) setRange(Math.min(pointer, at), Math.max(pointer, at));
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) ui.wave.addEventListener(type, () => { pointer = null; });
window.addEventListener('pagehide', () => { stopRecording(); stopPlayback(); finishTake(); });
bindStudioUi(status);
action(async () => {
  await loadAsset(demoWav(), '合成杯声示例.wav');
  await refreshVersions();
  ui.status.hidden = true;
});
