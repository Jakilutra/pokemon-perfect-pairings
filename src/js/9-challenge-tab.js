
        // ============================================================
        // THE CHALLENGES TAB: an open challenge from its start to its winner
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
            if (next) next.pending = openChallenges(next);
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
            const state = challengeState(d);
            get('ch-title').textContent = eventTitle(d.event, challengeName(d));
            get('ch-count').textContent = [...(d.event.community || d.event.tournament || !OWN_NAME.includes(d.type) ? [CHALLENGES[d.type]] : []), state.about, ...(d.type === 'gauntlet' ? [] : [countsText(challengeCounts(state))])].join(' · ');
            get('ch-sets').value = String(d.bestOf); for (const [id, v] of [['ch-contact-days', d.contactDays], ['ch-play-days', d.playDays]]) if (document.activeElement !== get(id)) get(id).value = v ? String(Math.round(v * 100) / 100) : ''; get('ch-auto').value = d.auto ? 'auto' : 'accept';
            show('ch-winner', !!state.champion); get('ch-winner').textContent = state.champion ? `${d.type === 'gym' && !state.over ? 'First to finish' : 'Winner'}: ${state.champion}` : '';
            show('ch-auto-field', d.type !== 'gauntlet');
            get('ch-leave-text').textContent = { possession: 'They are out, their open challenges go, and whoever is under them is free.', king: 'They are out. If it is the champion, the next battle decides who has the title.', gauntlet: 'They are out, and the next one takes their turn.', stay: 'They are out. If they had stayed on, the next two who come forward play.', gym: 'A player is out. The gym of a leader closes, and badges that were earned there still count.' }[d.type] || 'They are out, and their open challenges go.';
            get('ch-final').textContent = state.note;
            get('ch-rules').replaceChildren(...challengeRules(d).map(t => element('li', '', t)));
            const view = get('ch-view'), left = view.scrollLeft;
            const picture = challengePicture(d, state);
            if (Number(picture.getAttribute('width')) <= 520) { picture.style.maxWidth = '100%'; picture.style.height = 'auto'; }   // a small one fits a phone whole
            view.replaceChildren(picture); view.scrollLeft = left;
            renderNewChallenge(d, state);
            renderPending(d, state);
            renderChallengeForm(d, state);
            renderChallengeReminders(d, state);
            // The newest first, with its number
            const small = 'shrink-0 px-2 py-1 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline underline-offset-2';
            show('ch-log-card', d.events.length > 0);
            get('ch-log').replaceChildren(...state.steps.map((s, i) => {
                const button = (text, action, label) => { const b = element('button', small, text); b.type = 'button'; b.dataset[action] = i; b.setAttribute('aria-label', label); return b; };
                const what = challengeLine(d, s), words = what.map(x => typeof x === 'string' ? x : x.t).join(''), text = element('span', 'flex-1 min-w-[12rem] break-words' + (s.problem ? ' text-amber-900 dark:text-amber-200' : ''));
                text.append(...what.map(x => typeof x === 'string' ? x : element('span', x.b ? 'font-bold' : '', x.t)));
                return element('li', 'flex flex-wrap items-baseline gap-x-2 px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800', element('span', 'w-8 text-right text-xs text-slate-600 dark:text-slate-300', `${i + 1}.`), text, element('span', 'ml-auto whitespace-nowrap', ...(s.event.out === undefined ? [button('Edit', 'edit', `Edit number ${i + 1}: ${words}`)] : []), button('Remove', 'remove', `Remove number ${i + 1}: ${words}`)));
            }).reverse());
            const inn = [...state.table, ...(state.leaders || [])].filter(x => !x.out).map(x => x.name), leaving = get('ch-out'), was = leaving.value;
            show('ch-leave-card', !state.over);
            leaving.replaceChildren(...inn.map(n => new Option(n, n))); if (inn.includes(was)) leaving.value = was;
            renderChallengeStage(d, state);
            setPreview('ch-preview', challengeDoc(d, state));
        }

        // The next stage: the best of the standings go on to a bracket, a gauntlet, groups or Swiss. Whoever dropped out does not, but whoever was beaten can.
        function challengeStage(d, state) {
            const get = id => document.getElementById(`ch-stage-${id}`), gone = new Set(d.events.filter(e => e.out !== undefined).map(e => e.out)), table = state.table.filter(x => !gone.has(x.name)), kind = get('kind').value, groups = isRR({ format: kind }), swiss = isSwiss({ format: kind }), line = isGauntlet({ format: kind });
            const people = table.slice(0, Number(get('count').value)), n = people.length, seeded = !swiss && get('mode').value === 'fixed', G = Number(get('groups').value) || 1;
            const settings = groups ? { groups: G, groupMax: Math.min(MAX_GROUP_SIZE, Math.max(3, Math.ceil(n / G))) } : swiss ? { rounds: Number(get('rounds').value) || 1 } : {};
            const problem = kind.startsWith('double') && n < 3 ? 'Double elimination needs at least 3 players.' : groups && n < 3 ? 'Groups need at least 3 players.' : line ? gauntletProblem(people.map(x => x.name)) : '';
            // Who is level on the last place that goes on, so that the order of the list decided it
            const same = (a, b) => state.byPlace(a, b) === 0, last = people.at(-1), next = table[n], level = last && next && same(last, next) ? table.filter(x => same(x, last)).map(x => x.name) : [], byList = people.some((x, i) => i && same(people[i - 1], x));   // byList: whether that decided the order of any two who go on
            return { kind, table, people, seeded, fixed: seeded && !groups, settings, problem, groups, swiss, level, byList };
        }
        function renderChallengeStage(d, state) {
            const get = id => document.getElementById(`ch-stage-${id}`), show = (id, on) => get(id).classList.toggle('hidden', !on), kinds = get('kind'), select = get('count');
            showKinds(kinds, false);
            const size = challengeStage(d, state).table.length, was = get('card').dataset.of === d.id ? Number(select.value) : 0;
            document.getElementById('ch-stage-card').classList.toggle('hidden', size < 2 || !d.events.length);
            if (size < 2) return;
            select.replaceChildren(...Array.from({ length: size - 1 }, (_, i) => new Option(String(i + 2), String(i + 2))));
            select.value = String(was >= 2 && was <= size ? was : Math.min(size, 8));
            get('card').dataset.of = d.id;
            const again = isRankedKind(kinds.value), key = `${select.value} ${kinds.value}`;
            get('mode').options[0].textContent = again ? 'Everyone seeded by where they stand, then drawn' : 'Everyone seeded by where they stand, no draw';
            stageLengths(Number(select.value), get('card').dataset.size !== key ? {} : null, 'ch-stage'); get('card').dataset.size = key;
            const { kind, people, fixed, problem, groups, swiss, level, byList, seeded } = challengeStage(d, state), name = get('name');
            show('groups-field', groups); show('rounds-field', swiss); show('mode-field', !swiss);
            if (['Knockout', 'Second stage', 'Gauntlet'].includes(name.value) && document.activeElement !== name) name.value = again ? 'Second stage' : isGauntlet({ format: kind }) ? 'Gauntlet' : 'Knockout';
            get('note').textContent = [!state.over && 'It is still going on, so this goes by where everyone stands now.', level.length && `${listed(level)} are level for the last place. You can change who is in on the Generate tab before the draw${fixed ? ', if you choose one that is drawn' : ''}.`, seeded && byList && 'Players who are level are in the order of the player list.', fixed ? 'The seeds follow from the standings, so there is nothing to draw.' : 'You announce a draw time and post the list as for any draw.'].filter(Boolean).join(' ');
            get('players').textContent = `${seeded ? 'Seeds, in order' : 'To be drawn'}: ${people.map(x => x.name).join(', ')}`;
            get('problem').textContent = problem;
            get('go').disabled = !!problem;
            get('go').textContent = `Set up the ${groups ? 'groups' : swiss ? 'Swiss rounds' : isGauntlet({ format: kind }) ? 'gauntlet' : 'bracket'}`;
            get('links').replaceChildren(...loadHistory().filter(x => x.from === d.id).map(x => stageLink(`Open the ${isRanked(x) || isRankedKind(x.waiting?.kind) ? 'next stage' : isGauntlet(x) || x.waiting?.kind === 'gauntlet' ? 'gauntlet' : 'bracket'}: ${drawTitle(x)}`, x)));
        }

        // Who can be challenged by the player who is chosen
        function renderNewChallenge(d, state) {
            const get = id => document.getElementById(id), a = get('ch-a'), b = get('ch-b'), names = [...state.table, ...(state.leaders || [])].filter(x => !x.out).map(x => x.name).sort((p, q) => p.localeCompare(q)), waiting = new Set(d.pending.flatMap(x => [`${x.a}\n${x.b}`, `${x.b}\n${x.a}`]));
            const under = n => { const x = state.players.get(n); return x.over ? `${n} (under ${x.over})` : x.gym ? `${n} (${x.gym})` : n; }, wasA = a.value, wasB = b.value;
            get('ch-new').classList.toggle('hidden', state.over);
            if (state.over) return;
            const asks = n => !(state.players.get(n).leader || n === state.king);   // a gym leader and a champion are challenged, and do not challenge
            const canPlay = n => asks(n) && names.some(m => m !== n && !state.problem(n, m) && !waiting.has(`${n}\n${m}`)), first = names.filter(canPlay);
            a.replaceChildren(...first.map(n => new Option(under(n), n))); if (first.includes(wasA)) a.value = wasA;
            const second = names.filter(n => n !== a.value && !state.problem(a.value, n) && !waiting.has(`${a.value}\n${n}`));
            b.replaceChildren(...second.map(n => new Option(under(n), n))); if (second.includes(wasB)) b.value = wasB;
            get('ch-new-form').classList.toggle('hidden', !first.length || d.type === 'gauntlet');
            get('ch-new-title').textContent = d.type === 'gauntlet' ? 'The next match' : inTurn(d) ? 'Challenges, in the order of their turn' : 'Challenges';
            get('ch-new-note').textContent = d.type === 'gauntlet' ? 'It follows from the results, so there is nothing to choose.' : !first.length ? 'Everyone who can battle has a challenge open.' : d.auto ? 'It is locked in at once.' : 'It is locked in once you click Accept.';
        }

        function renderPending(d, state) {
            const box = document.getElementById('ch-pending');
            const button = (text, action, i, main, label) => { const b = element('button', 'px-3 py-1.5 rounded-lg text-xs font-semibold ' + (main ? 'bg-pp-blue hover:bg-blue-800 text-white' : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'), text); b.type = 'button'; b.dataset[action] = i; b.setAttribute('aria-label', `${text}: ${label}`); return b; };
            box.replaceChildren(...d.pending.map((x, i) => {
                const why = state.problem(x.a, x.b), label = `${x.a} vs ${x.b}`;
                return element('li', 'flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800', element('span', 'flex-1 min-w-[12rem] text-sm text-slate-800 dark:text-slate-100 break-words', element('span', 'font-semibold', x.a), x.locked ? ' vs ' : ' challenges ', element('span', 'font-semibold', x.b),
                    element('span', 'block text-xs ' + (why ? 'font-semibold text-amber-900 dark:text-amber-200' : 'text-slate-600 dark:text-slate-300'), why ? `Cannot be played now: ${why}` : x.locked ? ['Locked in', ...deadlineTexts(challengeDeadlines(d, i))].join(' · ') : 'Waiting for an answer')),
                    ...(why ? [] : x.locked ? [button('Enter result', 'result', i, true, label)] : [button('Accept', 'accept', i, true, label)]), ...(d.type === 'gauntlet' ? [] : [button(x.locked ? 'Cancel' : 'Decline', 'drop', i, false, label)]), ...(x.locked && !why ? [arrangeFields(label, arrangedFor(x.arranged, [x.a, x.b]), `${x.a}\n${x.b}`, true)] : []));
            }));
            document.getElementById('ch-pending-none').classList.toggle('hidden', d.pending.length > 0 || state.over);
        }

        // The battle that is being entered or corrected, and a text that says which one it is. The list can change while the form is open, here or in another tab, and then its place in the list is another battle.
        // The form follows its battle to its new place. If it is gone, nothing takes its place.
        function editedBattle(d) {
            if (!challengeEdit) return null;
            if (challengeEdit.event !== undefined) return d.events[challengeEdit.event];
            if (challengeEdit.key !== undefined && editKey(d, d.pending[challengeEdit.pending]) !== challengeEdit.key) challengeEdit.pending = d.pending.findIndex(x => editKey(d, x) === challengeEdit.key);
            return d.pending[challengeEdit.pending];
        }
        const editKey = (d, x) => x?.a === undefined ? '' : JSON.stringify([d.id, challengeEdit.event === undefined ? 'new' : challengeEdit.event, x.a, x.b]);
        const EDIT_MOVED = 'The list of challenges changed while you were entering a result, so nothing was saved. Open that match again.';
        // The form for a result. It keeps what was typed while the rest of the page is drawn again.
        function renderChallengeForm(d, state) {
            const get = id => document.getElementById(id), form = get('ch-form');
            const x = editedBattle(d), key = x ? editKey(d, x) : '';
            // Another battle has taken its place: it is not switched to that one, unless it was opened just now
            if (challengeEdit?.key !== undefined && challengeEdit.key !== key) { challengeEdit = null; form.classList.add('hidden'); form.dataset.key = ''; showToast(EDIT_MOVED, 'error'); return; }
            if (!x || x.a === undefined || (challengeEdit.pending !== undefined && state.problem(x.a, x.b))) challengeEdit = null;
            form.classList.toggle('hidden', !challengeEdit);
            if (!challengeEdit) { form.dataset.key = ''; return; }
            challengeEdit.key = key;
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
            const get = id => document.getElementById(id), type = get('ch-type').value, names = parsePlayers(get('ch-players').value).length, show = (id, on) => get(id).classList.toggle('hidden', !on);
            show('ch-points-fields', type === 'points'); show('ch-king-fields', type === 'king'); show('ch-lives-field', type === 'possession'); show('ch-gym-fields', type === 'gym');
            const gyms = gymLeaders(get('ch-leaders').value).length; get('ch-leaders-count').textContent = plural(gyms, 'gym');
            get('ch-players-count').textContent = plural(names, 'player');
            const draft = { type, auto: get('ch-lock').value === 'auto', start: Number(get('ch-start').value) || 0, limit: Number(get('ch-limit').value) || 0, mostLives: get('ch-lives').value.trim() === '' ? null : Number(get('ch-lives').value), wins: Number(get('ch-wins').value) || 0, first: get('ch-first').checked, needed: Number(get('ch-needed').value) || 0, tries: Number(get('ch-tries').value) || 0, contactDays: Number(get('ch-new-contact').value) || 0, playDays: Number(get('ch-new-play').value) || 0 };
            get('ch-setup-rules').replaceChildren(...challengeRules(draft).map(t => element('li', '', t)));
        }
        function setupChallenge() {
            const get = id => document.getElementById(id), number = id => get(id).value.trim() === '' ? null : Number(get(id).value);
            const lengths = () => BEST_OF.map(n => new Option(firstTo(n), String(n)));
            get('ch-new-sets').replaceChildren(...lengths()); get('ch-new-sets').value = '3'; get('ch-sets').replaceChildren(...lengths());
            for (const [id, key] of [['ch-community', 'pp-community'], ['ch-author', 'pp-author']]) { try { get(id).value = localStorage.getItem(key) || ''; } catch (e) { /* storage blocked */ } }
            try { challengeId = localStorage.getItem('pp-challenge'); } catch (e) { /* storage blocked */ }
            get('tab-challenge').addEventListener('click', () => switchTab('challenge'));
            for (const id of ['count', 'kind', 'mode', 'groups', 'rounds']) get(`ch-stage-${id}`).addEventListener('change', () => { const d = openChallengeEntry(); if (d) renderChallengeStage(d, challengeState(d)); });
            get('ch-stage-go').addEventListener('click', () => {
                const d = openChallengeEntry(), plan = d && challengeStage(d, challengeState(d));
                if (!plan || plan.problem || plan.people.length < 2) return;
                const names = plan.people.map(x => x.name);
                startStage({ from: d.id, kind: plan.kind, settings: plan.settings, fixed: plan.fixed, seeded: plan.seeded ? names : [], players: plan.seeded ? [] : names, author: d.author, groups: null, event: { community: d.event.community, tournament: d.event.tournament, round: cleanLabel(get('ch-stage-name').value) } });
            });
            // From the Generate tab, with whatever was typed there
            get('btn-open-challenge').addEventListener('click', () => {
                if (openChallengeEntry()) rememberChallenge(null);
                const players = [...parsePlayers(get('gen-seeded').value), ...parsePlayers(get('gen-players').value)];
                if (players.length && !get('ch-players').value.trim()) get('ch-players').value = players.join('\n');
                for (const key of ['community', 'tournament', 'author']) if (get(`gen-${key}`).value.trim()) get(`ch-${key}`).value = get(`gen-${key}`).value;
                switchTab('challenge');
            });
            ['ch-type', 'ch-lock', 'ch-start', 'ch-limit', 'ch-players', 'ch-lives', 'ch-wins', 'ch-first', 'ch-leaders', 'ch-needed', 'ch-tries', 'ch-new-contact', 'ch-new-play'].forEach(id => get(id).addEventListener('input', () => { get('ch-setup-problem').textContent = ''; showChallengeFields(); }));
            get('ch-setup').addEventListener('submit', e => {
                e.preventDefault();
                const names = parsePlayers(get('ch-players').value), type = get('ch-type').value, start = cleanPoints(number('ch-start')), limit = cleanPoints(number('ch-limit')), gym = type === 'gym', gyms = gym ? gymLeaders(get('ch-leaders').value) : [], twice = findDuplicateNames(names, gyms.map(g => g.name), true);
                const [wins, needed, tries] = ['ch-wins', 'ch-needed', 'ch-tries'].map(id => number(id) ?? 0), whole = (n, most) => Number.isInteger(n) && n >= 0 && n <= most;
                const problem = names.length < (gym ? 1 : 2) ? `Enter at least ${gym ? 'one player' : '2 players, one per line'}.` : names.length > MAX_CHALLENGERS ? `There can be up to ${MAX_CHALLENGERS} players, and this is ${names.length}.` : gym && !gyms.length ? 'Enter at least one gym leader.' : gyms.length > MAX_GYMS ? `There can be up to ${MAX_GYMS} gyms, and this is ${gyms.length}.` : twice.length ? `${listed(twice)} ${twice.length > 1 ? 'are' : 'is'} ${gym ? 'there' : 'in the list'} twice.${gym ? ' A gym leader cannot be one of the players too.' : ''}`
                    : type === 'possession' && !whole(number('ch-lives') ?? 0, 99) ? 'Enter the most extra lives as a whole number from 0 to 99, or leave it empty for any number.' : type === 'king' && !whole(wins, 99) ? 'Enter how many defences in a row win it, as a whole number up to 99, or leave it empty.' : gym && !whole(needed, gyms.length) ? `Enter how many badges somebody needs, up to ${gyms.length}, or leave it empty for all.` : gym && !whole(tries, 99) ? 'Enter the attempts at each gym as a whole number, or leave it empty for any number.'
                    : [...names, ...gyms.flatMap(g => [g.name, g.gym])].some(n => /@(?:everyone|here)\b/i.test(n)) ? 'A name could notify your whole Discord server. Remove the @ from it.' : type === 'points' && (start === null || limit === null) ? 'Enter the points that everyone starts with, and the points at which someone is out.' : type === 'points' && limit >= start ? 'Everyone has to start with more points than the number at which someone is out.' : '';
                const time = ['ch-new-contact', 'ch-new-play'].map(id => number(id) ?? 0), late = problem || (time.some(n => !(n >= 0 && n <= 365)) ? 'Enter the days for a deadline as a number up to 365, or leave it empty.' : time[0] && time[1] && time[0] >= time[1] ? 'The time to contact each other has to be shorter than the time to play.' : '');
                get('ch-setup-problem').textContent = late;
                if (late) return;
                const now = Date.now(), id = `open-${now}-${[...crypto.getRandomValues(new Uint8Array(2))].map(x => x.toString(16).padStart(2, '0')).join('')}`;
                const d = cleanChallenge({ id, type, contactDays: time[0], playDays: time[1], auto: get('ch-lock').value === 'auto', ...(type === 'points' ? { start, limit } : {}), ...(type === 'possession' ? { mostLives: number('ch-lives') } : {}), ...(type === 'king' ? { wins, first: get('ch-first').checked } : gym ? { leaders: gyms.map(g => g.gym ? `${g.name}: ${g.gym}` : g.name).join('\n'), needed, tries } : {}), bestOf: Number(get('ch-new-sets').value), players: names.join('\n'), author: cleanLabel(get('ch-author').value), created: now, updated: now, event: { community: get('ch-community').value, tournament: get('ch-tournament').value }, pending: [], events: [] });
                if (!d) { get('ch-setup-problem').textContent = 'That list cannot be used. Check the names.'; return; }
                d.pending = openChallenges(d);
                rememberChallenge(id);
                storeHistory([d, ...loadHistory()]);
                get('ch-players').value = ''; get('ch-leaders').value = ''; get('ch-tournament').value = '';
                renderChallenge();
                showToast('Started. It is saved in History, and opens here again next time.', 'success');
            });
            get('btn-ch-new').addEventListener('click', () => { rememberChallenge(null); renderChallenge(); get('ch-players').focus(); });
            get('ch-sets').addEventListener('change', () => saveChallenge(() => ({ bestOf: Number(get('ch-sets').value) })));
            get('ch-auto').addEventListener('change', () => saveChallenge(d => ({ auto: get('ch-auto').value === 'auto', ...(get('ch-auto').value === 'auto' ? { pending: d.pending.map(x => ({ ...x, locked: true })) } : {}) })));
            for (const [id, key] of [['ch-contact-days', 'contactDays'], ['ch-play-days', 'playDays']]) get(id).addEventListener('change', () => { const n = number(id) ?? 0; if (n >= 0 && n <= 365) saveChallenge(() => ({ [key]: n })); else { showToast('Enter the days as a number up to 365, or leave it empty.', 'error'); renderChallenge(); } });
            // Whether they have been in touch, and when they play
            get('ch-pending').addEventListener('change', e => {
                const box = e.target.closest('[data-who]'), d = openChallengeEntry();
                if (!box || !d || halfTyped(e.target)) return;
                const i = d.pending.findIndex(x => `${x.a}\n${x.b}` === box.dataset.who);
                if (i < 0) { renderChallenge(); return; }
                saveChallenge(x => ({ pending: x.pending.map((y, k) => { if (k !== i) return y; const { arranged, ...rest } = y, next = readArranged(box, e.target); return next ? { ...rest, arranged: next } : rest; }) }));
            });
            get('ch-a').addEventListener('change', () => { const d = openChallengeEntry(); if (d) renderNewChallenge(d, challengeState(d)); });
            get('ch-new-form').addEventListener('submit', e => {
                e.preventDefault();
                const a = get('ch-a').value, b = get('ch-b').value, d = openChallengeEntry();
                if (!d || !a || !b || challengeState(d).problem(a, b)) { renderChallenge(); return; }
                saveChallenge(x => ({ pending: [...x.pending, { a, b, locked: x.auto, at: Math.floor(Date.now() / 1000) }] }));
            });
            // The buttons say which challenge they are for. If another tab changed the list meanwhile, nothing is done.
            const same = (d, i, li) => { const x = d.pending[i]; const [a, b] = li.querySelectorAll('.font-semibold'); return !!x && a?.textContent === x.a && b?.textContent === x.b; };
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
                const d = openChallengeEntry(), edit = challengeEdit, x = d && editedBattle(d);
                if (!x || edit.key !== editKey(d, x)) { challengeEdit = null; renderChallenge(); showToast(EDIT_MOVED, 'error'); return; }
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
