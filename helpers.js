'use strict';
// Shared helpers: load pairings.html into jsdom with the network, clipboard and storage under test control.
const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');
const { JSDOM } = require('jsdom');

// pairings.html may sit in the parent folder (tests/ layout) or right next to these files (flat layout)
const CANDIDATES = [process.env.PAIRINGS_HTML, path.join(__dirname, '..', 'pairings.html'), path.join(__dirname, 'pairings.html')].filter(Boolean);
const HTML_PATH = CANDIDATES.find(p => fs.existsSync(p));
if (!HTML_PATH) throw new Error('pairings.html not found. Put it next to these test files or in the parent folder, or set PAIRINGS_HTML. Looked in:\n  ' + CANDIDATES.join('\n  '));
const SEED = '9f'.repeat(32);          // stand-in drand randomness
const TS = '1765985580';               // a draw time whose drand quicknet round is 24394072
const RELAYS = ['https://api.drand.sh', 'https://api2.drand.sh', 'https://drand.cloudflare.com'];

// The built-in Tailwind CSS only affects looks and is slow for jsdom to parse on every load, so tests run without it.
const HTML = fs.readFileSync(HTML_PATH, 'utf8')
  .replace(/<style id="tailwind">[\s\S]*?<\/style>/, '');

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitFor(fn, { timeout = 5000, interval = 10, message = 'condition' } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${message}`);
    await sleep(interval);
  }
}

const open = new Set();
function closeAll() { for (const ctx of open) ctx.dispose(); open.clear(); }
// Keeping every page of a long run open used up the memory. The newest stay open, as they may still be finishing some work.
function closeOld(keep = 20) { for (const ctx of [...open].slice(0, -keep)) { ctx.dispose(); open.delete(ctx); } }

/**
 * boot({ hash, storage, storageBlocked, drand, clipboardFails })
 *  - storage:  initial localStorage entries
 *  - drand:    ({relay, round}) => randomness string | null (HTTP 404) | Error (network failure) | Promise of those
 *  - list:     the tournament list, see publish.test.js
 *  - async: resolves once the page has finished loading, with { window, document, $, copied, fetched, dispose, ... }
 */
async function boot(opts = {}) {
  const copied = [];
  const fetched = [];
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://example.test/pairings.html' + (opts.hash || ''),
    beforeParse(w) {
      Object.defineProperty(w, 'crypto', { value: webcrypto });
      w.TextEncoder = TextEncoder;
      w.TextDecoder = TextDecoder;
      if (opts.storageBlocked) {
        Object.defineProperty(w, 'localStorage', { get() { throw new Error('storage blocked'); } });
      } else {
        // A new host gets the format ticked. Most tests are older than that, and are about posts without one.
        for (const [k, v] of Object.entries({ ...(opts.ticked ? {} : { 'pp-format': '{"on":false}' }), ...opts.storage })) w.localStorage.setItem(k, v);
      }
      const drand = opts.drand || (() => SEED);
      w.fetch = async (url, options = {}) => {
        // The tournament list: list(what, body, token) => its answer. Without it there is none next to the page.
        const asked = opts.list && String(url).match(/^tournaments-api\.php\?do=(.+)$/);
        if (asked) { const answer = await opts.list(asked[1], options.body === undefined ? undefined : JSON.parse(options.body), options.headers?.['X-PP-Token']); return { ok: true, status: 200, json: async () => w.JSON.parse(JSON.stringify({ app: 'pokemon-perfect-tournaments', ...answer })) }; }
        const m = String(url).match(/^(https:\/\/[^/]+)\/[0-9a-f]{64}\/public\/(\d+)$/);
        if (!m) throw new Error('Unexpected fetch: ' + url);
        const call = { relay: m[1], round: Number(m[2]) };
        fetched.push(call);
        const r = await drand(call);
        if (r instanceof Error) throw r;
        if (r === null) return { ok: false, status: 404, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => ({ round: call.round, randomness: r }) };
      };
      if (opts.resizeObserver) w.ResizeObserver = opts.resizeObserver;
      Object.defineProperty(w, 'isSecureContext', { value: true });
      Object.defineProperty(w.navigator, 'clipboard', {
        value: { writeText: async t => { if (opts.clipboardFails) throw new Error('denied'); copied.push(t); } }
      });
    }
  });
  const window = dom.window;
  const document = window.document;
  const ctx = {
    dom, window, document, copied, fetched,
    $: id => document.getElementById(id),
    dispose() { try { window.close(); } catch (e) { /* already closed */ } }
  };
  open.add(ctx);
  // The page's start-up code runs on DOMContentLoaded, which fires after the JSDOM constructor returns
  await waitFor(() => document.readyState === 'complete', { message: 'page to finish loading' });
  return ctx;
}

// Values created inside jsdom belong to another realm; normalise before deep comparisons.
const plain = x => JSON.parse(JSON.stringify(x));
// Evaluate an expression in the page, e.g. page(ctx).call('roundFor', 123)
function page(ctx) {
  return {
    get: name => ctx.window.eval(name),
    call: (name, ...args) => ctx.window.eval(name)(...args),
    plain: async (name, ...args) => plain(await ctx.window.eval(name)(...args))
  };
}

// Deterministic PRNG so a failing property test can be replayed.
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- drive the Generate / Verify tabs ----
const toastText = ctx => ctx.$('toast').textContent;
const toastVisible = ctx => !ctx.$('toast').classList.contains('hidden');
const resultVisible = ctx => !ctx.$('verify-result-container').classList.contains('hidden');

function fillGenerate(ctx, { ts = TS, seeded = '', players, pad = true, cap = 'half-minus-one', fcfs = 1, fmt = 'md', format = 'bracket', groups = 1, groupMax = 20 }) {
  const { $, window } = ctx;
  $('gen-timestamp').value = ts;
  $('gen-seeded').value = seeded;
  $('gen-players').value = players;
  $('opt-pad').checked = pad;
  $('opt-bye-cap').value = cap;
  $('opt-fcfs').value = String(fcfs);
  $('opt-format').value = format;
  $('opt-groups').value = String(groups);
  $('opt-group-max').value = String(groupMax);
  $('opt-format').dispatchEvent(new window.Event('change'));
  $('opt-pad').dispatchEvent(new window.Event('change'));
  ctx.document.querySelectorAll('.fmt-select').forEach(s => { s.value = fmt; s.dispatchEvent(new window.Event('change')); });
}

async function fetchDrand(ctx) {
  ctx.$('btn-fetch-drand').click();
  await waitFor(() => ctx.$('gen-drand-seed').value, { message: 'drand randomness' });
}

async function generate(ctx) {
  ctx.$('btn-generate').click();
  await waitFor(() => !ctx.$('gen-results-container').classList.contains('hidden') && ctx.$('plain-text-output').value,
    { message: 'pairings output' });
}

async function copyThrough(ctx, buttonId) {
  const n = ctx.copied.length;
  ctx.$(buttonId).click();
  await waitFor(() => ctx.copied.length > n, { message: `${buttonId} copy` });
  return ctx.copied[ctx.copied.length - 1];
}

// Starts a new draw through History: from nothing, or with the rules of the latest past tournament
async function newDraw(ctx, past = false) {
  ctx.$('btn-history-new').click(); await sleep(5);
  if (/again/.test(ctx.$('btn-history-new').textContent)) ctx.$('btn-history-new').click();
  if (ctx.document.querySelector('main').dataset.view === 'new') {
    ctx.$(past ? 'new-from-past' : 'new-from-blank').checked = true; ctx.$('btn-new-start').click();
  }
  await waitFor(() => ctx.document.querySelector('main').dataset.view === 'work' && !ctx.$('gen-players').value, { message: 'a new draw' });
  await sleep(10);
}

// Publish a full draw the way a host would; returns both forum posts and the plain pairings.
async function hostDraw(ctx, setup) {
  fillGenerate(ctx, setup);
  await fetchDrand(ctx);
  const listPost = await copyThrough(ctx, 'btn-copy-listpost');
  await generate(ctx);
  const resultsPost = await copyThrough(ctx, 'btn-copy-results');
  return { listPost, resultsPost, plain: ctx.$('plain-text-output').value };
}

// Click Verify and wait for either a result or an error toast.
async function runVerify(ctx) {
  ctx.$('toast').classList.add('hidden');
  ctx.$('verify-result-container').classList.add('hidden');
  ctx.$('btn-verify').click();
  await waitFor(() => resultVisible(ctx) || toastVisible(ctx), { message: 'verify result or error' });
  await waitFor(() => !ctx.$('btn-verify').disabled, { message: 'verify to finish' });
  return {
    banner: resultVisible(ctx) ? ctx.$('verify-status-banner').textContent.replace(/\s+/g, ' ').trim() : '',
    toast: toastVisible(ctx) ? toastText(ctx) : ''
  };
}

// A fresh page that only has the host's posts, as a player would.
async function verifierFrom(posts, mutate, bootOpts) {
  const v = await boot(bootOpts);
  v.$('ver-paste').value = posts.join('\n\n');
  v.$('btn-fill-post').click();
  if (mutate) mutate(v);
  return v;
}

module.exports = {
  HTML_PATH, SEED, TS, RELAYS, sleep, waitFor, boot, closeAll, closeOld, plain, page, mulberry32,
  toastText, toastVisible, resultVisible,
  fillGenerate, fetchDrand, generate, copyThrough, newDraw, hostDraw, runVerify, verifierFrom
};
