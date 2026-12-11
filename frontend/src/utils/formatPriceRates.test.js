import test from 'node:test';
import assert from 'node:assert/strict';

// loadRates drives App's view remount, so it must only announce a real change.
// Seed the cache BEFORE importing: the module applies cached rates at load.
const CACHED = { rates: { USD: 1, AUD: 1.5 }, as_of: '2026-12-01', source: 'ecb' };
let store = { bindarr_fx_rates: JSON.stringify(CACHED), bindarr_currency: 'AUD' };
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  },
});
const events = [];
globalThis.window = { dispatchEvent: (e) => events.push(e.type) };
globalThis.CustomEvent ??= class extends Event {
  constructor(type, init) { super(type); this.detail = init?.detail; }
};
let payload = CACHED;
globalThis.fetch = async () => ({ ok: true, json: async () => payload });

const { loadRates, effectiveCurrency, getRatesMeta } = await import('./formatPrice.js');

test('cached rates apply at load without an event', () => {
  assert.equal(effectiveCurrency(), 'AUD');
  assert.equal(getRatesMeta().as_of, '2026-12-01');
  assert.deepEqual(events, []);
});

test('an unchanged server refresh stays silent', async () => {
  await loadRates();
  assert.deepEqual(events, []);
});

test('changed rates notify once and are cached', async () => {
  payload = { rates: { USD: 1, AUD: 1.6 }, as_of: '2026-12-02', source: 'ecb' };
  await loadRates();
  assert.deepEqual(events, ['bindarr_currency_change']);
  assert.equal(JSON.parse(store.bindarr_fx_rates).as_of, '2026-12-02');
});

test('a failed or invalid fetch keeps rates and stays silent', async () => {
  events.length = 0;
  payload = { rates: { AUD: 2 } };
  await loadRates();
  globalThis.fetch = async () => { throw new Error('offline'); };
  await loadRates();
  assert.deepEqual(events, []);
  assert.equal(getRatesMeta().as_of, '2026-12-02');
});
