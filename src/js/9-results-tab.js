
        // ============================================================
        // THE RESULTS TAB
        // ============================================================
        const lastSavedDraw = () => loadHistory().find(d => d.id === lastDraw?.policyHash);
        const element = (tag, cls, ...content) => { const el = document.createElement(tag); if (cls) el.className = cls; el.append(...content); return el; };
        const matchTitle = (state, m) => state.groups ? `Group ${m.key[0]}, round ${m.round}` : state.knockout ? bracketRoundName(m.round, state.rounds[m.round - 1].length) : 'First round';

        function renderPlay() {
            if (activeTab !== 'play') return;
            const get = id => document.getElementById(id), state = playState();
            get('play-empty').classList.toggle('hidden', !!state);
            get('play-body').classList.toggle('hidden', !state);
            if (!state) return;
            get('play-title').textContent = eventTitle(lastDraw.event, state.groups ? 'Groups' : 'Bracket');
            get('play-count').textContent = `${state.played} of ${plural(state.total, 'match', 'matches')} played`;
            get('play-best-of').value = String(state.bestOf);
            get('play-picture').classList.toggle('hidden', !state.groups && !state.knockout);
            get('play-winner').classList.toggle('hidden', !state.winner);
            get('play-winner').textContent = state.winner ? `Winner: ${state.winner}` : '';
            get('play-hint').textContent = 'Click a match to enter its result. ' + (state.groups
                ? 'Players are ranked by wins, then by the matches between those level on wins, then by game difference. In the table, R1, R2 and so on mean still to be played, in that round.' : '');
            renderPlayLinks(state);
            const view = get('play-view'), left = view.scrollLeft;
            view.style.cssText = '';
            view.replaceChildren(...(state.groups ? groupCards(state) : state.knockout ? [clickableBracket(state)] : [element('div', 'max-w-xl space-y-1', ...state.matches.map(m => matchRow(m, state)))]));
            view.classList.toggle('grid', !!state.groups);
            view.classList.toggle('gap-4', !!state.groups);
            if (state.groups) view.style.gridTemplateColumns = `repeat(auto-fill, minmax(min(100%, ${Math.max(...state.groups.map(x => x.table.length)) <= 5 ? 26 : 60}rem), 1fr))`;
            view.scrollLeft = left;
            renderStage(state);
            setPreview('play-preview', state.played ? playDoc(state) : null);
        }

        // The group stage a bracket came from, or the brackets made from this group stage
        function renderPlayLinks(state) {
            const draws = loadHistory(), box = document.getElementById('play-links');
            const link = (text, d) => { const b = element('button', 'font-semibold text-pp-blue dark:text-blue-400 underline underline-offset-2 mr-4', text); b.type = 'button'; b.addEventListener('click', () => openSavedDraw(d.id)); return b; };
            const parent = state.entry?.from && draws.find(d => d.id === state.entry.from), children = draws.filter(d => state.entry && d.from === state.entry.id);
            box.replaceChildren(...(parent ? [link('Back to the groups', parent)] : []), ...children.map(d => link(`Open the bracket: ${drawTitle(d)}`, d)));
        }

        // A match as a button: both names, with the score or "vs" between them
        function matchRow(m, state) {
            const name = side => element('span', 'min-w-0 break-words ' + (side ? 'text-left ' : 'text-right ') + (m.result ? m.result[0] === side ? 'font-bold' : 'text-slate-600 dark:text-slate-300' : 'font-semibold'), m.sides[side]);
            const b = element('button', 'w-full grid grid-cols-[minmax(0,1fr)_3rem_minmax(0,1fr)] items-center gap-1 px-2 py-1 rounded-lg text-sm hover:bg-slate-200 dark:hover:bg-slate-700 transition',
                name(0), element('span', 'text-center ' + (m.result ? 'font-bold rounded bg-slate-200 dark:bg-slate-700' : 'text-slate-600 dark:text-slate-300'), m.result ? m.result.length > 1 ? scoreFor(m.result, 0) : m.result[0] ? 'L–W' : 'W–L' : 'vs'), name(1));
            // Spaces between the parts, for screen readers; the grid does not show them
            [...b.children].slice(1).forEach(part => part.before(' '));
            b.type = 'button';
            b.dataset.match = m.key;
            b.setAttribute('aria-label', `${matchTitle(state, m)}: ${m.result ? `${b.textContent}, ${m.winner} won` : resultText(m)}`);
            return b;
        }

        function groupCards(state) {
            return state.groups.map(ranked => {
                const { g, table, matches } = ranked, [fill, ink] = groupColour(g.letter), rows = groupRows(g, ranked);
                const card = element('section', 'min-w-0 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800');
                card.style.setProperty('--group', fill);
                const head = element('h3', 'px-4 py-1.5 font-title font-normal text-2xl leading-tight', `Group ${g.letter}`);
                Object.assign(head.style, { background: fill, color: ink });
                const col = (text, label) => { const th = element('th', 'font-normal', text); th.scope = 'col'; if (label) th.setAttribute('aria-label', label); return th; };
                const grid = element('table', 'group-grid', element('caption', 'sr-only', `Group ${g.letter}: standings and scores`),
                    element('thead', '', element('tr', 'text-slate-600 dark:text-slate-300', element('td', ''), ...rows.map((r, i) => col(String(i + 1), r.name)), col('W–L', 'Won and lost'), col('Diff', 'Game difference'))),
                    element('tbody', '', ...rows.map(r => {
                        const th = element('th', '', element('span', 'inline-block w-7 font-normal text-slate-600 dark:text-slate-300', `${r.pos}${r.level && ranked.played ? '=' : ''}`), r.name);
                        th.scope = 'row';
                        return element('tr', '', th, ...r.cells.map((box, b) => rows[b] === r ? element('td', 'self', element('span', '')) : element('td', box.state || 'open', box.text)),
                            element('td', 'px-2 font-bold whitespace-nowrap', `${r.won}–${r.lost}`), element('td', 'px-2', signed(r.diff)));
                    })));
                const rounds = element('div', 'grid gap-x-6 gap-y-3');
                rounds.style.gridTemplateColumns = 'repeat(auto-fill, minmax(min(100%, 17rem), 1fr))';
                rounds.append(...g.rounds.map((r, i) => element('div', 'min-w-0', element('h4', 'px-2 text-xs font-bold text-slate-600 dark:text-slate-300', `Round ${i + 1}`),
                    ...matches.filter(m => m.round === i + 1).map(m => matchRow(m, state)), ...(r.rest === null ? [] : [element('div', 'px-2 text-xs text-slate-600 dark:text-slate-300 break-words', `Sits out: ${r.rest}`)]))));
                const scroll = element('div', 'overflow-x-auto', grid);
                scroll.tabIndex = 0;
                scroll.setAttribute('role', 'region');
                scroll.setAttribute('aria-label', `Table of group ${g.letter}`);
                card.append(head, element('div', 'p-3 space-y-4', scroll, ...(ranked.complete ? levelBoxes(g, table) : []), rounds));
                return card;
            });
        }

        // Players who are level on everything once a group is finished: the host says who goes ahead, for example after a decider
        function levelBoxes(g, table) {
            const sets = new Map();
            table.filter(r => r.level).forEach(r => sets.set(r.set, [...(sets.get(r.set) || []), r.name]));
            const button = (text, order) => { const b = element('button', 'px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 break-words', text); b.type = 'button'; b.dataset.order = JSON.stringify([g.letter, order]); return b; };
            return [...sets.values()].map(names => element('div', 'p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 space-y-2',
                element('p', 'font-semibold', `${listed(names)} are level on everything. Who goes first?`),
                element('div', 'flex flex-wrap gap-2', ...names.map(n => button(n, [n, ...names.filter(x => x !== n)])))));
        }

        // The bracket picture with something to click on every match whose players are known
        function clickableBracket(state) {
            const { svg, hits } = bracketPicture(lastDraw.pairs, lastDraw, lastDraw.event, pictureCaption(lastDraw), state.results);
            svg.setAttribute('role', 'group');
            hits.sort((a, b) => a.m.round - b.m.round || Number(a.m.key.split('.')[1]) - Number(b.m.key.split('.')[1]));   // the order in which they are played
            for (const { m, x, y, width, height } of hits) {
                if (!m.known) continue;
                const hit = document.createElementNS(SVG_NS, 'rect');
                Object.entries({ x: x - 2, y: y - 2, width: width + 4, height: height + 4, rx: 5, class: 'match-hit', role: 'button', tabindex: 0, 'data-match': m.key, 'aria-label': `${matchTitle(state, m)}: ${resultText(m)}` }).forEach(([k, v]) => hit.setAttribute(k, v));
                svg.append(hit);
            }
            const wrap = element('div', 'overflow-auto max-h-[75vh] rounded-xl border border-slate-300 dark:border-slate-700', svg);
            wrap.id = 'play-bracket';
            wrap.style.background = '#0f172a';
            return wrap;
        }

        // ---- the post ----
        function playDoc(state) {
            const event = lastDraw.event, side = (m, i) => m.result?.[0] === i ? { b: m.sides[i] } : m.sides[i];
            const line = m => m.result ? [side(m, 0), ` ${m.result.length > 1 ? scoreFor(m.result, 0) : m.result[0] ? 'lost to' : 'beat'} `, side(m, 1)] : [m.sides[0], ' vs ', m.sides[1], ' (to be played)'];
            const blocks = [{ h: state.complete ? 'Final results' : 'Results so far' }];
            const about = [['Community:', event.community], ['Tournament:', event.tournament], ['Round:', event.round], ['Winner:', state.winner]].filter(([, v]) => v).map(([title, v]) => [{ b: title }, ` ${v}`]);
            if (about.length) blocks.push({ lines: about });
            const part = (title, matches) => { if (matches.length) blocks.push({ lines: [[{ b: title }]] }, { list: 'ul', items: matches.map(line) }); };
            if (state.groups) {
                blocks.push({ lines: [['Ranked by wins, then by the matches between players level on wins, then by game difference.']] });
                for (const { g, table, matches } of state.groups) {
                    blocks.push({ lines: [[{ b: `Group ${g.letter}, standings` }]] }, { list: 'ol', items: table.map(r => [`${r.name}: ${r.won}–${r.lost} (${signed(r.diff)})${r.level ? ', level' : ''}`]) });
                    g.rounds.forEach((_, i) => part(`Group ${g.letter}, round ${i + 1}`, matches.filter(m => m.round === i + 1)));
                }
            } else state.rounds.forEach((matches, i) => part(state.knockout ? bracketRoundName(i + 1, matches.length) : 'First round', matches.filter(m => m.known)));
            return blocks;
        }

        // ---- next stage ----
        function stagePlan(state) {
            const count = Number(document.getElementById('stage-count').value), fixed = document.getElementById('stage-mode').value === 'fixed', tiers = qualifiers(state.groups, count);
            const left = state.total - state.played;
            // A tie matters when it touches a place that goes through
            const level = state.groups.filter(({ table }) => table.some(r => r.level && r.set <= count)).map(({ g }) => g.letter);
            const problem = left ? `${plural(left, 'match', 'matches')} still to be played.` : level.length ? `Players are level in ${level.length === 1 ? 'group' : 'groups'} ${listed(level)}. Choose who goes first there.` : '';
            return { fixed, tiers, seeds: fixed ? fixedSeeds(tiers) : tiers[0], drawn: fixed ? [] : tiers.slice(1).flat(), problem };
        }
        function renderStage(state) {
            const get = id => document.getElementById(id);
            get('stage').classList.toggle('hidden', !state.groups);
            if (!state.groups) return;
            const smallest = Math.min(...state.groups.map(x => x.table.length)), least = state.groups.length === 1 ? 2 : 1, select = get('stage-count'), was = Number(select.value);
            select.replaceChildren(...Array.from({ length: smallest - least + 1 }, (_, i) => new Option(String(i + least), String(i + least))));
            select.value = String(was >= least && was <= smallest ? was : Math.min(smallest, state.groups.length === 1 ? 4 : 2));
            const { fixed, tiers, seeds, drawn, problem } = stagePlan(state), players = tiers.flat().length, size = 2 ** Math.ceil(Math.log2(players));
            get('stage-note').textContent = `${players} players${size > players ? `, so the top ${size - players} have a bye in the first round` : ''}. ` + (fixed
                ? 'Everyone\'s place follows from the groups, so there is nothing to draw. Players from the same group only meet again as late as possible.'
                : 'You announce a draw time and post the list as for any draw. Players from the same group can meet in the first round.');
            const tag = p => `${p.name} (${p.letter}${p.place})`, row = (title, list) => element('p', 'break-words', element('span', 'font-semibold', `${title}: `), list.map(tag).join(', '));
            get('stage-players').replaceChildren(...(state.played ? [row('Seeds, in order', seeds), ...(drawn.length ? [row('To be drawn', drawn)] : [])] : []));
            get('stage-problem').textContent = state.played ? problem : '';
            get('btn-stage').disabled = !!problem;
        }

        // ---- entering a result ----
        function saveResults(change) {
            const draws = loadHistory(), entry = draws.find(d => d.id === lastDraw?.policyHash);
            if (!entry) { showToast('This draw is no longer in History, so results cannot be saved. Generate it again first.', 'error'); return false; }
            storeHistory(draws.map(d => d === entry ? { ...d, ...change(d), updated: Date.now() } : d));
            renderPlay();
            return true;
        }
        function setResult(key, result) {
            let cleared = [];
            const saved = saveResults(d => {
                if (lastDraw.drawn) { const results = { ...d.results }; if (result) results[key] = result; else delete results[key]; return { results }; }
                const next = changeBracket(lastDraw.pairs, d.results, key, result, lastDraw.pad !== false);
                cleared = next.cleared;
                return { results: next.results };
            });
            if (saved && cleared.length) showToast(`Someone else goes through now, so ${plural(cleared.length, 'later result')} on that path ${cleared.length === 1 ? 'was' : 'were'} removed.`, 'info');
            return saved;
        }

        function setupPlay() {
            const get = id => document.getElementById(id), dialog = get('match-dialog');
            let open = null;
            const close = () => {
                const key = open;
                open = null;
                dialog.classList.add('hidden');
                document.querySelectorAll('body > header, body > main, body > footer').forEach(x => { x.inert = false; });
                document.querySelector(`#play-view [data-match="${key}"]`)?.focus();
            };
            const save = result => { const key = open; if (setResult(key, result)) close(); };
            const show = key => {
                const state = playState(), m = state?.matches.find(x => x.key === key && x.known);
                if (!m) return;
                open = key;
                get('match-title').textContent = matchTitle(state, m);
                const need = (state.bestOf + 1) / 2, same = r => m.result && r.length === m.result.length && r.every((n, i) => n === m.result[i]);
                get('match-sides').replaceChildren(...m.sides.map((name, side) => {
                    const pick = (text, label, result, cls) => {
                        const b = element('button', cls + (same(result) ? ' ring-2 ring-emerald-600' : ''), text);
                        b.type = 'button'; b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', String(!!same(result)));
                        b.addEventListener('click', () => save(result));
                        return b;
                    };
                    const quiet = 'px-3 py-2 rounded-xl text-base font-bold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700';
                    const scores = state.bestOf === 1 ? [] : Array.from({ length: need }, (_, lost) => { const r = side ? [1, lost, need] : [0, need, lost]; return pick(`${r[1]}–${r[2]}`, `${r[1]}–${r[2]}, ${name} wins`, r, quiet); });
                    return element('div', 'min-w-0 flex flex-col gap-2', element('p', 'text-lg font-bold leading-tight text-center break-words text-slate-900 dark:text-white', name),
                        ...scores, pick('Wins', `${name} wins, no score`, [side], state.bestOf === 1 ? quiet : quiet.replace('text-base font-bold', 'text-xs font-semibold')));
                }));
                [['match-a', 0], ['match-b', 1]].forEach(([id, side]) => { get(id).value = m.result?.length > 1 ? m.result[1 + side] : ''; get(id).setAttribute('aria-label', `Score of ${m.sides[side]}`); });
                get('match-problem').textContent = '';
                const later = state.rounds ? changeBracket(lastDraw.pairs, state.results, key, null, state.knockout).cleared.length : 0;
                get('match-note').textContent = m.result && later ? `If someone else goes through, ${plural(later, 'later result')} on that path will be removed.` : '';
                get('match-clear').classList.toggle('hidden', !m.result);
                dialog.classList.remove('hidden');
                document.querySelectorAll('body > header, body > main, body > footer').forEach(x => { x.inert = true; });
                (dialog.querySelector('[aria-pressed="true"]') || dialog.querySelector('#match-sides button')).focus();
            };
            get('play-view').addEventListener('click', e => {
                const match = e.target.closest('[data-match]'), order = e.target.closest('[data-order]');
                if (match) show(match.dataset.match);
                if (order) { const [letter, names] = JSON.parse(order.dataset.order); saveResults(d => ({ order: { ...d.order, [letter]: [...names, ...(d.order[letter] || []).filter(n => !names.includes(n))] } })); }
            });
            get('play-view').addEventListener('keydown', e => {
                const hit = e.target.closest('.match-hit');
                if (hit && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(hit.dataset.match); }
            });
            get('match-form').addEventListener('submit', e => {
                e.preventDefault();
                const [a, b] = [Number(get('match-a').value), Number(get('match-b').value)];
                if (![a, b].every(n => Number.isInteger(n) && n >= 0 && n <= MAX_SCORE)) get('match-problem').textContent = `Scores are whole numbers from 0 to ${MAX_SCORE}.`;
                else if (a === b) get('match-problem').textContent = 'A match needs a winner, so the two scores cannot be the same.';
                else save([a > b ? 0 : 1, a, b]);
            });
            get('match-clear').addEventListener('click', () => save(null));
            get('match-cancel').addEventListener('click', close);
            get('match-backdrop').addEventListener('click', close);
            dialog.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); close(); } });

            get('play-best-of').addEventListener('change', e => saveResults(() => ({ bestOf: Number(e.target.value) })));
            get('btn-play-history').addEventListener('click', () => get('btn-history').click());
            ['stage-count', 'stage-mode'].forEach(id => get(id).addEventListener('change', () => renderStage(playState())));
            get('btn-stage').addEventListener('click', () => {
                const state = playState(), plan = state?.groups && state.entry && stagePlan(state);
                if (!plan || plan.problem) return;
                startStage({ from: state.entry.id, fixed: plan.fixed, seeded: plan.seeds.map(p => p.name), players: plan.drawn.map(p => p.name), author: state.entry.author,
                    event: { ...lastDraw.event, round: cleanLabel(get('stage-name').value) } });
            });
            get('btn-copy-play').addEventListener('click', () => {
                const blocks = get('play-preview')._blocks;
                if (!blocks) { showToast('Enter a result first.', 'error'); return; }
                const post = renderDoc(blocks, copyFormat);
                copyText(post, copiedMessage(post, 'Results post copied.'));
            });
            get('play-parts').addEventListener('click', async e => {
                const b = e.target.closest('[data-part]'), i = Number(b?.dataset.part);
                if (b && await copyText(postParts('play-preview')[i], `Part ${i + 1} copied.`)) partCopied('play-preview', i);
            });
            let armed = null;
            const disarm = () => { clearTimeout(armed); armed = null; get('btn-clear-play').textContent = 'Clear all results'; };
            get('btn-clear-play').addEventListener('click', () => {
                if (!armed) { get('btn-clear-play').textContent = 'Click again to clear them'; armed = setTimeout(disarm, 5000); return; }
                disarm();
                saveResults(() => ({ results: {}, order: {} }));
            });
        }
