'use strict';
// Two faults found on 31 December 2026: finalists who meet before the third is known, and a team size that is not the announced one.
const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
after(H.closeAll);
afterEach(() => H.closeOld(1));
const list = (n, k) => Array.from({ length: n }, (_, i) => k > 1 ? `Team ${i + 1}: ${'abc'.slice(0, k).split('').map(x => `T${i + 1}${x}`).join(', ')}` : `P${i + 1}`).join('\n');
const S = c => c.window.eval('playState()'), result = win => ({ win, go: null, a: win ? 0 : 2, b: win ? 2 : 0, t: 0, how: '', at: 0, note: '' });
const isFinal = m => /three-way final/i.test(m.title || m.phase || '');

test('in a three-way final two players can play each other before the third is known', async () => {
  for (const [format, n, k, early] of [['bracket', 6, 1, true], ['bracket', 12, 1, true], ['teams', 6, 2, true], ['bo3', 6, 1, false], ['teambo3', 6, 2, false]]) {
    const c = await H.boot(); c.$('opt-three').checked = true; await H.hostDraw(c, { format, players: list(n, k) }); c.$('tab-play').click(); let met = false;
    for (let i = 0; i < 100; i++) {
      const open = [...S(c).matches].filter(m => m.known && !m.result).sort((a, b) => b.round - a.round); if (!open.length) break;
      const before = [...S(c).matches].filter(isFinal).some(m => !m.known && !m.skip); c.window.eval('setResult')(open[0].key, result(0));
      if (isFinal(open[0]) && before && !met) {
        met = true; const text = await H.copyThrough(c, 'btn-copy-play'), seen = c.$('play-view').textContent + text; assert.doesNotMatch(seen, /\bnull\b|undefined/, format); assert.equal(S(c).winner, null);
        const again = await H.boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history') } }), saved = H.page(again).call('loadHistory')[0]; assert.ok(Object.keys(saved.results).includes(open[0].key));
      }
    }
    assert.equal(met, early, format); assert.ok(S(c).winner, format);
  }
});

test('Verify says so if the teams are not the size that was announced', async () => {
  for (const [said, is] of [['3', 2], ['2', 2]]) {
    const h = await H.boot(), set = (id, v) => { const el = h.$(id); if (typeof v === 'boolean') el.checked = v; else el.value = v; el.dispatchEvent(new h.window.Event('change', { bubbles: true })); };
    h.$('tab-timestamp').click(); set('ann-on', true); set('ann-kind', 'bracket'); set('ann-team-size', said);
    const text = h.window.eval('formatText(readForm(), { community: "", tournament: "" })'), hash = await h.window.eval('sha256Hex')(text); h.window.eval('(t, x) => { announced = { text: t, hash: x, keep: true }; }')(text, hash);
    const d = await H.hostDraw(h, { format: 'teams', players: list(8, is) }), c = await H.boot({ hash: d.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(c));
    c.window.eval('(t, x) => { verifyContext.format = { text: t, stated: x, extra: [] }; }')(text, hash); c.$('btn-verify').click(); await H.waitFor(() => /format announcement is the one/.test(c.$('verify-status-banner').textContent));
    const banner = c.$('verify-status-banner').textContent; if (said === '3') assert.match(banner, /different from the format announcement\. Players per team: 2 \(announced: 3\)/); else assert.doesNotMatch(banner, /different from the format/);
  }
});
