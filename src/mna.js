// 改进节点分析法（MNA）实时模拟电路瞬态与 AC 小信号求解器
// 支持元件：V（独立电压源）、R（电阻）、C（电容）、L（电感）、D（Shockley 非线性二极管）、OPAMP（带供电轨限幅运放）

const GMIN = 1e-12; // SPICE 标准最小漏电导，防止浮空节点奇异矩阵

// 实数线性方程组求解（列主元高斯消元）
export function solveRealLinear(A, b) {
  const n = b.length;
  const M = new Float64Array(n * n);
  const rhs = new Float64Array(n);
  for (let i = 0; i < n * n; i++) M[i] = A[i];
  for (let i = 0; i < n; i++) rhs[i] = b[i];

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col * n + col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r * n + col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-18) {
      M[col * n + col] = 1e-12;
      continue;
    }
    if (pivotRow !== col) {
      for (let c = col; c < n; c++) {
        const tmp = M[col * n + c];
        M[col * n + c] = M[pivotRow * n + c];
        M[pivotRow * n + c] = tmp;
      }
      const tmpB = rhs[col];
      rhs[col] = rhs[pivotRow];
      rhs[pivotRow] = tmpB;
    }
    const diag = M[col * n + col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r * n + col] / diag;
      if (factor === 0) continue;
      M[r * n + col] = 0;
      for (let c = col + 1; c < n; c++) {
        M[r * n + c] -= factor * M[col * n + c];
      }
      rhs[r] -= factor * rhs[col];
    }
  }

  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sum = rhs[r];
    for (let c = r + 1; c < n; c++) {
      sum -= M[r * n + c] * x[c];
    }
    const diag = M[r * n + r];
    x[r] = Math.abs(diag) < 1e-18 ? 0 : sum / diag;
  }
  return x;
}

// 复数线性方程组求解（用于 AC 小信号频响扫频）
function solveComplexLinear(Ar, Ai, br, bi, n) {
  const mr = new Float64Array(Ar);
  const mi = new Float64Array(Ai);
  const rr = new Float64Array(br);
  const ri = new Float64Array(bi);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxMag = mr[col * n + col] ** 2 + mi[col * n + col] ** 2;
    for (let r = col + 1; r < n; r++) {
      const mag = mr[r * n + col] ** 2 + mi[r * n + col] ** 2;
      if (mag > maxMag) {
        maxMag = mag;
        pivotRow = r;
      }
    }
    if (maxMag < 1e-30) {
      mr[col * n + col] = 1e-12;
      continue;
    }
    if (pivotRow !== col) {
      for (let c = col; c < n; c++) {
        const tr = mr[col * n + c];
        const ti = mi[col * n + c];
        mr[col * n + c] = mr[pivotRow * n + c];
        mi[col * n + c] = mi[pivotRow * n + c];
        mr[pivotRow * n + c] = tr;
        mi[pivotRow * n + c] = ti;
      }
      const tbr = rr[col];
      const tbi = ri[col];
      rr[col] = rr[pivotRow];
      ri[col] = ri[pivotRow];
      rr[pivotRow] = tbr;
      ri[pivotRow] = tbi;
    }

    const dr = mr[col * n + col];
    const di = mi[col * n + col];
    const dMag = dr * dr + di * di;

    for (let r = col + 1; r < n; r++) {
      const nr = mr[r * n + col];
      const ni = mi[r * n + col];
      if (nr === 0 && ni === 0) continue;
      // factor = (nr + j ni) / (dr + j di)
      const fr = (nr * dr + ni * di) / dMag;
      const fi = (ni * dr - nr * di) / dMag;
      mr[r * n + col] = 0;
      mi[r * n + col] = 0;
      for (let c = col + 1; c < n; c++) {
        const pr = mr[col * n + c];
        const pi = mi[col * n + c];
        mr[r * n + c] -= fr * pr - fi * pi;
        mi[r * n + c] -= fr * pi + fi * pr;
      }
      rr[r] -= fr * rr[col] - fi * ri[col];
      ri[r] -= fr * ri[col] + fi * rr[col];
    }
  }

  const xr = new Float64Array(n);
  const xi = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sr = rr[r];
    let si = ri[r];
    for (let c = r + 1; c < n; c++) {
      const ar = mr[r * n + c];
      const ai = mi[r * n + c];
      sr -= ar * xr[c] - ai * xi[c];
      si -= ar * xi[c] + ai * xr[c];
    }
    const dr = mr[r * n + r];
    const di = mi[r * n + r];
    const dMag = dr * dr + di * di;
    if (dMag < 1e-30) {
      xr[r] = 0;
      xi[r] = 0;
    } else {
      xr[r] = (sr * dr + si * di) / dMag;
      xi[r] = (si * dr - sr * di) / dMag;
    }
  }
  return { xr, xi };
}

