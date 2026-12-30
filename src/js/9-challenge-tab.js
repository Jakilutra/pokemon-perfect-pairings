
        // ============================================================
        // THE CHALLENGE TAB: an open challenge from its start to its winner
        // ============================================================
        let challengeId = null;                    // the entry in History that is open here
        let challengeEdit = null;                  // the battle whose result is being entered: {pending: its place} or {event: its place}
        const openChallengeEntry = () => loadHistory().find(d => isOpenChallenge(d) && d.id === challengeId) || null;
        function rememberChallenge(id) {
            challengeId = id; challengeEdit = null;
            try { if (id) localStorage.setItem('pp-challenge', id); else localStorage.removeItem('pp-challenge'); } catch (e) { /* storage blocked */ }
        }
        // Always changes what is stored now, as another tab may have saved something since
        function saveChallenge(change) {
            const draws = loadHistory(), d = draws.find(x => x.id === challengeId);
            const next = d && cleanChallenge({ ...d, ...change(d), updated: Date.now() });
            if (!next) { showToast('This challenge is no longer in History, so nothing was saved.', 'error'); renderChallenge(); return false; }
            storeHistory([next, ...draws.filter(x => x !== d)]);
            renderChallenge();
            return true;
        }

        function renderChallenge() {
            if (activeTab !== 'challenge') return;
            const get = id => document.getElementById(id), d = openChallengeEntry(), show = (id, on) => get(id).classList.toggle('hidden', !on);
            show('ch-setup', !d); show('ch-live', !!d);
            if (!d) { showChallengeFields(); setPreview('ch-preview', null); return; }
            const state = challengeState(d), battles = d.events.filter(e => e.out === undefined).length, total = parsePlayers(d.players).length;
            get('ch-title').textContent = eventTitle(d.event, 'Open challenge');
            get('ch-count').textContent = `${d.type === 'points' ? 'Points' : 'Possession'} · ${state.left} of ${total} still in · ${plural(battles, 'battle')} played`;
            get('ch-sets').value = String(d.bestOf); get('ch-auto').value = d.auto ? 'auto' : 'accept';
            show('ch-winner', !!state.champion); get('ch-winner').textContent = state.champion ? `Winner: ${state.champion}` : '';
            get('ch-final').textContent = state.over && !state.champion ? 'Nobody is left, so you decide who wins.' : state.final ? `The final: ${state.final.top} vs ${state.final.under}. ${state.final.won ? 'One win each, so the next one decides it.' : `${state.final.top} needs one win, ${state.final.under} needs two.`}` : '';
            get('ch-rules').replaceChildren(...challengeRules(d).map(t => element('li', '', t)));
            const view = get('ch-view'), left = view.scrollLeft;
            const picture = challengePicture(d, state);
            if (Number(picture.getAttribute('width')) <= 480) { picture.style.maxWidth = '100%'; picture.style.height = 'auto'; }   // a small one fits a phone whole
            view.replaceChildren(picture); view.scrollLeft = left;
            renderNewChallenge(d, state);
            renderPending(d, state);
            renderChallengeForm(d, state);
            // The newest first, with its number
            const small = 'shrink-0 px-2 py-1 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline underline-offset-2';
            show('ch-log-card', d.events.length > 0);
            get('ch-log').replaceChildren(...state.steps.map((s, i) => {
                const button = (text, action, label) => { const b = element('button', small, text); b.type = 'button'; b.dataset[action] = i; b.setAttribute('aria-label', label); return b; };
                const what = challengeLine(d, s), words = what.map(x => typeof x === 'string' ? x : x.t).join(''), text = element('span', 'flex-1 min-w-[12rem] break-words' + (s.problem ? ' text-amber-900 dark:text-amber-200' : ''));
                text.append(...what.map(x => typeof x === 'string' ? x : element('span', x.b ? 'font-bold' : '', x.t)));
                return element('li', 'flex flex-wrap items-baseline gap-x-2 px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800', element('span', 'w-8 text-right text-xs text-slate-600 dark:text-slate-300', `${i + 1}.`), text, element('span', 'ml-auto whitespace-nowrap', ...(s.event.out === undefined ? [button('Edit', 'edit', `Edit number ${i + 1}: ${words}`)] : []), button('Remove', 'remove', `Remove number ${i + 1}: ${words}`)));
            }).reverse());
            const inn = state.table.filter(x => !x.out).map(x => x.name), leaving = get('ch-out'), was = leaving.value;
            show('ch-leave-card', !state.over);
            leaving.replaceChildren(...inn.map(n => new Option(n, n))); if (inn.includes(was)) leaving.value = was;
            setPreview('ch-preview', challengeDoc(d, state));
        }

        // Who can be challenged by the player who is chosen
        function renderNewChallenge(d, state) {
            const get = id => document.getElementById(id), a = get('ch-a'), b = get('ch-b'), names = state.table.filter(x => !x.out).map(x => x.name).sort((p, q) => p.localeCompare(q)), waiting = new Set(d.pending.flatMap(x => [`${x.a}\n${x.b}`, `${x.b}\n${x.a}`]));
            const under = n => state.players.get(n).over ? `${n} (under ${state.players.get(n).over})` : n, wasA = a.value, wasB = b.value;
            get('ch-new').classList.toggle('hidden', state.over);
            if (state.over) return;
            const canPlay = n => names.some(m => m !== n && !state.problem(n, m) && !waiting.has(`${n}\n${m}`)), first = names.filter(canPlay);
            a.replaceChildren(...first.map(n => new Option(under(n), n))); if (first.includes(wasA)) a.value = wasA;
            const second = names.filter(n => n !== a.value && !state.problem(a.value, n) && !waiting.has(`${a.value}\n${n}`));
            b.replaceChildren(...second.map(n => new Option(under(n), n))); if (second.includes(wasB)) b.value = wasB;
            get('ch-new-form').classList.toggle('hidden', !first.length);
            get('ch-new-note').textContent = !first.length ? 'Everyone who can battle has a challenge open.' : d.auto ? 'It is locked in at once.' : 'It is locked in once you click Accept.';
        }

        function renderPending(d, state) {
            const box = document.getElementById('ch-pending');
            const button = (text, action, i, main, label) => { const b = element('button', 'px-3 py-1.5 rounded-lg text-xs font-semibold ' + (main ? 'bg-pp-blue hover:bg-blue-800 text-white' : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'), text); b.type = 'button'; b.dataset[action] = i; b.setAttribute('aria-label', `${text}: ${label}`); return b; };
            box.replaceChildren(...d.pending.map((x, i) => {
                const why = state.problem(x.a, x.b), label = `${x.a} vs ${x.b}`;
                return element('li', 'flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800', element('span', 'flex-1 min-w-[12rem] text-sm text-slate-800 dark:text-slate-100 break-words', element('span', 'font-semibold', x.a), x.locked ? ' vs ' : ' challenges ', element('span', 'font-semibold', x.b),
                    element('span', 'block text-xs ' + (why ? 'font-semibold text-amber-900 dark:text-amber-200' : 'text-slate-600 dark:text-slate-300'), why ? `Cannot be played now: ${why}` : x.locked ? 'Locked in' : 'Waiting for an answer')),
                    ...(why ? [] : x.locked ? [button('Enter result', 'result', i, true, label)] : [button('Accept', 'accept', i, true, label)]), button(x.locked ? 'Cancel' : 'Decline', 'drop', i, false, label));
            }));
            document.getElementById('ch-pending-none').classList.toggle('hidden', d.pending.length > 0 || state.over);
        }

        // The form for a result. It keeps what was typed while the rest of the page is drawn again.
        function renderChallengeForm(d, state) {
            const get = id => document.getElementById(id), form = get('ch-form');
            const x = challengeEdit && (challengeEdit.event !== undefined ? d.events[challengeEdit.event] : d.pending[challengeEdit.pending]), key = x ? JSON.stringify([d.id, challengeEdit, x.a, x.b]) : '';
            if (!x || x.a === undefined || (challengeEdit.pending !== undefined && state.problem(x.a, x.b))) challengeEdit = null;
            form.classList.toggle('hidden', !challengeEdit);
            if (!challengeEdit) { form.dataset.key = ''; return; }
            if (form.dataset.key === key) return;
            form.dataset.key = key;
            const r = x.r, points = d.type === 'points', put = (id, v) => { get(id).value = v ?? ''; };
            get('ch-form-title').textContent = challengeEdit.event === undefined ? `Result: ${x.a} vs ${x.b}` : `Correct number ${challengeEdit.event + 1}: ${x.a} vs ${x.b}`;
            [['ch-score-a-name', x.a], ['ch-score-b-name', x.b], ['ch-points-a-name', x.a], ['ch-points-b-name', x.b]].forEach(([id, n]) => { get(id).textContent = n; });
            put('ch-score-a', r?.a); put('ch-score-b', r?.b); put('ch-note', r?.note); get('ch-how').value = r?.how || '';
            get('ch-win').replaceChildren(new Option('Choose', ''), new Option(x.a, '0'), new Option(x.b, '1'), ...(points ? [new Option('Nobody, it is a tie', 'tie')] : [])); get('ch-win').value = !r ? '' : r.win === null ? 'tie' : String(r.win);
            get('ch-points').classList.toggle('hidden', !points);
            put('ch-points-a', r ? x.p[0] : ''); put('ch-points-b', r ? x.p[1] : '');
            form.dataset.mirror = r ? '' : 'ch-points-b';   // the box that follows the other one until something is typed in it
            get('ch-problem').textContent = '';
        }

        // The settings of a new one that belong to its type
        function showChallengeFields() {
            const get = id => document.getElementById(id), type = get('ch-type').value, names = parsePlayers(get('ch-players').value).length;
            get('ch-points-fields').classList.toggle('hidden', type !== 'points');
            get('ch-players-count').textContent = plural(names, 'player');
            const draft = { type, auto: get('ch-lock').value === 'auto', start: Number(get('ch-start').value) || 0, limit: Number(get('ch-limit').value) || 0 };
            get('ch-setup-rules').replaceChildren(...challengeRules(draft).map(t => element('li', '', t)));
        }
        function setupChallenge() {
            const get = id => document.getElementById(id), number = id => get(id).value.trim() === '' ? null : Number(get(id).value);
            const lengths = () => BEST_OF.map(n => new Option(firstTo(n), String(n)));
            get('ch-new-sets').replaceChildren(...lengths()); get('ch-new-sets').value = '3'; get('ch-sets').replaceChildren(...lengths());
            for (const [id, key] of [['ch-community', 'pp-community'], ['ch-author', 'pp-author']]) { try { get(id).value = localStorage.getItem(key) || ''; } catch (e) { /* storage blocked */ } }
            try { challengeId = localStorage.getItem('pp-challenge'); } catch (e) { /* storage blocked */ }
            get('tab-challenge').addEventListener('click', () => switchTab('challenge'));
            // From the Generate tab, with whatever was typed there
            get('btn-open-challenge').addEventListener('click', () => {
                if (openChallengeEntry()) rememberChallenge(null);
                const players = [...parsePlayers(get('gen-seeded').value), ...parsePlayers(get('gen-players').value)];
                if (players.length && !get('ch-players').value.trim()) get('ch-players').value = players.join('\n');
                for (const key of ['community', 'tournament', 'author']) if (get(`gen-${key}`).value.trim()) get(`ch-${key}`).value = get(`gen-${key}`).value;
                switchTab('challenge');
            });
            ['ch-type', 'ch-lock', 'ch-start', 'ch-limit', 'ch-players'].forEach(id => get(id).addEventListener('input', () => { get('ch-setup-problem').textContent = ''; showChallengeFields(); }));
            get('ch-setup').addEventListener('submit', e => {
                e.preventDefault();
                const names = parsePlayers(get('ch-players').value), type = get('ch-type').value, start = cleanPoints(number('ch-start')), limit = cleanPoints(number('ch-limit')), twice = findDuplicateNames(names, [], true);
                const problem = names.length < 2 ? 'Enter at least 2 players, one per line.' : names.length > MAX_CHALLENGERS ? `An open challenge has up to ${MAX_CHALLENGERS} players, and this is ${names.length}.` : twice.length ? `${listed(twice)} ${twice.length > 1 ? 'are' : 'is'} in the list twice.`
                    : names.some(n => /@(?:everyone|here)\b/i.test(n)) ? 'A name could notify your whole Discord server. Remove the @ from it.' : type === 'points' && (start === null || limit === null) ? 'Enter the points that everyone starts with, and the points at which someone is out.' : type === 'points' && limit >= start ? 'Everyone has to start with more points than the number at which someone is out.' : '';
                get('ch-setup-problem').textContent = problem;
                if (problem) return;
                const now = Date.now(), id = `open-${now}-${[...crypto.getRandomValues(new Uint8Array(2))].map(x => x.toString(16).padStart(2, '0')).join('')}`;
                const d = cleanChallenge({ id, type, auto: get('ch-lock').value === 'auto', ...(type === 'points' ? { start, limit } : {}), bestOf: Number(get('ch-new-sets').value), players: names.join('\n'), author: cleanLabel(get('ch-author').value), created: now, updated: now, event: { community: get('ch-community').value, tournament: get('ch-tournament').value }, pending: [], events: [] });
                if (!d) { get('ch-setup-problem').textContent = 'That list cannot be used. Check the names.'; return; }
                rememberChallenge(id);
                storeHistory([d, ...loadHistory()]);
                get('ch-players').value = ''; get('ch-tournament').value = '';
                renderChallenge();
                showToast('Started. It is saved in History, and opens here again next time.', 'success');
            });
            get('btn-ch-new').addEventListener('click', () => { rememberChallenge(null); renderChallenge(); get('ch-players').focus(); });
            get('ch-sets').addEventListener('change', () => saveChallenge(() => ({ bestOf: Number(get('ch-sets').value) })));
            get('ch-auto').addEventListener('change', () => saveChallenge(d => ({ auto: get('ch-auto').value === 'auto', ...(get('ch-auto').value === 'auto' ? { pending: d.pending.map(x => ({ ...x, locked: true })) } : {}) })));
            get('ch-a').addEventListener('change', () => { const d = openChallengeEntry(); if (d) renderNewChallenge(d, challengeState(d)); });
            get('ch-new-form').addEventListener('submit', e => {
                e.preventDefault();
                const a = get('ch-a').value, b = get('ch-b').value, d = openChallengeEntry();
                if (!d || !a || !b || challengeState(d).problem(a, b)) { renderChallenge(); return; }
                saveChallenge(x => ({ pending: [...x.pending, { a, b, locked: x.auto, at: Math.floor(Date.now() / 1000) }] }));
            });
            // The buttons say which challenge they are for. If another tab changed the list meanwhile, nothing is done.
            const same = (d, i, li) => { const x = d.pending[i]; return !!x && li.querySelector('.font-semibold')?.textContent === x.a; };
            get('ch-pending').addEventListener('click', e => {
                const b = e.target.closest('button'), d = openChallengeEntry();
                if (!b || !d) return;
                const [action, value] = Object.entries({ ...b.dataset })[0] || [], i = Number(value);
                if (!same(d, i, b.closest('li'))) { renderChallenge(); return; }
                if (action === 'accept') saveChallenge(x => ({ pending: x.pending.map((y, k) => k === i ? { ...y, locked: true, at: Math.floor(Date.now() / 1000) } : y) }));
                else if (action === 'drop') { challengeEdit = null; saveChallenge(x => ({ pending: x.pending.filter((_, k) => k !== i) })); }
                else if (action === 'result') { challengeEdit = { pending: i }; renderChallenge(); get('ch-score-a').focus(); }
            });
            // A score says who won, and the points of one player are the other way round for the other until something else is typed
            ['ch-score-a', 'ch-score-b'].forEach(id => get(id).addEventListener('input', () => { const a = number('ch-score-a'), b = number('ch-score-b'); if (a !== null && b !== null && !get('ch-how').value) get('ch-win').value = a > b ? '0' : a < b ? '1' : openChallengeEntry()?.type === 'points' ? 'tie' : ''; }));
            for (const [id, other] of [['ch-points-a', 'ch-points-b'], ['ch-points-b', 'ch-points-a']]) get(id).addEventListener('input', () => {
                const form = get('ch-form'), n = number(id);
                if (form.dataset.mirror === id && get(other).value.trim() !== '') { form.dataset.mirror = ''; return; }
                if (form.dataset.mirror || get(other).value.trim() === '') { form.dataset.mirror = other; get(other).value = n === null || Number.isNaN(n) ? '' : String(n ? -n : 0); }
            });
            const close = () => { challengeEdit = null; renderChallenge(); };
            get('ch-cancel').addEventListener('click', close);
            get('ch-form').addEventListener('submit', e => {
                e.preventDefault();
                const d = openChallengeEntry(), edit = challengeEdit, x = d && edit && (edit.event !== undefined ? d.events[edit.event] : d.pending[edit.pending]);
                if (!x) { close(); return; }
                const a = number('ch-score-a'), b = number('ch-score-b'), how = get('ch-how').value, win = get('ch-win').value, points = d.type === 'points', p = points ? [cleanPoints(number('ch-points-a')), cleanPoints(number('ch-points-b'))] : [0, 0];
                const r = cleanResult({ win: win === '' ? undefined : win === 'tie' ? null : Number(win), go: null, a, b, t: 0, how, at: x.r?.at || Math.floor(Date.now() / 1000), note: get('ch-note').value });
                const by = a !== null && b !== null && !how ? a > b ? '0' : a < b ? '1' : 'tie' : null;
                const problem = [a, b].some(n => n !== null && !(Number.isInteger(n) && n >= 0 && n <= MAX_SCORE)) ? `Enter whole numbers from 0 to ${MAX_SCORE}, or leave a score empty if you do not know it.` : (a === null) !== (b === null) ? 'Enter both scores, or leave both empty.'
                    : by === 'tie' && !points ? 'Someone has to win. If the score is level, choose how it was decided, such as a coin flip.' : win === '' ? 'Choose who won.' : by && by !== win ? 'The score and the winner do not match.' : win === 'tie' && (a === null || how) ? 'For a tie, enter the level score and leave "Decided by" on the battles.'
                    : p.includes(null) ? 'Enter the points for both players. Use 0 if nothing changes.' : !r ? 'That result cannot be saved. Check the score.' : edit.event === undefined && challengeState(d).problem(x.a, x.b);
                get('ch-problem').textContent = problem || '';
                if (problem) return;
                const before = challengeState(d), event = { a: x.a, b: x.b, r, p };
                challengeEdit = null;
                if (!saveChallenge(y => edit.event !== undefined ? { events: y.events.map((z, k) => k === edit.event ? event : z) } : { pending: y.pending.filter((_, k) => k !== edit.pending), events: [...y.events, event] })) return;
                const now = challengeState(openChallengeEntry()), step = now.steps[edit.event ?? now.steps.length - 1], lost = now.steps.filter(s => s.problem).length - before.steps.filter(s => s.problem).length;
                showToast(edit.event !== undefined ? `Corrected.${lost > 0 ? ` ${plural(lost, 'later battle')} no longer ${lost > 1 ? 'count' : 'counts'}, because of who was out or on the same side by then.` : ''}` : step.said.length ? `${step.said.join('. ')}.` : 'Result saved.', lost > 0 ? 'info' : 'success');
            });
            // Removing something changes everything after it, so it takes two clicks
            let armed = null;
            get('ch-log').addEventListener('click', e => {
                const b = e.target.closest('button'), d = openChallengeEntry();
                if (!b || !d) return;
                if (b.dataset.edit !== undefined) { challengeEdit = { event: Number(b.dataset.edit) }; renderChallenge(); get('ch-form').scrollIntoView?.({ block: 'center' }); get('ch-score-a').focus(); return; }
                const i = Number(b.dataset.remove), key = JSON.stringify([d.id, i, d.events[i]]);
                if (armed !== key) { armed = key; b.textContent = 'Sure?'; setTimeout(() => { if (armed === key) { armed = null; if (b.isConnected) b.textContent = 'Remove'; } }, 5000); return; }
                armed = null; challengeEdit = null;
                if (saveChallenge(y => ({ events: y.events.filter((_, k) => k !== i) }))) showToast('Removed. Everything after it was worked out again.', 'info');
            });
            get('ch-leave').addEventListener('submit', e => {
                e.preventDefault();
                const out = get('ch-out').value, d = openChallengeEntry();
                if (!d || !out || challengeState(d).players.get(out)?.out) { renderChallenge(); return; }
                const note = get('ch-out-note').value;
                if (saveChallenge(y => ({ pending: y.pending.filter(x => x.a !== out && x.b !== out), events: [...y.events, { out, at: Math.floor(Date.now() / 1000), note }] }))) { get('ch-out-note').value = ''; showToast(`${out} dropped out.`, 'success'); }
            });
            get('btn-copy-ch').addEventListener('click', () => {
                const blocks = get('ch-preview')._blocks;
                if (!blocks) return;
                const post = renderDoc(blocks, copyFormat);
                copyText(post, copiedMessage(post, 'Challenge post copied.'));
            });
            get('ch-parts').addEventListener('click', async e => {
                const b = e.target.closest('[data-part]'), i = Number(b?.dataset.part);
                if (b && await copyText(postParts('ch-preview')[i], `Part ${i + 1} copied.`)) partCopied('ch-preview', i);
            });
            window.addEventListener('storage', e => { if (e.key === HISTORY_KEY) renderChallenge(); });
        }
        function openChallenge(id) {
            rememberChallenge(id);
            switchTab('challenge');
            const d = openChallengeEntry();
            showToast(d ? `Opened "${drawTitle(d)}".` : 'That challenge is no longer in History.', d ? 'success' : 'error');
        }
