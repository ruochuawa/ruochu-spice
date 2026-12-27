import { CIRCUITS, getCircuitById } from './circuits.js';
import { MnaCircuit } from './mna.js';
import { renderBode, renderSchematic, renderScope } from './renderer.js';
import { buildLabUrl, mountSuiteSwitcher, parseHandoffParams, showHandoffBanner } from './suite.js';

const $ = (id) => document.getElementById(id);

const schemCanvas = $('schem-canvas');
const scopeCanvas = $('scope-canvas');
const bodeCanvas = $('bode-canvas');

const SCOPE_LEN = 260;
const state = {
  circuitId: CIRCUITS[0].id,
  running: true,
  wave: CIRCUITS[0].defaultWave,
  showCurrent: true,
  params: {},
  sim: null,
  topology: null,
  acResult: null,
  phaseAcc: 0,
  ch1: new Float32Array(SCOPE_LEN),
  ch2: new Float32Array(SCOPE_LEN),
  chI: new Float32Array(SCOPE_LEN),
  writeIdx: 0,
};

const WAVE_LABELS = { square: '方波', sine: '正弦波', triangle: '三角波' };

function getOrdered(buf) {
  const out = new Float32Array(buf.length);
  for (let i = 0; i < buf.length; i++) {
    out[i] = buf[(state.writeIdx + i) % buf.length];
  }
  return out;
}

function buildParamMap(circuit) {
  const map = {};
  for (const p of circuit.params) {
    const key = `${p.id}_${p.field}`;
    const raw = state.params[key] ?? p.value;
    map[key] = raw * (p.scale || 1);
  }
  return map;
}

function refreshAc(circuit) {
  if (!circuit.acConfig?.enabled) {
    state.acResult = null;
    $('bode-meta').textContent = '非线性/自激';
    $('m-ac').textContent = '时域非线性';
    return;
  }
  const ac = state.sim.computeAcSweep(circuit.acConfig);
  state.acResult = ac;
  if (ac.cutoffHz) {
    const hz = ac.cutoffHz >= 1000 ? `${(ac.cutoffHz / 1000).toFixed(2)} kHz` : `${ac.cutoffHz.toFixed(0)} Hz`;
    $('bode-meta').textContent = `f-3dB ≈ ${hz}`;
    $('m-ac').textContent = `fc ≈ ${hz}`;
  } else {
    const pk = ac.peakFreq >= 1000 ? `${(ac.peakFreq / 1000).toFixed(2)} kHz` : `${ac.peakFreq.toFixed(0)} Hz`;
    $('bode-meta').textContent = `Gain ${ac.peakDb.toFixed(1)} dB`;
    $('m-ac').textContent = `${ac.peakDb.toFixed(1)} dB @ ${pk}`;
  }
}

function rebuildCircuit({ resetTime = true } = {}) {
  const circuit = getCircuitById(state.circuitId);
  const pMap = buildParamMap(circuit);
  const topo = circuit.build(pMap, state.wave);
  state.topology = topo;

  if (resetTime || !state.sim) {
    state.sim = new MnaCircuit(topo.components);
    state.sim.reset(circuit.initialVoltages || {});
    state.ch1.fill(0);
    state.ch2.fill(0);
    state.chI.fill(0);
    state.writeIdx = 0;
    // 预热一小段让画面打开就有波形
    for (let i = 0; i < 60; i++) stepAndRecord(circuit);
  } else {
    // 仅更新元件参数与激励源，保持当前电压状态平滑过渡
    for (const nextComp of topo.components) {
      const cur = state.sim.getComponent(nextComp.id);
      if (cur) Object.assign(cur, nextComp);
    }
  }
  refreshAc(circuit);
}

function stepAndRecord(circuit) {
  state.sim.step(circuit.dt);
  const vIn = state.sim.nodeVoltages.get(circuit.scopeNodes.in) || 0;
  const vOut = state.sim.nodeVoltages.get(circuit.scopeNodes.out) || 0;
  const cur = state.sim.branchCurrents.get(circuit.scopeNodes.currentId) || 0;
  state.ch1[state.writeIdx] = vIn;
  state.ch2[state.writeIdx] = vOut;
  state.chI[state.writeIdx] = cur;
  state.writeIdx = (state.writeIdx + 1) % SCOPE_LEN;
}

