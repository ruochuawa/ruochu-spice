// 实时模拟电路原理图动画渲染器 + 双通道示波器 + AC 扫频波特图

function voltageToColor(v, vScale = 10) {
  const t = Math.max(-1, Math.min(1, v / vScale));
  if (t >= 0) {
    // 0 -> 青灰，+ -> 琥珀金/暖橙
    const r = Math.round(100 + t * 155);
    const g = Math.round(145 + t * 55 - t * t * 35);
    const b = Math.round(180 - t * 145);
    return `rgb(${r},${g},${b})`;
  }
  const a = -t;
  // 0 -> 青灰，- -> 冰蓝/青蓝
  const r = Math.round(100 - a * 65);
  const g = Math.round(145 + a * 45);
  const b = Math.round(180 + a * 75);
  return `rgb(${r},${g},${b})`;
}

function drawGround(ctx, x, y) {
  ctx.save();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + 10);
  ctx.moveTo(x - 11, y + 10);
  ctx.lineTo(x + 11, y + 10);
  ctx.moveTo(x - 7, y + 15);
  ctx.lineTo(x + 7, y + 15);
  ctx.moveTo(x - 3, y + 20);
  ctx.lineTo(x + 3, y + 20);
  ctx.stroke();
  ctx.restore();
}

