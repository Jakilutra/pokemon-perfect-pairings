'use strict';
// The format menus: a format, the players per team, and how the teams of a round robin meet. They must always say the same as the format that is drawn.
const { describe, test, after } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const boot = opts => H.boot(opts);
after(() => H.closeAll?.());
const set = (c, id, v) => { const el = c.$(id); if (typeof v === 'boolean') el.checked = v; else el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new c.window.Event(t, { bubbles: true })); };
const visible = (c, id) => !c.$(id).closest('.hidden');
const menus = (c, tab) => [c.$(`${tab}-kind`).value, c.$(`${tab}-team-size`).value, c.$(`${tab}-meet-field`).classList.contains('hidden') ? '' : c.$(`${tab}-meet`).value].join(' ').trim();
const lines = (teams, size) => Array.from({ length: teams }, (_, t) => `Team ${t + 1}: ${Array.from({ length: size }, (_, p) => `p${t + 1}x${p + 1}`).join(', ')}`).join('\n');
const ALL = { bracket: 'bracket 1', double: 'double 1', bo3: 'bo3 1', teams: 'bracket 3', teamdouble: 'double 3', teambo3: 'bo3 3', rr: 'rr 1', teamrr: 'rr 3 team', teamdiv: 'rr 3 division', swiss: 'swiss 1', teamswiss: 'swiss 3', gauntlet: 'gauntlet 1', teamgauntlet: 'gauntlet 3', order: 'order 1' };

