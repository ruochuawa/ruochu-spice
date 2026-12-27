import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CIRCUITS, getCircuitById } from '../src/circuits.js';
import { MnaCircuit } from '../src/mna.js';

test('电阻分压直流稳态精度与基尔霍夫电流守恒', () => {
  const sim = new MnaCircuit([
    { id: 'V1', type: 'V', n1: 'in', n2: 'gnd', wave: 'dc', dc: 12 },
    { id: 'R1', type: 'R', n1: 'in', n2: 'out', value: 2000 },
    { id: 'R2', type: 'R', n1: 'out', n2: 'gnd', value: 4000 },
  ]);
  sim.step(1e-4);
  const vOut = sim.nodeVoltages.get('out');
  assert.ok(Math.abs(vOut - 8.0) < 1e-6, `分压应为 8.0 V，实测 ${vOut}`);
  const i1 = sim.branchCurrents.get('R1');
  const i2 = sim.branchCurrents.get('R2');
  assert.ok(Math.abs(i1 - 0.002) < 1e-7 && Math.abs(i1 - i2) < 1e-7);
});

test('RC 一阶阶跃充放电时间常数 τ = R*C 与 AC -3dB 截止频率', () => {
  const R = 1000;
  const C = 1e-6; // tau = 1ms, fc = 1/(2*pi*RC) ≈ 159.15 Hz
  const sim = new MnaCircuit([
    { id: 'V1', type: 'V', n1: 'in', n2: 'gnd', wave: 'dc', dc: 10 },
    { id: 'R1', type: 'R', n1: 'in', n2: 'out', value: R },
    { id: 'C1', type: 'C', n1: 'out', n2: 'gnd', value: C },
  ]);
  const dt = 1e-5;
  for (let i = 0; i < 100; i++) sim.step(dt); // t = 1ms = 1*tau
  const vTau = sim.nodeVoltages.get('out');
  const expected = 10 * (1 - Math.exp(-1)); // 6.321 V
  assert.ok(Math.abs(vTau - expected) < 0.06, `t=τ 时电容电压应接近 ${expected.toFixed(3)}V，实测 ${vTau.toFixed(3)}V`);

  const ac = sim.computeAcSweep({ sourceId: 'V1', outNode: 'out', fStart: 10, fStop: 1e4, points: 120 });
  const fcTheory = 1 / (2 * Math.PI * R * C);
  assert.ok(Math.abs(ac.cutoffHz - fcTheory) / fcTheory < 0.03, `实测 fc=${ac.cutoffHz}Hz 应接近 ${fcTheory.toFixed(1)}Hz`);
});

test('RLC 欠阻尼阶跃响应产生明显超调，且 AC 扫频在 f0 处出现谐振峰', () => {
  const R = 30;
  const L = 20e-3;
  const C = 0.5e-6; // f0 = 1/(2*pi*sqrt(LC)) ≈ 1591.5 Hz
  const sim = new MnaCircuit([
    { id: 'V1', type: 'V', n1: 'in', n2: 'gnd', wave: 'dc', dc: 5 },
    { id: 'R1', type: 'R', n1: 'in', n2: 'm', value: R },
    { id: 'L1', type: 'L', n1: 'm', n2: 'out', value: L },
    { id: 'C1', type: 'C', n1: 'out', n2: 'gnd', value: C },
  ]);
  let peak = 0;
  for (let i = 0; i < 400; i++) {
    sim.step(5e-6);
    peak = Math.max(peak, sim.nodeVoltages.get('out'));
  }
  assert.ok(peak > 7.5, `欠阻尼 RLC 阶跃峰值应显著超过 5V 产生超调，实测 ${peak.toFixed(2)}V`);

  const ac = sim.computeAcSweep({ sourceId: 'V1', outNode: 'out', fStart: 100, fStop: 2e4, points: 140 });
  const f0 = 1 / (2 * Math.PI * Math.sqrt(L * C));
  assert.ok(ac.peakDb > 10, `谐振峰增益应大于 10 dB，实测 ${ac.peakDb.toFixed(2)} dB`);
  assert.ok(Math.abs(ac.peakFreq - f0) / f0 < 0.08, `谐振峰频率 ${ac.peakFreq.toFixed(0)}Hz 应接近 ${f0.toFixed(0)}Hz`);
});