function drawParticles(ctx, x1, y1, x2, y2, current, phaseAcc) {
  const absI = Math.abs(current);
  if (absI < 1e-5) return;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 12) return;

  const count = Math.max(2, Math.min(8, Math.floor(len / 28)));
  const dir = current >= 0 ? 1 : -1;
  // 对数压缩速度，避免小电流不动、大电流过快
  const speed = Math.min(2.8, Math.log10(1 + absI * 600) * 1.15);
  const offset = (phaseAcc * speed * dir) % 1;

  ctx.save();
  ctx.fillStyle = current >= 0 ? '#fbbf24' : '#38bdf8';
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = 6;
  for (let i = 0; i < count; i++) {
    let frac = (i / count + offset) % 1;
    if (frac < 0) frac += 1;
    const px = x1 + dx * frac;
    const py = y1 + dy * frac;
    ctx.beginPath();
    ctx.arc(px, py, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawTwoTerminal(ctx, x1, y1, x2, y2, comp, v1, v2, current, phaseAcc, label) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  const c1 = voltageToColor(v1);
  const c2 = voltageToColor(v2);

  // 电流粒子沿整段支路流动
  drawParticles(ctx, x1, y1, x2, y2, current, phaseAcc);

  ctx.save();
  ctx.translate(x1, y1);
  ctx.rotate(ang);

  const halfBody = comp.type === 'V' ? 18 : comp.type === 'C' ? 7 : comp.type === 'D' ? 11 : 22;
  const mid = len / 2;

  // 左引线
  ctx.strokeStyle = c1;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(mid - halfBody, 0);
  ctx.stroke();

  // 右引线
  ctx.strokeStyle = c2;
  ctx.beginPath();
  ctx.moveTo(mid + halfBody, 0);
  ctx.lineTo(len, 0);
  ctx.stroke();

  // 元件本体
  ctx.strokeStyle = '#e2e8f0';
  ctx.fillStyle = '#0c1726';
  ctx.lineWidth = 2;

  if (comp.type === 'R') {
    ctx.beginPath();
    ctx.moveTo(mid - halfBody, 0);
    const zig = 6;
    const step = (halfBody * 2) / zig;
    for (let i = 0; i < zig; i++) {
      const px = mid - halfBody + step * (i + 0.5);
      const py = i % 2 === 0 ? -7 : 7;
      ctx.lineTo(px, py);
    }
    ctx.lineTo(mid + halfBody, 0);
    ctx.stroke();
  } else if (comp.type === 'C') {
    ctx.beginPath();
    ctx.moveTo(mid - halfBody, -13);
    ctx.lineTo(mid - halfBody, 13);
    ctx.moveTo(mid + halfBody, -13);
    ctx.lineTo(mid + halfBody, 13);
    ctx.stroke();
  } else if (comp.type === 'L') {
    ctx.beginPath();
    const coils = 4;
    const r = halfBody / coils;
    for (let i = 0; i < coils; i++) {
      const cx = mid - halfBody + r * (2 * i + 1);
      ctx.arc(cx, 0, r, Math.PI, 0, false);
    }
    ctx.stroke();
  } else if (comp.type === 'V') {
    ctx.beginPath();
    ctx.arc(mid, 0, halfBody, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.stroke();
    // 正弦或 +/- 标志
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = -8; i <= 8; i++) {
      const sx = mid + i;
      const sy = Math.sin((i / 8) * Math.PI) * 6;
      if (i === -8) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  } else if (comp.type === 'D') {
    const conducting = current > 5e-4;
    ctx.fillStyle = conducting ? 'rgba(52, 211, 153, 0.45)' : 'rgba(148, 163, 184, 0.12)';
    ctx.strokeStyle = conducting ? '#34d399' : '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(mid - halfBody, -10);
    ctx.lineTo(mid - halfBody, 10);
    ctx.lineTo(mid + halfBody, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mid + halfBody, -10);
    ctx.lineTo(mid + halfBody, 10);
    ctx.stroke();
  }

  ctx.restore();

  // 标签放在水平正向位置，避免旋转倒置
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const isVert = Math.abs(dy) > Math.abs(dx);
  ctx.save();
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 11px ui-monospace, monospace';
  ctx.textAlign = isVert ? 'left' : 'center';
  ctx.fillText(label, isVert ? mx + 18 : mx, isVert ? my + 4 : my - 15);
  ctx.restore();
}

function drawOpamp(ctx, el, nodes, vMap) {
  const { x, y } = el;
  const vpPt = nodes[el.vp];
  const vnPt = nodes[el.vn];
  const outPt = nodes[el.out];

  // 连接线
  ctx.save();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = voltageToColor(vMap.get(vpPt.node || el.vp) || 0);
  ctx.beginPath();
  ctx.moveTo(vpPt.x, vpPt.y);
  ctx.lineTo(x - 32, y + 14);
  ctx.stroke();

  ctx.strokeStyle = voltageToColor(vMap.get(vnPt.node || el.vn) || 0);
  ctx.beginPath();
  ctx.moveTo(vnPt.x, vnPt.y);
  ctx.lineTo(x - 32, y - 14);
  ctx.stroke();

  ctx.strokeStyle = voltageToColor(vMap.get(outPt.node || el.out) || 0);
  ctx.beginPath();
  ctx.moveTo(x + 36, y);
  ctx.lineTo(outPt.x, outPt.y);
  ctx.stroke();

  // 三角体
  ctx.fillStyle = '#0e1d30';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x - 32, y - 30);
  ctx.lineTo(x - 32, y + 30);
  ctx.lineTo(x + 36, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 13px monospace';
  ctx.fillText('−', x - 24, y - 9);
  ctx.fillText('+', x - 24, y + 18);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 11px monospace';
  ctx.fillText(el.label || 'U1', x - 8, y + 4);
  ctx.restore();
}

export function renderSchematic(canvas, topology, sim, phaseAcc) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // 暗色网格底板
  ctx.fillStyle = '#07111e';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(120, 165, 220, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 20; gx < w; gx += 25) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
  }
  for (let gy = 20; gy < h; gy += 25) {
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
  }
  ctx.stroke();

  const sx = w / 600;
  const sy = h / 320;
  ctx.save();
  ctx.scale(sx, sy);

  const { nodes, elements, wires = [], grounds = [] } = topology;
  const vMap = sim.nodeVoltages;
  const iMap = sim.branchCurrents;

  // 1. 导线与电流粒子
  for (const wire of wires) {
    const p1 = nodes[wire.from];
    const p2 = nodes[wire.to];
    const v = vMap.get(wire.node) || 0;
    ctx.strokeStyle = voltageToColor(v);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    if (wire.currentId) {
      const cur = (iMap.get(wire.currentId) || 0) * (wire.sign || 1);
      drawParticles(ctx, p1.x, p1.y, p2.x, p2.y, cur, phaseAcc);
    }
  }

  // 2. 元件符号
  for (const el of elements) {
    const comp = sim.getComponent(el.id);
    if (!comp) continue;
    if (comp.type === 'OPAMP') {
      drawOpamp(ctx, el, nodes, vMap);
    } else {
      const p1 = nodes[el.from];
      const p2 = nodes[el.to];
      const n1 = p1.node || el.from;
      const n2 = p2.node || el.to;
      const v1 = vMap.get(n1) || 0;
      const v2 = vMap.get(n2) || 0;
      // 保持粒子方向与实际支路电流方向一致
      const rawI = iMap.get(el.id) || 0;
      const sign = comp.n1 === n1 ? 1 : -1;
      drawTwoTerminal(ctx, p1.x, p1.y, p2.x, p2.y, comp, v1, v2, rawI * sign, phaseAcc, el.label || el.id);
    }
  }

  // 3. 接地符号
  for (const gKey of grounds) {
    const gp = nodes[gKey];
    if (gp) drawGround(ctx, gp.x, gp.y);
  }

  // 4. 节点圆点与实时电压徽标
  for (const [key, pt] of Object.entries(nodes)) {
    const nodeName = pt.node || key;
    const v = vMap.get(nodeName) || 0;
    ctx.fillStyle = voltageToColor(v);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
    ctx.fill();

    if (pt.label) {
      const text = `${pt.label} ${v >= 0 ? '+' : ''}${v.toFixed(2)}V`;
      ctx.font = '600 11px ui-monospace, monospace';
      const tw = ctx.measureText(text).width + 10;
      const bx = Math.max(8, Math.min(592 - tw, pt.x - tw / 2));
      const by = pt.y - 30;
      ctx.fillStyle = 'rgba(6, 13, 23, 0.85)';
      ctx.strokeStyle = 'rgba(120, 165, 220, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(text, bx + 5, by + 13);
    }
  }

  ctx.restore();
}