function renderParamSliders(circuit) {
  const box = $('param-sliders');
  box.innerHTML = '';
  for (const p of circuit.params) {
    const key = `${p.id}_${p.field}`;
    const curVal = state.params[key] ?? p.value;
    state.params[key] = curVal;

    const label = document.createElement('label');
    label.className = 'field';
    const header = document.createElement('span');
    const title = document.createTextNode(`${p.label} `);
    const strong = document.createElement('strong');
    strong.textContent = `${curVal} ${p.unit}`;
    header.append(title, strong);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(p.min);
    input.max = String(p.max);
    input.step = String(p.step);
    input.value = String(curVal);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      state.params[key] = v;
      strong.textContent = `${v} ${p.unit}`;
      rebuildCircuit({ resetTime: false });
      drawAll();
    });

    label.append(header, input);
    box.appendChild(label);
  }
}

function renderWaveButtons(circuit) {
  const box = $('wave-box');
  const row = $('wave-btns');
  row.innerHTML = '';
  if (!circuit.waveOptions || circuit.waveOptions.length === 0) {
    box.style.display = 'none';
    return;
  }
  box.style.display = '';
  for (const w of circuit.waveOptions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip' + (state.wave === w ? ' active' : '');
    btn.textContent = WAVE_LABELS[w] || w;
    btn.addEventListener('click', () => {
      state.wave = w;
      row.querySelectorAll('.chip').forEach((b) => b.classList.toggle('active', b === btn));
      rebuildCircuit({ resetTime: false });
    });
    row.appendChild(btn);
  }
}

function loadCircuit(id) {
  const circuit = getCircuitById(id);
  state.circuitId = circuit.id;
  state.wave = circuit.defaultWave;
  state.params = {};
  for (const p of circuit.params) {
    state.params[`${p.id}_${p.field}`] = p.value;
  }

  $('scene-title').textContent = circuit.name;
  $('scene-sub').textContent = ` · ${circuit.subtitle}`;
  document.querySelectorAll('#circuit-list .chip').forEach((b) => {
    b.classList.toggle('active', b.dataset.id === circuit.id);
  });

  renderWaveButtons(circuit);
  renderParamSliders(circuit);
  rebuildCircuit({ resetTime: true });
  drawAll();
}

function drawAll() {
  const circuit = getCircuitById(state.circuitId);
  renderSchematic(schemCanvas, state.topology, state.sim, state.phaseAcc);

  const ord1 = getOrdered(state.ch1);
  const ord2 = getOrdered(state.ch2);
  const ordI = getOrdered(state.chI);
  const labels = circuit.id === 'schmitt-osc' ? ['Vc', 'Vout'] : ['Vin', 'Vout'];
  renderScope(scopeCanvas, { ch1: ord1, ch2: ord2, chI: ordI, showCurrent: state.showCurrent, labels });
  renderBode(bodeCanvas, state.acResult);

  // 实时指标统计
  let minV = Infinity;
  let maxV = -Infinity;
  let sumV = 0;
  let maxI = 0;
  for (let i = 0; i < ord2.length; i++) {
    const v = ord2[i];
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
    sumV += v;
    const ai = Math.abs(ordI[i]);
    if (ai > maxI) maxI = ai;
  }
  $('m-vpp').textContent = `${(maxV - minV).toFixed(2)} V`;
  const vdc = sumV / ord2.length;
  $('m-vdc').textContent = `${vdc >= 0 ? '+' : ''}${vdc.toFixed(2)} V`;
  $('m-ipeak').textContent = `${(maxI * 1000).toFixed(2)} mA`;
  $('sim-time').textContent = `t = ${(state.sim.time * 1000).toFixed(2)} ms`;
}

// 初始化电路列表
const listEl = $('circuit-list');
for (const c of CIRCUITS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'chip';
  btn.dataset.id = c.id;
  btn.textContent = c.name;
  btn.addEventListener('click', () => loadCircuit(c.id));
  listEl.appendChild(btn);
}

