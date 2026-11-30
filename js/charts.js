// Small line charts on a canvas. Each series is {t: [...], v: [...], color, dash}.
function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888'; }

function niceStep(range, n = 5) {
  const raw = range / n, p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
}

function fmt(v, step) {
  if (v === 0) return '0';
  const a = Math.abs(step);
  if (a >= 1e4 || a < 1e-3) return v.toExponential(0).replace('e+', 'e');
  const d = Math.max(0, -Math.floor(Math.log10(a)));
  return v.toFixed(d);
}

export function drawChart(canvas, series, { xLabel = '', yLabel = '', empty = 'Waiting for data' } = {}) {
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const mut = css('--mut'), line = css('--line');
  g.font = '11px system-ui, sans-serif';

  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of series) for (let i = 0; i < s.t.length; i++) {
    const v = s.v[i];
    if (!Number.isFinite(v)) continue;
    x0 = Math.min(x0, s.t[i]); x1 = Math.max(x1, s.t[i]);
    y0 = Math.min(y0, v); y1 = Math.max(y1, v);
  }
  if (!(x1 > x0)) { g.fillStyle = mut; g.fillText(empty, 10, H / 2); return; }
  if (y1 - y0 < 1e-300) { const c = y0; y0 = c - (Math.abs(c) || 1) * 0.1; y1 = c + (Math.abs(c) || 1) * 0.1; }
  const pad = (y1 - y0) * 0.08; y0 -= pad; y1 += pad;

  const L = 56, R = 8, T = 8, B = 30;
  const X = (t) => L + (t - x0) / (x1 - x0) * (W - L - R);
  const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);

  g.strokeStyle = line; g.lineWidth = 1; g.fillStyle = mut;
  const ys = niceStep(y1 - y0);
  g.textAlign = 'right'; g.textBaseline = 'middle';
  for (let v = Math.ceil(y0 / ys) * ys; v <= y1; v += ys) {
    const y = Math.round(Y(v)) + 0.5;
    g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke();
    g.fillText(fmt(v, ys), L - 5, y);
  }
  const xs = niceStep(x1 - x0);
  g.textAlign = 'center'; g.textBaseline = 'top';
  for (let t = Math.ceil(x0 / xs) * xs; t <= x1; t += xs) g.fillText(fmt(t, xs), X(t), H - B + 5);
  g.fillText(xLabel, (L + W - R) / 2, H - 13);
  g.save(); g.translate(11, (T + H - B) / 2); g.rotate(-Math.PI / 2); g.textBaseline = 'middle'; g.fillText(yLabel, 0, 0); g.restore();

  for (const s of series) {
    g.strokeStyle = s.color; g.lineWidth = s.width || 1.6;
    g.setLineDash(s.dash || []);
    g.beginPath();
    let started = false;
    for (let i = 0; i < s.t.length; i++) {
      const v = s.v[i];
      if (!Number.isFinite(v)) { started = false; continue; }
      const x = X(s.t[i]), y = Y(v);
      if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.setLineDash([]);
}