describe('the format menus', () => {
  test('every format is one choice in the menus, and every choice is one format', async () => {
    const c = await boot(), F = H.page(c);
    for (const tab of ['opt', 'ver', 'ann']) for (const [format, shown] of Object.entries(ALL)) {
      if (tab === 'ann' && format === 'order') continue;
      const [kind, size, meet] = shown.split(' ');
      set(c, `${tab}-kind`, 'bracket'); set(c, `${tab}-team-size`, '1');
      set(c, `${tab}-kind`, kind); set(c, `${tab}-team-size`, size); if (meet) set(c, `${tab}-meet`, meet);
      assert.equal(c.$(`${tab}-format`).value, format, `${tab} ${shown}`);
      assert.equal(menus(c, tab), shown, `${tab} ${format}`);
      assert.equal(F.call('menuKind', format), kind);
    }
  });

  test('no teams to start with, and the size is kept from one format to the next', async () => {
    const c = await boot();
    assert.equal(menus(c, 'opt'), 'bracket 1'); assert.equal(c.$('opt-team-size').options[0].textContent, '1 (no teams)');
    assert.equal(visible(c, 'opt-meet-field'), false); assert.equal(visible(c, 'opt-format'), false);
    set(c, 'opt-team-size', '4');
    for (const [kind, format] of [['bracket', 'teams'], ['double', 'teamdouble'], ['bo3', 'teambo3'], ['rr', 'teamrr'], ['swiss', 'teamswiss'], ['gauntlet', 'teamgauntlet']]) { set(c, 'opt-kind', kind); assert.equal(c.$('opt-format').value, format); assert.equal(c.$('opt-team-size').value, '4'); }
    set(c, 'opt-kind', 'order'); assert.equal(visible(c, 'opt-team-size-field'), false); assert.equal(c.$('opt-format').value, 'order');
  });

  test('the size goes along to another format, and a picked size that differs from the list is pointed out', async () => {
    const c = await boot();
    set(c, 'gen-players', lines(4, 3));
    assert.match(c.$('group-plan').textContent, /look like teams of 3.*choose 3 under "Players per team"/);
    set(c, 'opt-team-size', '2'); assert.equal(c.$('group-plan').textContent, 'You chose 2 players per team, but Team 1 has 3.');
    set(c, 'gen-timestamp', H.TS); set(c, 'gen-players', lines(4, 3)); await H.fetchDrand(c); c.$('btn-generate').click();
    await H.waitFor(() => /You chose 2 players per team/.test(c.$('toast').textContent)); assert.ok(c.$('gen-results-container').classList.contains('hidden'), 'nothing is drawn');
    set(c, 'opt-team-size', '3'); assert.doesNotMatch(c.$('group-plan').textContent, /You chose/);
    set(c, 'opt-kind', 'rr'); assert.equal(menus(c, 'opt'), 'rr 3 team'); set(c, 'opt-meet', 'division'); assert.equal(c.$('opt-format').value, 'teamdiv');
    set(c, 'opt-kind', 'swiss'); assert.equal(menus(c, 'opt'), 'swiss 3');
  });

  test('the sample has teams of the size that is chosen', async () => {
    for (const size of [2, 5]) {
      const c = await boot(); set(c, 'opt-team-size', String(size)); c.$('btn-load-sample').click();
      assert.equal(H.page(c).call('listedSize', c.$('gen-players').value.split('\n')), size); assert.doesNotMatch(c.$('group-plan').textContent, /You chose/);
    }
  });

  test('the menus follow a saved draw, a post, and an announced format, and lock with the draw', async () => {
    for (const [format, shown] of [['teams', 'bracket 3'], ['teamrr', 'rr 3 team'], ['teamdiv', 'rr 3 division'], ['teamgauntlet', 'gauntlet 3'], ['double', 'double 1'], ['teamdouble', 'double 3'], ['teambo3', 'bo3 3']]) {
      const c = await boot(), d = await H.hostDraw(c, { format, players: format === 'double' ? 'Ann\nBob\nCy\nDee' : lines(4, 3) });
      assert.equal(menus(c, 'opt'), shown, format); for (const id of ['opt-kind', 'opt-team-size', 'opt-meet']) assert.equal(c.$(id).disabled, true, id);
      c.$('btn-send-to-verify').click(); assert.equal(menus(c, 'ver'), shown); assert.match((await H.runVerify(c)).banner, /VERIFIED/, format);
      const v = await H.verifierFrom([d.listPost, d.resultsPost]); assert.equal(menus(v, 'ver'), shown, format); assert.match((await H.runVerify(v)).banner, /VERIFIED/, format);
      v.$('btn-clear-verify').click(); assert.equal(menus(v, 'ver'), 'bracket 1');
      // on a page where another size was picked by hand
      const later = await boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history') } }); set(later, 'opt-team-size', '7');
      later.$('btn-history').click(); later.document.querySelector('#history-list [data-action="open"]').click(); await H.waitFor(() => /^Opened/.test(later.$('toast').textContent));
      assert.equal(menus(later, 'opt'), shown, format); assert.doesNotMatch(later.$('group-plan').textContent, /You chose/);
    }
  });

  test('the choice is there again on the next visit', async () => {
    const c = await boot(); set(c, 'opt-kind', 'rr'); set(c, 'opt-team-size', '6'); set(c, 'opt-meet', 'division');
    const later = await boot({ storage: { 'pp-options': c.window.localStorage.getItem('pp-options') } });
    assert.equal(menus(later, 'opt'), 'rr 6 division'); assert.equal(later.$('opt-format').value, 'teamdiv');
  });

  test('an announcement says the same as before, and a next stage of teams has the same names', async () => {
    const c = await boot(); set(c, 'ann-on', true); set(c, 'ann-kind', 'rr'); set(c, 'ann-team-size', '4');
    const src = () => c.window.eval('formatText(readForm(), {})');
    assert.match(src(), /Format: team round robin/); assert.match(src(), /Players per team: 4/);
    assert.deepEqual([...c.$('ann-next-kind').options].map(o => o.textContent), ['Nothing, the table decides', 'Single elimination', 'Single elimination, three-way final if it means fewer byes', 'Double elimination', 'Double elimination, one grand final set', 'Bo3 bracket', 'Bo3 bracket, three-way final if it means fewer byes', 'Round robin', 'Swiss', 'Gauntlet']);
    set(c, 'ann-meet', 'division'); assert.match(src(), /Format: team round robin by division/);
    set(c, 'ann-team-size', '1'); assert.match(src(), /Format: round robin/); assert.doesNotMatch(src(), /Players per team/);
    await H.sleep(300);   // the preview is still being written
  });
});