export function evalSourceWaveform(comp, t) {
  const dc = Number(comp.dc || 0);
  const amp = Number(comp.amp || 0);
  const freq = Number(comp.freq || 0);
  const phase = Number(comp.phase || 0);
  const wave = comp.wave || 'dc';
  if (wave === 'dc' || amp === 0 || freq <= 0) return dc;
  const cyc = freq * t + phase / (2 * Math.PI);
  const frac = cyc - Math.floor(cyc);
  if (wave === 'sine') return dc + amp * Math.sin(2 * Math.PI * cyc);
  if (wave === 'square') return dc + (frac < 0.5 ? amp : -amp);
  if (wave === 'triangle') {
    const tri = frac < 0.25 ? 4 * frac : frac < 0.75 ? 2 - 4 * frac : 4 * frac - 4;
    return dc + amp * tri;
  }
  return dc;
}

export class MnaCircuit {
  constructor(components = []) {
    this.time = 0;
    this.components = [];
    this.nodeIndex = new Map(); // nodeName -> 0..(numNodes-1), 'gnd' -> -1
    this.nodeNames = [];
    this.vSourceIndices = new Map(); // compId -> extra variable offset
    this.inductorIndices = new Map();
    this.nodeVoltages = new Map();
    this.branchCurrents = new Map();
    this.capPrevV = new Map();
    this.indPrevI = new Map();
    this.lastSolution = null;
    this.setComponents(components);
  }

  setComponents(components) {
    this.components = components.map((c) => ({ ...c }));
    this.nodeIndex.clear();
    this.nodeNames = [];
    this.vSourceIndices.clear();
    this.inductorIndices.clear();

    const registerNode = (name) => {
      if (!name || name === 'gnd' || name === '0') return;
      if (!this.nodeIndex.has(name)) {
        this.nodeIndex.set(name, this.nodeNames.length);
        this.nodeNames.push(name);
      }
    };

    let extra = 0;
    for (const c of this.components) {
      if (c.type === 'OPAMP') {
        registerNode(c.vp);
        registerNode(c.vn);
        registerNode(c.out);
      } else {
        registerNode(c.n1);
        registerNode(c.n2);
      }
      if (c.type === 'V') {
        this.vSourceIndices.set(c.id, extra++);
      } else if (c.type === 'L') {
        this.inductorIndices.set(c.id, extra++);
      }
    }

    this.numNodes = this.nodeNames.length;
    this.numExtra = extra;
    this.dim = this.numNodes + this.numExtra;
    this.reset();
  }

