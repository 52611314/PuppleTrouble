const exportRate = 44100;

export function makeWav(buffer) {
  const samples = buffer.getChannelData(0);
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  function text(offset, value) {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  }
  text(0, 'RIFF');
  view.setUint32(4, bytes.byteLength - 8, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, value * (value < 0 ? 32768 : 32767), true);
  }
  return new Blob([bytes], { type: 'audio/wav' });
}

export function demoWav() {
  const buffer = new AudioBuffer({ length: 4 * exportRate, sampleRate: exportRate });
  const samples = buffer.getChannelData(0);
  for (const [index, start] of [0.15, 1.35, 2.55].entries()) {
    for (let frame = 0; frame < exportRate * 0.65; frame++) {
      const t = frame / exportRate;
      const resonance = Math.sin(2 * Math.PI * (580 + index * 170) * t);
      const overtones = 0.27 * Math.sin(2 * Math.PI * (1272 + index * 105) * t);
      samples[Math.floor(start * exportRate) + frame] += 0.53 * (resonance + overtones) * Math.exp(-t * 12);
    }
  }
  return makeWav(buffer);
}

export function scheduleClip(context, target, buffer, region, at) {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(target);
  source.start(at, region.start, region.end - region.start);
  return source;
}

export async function renderTimeline(buffer, project, onTracks) {
  const beat = 60 / project.bpm;
  const events = [];
  for (const [trackIndex, track] of project.tracks.entries()) {
    if (track.mute || track.gain <= 0) continue;
    for (const [step, enabled] of track.steps.entries()) {
      if (!enabled) continue;
      const region = trackIndex === 0 ? project.pads[track.hits?.[step] ?? track.pad] : null;
      if (trackIndex === 0 && !region) continue;
      events.push({ trackIndex, at: step * beat, duration: region ? region.end - region.start : 0.22, gain: track.gain, region });
    }
  }
  if (!events.length) throw new Error('先开启一个有声音的拍位');
  const last = Math.max(...events.map(event => event.at + event.duration));
  const duration = project.tail ? Math.max(beat * 16, last) : beat * 16;
  // Preview renders a mono bus per track. Export keeps the original mono path.
  const count = onTracks ? project.tracks.length : 1;
  const context = new OfflineAudioContext(count, Math.ceil(duration * exportRate), exportRate);
  const buses = onTracks && context.createChannelMerger(count);
  if (buses) buses.connect(context.destination);
  for (const event of events) {
    const gain = context.createGain();
    gain.gain.value = event.gain * 0.75;
    if (buses) gain.connect(buses, 0, event.trackIndex);
    else gain.connect(context.destination);
    if (event.region) {
      scheduleClip(context, gain, buffer, event.region, event.at);
    } else {
      const oscillator = context.createOscillator();
      oscillator.type = 'triangle';
      oscillator.frequency.value = 110;
      oscillator.connect(gain);
      gain.gain.setValueAtTime(event.gain * 0.22, event.at);
      gain.gain.exponentialRampToValueAtTime(0.0001, event.at + event.duration);
      oscillator.start(event.at);
      oscillator.stop(event.at + event.duration);
    }
  }
  const rendered = await context.startRendering();
  if (!buses) return rendered;
  const mix = context.createBuffer(1, rendered.length, exportRate);
  const samples = mix.getChannelData(0);
  for (let i = 0; i < count; i++) {
    const track = rendered.getChannelData(i);
    for (let frame = 0; frame < samples.length; frame++) samples[frame] += track[frame];
  }
  onTracks(rendered);
  return mix;
}
