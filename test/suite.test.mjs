import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLabUrl, LAB_SUITE, parseHandoffParams } from '../src/suite.js';

test('LAB_SUITE 包含全部 9 个实验室且端口唯一', () => {
  assert.equal(LAB_SUITE.length, 9);
  const ports = new Set(LAB_SUITE.map((x) => x.port));
  assert.equal(ports.size, 9);
});

test('buildLabUrl 区分本地端口与 GitHub Pages 子目录并拼接参数', () => {
  const localUrl = buildLabUrl('ruochu-dsp', { from: 'spice', fc: 796, type: 'lowpass' }, { hostname: '127.0.0.1' });
  assert.equal(localUrl, 'http://127.0.0.1:4190/?from=spice&fc=796&type=lowpass');

  const prodUrl = buildLabUrl('ruochu-spice', { from: 'logic', freq: 57600 }, { hostname: 'ruochuawa.github.io' });
  assert.equal(prodUrl, 'https://ruochuawa.github.io/ruochu-spice/?from=logic&freq=57600');

  const parsed = parseHandoffParams('?from=logic&circuit=rc-lowpass&freq=57600');
  assert.deepEqual(parsed, { from: 'logic', circuit: 'rc-lowpass', freq: '57600' });
});
