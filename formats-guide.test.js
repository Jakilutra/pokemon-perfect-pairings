'use strict';
// The table of formats in the guide: every cell against what the page really does.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
after(H.closeAll);
const KINDS = { 'Single elimination': ['bracket', 'teams'], 'Double elimination': ['double', 'teamdouble'], 'Bo3 bracket': ['bo3', 'teambo3'], 'Round robin': ['rr', 'teamrr'], Swiss: ['swiss', 'teamswiss'], Gauntlet: ['gauntlet', 'teamgauntlet'] };
const set = (c, id, v) => { const el = c.$(id); if (typeof v === 'boolean') el.checked = v; else el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new c.window.Event(t, { bubbles: true })); };
const people = n => Array.from({ length: n }, (_, i) => `P${String(i + 1).padStart(3, '0')}`), teams = n => people(n).map(p => `${p}: ${p}a, ${p}b`);

test('every cell of the table is what the page does, for players and for teams', async () => {
  const c = await H.boot(), P = H.page(c), table = c.$('format-table'), heads = [...table.querySelectorAll('thead th')].slice(1).map(t => t.textContent), said = {};
  for (const tr of table.querySelectorAll('tbody tr')) said[tr.querySelector('th').textContent] = [...tr.querySelectorAll('td')].map(t => t.textContent);
  assert.deepEqual(heads, Object.keys(KINDS)); assert.equal(Object.keys(said).length, 14); const checked = new Set();
  assert.deepEqual(heads, [...c.$('opt-kind').options].map(o => o.textContent).slice(0, 6));
  assert.deepEqual([...c.$('guide-formats').querySelectorAll('dt')].map(d => d.textContent.replace('.', '')), heads);
  const is = (row, col, yes, more = '') => { checked.add(`${row}|${col}`); const cell = said[row][heads.indexOf(col)]; assert.equal(cell !== 'No' && !cell.startsWith('No,'), !!yes, `${row}, ${col}: ${cell} ${more}`); };
  const seen = id => (c.$(id).closest('.hidden')?.id || 'panel-').startsWith('panel-');   // shown when its tab is
  for (const [name, both] of Object.entries(KINDS)) for (const [i, format] of both.entries()) {
    const o = { format, pad: true, byeCap: 'half-minus-one', fcfs: 1, version: 2, groups: 2, groupMax: 20, swiss: { round: 1, rounds: 3, points: '', met: '', byes: '' } }, list = i ? teams : people;
    is('Teams', name, P.get('WITH_TEAMS')[both[0]] === both[1]);
    set(c, 'opt-kind', both[0]); set(c, 'opt-team-size', i ? '2' : '1'); assert.equal(c.$('opt-format').value, format);
    is('Byes', name, seen('opt-bye-cap-field') || name === 'Swiss', format);
    is('Substitutes from the draw', name, seen('opt-fcfs-field'), format);
    is('Three-way final', name, seen('opt-three-field') && P.call('isThree', { ...o, three: true }), format);
    is('Can lead to a next stage', name, P.call('isRanked', o) || P.call('isLeft', { ...o, left: 4 }) && seen('opt-left-field'), format);
    is('Can keep players from an earlier group apart', name, P.call('apartOf', { ...o, apart: 'ABAB' }) !== '', format);
    is('Match for third place', name, P.call('canHaveThird', o), format);
    assert.equal(P.call('canHaveTiers', o), !i); is('A tier for each round', name, true);   // teams have them for their positions, as the text below the table says
    set(c, 'ann-on', true); set(c, 'ann-kind', both[0]); set(c, 'ann-team-size', i ? '2' : '1');
    is('Longer sets in the late rounds', name, seen('ann-lengths'), format);
    is('A fixed number of battles in a set', name, [...c.$('ann-sets').options].some(x => x.value.startsWith('all ')), format);
    is('A set can stay a tie', name, P.call('isRanked', o), format);
    let seeds = true; const all = list(6); try { await P.call('computeDraw', H.SEED, all.slice(0, 2), all.slice(2), o); } catch (e) { assert.match(e.message, /no seeds/); seeds = false; } is('Seeds', name, seeds, format);
  }
  // Sizes, as far as the page takes them and not one more
  const size = said.Size, tooMany = async (format, n, list, more = {}) => { try { await P.call('computeDraw', H.SEED, [], list(n), { format, pad: true, byeCap: '0.25', fcfs: 1, version: 2, ...more }); return false; } catch (e) { return true; } };
  assert.equal(size[3], `${P.get('MAX_GROUPS')} groups of ${P.get('MAX_GROUP_SIZE')}`); assert.equal(size[4], String(P.get('MAX_SWISS_PLAYERS'))); assert.equal(size[5], `${P.get('MAX_GAUNTLET')}, or ${P.get('MAX_TEAM_GAUNTLET')} teams`);
  assert.deepEqual([await tooMany('gauntlet', 100, people), await tooMany('gauntlet', 101, people), await tooMany('teamgauntlet', 40, teams), await tooMany('teamgauntlet', 41, teams)], [false, true, false, true]);
  assert.equal(await tooMany('bracket', 1500, people), false); assert.equal(await tooMany('double', 1000, people), false); assert.equal(await tooMany('bo3', 1000, people), false);
  const text = c.$('guide-formats').textContent; assert.ok(text.includes(`up to ${P.get('MAX_DIVISION_TEAMS')} teams`)); assert.ok(text.includes(`up to ${P.get('MAX_ORDER').toLocaleString('en-GB')} names`));
  for (const row of Object.keys(said)) for (const col of heads) assert.ok(checked.has(`${row}|${col}`) || ['Size', 'How often it is drawn'].includes(row), `${row}, ${col} is not checked`);
  assert.deepEqual(said['How often it is drawn'].map(x => x === 'Every round'), [false, false, false, false, true, false]);
  // By division: a first stage only
  assert.ok(!P.call('nextKinds', true).some(([k]) => k === 'teamdiv'));
});

test('the links under the format menus open it, also when the introduction is folded away', async () => {
  for (const at of [0, 1]) {
    const c = await H.boot({ storage: { 'pp-seen': '1' } }), guide = c.$('guide-formats'), links = c.document.querySelectorAll('[data-open-formats]'); assert.equal(links.length, 2);
    assert.equal(guide.open, false); assert.ok(c.$('intro').classList.contains('folded')); links[at].click();
    assert.equal(guide.open, true); assert.ok(!c.$('intro').classList.contains('folded')); assert.equal(c.$('hash-guide').open, false); assert.equal(c.document.activeElement, guide.querySelector('summary'));
  }
});