  reset(initialVoltages = {}) {
    this.time = 0;
    this.nodeVoltages.clear();
    this.branchCurrents.clear();
    this.capPrevV.clear();
    this.indPrevI.clear();
    this.lastSolution = new Float64Array(this.dim);

    for (const name of this.nodeNames) {
      const v0 = Number(initialVoltages[name] || 0);
      this.nodeVoltages.set(name, v0);
      this.lastSolution[this.nodeIndex.get(name)] = v0;
    }
    this.nodeVoltages.set('gnd', 0);

    for (const c of this.components) {
      if (c.type === 'C') {
        const v1 = this.nodeVoltages.get(c.n1) || 0;
        const v2 = this.nodeVoltages.get(c.n2) || 0;
        this.capPrevV.set(c.id, v1 - v2);
      } else if (c.type === 'L') {
        this.indPrevI.set(c.id, 0);
      }
      this.branchCurrents.set(c.id, 0);
    }
  }

  getComponent(id) {
    return this.components.find((c) => c.id === id);
  }

  _idx(nodeName) {
    if (!nodeName || nodeName === 'gnd' || nodeName === '0') return -1;
    return this.nodeIndex.get(nodeName) ?? -1;
  }

  _hasNonlinear() {
    return this.components.some((c) => c.type === 'D' || c.type === 'OPAMP');
  }

