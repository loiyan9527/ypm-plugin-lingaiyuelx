import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const handlers = {
  netease: async () => ({ url: 'https://example.test/netease.mp3', type: 'mp3' }),
  qq: async () => ({ url: 'https://example.test/qq.mp3', type: 'mp3' }),
};
let fallback = false;
const fallbackState = { scripts: [], error: new Error('fallback service unavailable') };
const context = vm.createContext({
  host: {
    setting: (key) => key === 'fallback' && fallback ? 'true' : '',
    t: (message) => message,
  },
});

const mocks = {
  './providers/netease/api.js': { stream: (args) => handlers.netease(args) },
  './providers/qq/api.js': {
    stream: (args) => handlers.qq(args),
    detail: async () => ({ title: 'VIP track', artist: 'Artist', duration: 180 }),
  },
  './shared/ids.js': {
    PROVIDERS: ['netease', 'qq'],
    encode: (provider, id) => `${provider}:${id}`,
    decode: (value) => {
      const [provider, ...id] = String(value).split(':');
      return { provider, id: id.join(':') || value };
    },
  },
  './shared/storage.js': { scoped: () => ({ get: () => '', set: () => {} }) },
  './shared/i18n.js': { t: (message) => message },
  './shared/luoxue.js': {
    listScripts: () => fallbackState.scripts,
    resolveUrlWithId: async () => { throw fallbackState.error; },
  },
  './shared/console-launcher.js': {},
};

const source = await readFile(new URL('../index.js', import.meta.url), 'utf8');
const plugin = new vm.SourceTextModule(source, { context, identifier: 'index.js' });
await plugin.link((specifier) => {
  const exports = mocks[specifier];
  assert.ok(exports, `Unexpected import: ${specifier}`);
  return new vm.SyntheticModule(Object.keys(exports), function () {
    for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
  }, { context, identifier: specifier });
});
await plugin.evaluate();

for (const provider of ['netease', 'qq']) {
  handlers[provider] = async () => {
    throw Object.assign(new Error(`${provider} service unavailable`), { code: 'failed' });
  };
  await assert.rejects(plugin.namespace.stream({ id: `${provider}:123` }), (error) => {
    assert.equal(error.code, 'unavailable');
    assert.equal(error.message, `${provider} service unavailable`);
    return true;
  });
}

fallback = true;
fallbackState.scripts = [{}];
handlers.qq = async () => {
  throw Object.assign(new Error('VIP track unavailable'), { code: 'unavailable' });
};
await assert.rejects(plugin.namespace.stream({ id: 'qq:123' }), (error) => {
  assert.equal(error.code, 'unavailable');
  assert.equal(error.message, 'VIP track unavailable');
  return true;
});

handlers.qq = async () => ({ url: 'https://example.test/qq.mp3', type: 'mp3' });
const result = await plugin.namespace.stream({ id: 'qq:123' });
assert.equal(result.url, 'https://example.test/qq.mp3');
assert.equal(result.type, 'mp3');
console.log('stream failure handling passed');
