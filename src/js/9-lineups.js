
        // ============================================================
        // WHAT THE HOST ADDS TO THE RESULTS: a match for third place, what each position in a team plays, and line-ups
        // ============================================================
        function renderExtras(state) {
            const get = id => document.getElementById(id), size = lastDraw.teamSize, field = get('play-labels');
            get('play-third-field').classList.toggle('hidden', !canHaveThird(lastDraw) || lastDraw.pairs.length < 2);
            get('play-third').checked = hasThird(state.knockout);
            get('play-third-text').textContent = `A match for third place between the ${isThree(lastDraw) ? ofTeams('two players who did not win', lastDraw) : isTeamBracket(lastDraw) ? 'teams that lose' : 'losers of'} the ${isThree(lastDraw) ? 'three-way final' : 'semifinals'}`;
            get('play-playoff-field').classList.toggle('hidden', !isTeamLeague(lastDraw));
            get('play-playoff').checked = !!state.playoff;
            // Not where the announced format goes on with another stage: the match belongs to the last one
            get('play-solo-field').classList.toggle('hidden', !canSolo(lastDraw) || !state.solo && !!announcedNext(readFormat(lastDraw.rules), { ...lastDraw, stage: drawStage(state) }));
            get('play-solo').checked = state.solo;
            const title = get('play-reigning'), oneChampion = !size || state.solo;
            get('play-defence-field').classList.toggle('hidden', !canTitle(lastDraw) || !state.title && !!announcedNext(readFormat(lastDraw.rules), { ...lastDraw, stage: drawStage(state) }));
            get('play-defence').checked = !!state.title;
            get('play-defence-more').classList.toggle('hidden', !state.title);
            if (document.activeElement !== title || title.dataset.draw !== lastDraw.policyHash) title.value = state.entry?.reigning || '';
            title.dataset.draw = lastDraw.policyHash;
            title.placeholder = oneChampion ? 'Red' : `Champions: ${['Red', 'Blue', 'Green', 'Yellow', 'Gold', 'Silver', 'Crystal', 'Ruby', 'Sapphire', 'Emerald', 'Diamond', 'Pearl'].slice(0, size).join(', ')}`;
            get('play-defence-sets').value = state.titleSets ? String(state.titleSets) : '';
            get('play-reigning-problem').textContent = state.reigningIssue || (state.title && !state.reigning && state.winner ? `Enter the reigning champion${oneChampion ? '' : 's, as a team with its players'}, so that the title match can be played.` : '');
            get('play-labels-field').classList.toggle('hidden', !size);
            if (document.activeElement !== field || field.dataset.draw !== lastDraw.policyHash) field.value = state.labels.join(', ');
            field.dataset.draw = lastDraw.policyHash;
            get('play-swaps-field').classList.toggle('hidden', !size || isTeamDiv(lastDraw));
            get('play-swaps').value = state.swaps;
            get('play-labels-text').textContent = labelsText(lastDraw);
            get('play-labels-note').textContent = size ? `Such as a tier for each of the ${size} ${isTeamDiv(lastDraw) ? 'divisions' : 'positions'}, with a comma between them. They are shown with every match and in the post.` : '';
        }

        // Every match between two teams that are known, in the same shape for a group and a bracket: the first is the first to be played
        function teamDuels(state) {
            const own = state.groups && state.title?.known && state.title.duel ? [titleRow(state)] : [];
            if (state.groups) return [...state.groups.flatMap(x => x.matches), ...own].filter(m => m.boards && !m.off).map(m => ({ key: m.key, round: m.round, where: m.title ? `the ${m.title.toLowerCase()}` : `round ${m.round}`, sides: m.sides, duel: m.duel, boards: m.boards }));
            const lists = new Map();
            state.all.filter(m => m.part === 'M' && m.duel && !m.duel.bye && m.duel.teams.every(Boolean)).forEach(m => lists.set(m.duel, [...(lists.get(m.duel) || []), m]));
            return [...lists].map(([duel, boards]) => { const { phase } = boards[0]; return { key: duel.key, round: boards[0].round, phase, where: `${/^Round \d/.test(phase) ? '' : 'the '}${phase.toLowerCase()}`, sides: duel.names, duel, boards }; });
        }
        // Below a team bracket: a button for every match between two teams, the latest round first
        function lineupButtons(state) {
            if (!isTeamKind(state.knockout) || !state.swaps) return [];
            const rounds = new Map();
            teamDuels(state).forEach(m => rounds.set(m.phase, [...(rounds.get(m.phase) || []), m]));
            return [element('div', 'mt-4 space-y-2', element('h3', 'text-sm font-bold text-slate-900 dark:text-white', 'Line-ups'), ...[...rounds].reverse().map(([phase, list]) => element('div', 'flex flex-wrap items-center gap-2', element('span', 'text-xs font-semibold text-slate-600 dark:text-slate-300', phase), ...list.map(m => {
                const b = element('button', 'px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 break-words', `${m.duel.lineup.some(Boolean) ? 'Change' : 'Set'} ${m.sides.join(' vs ')}${m.duel.set ? ` (set ${m.duel.set})` : ''}`);
                b.type = 'button'; b.dataset.lineup = m.key;
                return b;
            }))))];
        }

        function setupExtras() {
            const get = id => document.getElementById(id), dialog = get('lineup-dialog');
            get('play-third').addEventListener('change', e => {
                const state = playState(), on = e.target.checked;
                // Its result would be lost without a word
                if (!on && hasThird(state?.knockout) && state.rounds.filter(isForThird).flat().some(m => m.result && !m.walkover)) { e.target.checked = true; showToast('The match for third place has a result. Remove that first.', 'error'); return; }
                if (!saveResults(() => ({ third: on }))) e.target.checked = !on;
            });
            get('play-playoff').addEventListener('change', e => {
                const state = playState(), on = e.target.checked;
                if (!on && state?.groups?.some(x => x.matches.some(m => m.ties?.some(b => b.result && !b.walkover)))) { e.target.checked = true; showToast('There are results of winners against each other. Remove those first.', 'error'); return; }
                if (!saveResults(() => ({ playoff: on, order: {} }))) e.target.checked = !on;
            });
            get('play-solo').addEventListener('change', e => {
                const state = playState(), on = e.target.checked;
                if (!on && state?.decider?.result && !state.decider.walkover) { e.target.checked = true; showToast('The partner match has a result. Remove that first.', 'error'); return; }
                if (!saveResults(() => ({ solo: on }))) e.target.checked = !on;
            });
            titleSetsMenu('play');
            const titlePlayed = () => playState()?.title?.matches.some(m => m.result && !m.walkover);
            const keepTitle = () => { if (!titlePlayed()) return false; showToast('The title match has a result. Remove that first.', 'error'); return true; };
            get('play-defence').addEventListener('change', e => { const on = e.target.checked; if (!on && keepTitle() || !saveResults(() => ({ defence: on }))) e.target.checked = !on; });
            get('play-defence-sets').addEventListener('change', e => saveResults(() => ({ titleSets: Number(e.target.value) || 0 })));
            get('play-reigning').addEventListener('change', e => {
                const now = lastSavedDraw()?.reigning || '', raw = lastDraw?.teamSize ? tidyTeams(e.target.value) : e.target.value, text = cleanReigning(raw);
                if (e.target.dataset.draw !== lastDraw?.policyHash) return;
                if (text !== now && keepTitle()) e.target.value = now;
                else if (text === now || saveResults(() => ({ reigning: text }))) e.target.value = text;
            });
            // Saved while typing: leaving the field by clicking a button would otherwise draw that button again, and the click would be lost
            let typing = null;
            const saveLabels = field => {
                clearTimeout(typing);
                const typed = cleanLabels(field.value, Infinity), size = lastDraw?.teamSize;
                if (!size || field.dataset.draw !== lastDraw.policyHash) return null;
                const now = typed.slice(0, size);
                return now.join() === (lastSavedDraw()?.labels || []).join() || saveResults(() => ({ labels: now })) ? { typed, size } : null;
            };
            get('play-labels').addEventListener('input', e => { clearTimeout(typing); typing = setTimeout(() => saveLabels(e.target), 300); });
            get('play-labels').addEventListener('change', e => {
                const { typed, size } = saveLabels(e.target) || {};
                if (!typed) return;
                e.target.value = typed.slice(0, size).join(', ');
                if (typed.length > size) showToast(`A team has ${size} ${isTeamDiv(lastDraw) ? 'divisions' : 'positions'}, so only the first ${size} labels are used.`, 'info');
            });

            get('play-swaps').addEventListener('change', e => {
                const had = Object.keys(lastSavedDraw()?.lineups || {}).length;
                if (saveResults(() => ({ swaps: cleanSwaps(e.target.value) })) && had && !e.target.value) showToast('Line-ups can no longer be changed. The ones that were set stay as they are.', 'info');
            });

            // ---- line-ups ----
            let open = null, before = '';
            const find = key => { const state = playState(); return state?.swaps ? teamDuels(state).find(m => m.key === key) : undefined; };
            const seen = m => JSON.stringify([m.duel.holds, m.boards.map(b => b.sides), m.duel.lineup]);
            const outsiders = team => [...new Set(Object.values(lastSavedDraw()?.lineups || {}).flat().filter(s => s?.team === team).flatMap(s => s.who))].filter(n => !teamsPlaces().has(n));
            const teamsPlaces = () => new Map(allTeams().flatMap(line => teamMembers(line).map(n => [n, line])));
            const OTHER = 'other', selects = side => [...get('lineup-sides').querySelectorAll(`select[data-side="${side}"]`)], typedBox = s => s.parentElement.querySelector('input');
            function close() {
                const key = open;
                open = null;
                dialog.classList.add('hidden');
                document.querySelectorAll('body > header, body > main, body > footer').forEach(x => { x.inert = false; });
                document.querySelector(`#play-view [data-lineup="${key}"]`)?.focus();
            }
            // who: the player in each position, as in a line-up
            function fill(side, who) {
                selects(side).forEach((s, n) => {
                    if (![...s.options].some(o => o.value === who[n])) s.add(new Option(who[n], who[n]), 0);
                    s.value = who[n]; s.dataset.was = who[n]; typedBox(s).classList.add('hidden'); typedBox(s).value = '';
                });
            }
            function show(key) {
                const m = find(key), state = playState();
                if (!m) return;
                open = key; before = seen(m);
                get('lineup-title').textContent = `Line-ups for ${m.where}: ${m.sides.join(' vs ')}`;
                get('lineup-problem').textContent = '';
                const input = 'mt-1 block w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-normal text-slate-800 dark:text-slate-100';
                const last = side => teamDuels(state).filter(x => x.key !== key && x.round < m.round).sort((a, b) => b.round - a.round).map(x => x.duel.lineup.find(s => s?.team === m.duel.holds[side])).find(Boolean);
                get('lineup-sides').replaceChildren(...[0, 1].map(side => {
                    const places = teamMembers(m.duel.teams[side]), now = id => holder(state.log, id, key), squad = [...places.filter(id => !now(id).gone).map(id => [now(id).name, id]), ...(state.swaps === 'subs' ? outsiders(m.duel.holds[side]).map(n => [`${n} (substitute)`, n]) : [])];
                    const rows = m.boards.map((b, n) => {
                        const select = element('select', input, ...squad.map(([text, value]) => new Option(text, value)), ...(state.swaps === 'subs' ? [new Option('Someone else…', OTHER)] : [])), typed = element('input', `hidden ${input}`), id = b.ids[side];
                        select.dataset.side = side;
                        if (!squad.some(([, v]) => v === id)) select.add(new Option(`${b.sides[side]}${now(id).gone ? ' (dropped out)' : ''}`, id), 0);
                        select.value = id; select.dataset.was = id;
                        Object.assign(typed, { type: 'text', maxLength: 80, autocomplete: 'off', spellcheck: false, placeholder: 'Name of the substitute' });
                        typed.setAttribute('aria-label', `Substitute in position ${n + 1} of ${m.sides[side]}`);
                        return element('label', 'block text-xs font-semibold text-slate-700 dark:text-slate-200', state.labels[n] || `Position ${n + 1}`, element('span', 'sr-only', ` of ${m.sides[side]}`), select, typed);
                    });
                    const button = (text, who) => { const b = element('button', 'text-xs font-semibold text-pp-blue dark:text-blue-400 underline underline-offset-2', text); b.type = 'button'; b.setAttribute('aria-label', `${text}: ${m.sides[side]}`); b.addEventListener('click', () => { fill(side, who); get('lineup-problem').textContent = ''; }); return b; };
                    const earlier = last(side);
                    return element('fieldset', 'min-w-0 space-y-2', element('legend', 'text-sm font-bold text-slate-900 dark:text-white break-words', m.sides[side]), ...rows,
                        element('div', 'flex flex-wrap gap-x-4 gap-y-1 pt-1', button('Usual order', places), ...(earlier ? [button('Same as their last line-up', earlier.who)] : [])));
                }));
                get('toast').classList.add('hidden');
                dialog.classList.remove('hidden');
                document.querySelectorAll('body > header, body > main, body > footer').forEach(x => { x.inert = true; });
                selects(0)[0].focus();
            }
            // Choosing somebody who is in another position swaps the two
            get('lineup-sides').addEventListener('change', e => {
                const s = e.target.closest('select');
                if (!s) return;
                get('lineup-problem').textContent = '';
                const twin = s.value !== OTHER && selects(s.dataset.side).find(x => x !== s && x.value === s.value);
                if (twin) { twin.value = s.dataset.was; twin.dataset.was = twin.value; typedBox(twin).classList.toggle('hidden', twin.value !== OTHER); if (twin.value === OTHER) typedBox(twin).value = typedBox(s).value; }
                s.dataset.was = s.value;
                typedBox(s).classList.toggle('hidden', s.value !== OTHER);
                if (s.value === OTHER) { typedBox(s).value = ''; typedBox(s).focus(); }
            });
            get('lineup-form').addEventListener('submit', e => {
                e.preventDefault();
                const m = find(open), state = playState(), key = open;
                if (!m || seen(m) !== before) { close(); showToast('This match was changed in another tab, so nothing was saved. Open it again.', 'error'); return; }
                const places = teamsPlaces(), same = (a, b) => findDuplicateNames([a], [b], true).length > 0;
                // Everyone who belongs to a team: its places as they are held now, and the substitutes it has fielded
                const belongs = allTeams().flatMap(line => { const team = holder(state.log, line, key).name; return [...teamMembers(line).map(id => [holder(state.log, id, key).name, line, id]), ...outsiders(team).map(n => [n, line, n])]; });
                let problem = '';
                const sides = [0, 1].map(side => {
                    const line = m.duel.teams[side], who = selects(side).map((s, n) => {
                        if (s.value !== OTHER) return s.value;
                        const name = parsePlayers(typedBox(s).value)[0] || '', known = name && belongs.find(([x]) => same(x, name));
                        if (!name) problem ||= `Enter the name of the substitute in position ${n + 1} of ${m.sides[side]}.`;
                        else if (/^~bye( \d+)?$/i.test(name)) problem ||= 'Names like "~BYE" are reserved for byes.';
                        else if (/@(?:everyone|here)\b/i.test(name)) problem ||= 'That name could notify your whole Discord server. Remove the @ from it.';
                        else if (known && known[1] !== line) problem ||= `${name} plays for ${teamName(holder(state.log, known[1], key).name)}.`;
                        else if (known && places.has(known[2]) && holder(state.log, known[2], key).gone) problem ||= `${name} dropped out. Log under Withdrawals that they are back, or choose someone else.`;
                        return known ? known[2] : name;
                    });
                    const twice = who.find((n, i) => n && who.some((x, k) => k < i && (x === n || !places.has(n) && !places.has(x) && x && same(x, n))));
                    if (twice) problem ||= `${places.has(twice) ? holder(state.log, twice, key).name : twice} is in the line-up of ${m.sides[side]} twice.`;
                    return who.every((n, i) => n === teamMembers(line)[i]) ? null : { team: m.duel.holds[side], who };
                });
                if (!problem && findDuplicateNames([], sides.flatMap(s => s ? s.who.filter(n => !places.has(n)) : []), true).length) problem = 'The same substitute cannot play for both teams.';
                get('lineup-problem').textContent = problem;
                if (problem) return;
                if (!saveResults(d => { const lineups = { ...d.lineups }; if (sides.some(Boolean)) lineups[key] = sides; else delete lineups[key]; return { lineups }; })) return;
                close();
                showToast(sides.some(Boolean) ? 'Line-ups saved.' : 'Both teams play in their usual order.', 'success');
            });
            get('play-view').addEventListener('click', e => { const b = e.target.closest('[data-lineup]'); if (b) show(b.dataset.lineup); });
            get('lineup-cancel').addEventListener('click', close);
            get('lineup-backdrop').addEventListener('click', close);
            dialog.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); close(); } });
        }