test('非线性桥式整流与电容滤波输出正向直流电压且高于零', () => {
  const preset = getCircuitById('bridge-rectifier');
  const p = {};
  for (const item of preset.params) p[`${item.id}_${item.field}`] = item.value * (item.scale || 1);
  const topo = preset.build(p);
  const sim = new MnaCircuit(topo.components);

  let minSteady = Infinity;
  let maxSteady = -Infinity;
  for (let i = 0; i < 500; i++) {
    sim.step(preset.dt);
    if (i > 300) {
      const v = sim.nodeVoltages.get('out');
      minSteady = Math.min(minSteady, v);
      maxSteady = Math.max(maxSteady, v);
    }
  }
  assert.ok(minSteady > 4.0 && maxSteady < 9.0, `稳态整流输出应在 4V~9V 之间，实测 [${minSteady.toFixed(2)}, ${maxSteady.toFixed(2)}]`);
});

test('反相运放实现 -Rf/Rin 精确增益并在大输入下受 ±12V 供电轨限幅', () => {
  const sim = new MnaCircuit([
    { id: 'V1', type: 'V', n1: 'in', n2: 'gnd', wave: 'dc', dc: 2.0 },
    { id: 'Rin', type: 'R', n1: 'in', n2: 'inv', value: 4000 },
    { id: 'Rf', type: 'R', n1: 'inv', n2: 'out', value: 12000 },
    { id: 'U1', type: 'OPAMP', vp: 'gnd', vn: 'inv', out: 'out', rail: 12, aol: 2e4, rout: 50 },
  ]);
  sim.step(1e-4);
  const vLin = sim.nodeVoltages.get('out');
  assert.ok(Math.abs(vLin - -6.0) < 0.05, `线性区输出应为 -6.0V，实测 ${vLin.toFixed(3)}V`);

  // 输入增大到 6V，理论 -18V 应被 ±12V 供电轨限幅
  sim.getComponent('V1').dc = 6.0;
  sim.step(1e-4);
  const vSat = sim.nodeVoltages.get('out');
  assert.ok(vSat <= -11.5 && vSat >= -12.1, `饱和削顶输出应接近 -12V，实测 ${vSat.toFixed(3)}V`);
});

test('滞回弛张振荡器自激翻转，且全部 6 套预设求解无 NaN 并可导出网表', () => {
  const osc = getCircuitById('schmitt-osc');
  const op = {};
  for (const item of osc.params) op[`${item.id}_${item.field}`] = item.value * (item.scale || 1);
  const oscSim = new MnaCircuit(osc.build(op).components);
  oscSim.reset(osc.initialVoltages);
  let sawPos = false;
  let sawNeg = false;
  for (let i = 0; i < 400; i++) {
    oscSim.step(osc.dt);
    const vo = oscSim.nodeVoltages.get('out');
    if (vo > 5) sawPos = true;
    if (vo < -5) sawNeg = true;
  }
  assert.ok(sawPos && sawNeg, '滞回弛张振荡器应在正负供电轨之间完成自激翻转');

  for (const preset of CIRCUITS) {
    const pm = {};
    for (const item of preset.params) pm[`${item.id}_${item.field}`] = item.value * (item.scale || 1);
    const sim = new MnaCircuit(preset.build(pm, preset.defaultWave).components);
    sim.reset(preset.initialVoltages || {});
    for (let i = 0; i < 30; i++) sim.step(preset.dt);
    for (const v of sim.nodeVoltages.values()) {
      assert.ok(Number.isFinite(v), `预设 ${preset.id} 出现非有限节点电压`);
    }
    const netlist = sim.exportNetlist(preset.name);
    assert.ok(netlist.startsWith('* ') && netlist.endsWith('.END'));
  }
});