  step(dt) {
    this.time += dt;
    const t = this.time;
    const n = this.dim;
    const A = new Float64Array(n * n);
    const b = new Float64Array(n);

    const nonlinear = this._hasNonlinear();
    const maxIter = nonlinear ? 20 : 1;
    let x = new Float64Array(this.lastSolution);

    const stampG = (i, j, g) => {
      if (i >= 0) A[i * n + i] += g;
      if (j >= 0) A[j * n + j] += g;
      if (i >= 0 && j >= 0) {
        A[i * n + j] -= g;
        A[j * n + i] -= g;
      }
    };

    for (let iter = 0; iter < maxIter; iter++) {
      A.fill(0);
      b.fill(0);

      // 节点最小泄放导纳，防止奇异矩阵
      for (let i = 0; i < this.numNodes; i++) {
        A[i * n + i] += GMIN;
      }

      for (const c of this.components) {
        if (c.type === 'R') {
          const g = 1 / Math.max(1e-6, Number(c.value));
          stampG(this._idx(c.n1), this._idx(c.n2), g);
        } else if (c.type === 'C') {
          const gEq = Math.max(1e-15, Number(c.value)) / dt;
          const vPrev = this.capPrevV.get(c.id) || 0;
          const iEq = gEq * vPrev;
          const i1 = this._idx(c.n1);
          const i2 = this._idx(c.n2);
          stampG(i1, i2, gEq);
          if (i1 >= 0) b[i1] += iEq;
          if (i2 >= 0) b[i2] -= iEq;
        } else if (c.type === 'L') {
          const k = this.numNodes + this.inductorIndices.get(c.id);
          const i1 = this._idx(c.n1);
          const i2 = this._idx(c.n2);
          const rEq = Math.max(1e-12, Number(c.value)) / dt;
          const iPrev = this.indPrevI.get(c.id) || 0;
          if (i1 >= 0) {
            A[i1 * n + k] += 1;
            A[k * n + i1] += 1;
          }
          if (i2 >= 0) {
            A[i2 * n + k] -= 1;
            A[k * n + i2] -= 1;
          }
          // v1 - v2 - (L/dt)*i_k = -(L/dt)*i_prev
          A[k * n + k] -= rEq;
          b[k] -= rEq * iPrev;
        } else if (c.type === 'V') {
          const k = this.numNodes + this.vSourceIndices.get(c.id);
          const i1 = this._idx(c.n1);
          const i2 = this._idx(c.n2);
          const val = evalSourceWaveform(c, t);
          if (i1 >= 0) {
            A[i1 * n + k] += 1;
            A[k * n + i1] += 1;
          }
          if (i2 >= 0) {
            A[i2 * n + k] -= 1;
            A[k * n + i2] -= 1;
          }
          b[k] += val;
        } else if (c.type === 'D') {
          // Shockley 二极管模型 + Newton-Raphson 线性化
          const i1 = this._idx(c.n1);
          const i2 = this._idx(c.n2);
          const v1 = i1 >= 0 ? x[i1] : 0;
          const v2 = i2 >= 0 ? x[i2] : 0;
          const vdRaw = v1 - v2;
          const Is = c.Is || 1e-12;
          const nVt = (c.n || 1.6) * 0.02585;
          const vd = Math.max(-20, Math.min(0.95, vdRaw));
          const expTerm = Math.exp(vd / nVt);
          const id = Is * (expTerm - 1) + GMIN * vdRaw;
          const gd = (Is / nVt) * expTerm + GMIN;
          const iEq = id - gd * vd;
          stampG(i1, i2, gd);
          if (i1 >= 0) b[i1] -= iEq;
          if (i2 >= 0) b[i2] += iEq;
        } else if (c.type === 'OPAMP') {
          // 带供电轨软限幅的运放：Vout = Vrail * tanh(Aol * (Vp - Vn) / Vrail)
          // 等效为输出电阻 Rout + 压控电流源 G = 1/Rout, I_out = (Vtarget - Vout) / Rout
          const ip = this._idx(c.vp);
          const ineg = this._idx(c.vn);
          const io = this._idx(c.out);
          const vp = ip >= 0 ? x[ip] : 0;
          const vn = ineg >= 0 ? x[ineg] : 0;
          const vdiff = vp - vn;
          const rail = c.rail || 12;
          const aol = c.aol || 1e4;
          const rout = c.rout || 50;
          const gOut = 1 / rout;

          const u = Math.max(-18, Math.min(18, (aol * vdiff) / rail));
          const th = Math.tanh(u);
          const sech2 = 1 - th * th;
          const vTarget = rail * th;
          const dvTarget = aol * sech2; // dVtarget / d(vp - vn)
          // 线性化：Vtarget ≈ vTarget + dvTarget * ((Vp - Vn) - vdiff) = dvTarget*(Vp - Vn) + vConst
          const vConst = vTarget - dvTarget * vdiff;
          // 节点 io 的 KCL: gOut * Vout - gOut * dvTarget * (Vp - Vn) = gOut * vConst
          if (io >= 0) {
            A[io * n + io] += gOut;
            if (ip >= 0) A[io * n + ip] -= gOut * dvTarget;
            if (ineg >= 0) A[io * n + ineg] += gOut * dvTarget;
            b[io] += gOut * vConst;
          }
        }
      }

      const nextX = solveRealLinear(A, b);
      let maxDiff = 0;
      for (let i = 0; i < n; i++) {
        const diff = Math.abs(nextX[i] - x[i]);
        if (diff > maxDiff) maxDiff = diff;
      }

      // 阻尼步长，防止非线性二极管/运放振荡
      if (nonlinear && maxDiff > 0.5) {
        const alpha = 0.5 / maxDiff;
        for (let i = 0; i < n; i++) {
          x[i] = x[i] + alpha * (nextX[i] - x[i]);
        }
      } else {
        x = nextX;
      }

      if (maxDiff < 1e-7) break;
    }

    this.lastSolution = x;
    this.nodeVoltages.set('gnd', 0);
    for (let i = 0; i < this.numNodes; i++) {
      this.nodeVoltages.set(this.nodeNames[i], x[i]);
    }

    // 更新储能元件记忆与支路电流
    for (const c of this.components) {
      if (c.type === 'R') {
        const v1 = this.nodeVoltages.get(c.n1) || 0;
        const v2 = this.nodeVoltages.get(c.n2) || 0;
        this.branchCurrents.set(c.id, (v1 - v2) / Math.max(1e-6, Number(c.value)));
      } else if (c.type === 'C') {
        const v1 = this.nodeVoltages.get(c.n1) || 0;
        const v2 = this.nodeVoltages.get(c.n2) || 0;
        const vNow = v1 - v2;
        const vPrev = this.capPrevV.get(c.id) || 0;
        this.branchCurrents.set(c.id, (Number(c.value) * (vNow - vPrev)) / dt);
        this.capPrevV.set(c.id, vNow);
      } else if (c.type === 'L') {
        const k = this.numNodes + this.inductorIndices.get(c.id);
        const iNow = x[k];
        this.branchCurrents.set(c.id, iNow);
        this.indPrevI.set(c.id, iNow);
      } else if (c.type === 'V') {
        const k = this.numNodes + this.vSourceIndices.get(c.id);
        // 电压源流出 n1 方向的电流为 -x[k]
        this.branchCurrents.set(c.id, -x[k]);
      } else if (c.type === 'D') {
        const v1 = this.nodeVoltages.get(c.n1) || 0;
        const v2 = this.nodeVoltages.get(c.n2) || 0;
        const vd = Math.max(-20, Math.min(0.95, v1 - v2));
        const Is = c.Is || 1e-12;
        const nVt = (c.n || 1.6) * 0.02585;
        this.branchCurrents.set(c.id, Is * (Math.exp(vd / nVt) - 1));
      } else if (c.type === 'OPAMP') {
        const vp = this.nodeVoltages.get(c.vp) || 0;
        const vn = this.nodeVoltages.get(c.vn) || 0;
        const vo = this.nodeVoltages.get(c.out) || 0;
        const rail = c.rail || 12;
        const aol = c.aol || 1e4;
        const rout = c.rout || 50;
        const vTarget = rail * Math.tanh(Math.max(-18, Math.min(18, (aol * (vp - vn)) / rail)));
        this.branchCurrents.set(c.id, (vTarget - vo) / rout);
      }
    }

    return { time: this.time, nodeVoltages: this.nodeVoltages, branchCurrents: this.branchCurrents };
  }