export function renderScope(canvas, { ch1, ch2, chI, showCurrent = true, labels = ['Vin', 'Vout'] }) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#07111e';
  ctx.fillRect(0, 0, w, h);

  // 网格
  ctx.strokeStyle = 'rgba(120, 165, 220, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < 4; i++) {
    const y = (h * i) / 4;
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  for (let i = 1; i < 6; i++) {
    const x = (w * i) / 6;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  ctx.stroke();

  // 零线
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  let vPeak = 1.0;
  for (let i = 0; i < ch1.length; i++) {
    const a = Math.max(Math.abs(ch1[i]), Math.abs(ch2[i]));
    if (a > vPeak) vPeak = a;
  }
  const vScale = vPeak * 1.18;

  const drawTrace = (arr, color, scale, width = 2) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i < arr.length; i++) {
      const x = (i / (arr.length - 1)) * w;
      const y = h / 2 - (arr[i] / scale) * (h * 0.43);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  if (showCurrent && chI) {
    let iPeak = 1e-4;
    for (let i = 0; i < chI.length; i++) {
      const a = Math.abs(chI[i]);
      if (a > iPeak) iPeak = a;
    }
    drawTrace(chI, 'rgba(52, 211, 153, 0.72)', iPeak * 1.25, 1.5);
  }
  drawTrace(ch1, '#fbbf24', vScale, 1.8);
  drawTrace(ch2, '#38bdf8', vScale, 2.2);

  ctx.font = '11px ui-monospace, monospace';
  ctx.fillStyle = '#fbbf24';
  ctx.fillText(labels[0], 8, 15);
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(labels[1], 68, 15);
  if (showCurrent) {
    ctx.fillStyle = '#34d399';
    ctx.fillText('I(t)', 132, 15);
  }
  ctx.fillStyle = '#8ca3bf';
  ctx.textAlign = 'right';
  ctx.fillText(`±${vPeak.toFixed(1)} V`, w - 8, 15);
  ctx.textAlign = 'left';
}

export function renderBode(canvas, acResult) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#07111e';
  ctx.fillRect(0, 0, w, h);

  if (!acResult) {
    ctx.fillStyle = '#64748b';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('当前为非线性/自激电路，请观察左侧时域波形', w / 2, h / 2 + 4);
    ctx.textAlign = 'left';
    return;
  }

  const { freqs, magDb, phaseDeg, cutoffHz } = acResult;
  const padL = 32;
  const padR = 10;
  const padT = 16;
  const padB = 20;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const midY = padT + ph * 0.56;

  // 网格
  ctx.strokeStyle = 'rgba(120, 165, 220, 0.14)';
  ctx.lineWidth = 1;
  ctx.strokeRect(padL, padT, pw, ph);
  ctx.beginPath();
  ctx.moveTo(padL, midY);
  ctx.lineTo(padL + pw, midY);
  ctx.stroke();

  const logMin = Math.log10(freqs[0]);
  const logMax = Math.log10(freqs[freqs.length - 1]);
  const xOf = (f) => padL + ((Math.log10(f) - logMin) / (logMax - logMin)) * pw;

  // 幅频范围自动适配
  let maxDb = 6;
  let minDb = -40;
  for (const m of magDb) {
    if (m + 4 > maxDb) maxDb = Math.ceil((m + 4) / 10) * 10;
    if (m - 4 < minDb) minDb = Math.max(-60, Math.floor((m - 4) / 10) * 10);
  }
  const yMag = (db) => padT + ((maxDb - Math.max(minDb, Math.min(maxDb, db))) / (maxDb - minDb)) * (midY - padT - 4);
  const yPh = (deg) => midY + 4 + ((180 - deg) / 360) * (padT + ph - midY - 6);

  // 幅频曲线
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < freqs.length; i++) {
    const x = xOf(freqs[i]);
    const y = yMag(magDb[i]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // 相频曲线
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < freqs.length; i++) {
    const x = xOf(freqs[i]);
    const y = yPh(phaseDeg[i]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // -3dB 截止点标记
  if (cutoffHz && cutoffHz >= freqs[0] && cutoffHz <= freqs[freqs.length - 1]) {
    const cx = xOf(cutoffHz);
    ctx.save();
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cx, padT);
    ctx.lineTo(cx, padT + ph);
    ctx.stroke();
    ctx.restore();
  }

  ctx.font = '10px ui-monospace, monospace';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('dB', 6, padT + 10);
  ctx.fillStyle = '#fbbf24';
  ctx.fillText('deg', 4, midY + 14);
  ctx.fillStyle = '#8ca3bf';
  ctx.fillText(`${Math.round(freqs[0])}Hz`, padL, h - 5);
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(freqs[freqs.length - 1] / 1000)}kHz`, padL + pw, h - 5);
  ctx.textAlign = 'left';
}