$('btn-toggle').addEventListener('click', () => {
  state.running = !state.running;
  $('btn-toggle').textContent = state.running ? '暂停' : '继续';
});
$('btn-reset').addEventListener('click', () => {
  rebuildCircuit({ resetTime: true });
  drawAll();
});
$('btn-show-i').addEventListener('click', (e) => {
  state.showCurrent = !state.showCurrent;
  e.currentTarget.classList.toggle('active', state.showCurrent);
  drawAll();
});
$('btn-netlist').addEventListener('click', () => {
  const circuit = getCircuitById(state.circuitId);
  const text = state.sim.exportNetlist(circuit.name);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.download = `ruochu-spice-${circuit.id}.cir`;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('btn-png').addEventListener('click', () => {
  const a = document.createElement('a');
  a.download = `ruochu-spice-${state.circuitId}.png`;
  a.href = schemCanvas.toDataURL('image/png');
  a.click();
});

loadCircuit(CIRCUITS[0].id);

// 挂载 7 站统一导航与跨站联动
mountSuiteSwitcher(document.querySelector('.top-actions'), 'ruochu-spice');

$('btn-to-dsp').addEventListener('click', () => {
  const circuit = getCircuitById(state.circuitId);
  const fc = Math.round(state.acResult?.cutoffHz || state.acResult?.peakFreq || 500);
  const peakLinear = state.acResult && Number.isFinite(state.acResult.peakDb)
    ? Math.pow(10, Math.max(0, state.acResult.peakDb) / 20)
    : 0.707;
  const q = Math.max(0.5, Math.min(8, Number(peakLinear.toFixed(2))));
  const url = buildLabUrl('ruochu-dsp', {
    from: 'spice',
    fc,
    type: 'lowpass',
    q,
    label: `${circuit.name} (fc=${fc}Hz)`,
  });
  window.location.href = url;
});

const inbound = parseHandoffParams();
if (inbound.from === 'logic' || inbound.from === 'power') {
  const targetId = CIRCUITS.some((c) => c.id === inbound.circuit) ? inbound.circuit : 'rc-lowpass';
  loadCircuit(targetId);
  const circuit = getCircuitById(state.circuitId);
  const rawHz = Number(inbound.freq);
  if (Number.isFinite(rawHz) && rawHz > 0) {
    // 将总线的位速率/开关频率折算到 RC 沙盒方波可观区（100~3000 Hz），让用户立刻看到边沿被寄生 RC 拉圆
    const mappedHz = rawHz > 3000
      ? Math.max(300, Math.min(3000, Math.round(300 + Math.log10(rawHz / 1000) * 850)))
      : Math.max(100, Math.min(3000, Math.round(rawHz / 50) * 50));
    if (state.params.V1_freq !== undefined) {
      state.params.V1_freq = mappedHz;
      state.wave = 'square';
      renderWaveButtons(circuit);
      renderParamSliders(circuit);
      rebuildCircuit({ resetTime: true });
      drawAll();
    }
    const rawText = rawHz >= 1e6 ? `${(rawHz / 1e6).toFixed(2)} MHz` : rawHz >= 1e3 ? `${(rawHz / 1e3).toFixed(1)} kHz` : `${rawHz} Hz`;
    const note = rawHz > 3000 ? `（原频率 ${rawText} 已时间缩放至 ${mappedHz} Hz 观测边沿）` : `（方波频率 ${mappedHz} Hz）`;
    const fromName = inbound.from === 'power' ? '电力电子与开关电源沙盒' : '数字逻辑与总线工作台';
    showHandoffBanner(
      `已从 ${fromName} 导入：${inbound.label || inbound.proto || '方波激励'} ${note}`,
    );
  }
}

function tick() {
  if (state.running) {
    const circuit = getCircuitById(state.circuitId);
    for (let i = 0; i < circuit.stepsPerFrame; i++) {
      stepAndRecord(circuit);
    }
    state.phaseAcc += 0.018;
  }
  drawAll();
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
