// Keep mouse and keyboard range behaviour native. On touch, adjust from the
// current setting instead of jumping to the point where the finger landed.
const boundRanges = new WeakSet();
export function bindTouchRange(input) {
  if (boundRanges.has(input)) return;
  boundRanges.add(input);
  // WebView also seeks on touchstart, even after pointerdown was handled.
  input.addEventListener('touchstart', event => {
    if (event.cancelable) event.preventDefault();
  }, { passive: false });
  let drag;
  input.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !event.isPrimary || drag) return;
    event.preventDefault();
    const vertical = !!input.closest('.channel-strip');
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY, vertical,
      value: input.valueAsNumber, length: vertical ? input.clientHeight : input.clientWidth,
    };
    input.setPointerCapture(event.pointerId);
  });
  input.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = drag.y - event.clientY;
    const distance = drag.vertical ? dy : dx;
    if (!drag.started && (Math.abs(distance) < 6 || Math.abs(distance) < Math.abs(drag.vertical ? dx : dy))) return;
    drag.started = true;
    const span = Number(input.max || 100) - Number(input.min);
    const travel = Math.max(0, Math.abs(distance) - 6);
    const factor = .55 + .45 * Math.min(1, travel / Math.max(60, drag.length * .6));
    const previous = input.value;
    input.value = drag.value + Math.sign(distance) * travel * factor * span / Math.max(60, drag.length - 16);
    if (input.value !== previous) input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  input.addEventListener('lostpointercapture', event => {
    if (drag?.id !== event.pointerId) return;
    const changed = input.valueAsNumber !== drag.value;
    drag = null;
    if (changed) input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

// Sample the exact rendered stems against the playback clock, including silent gaps.
export function showLevels(stems, clock, started, meters, offset = 0) {
  const tracks = meters.map((_, i) => stems.getChannelData(i));
  const rate = stems.sampleRate;
  let frame,
    last = -1;
  const scale = (value) => Math.max(0, Math.min(1, 1 + Math.log10(Math.max(1e-4, value)) / 3));
  function update() {
    frame = requestAnimationFrame(update);
    if (document.body.dataset.route !== 'mixer') return;
    const time = clock.currentTime - started;
    if (time - last < 0.03) return;
    last = time;
    const end = Math.min(stems.length, Math.floor((time + offset) * rate));
    const start = Math.max(Math.floor(offset * rate), end - Math.floor(rate * 0.06));
    tracks.forEach((samples, i) => {
      let peak = 0,
        sum = 0;
      for (let n = start; n < end; n++) {
        peak = Math.max(peak, Math.abs(samples[n]));
        sum += samples[n] * samples[n];
      }
      meters[i].style.setProperty('--peak', scale(peak));
      meters[i].style.setProperty('--rms', scale(Math.sqrt(sum / Math.max(1, end - start))));
    });
  }
  update();
  return () => {
    cancelAnimationFrame(frame);
    for (const meter of meters) {
      meter.style.removeProperty('--peak');
      meter.style.removeProperty('--rms');
    }
  };
}

export function monitorInput(audio, stream, canvas, button) {
  const source = audio.createMediaStreamSource(stream);
  const analyser = audio.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser); // Never feed microphone input to the speakers.
  const data = new Float32Array(analyser.fftSize);
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const levels = [];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  canvas.hidden = false;
  let frame,
    last = -100;
  function update(t) {
    frame = requestAnimationFrame(update);
    if (t - last < 50) return;
    last = t;
    analyser.getFloatTimeDomainData(data);
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v));
    levels.push(Math.min(1, Math.sqrt(peak)));
    if (levels.length > 135) levels.shift();
    if (document.body.dataset.route !== 'recording') return;
    if (!reduced.matches)
      button.style.setProperty('--mic-radius', Math.round(Math.sqrt(peak) * 21) + 'px');
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#bc3657';
    levels.forEach((v, i) => {
      const h = Math.max(3, v * (height - 12));
      ctx.fillRect(i * 8, (height - h) / 2, 5, h);
    });
  }
  frame = requestAnimationFrame(update);
  return () => {
    cancelAnimationFrame(frame);
    button.style.removeProperty('--mic-radius');
    source.disconnect();
    analyser.disconnect();
    canvas.hidden = true;
    ctx.clearRect(0, 0, width, height);
  };
}