  // AC 小信号频响扫频（假设线性小信号工作点，运放取线性开环增益 Aol）
  computeAcSweep({ sourceId = 'V1', outNode = 'out', fStart = 10, fStop = 1e5, points = 90 } = {}) {
    const n = this.dim;
    const outIdx = this._idx(outNode);
    const freqs = [];
    const magDb = [];
    const phaseDeg = [];

    const logStart = Math.log10(fStart);
    const logStop = Math.log10(fStop);

    for (let p = 0; p < points; p++) {
      const f = Math.pow(10, logStart + ((logStop - logStart) * p) / (points - 1));
      const w = 2 * Math.PI * f;
      const Ar = new Float64Array(n * n);
      const Ai = new Float64Array(n * n);
      const br = new Float64Array(n);
      const bi = new Float64Array(n);

      for (let i = 0; i < this.numNodes; i++) Ar[i * n + i] += GMIN;

      const stampY = (i, j, gr, gi) => {
        if (i >= 0) {
          Ar[i * n + i] += gr;
          Ai[i * n + i] += gi;
        }
        if (j >= 0) {
          Ar[j * n + j] += gr;
          Ai[j * n + j] += gi;
        }
        if (i >= 0 && j >= 0) {
          Ar[i * n + j] -= gr;
          Ai[i * n + j] -= gi;
          Ar[j * n + i] -= gr;
          Ai[j * n + i] -= gi;
        }
      };

      for (const c of this.components) {
        if (c.type === 'R') {
          stampY(this._idx(c.n1), this._idx(c.n2), 1 / Math.max(1e-6, Number(c.value)), 0);
        } else if (c.type === 'C') {
          stampY(this._idx(c.n1), this._idx(c.n2), 0, w * Number(c.value));
        } else if (c.type === 'L') {
          const k = this.numNodes + this.inductorIndices.get(c.id);
          const i1 = this._idx(c.n1);
          const i2 = this._idx(c.n2);
          if (i1 >= 0) {
            Ar[i1 * n + k] += 1;
            Ar[k * n + i1] += 1;
          }
          if (i2 >= 0) {
            Ar[i2 * n + k] -= 1;
            Ar[k * n + i2] -= 1;
          }
          // v1 - v2 - j*w*L*I = 0
          Ai[k * n + k] -= w * Number(c.value);
        } else if (c.type === 'V') {
          const k = this.numNodes + this.vSourceIndices.get(c.id);
          const i1 = this._idx(c.n1);
          const i2 = this._idx(c.n2);
          if (i1 >= 0) {
            Ar[i1 * n + k] += 1;
            Ar[k * n + i1] += 1;
          }
          if (i2 >= 0) {
            Ar[i2 * n + k] -= 1;
            Ar[k * n + i2] -= 1;
          }
          if (c.id === sourceId) br[k] = 1.0; // 1V AC 激励
        } else if (c.type === 'D') {
          // 小信号默认小电导
          stampY(this._idx(c.n1), this._idx(c.n2), 1e-4, 0);
        } else if (c.type === 'OPAMP') {
          const ip = this._idx(c.vp);
          const ineg = this._idx(c.vn);
          const io = this._idx(c.out);
          const aol = c.aol || 1e4;
          const gOut = 1 / (c.rout || 50);
          if (io >= 0) {
            Ar[io * n + io] += gOut;
            if (ip >= 0) Ar[io * n + ip] -= gOut * aol;
            if (ineg >= 0) Ar[io * n + ineg] += gOut * aol;
          }
        }
      }

      const { xr, xi } = solveComplexLinear(Ar, Ai, br, bi, n);
      const vr = outIdx >= 0 ? xr[outIdx] : 0;
      const vi = outIdx >= 0 ? xi[outIdx] : 0;
      const mag = Math.hypot(vr, vi);
      freqs.push(f);
      magDb.push(20 * Math.log10(Math.max(1e-6, mag)));
      phaseDeg.push((Math.atan2(vi, vr) * 180) / Math.PI);
    }

    // 估算 -3dB 截止频率与峰值频率
    let peakDb = -Infinity;
    let peakFreq = freqs[0];
    for (let i = 0; i < magDb.length; i++) {
      if (magDb[i] > peakDb) {
        peakDb = magDb[i];
        peakFreq = freqs[i];
      }
    }
    const dcDb = magDb[0];
    let cutoffHz = null;
    for (let i = 1; i < magDb.length; i++) {
      if (magDb[i - 1] >= dcDb - 3 && magDb[i] < dcDb - 3) {
        const frac = (dcDb - 3 - magDb[i - 1]) / (magDb[i] - magDb[i - 1]);
        cutoffHz = freqs[i - 1] * Math.pow(freqs[i] / freqs[i - 1], frac);
        break;
      }
    }

    return { freqs, magDb, phaseDeg, peakDb, peakFreq, cutoffHz };
  }

  exportNetlist(title = 'Ruochu SPICE Circuit') {
    const lines = [`* ${title}`];
    for (const c of this.components) {
      if (c.type === 'R' || c.type === 'C' || c.type === 'L') {
        lines.push(`${c.id} ${c.n1} ${c.n2} ${c.value}`);
      } else if (c.type === 'V') {
        const spec = c.wave === 'dc' ? `DC ${c.dc || 0}` : `${c.wave.toUpperCase()}(${c.dc || 0} ${c.amp || 0} ${c.freq || 0})`;
        lines.push(`${c.id} ${c.n1} ${c.n2} ${spec}`);
      } else if (c.type === 'D') {
        lines.push(`${c.id} ${c.n1} ${c.n2} D1N4148`);
      } else if (c.type === 'OPAMP') {
        lines.push(`X${c.id} ${c.vp} ${c.vn} ${c.out} OPAMP_IDEAL ; Aol=${c.aol || 1e4} Rail=+/-${c.rail || 12}V`);
      }
    }
    lines.push('.END');
    return lines.join('\n');
  }
}
