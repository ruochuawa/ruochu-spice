// 若初电类工程实验室 9 站统一导航与跨站联动模块（零依赖原生 ESM）

export const LAB_SUITE = [
  { id: 'ruochu-lab', name: '通信与信号', badge: 'Ψ', port: 4185, url: 'https://ruochuawa.github.io/ruochu-lab/' },
  { id: 'ruochu-rf', name: '射频阻抗匹配', badge: 'Γ', port: 4186, url: 'https://ruochuawa.github.io/ruochu-rf/' },
  { id: 'ruochu-logic', name: '数字逻辑与总线', badge: 'RTL', port: 4187, url: 'https://ruochuawa.github.io/ruochu-logic/' },
  { id: 'ruochu-em', name: '电磁波与天线', badge: 'E', port: 4188, url: 'https://ruochuawa.github.io/ruochu-em/' },
  { id: 'ruochu-ctrl', name: 'PID 与控制系统', badge: 'PID', port: 4189, url: 'https://ruochuawa.github.io/ruochu-ctrl/' },
  { id: 'ruochu-dsp', name: '数字信号处理', badge: 'DSP', port: 4190, url: 'https://ruochuawa.github.io/ruochu-dsp/' },
  { id: 'ruochu-spice', name: '模拟电路 SPICE', badge: 'S', port: 4191, url: 'https://ruochuawa.github.io/ruochu-spice/' },
  { id: 'ruochu-cpu', name: 'RISC-V 五级流水线', badge: 'CPU', port: 4192, url: 'https://ruochuawa.github.io/ruochu-cpu/' },
  { id: 'ruochu-power', name: '电力电子与开关电源', badge: 'PWR', port: 4193, url: 'https://ruochuawa.github.io/ruochu-power/' },
];

export function buildLabUrl(targetRepo, params = {}, loc = globalThis.location) {
  const entry = LAB_SUITE.find((item) => item.id === targetRepo);
  if (!entry) throw new Error(`Unknown lab repo: ${targetRepo}`);

  const host = loc?.hostname || '';
  const isLocal = host === '127.0.0.1' || host === 'localhost';
  const base = isLocal ? `http://${host}:${entry.port}/` : entry.url;

  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

export function parseHandoffParams(search = globalThis.location?.search || '') {
  const sp = new URLSearchParams(search);
  const out = {};
  for (const [k, v] of sp.entries()) {
    out[k] = v;
  }
  return out;
}

function ensureSuiteStyles() {
  if (typeof document === 'undefined' || document.getElementById('ruochu-suite-style')) return;
  const style = document.createElement('style');
  style.id = 'ruochu-suite-style';
  style.textContent = `
    .suite-switcher { position: relative; display: inline-flex; align-items: center; }
    .suite-trigger {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 6px 11px; border-radius: 8px;
      border: 1px solid rgba(56, 189, 248, 0.35);
      background: rgba(15, 28, 48, 0.9); color: #e2e8f0;
      font-size: 12.5px; font-weight: 600; cursor: pointer;
      white-space: nowrap; transition: border-color .15s, background .15s;
    }
    .suite-trigger:hover { border-color: #38bdf8; background: rgba(24, 45, 74, 0.95); }
    .suite-menu {
      position: absolute; top: calc(100% + 6px); right: 0; z-index: 999;
      min-width: 236px; padding: 6px; border-radius: 10px;
      background: #0c1726; border: 1px solid #1e334f;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
      display: none; flex-direction: column; gap: 2px;
    }
    .suite-switcher.open .suite-menu { display: flex; }
    .suite-item {
      display: flex; align-items: center; gap: 9px;
      padding: 7px 9px; border-radius: 7px;
      color: #cbd5e1; text-decoration: none; font-size: 12.5px;
      transition: background .12s, color .12s;
    }
    .suite-item:hover { background: rgba(56, 189, 248, 0.14); color: #f8fafc; }
    .suite-item.current {
      background: rgba(56, 189, 248, 0.18); color: #38bdf8; font-weight: 600;
    }
    .suite-badge {
      display: inline-flex; align-items: center; justify-content: center;
      min-width: 34px; height: 20px; padding: 0 5px; border-radius: 5px;
      background: rgba(56, 189, 248, 0.12); color: #38bdf8;
      font-size: 10.5px; font-weight: 700; font-family: ui-monospace, monospace;
    }
    .suite-banner {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      max-width: 1460px; margin: 0 auto 12px; padding: 8px 14px; border-radius: 8px;
      background: linear-gradient(90deg, rgba(56, 189, 248, 0.15), rgba(251, 191, 36, 0.1));
      border: 1px solid rgba(56, 189, 248, 0.35); color: #e2e8f0; font-size: 13px;
    }
    .suite-banner-close {
      background: transparent; border: none; color: #94a3b8;
      font-size: 16px; line-height: 1; cursor: pointer; padding: 2px 6px;
    }
    .suite-banner-close:hover { color: #f8fafc; }
    .btn-handoff {
      border-color: rgba(251, 191, 36, 0.45) !important;
      color: #fde68a !important;
    }
    .btn-handoff:hover {
      border-color: #fbbf24 !important;
      background: rgba(251, 191, 36, 0.14) !important;
    }
  `;
  document.head.appendChild(style);
}

export function mountSuiteSwitcher(containerEl, currentRepo) {
  if (typeof document === 'undefined' || !containerEl) return null;
  ensureSuiteStyles();

  const wrap = document.createElement('div');
  wrap.className = 'suite-switcher';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'suite-trigger';
  btn.setAttribute('aria-haspopup', 'true');
  btn.setAttribute('aria-expanded', 'false');
  btn.textContent = '实验室导航 ▾';

  const menu = document.createElement('div');
  menu.className = 'suite-menu';
  menu.setAttribute('role', 'menu');

  for (const lab of LAB_SUITE) {
    const a = document.createElement('a');
    a.className = 'suite-item' + (lab.id === currentRepo ? ' current' : '');
    a.href = buildLabUrl(lab.id);
    a.setAttribute('role', 'menuitem');

    const badge = document.createElement('span');
    badge.className = 'suite-badge';
    badge.textContent = lab.badge;

    const label = document.createElement('span');
    label.textContent = lab.name + (lab.id === currentRepo ? '（当前）' : '');

    a.append(badge, label);
    menu.appendChild(a);
  }

  const close = () => {
    wrap.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
  };

  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const next = !wrap.classList.contains('open');
    wrap.classList.toggle('open', next);
    btn.setAttribute('aria-expanded', String(next));
  });
  document.addEventListener('click', (ev) => {
    if (!wrap.contains(ev.target)) close();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') close();
  });

  wrap.append(btn, menu);
  containerEl.appendChild(wrap);
  return wrap;
}

export function showHandoffBanner(text, { onClear } = {}) {
  if (typeof document === 'undefined' || !text) return null;
  ensureSuiteStyles();

  const existing = document.getElementById('ruochu-handoff-banner');
  if (existing) existing.remove();

  const bar = document.createElement('div');
  bar.id = 'ruochu-handoff-banner';
  bar.className = 'suite-banner';

  const msg = document.createElement('span');
  msg.textContent = `🔗 ${text}`;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'suite-banner-close';
  closeBtn.setAttribute('aria-label', '关闭提示');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => {
    bar.remove();
    if (typeof onClear === 'function') onClear();
  });

  bar.append(msg, closeBtn);
  const topbar = document.querySelector('.topbar');
  if (topbar && topbar.parentNode) {
    topbar.parentNode.insertBefore(bar, topbar.nextSibling);
  } else {
    document.body.prepend(bar);
  }
  return bar;
}
