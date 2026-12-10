import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

let fallback = false;
const context = vm.createContext({
  host: {
    setting: (key) => key === 'fallback' && fallback ? 'true' : '',
    t: (message) => message,
  },
});
const policy = new vm.SourceTextModule(await readFile(new URL('../shared/policy.js', import.meta.url), 'utf8'), {
  context,
  identifier: 'shared/policy.js',
});
const model = new vm.SourceTextModule(await readFile(new URL('../providers/qq/models.js', import.meta.url), 'utf8'), {
  context,
  identifier: 'providers/qq/models.js',
});
await model.link((specifier) => {
  if (specifier === '../../shared/policy.js') return policy;
  if (specifier === './i18n.js') {
    return new vm.SyntheticModule(['t'], function () {
      this.setExport('t', (message) => message);
    }, { context, identifier: 'providers/qq/i18n.js' });
  }
  throw new Error(`Unexpected import: ${specifier}`);
});
await model.evaluate();

const track = (fields = {}) => model.namespace.track({ mid: 'song-id', name: 'Song', ...fields });
assert.equal(track({ pay: { pay_play: 1 } }).unavailable, true);
assert.equal(track({ pay: { payplay: '1' } }).unavailable, true);
assert.equal(track({ pay_play: 1 }).unavailable, true);
assert.equal(track({ pay: { pay_play: 0 } }).unavailable, false);
assert.equal(track({ pay: { other: 1 } }).unavailable, false);
assert.equal(track({ status: -1 }).unavailable, true);
assert.equal(model.namespace.track({ name: 'Missing ID' }).unavailable, true);

fallback = true;
assert.equal(track({ pay: { pay_play: 1 } }).unavailable, false);
assert.equal(track({ status: -1 }).unavailable, false);
console.log('QQ track availability handling passed');
