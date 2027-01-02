
        // ============================================================
        // THE RESULTS TAB
        // ============================================================
        const lastSavedDraw = () => loadHistory().find(d => d.id === lastDraw?.policyHash);
        const element = (tag, cls, ...content) => { const el = document.createElement(tag); if (cls) el.className = cls; el.append(...content); return el; };
        const matchTitle = (state, m) => m.part === 'C' || m.titled ? m.title : state.swiss ? withTier(`Round ${m.round}`, tierOf(state, m)) : withTier(state.groups && !m.title ? `Group ${m.key.split('.')[0]}, round ${m.round}` : m.title, tierOf(state, m));

        // What the position of this match in the teams is for, if the host said so. A tiebreaker has none.
        const positionOf = (state, m) => m.place === undefined || m.part === 'T' ? '' : state.labels[m.place] || '';
        // In a team round robin by division: the team of somebody by their place, and what a group is called, with what its division plays
        const teamOf = (state, id) => { const line = state.pool && lastDraw.entrants.find(l => teamMembers(l).includes(id)); return line ? teamName(holder(state.log, line).name) : ''; };
        const groupName = (state, g) => `Group ${g.letter}${state.pool && state.labels[g.division] ? `, ${state.labels[g.division]}` : ''}`;
        const withPosition = (state, m) => [matchTitle(state, m), positionOf(state, m)].filter(Boolean).join(', ');

        // The menu with the lengths of a set. In groups a set can also be a fixed number of battles.
        function setOptions(groups) {
            const menu = (label, options) => { const g = element('optgroup', '', ...options); g.label = label; return g; };
            return [menu('First to x wins', BEST_OF.map(n => new Option(firstTo(n), String(n)))), ...(groups ? [menu('Every battle is played', PLAY_ALL.map(n => new Option(setLength({ playAll: n }), `all ${n}`)))] : [])];
        }

        function renderPlay() {
            if (activeTab !== 'play') return;
            const get = id => document.getElementById(id), state = playState();
            get('play-empty').classList.toggle('hidden', !!state);
            get('play-body').classList.toggle('hidden', !state);
            if (!state) return;
            get('play-title').textContent = withTier(eventTitle(lastDraw.event, state.swiss ? 'Swiss' : state.pool ? 'Team round robin' : state.groups ? 'Groups' : 'Bracket'), onlyTier(lastDraw));
            get('play-count').textContent = countsText(countsOf(state), state.total);
            const length = get('play-best-of'), kind = state.groups ? 'groups' : 'bracket';
            if (length.dataset.kind !== kind) {
                length.replaceChildren(...setOptions(!!state.groups));
                length.dataset.kind = kind;
            }
            length.value = state.playAll ? `all ${state.playAll}` : String(state.bestOf);
            renderExtras(state);
            showLengths('play', state.knockout && !isLeftKind(state.knockout) && (isThreeKind(state.knockout) ? 'trio' : state.knockout === true || state.knockout === 'third' ? 'bracket' : state.knockout), lastDraw.pairs.length); fillLengths('play', state.lengths); renderFolds();
            get('play-picture').classList.toggle('hidden', !state.groups && !state.knockout);
            const through = state.goOn && state.complete ? stillIn(state).map(p => p.name) : state.swiss?.until && state.over && state.complete ? state.groups[0].table.filter(r => r.fate === 'through').map(r => r.name) : [];
            get('play-winner').classList.toggle('hidden', !state.winner && !through.length);
            get('play-winner').textContent = state.winner ? `Winner: ${state.winner}${state.title && state.decider?.winner ? ` · ${SOLO_MATCH}: ${state.decider.winner}` : ''}${state.champion ? ` · Champion: ${state.champion}` : ''}` : through.length ? `Through: ${through.join(', ')}` : '';
            const later = state.swiss && loadHistory().find(d => isSwiss(d) && d.from === state.entry?.id), drawn = isOneRound(state) && state.entry && loadHistory().some(d => d.from === state.entry.id);
            get('play-hint').textContent = 'Click a match to enter its result.' + (later ? ` Round ${later.swiss.round} has been set up from these results. Correct a result there: it does not change here, or the other way round.` : drawn ? ' The next round has already been set up from these results, so a change here does not change it.' : state.swiss ? ` In the table, #3 means the opponent who is third in it.${state.swiss.until ? ` ${FATE_FIRST}` : ''}` : state.groups ? ' In the table, R1, R2 and so on mean still to be played, in that round.' : '');
            const format = readFormat(lastDraw.rules), own = { ...lastDraw, stage: drawStage(state) }, changes = playChanges(format, own, state);
            formatBox('play-format', changes.length > 0, !lastDraw.rulesHash || !Object.keys(playRules(format, own)).length ? '' : changes.length ? `Different from the format you announced. ${changes.join('. ')}. The results post will say so.` : `${state.groups ? 'Played and ranked' : 'Played'} by the format you announced.`);
            get('btn-play-format').classList.toggle('hidden', !changes.length);
            // In a bracket the final can be longer, and there are no battle points
            const sets = m => setOf(state, m), odd = state.groups || Object.keys(state.lengths || {}).length ? [...state.matches].filter(m => !m.walkover && !scoreFits(m.result, sets(m).bestOf, sets(m).playAll)) : [];
            get('play-misfits').textContent = odd.length ? `${plural(odd.length, 'result does', 'results do')} not fit ${state.groups ? `"${setLength(state)}"` : 'the length of the set'}: ${odd.slice(0, 5).map(m => `${m.sides.join(' vs ')} (${m.result.a}–${m.result.b}${m.result.t ? `, ${m.result.t} tied` : ''})`).join(', ')}${odd.length > 5 ? ` and ${odd.length - 5} more` : ''}. They still count as entered. Click a match to correct it, or change the length of the sets.` : '';
            renderRanking(state);
            renderDeadlines(state);
            renderReminders(state);
            renderWithdrawals(state);
            renderPlayLinks(state);
            const view = get('play-view'), left = view.scrollLeft;
            view.style.cssText = '';
            view.replaceChildren(...(state.groups && state.winner && state.title ? [titleCard(state)] : []), ...(state.groups && state.decider ? [soloCard(state)] : []), ...(state.swiss ? [swissCard(state)] : state.groups ? [...(state.pool ? [teamCard(state)] : []), ...groupCards(state)] : state.knockout ? [clickableBracket(state), ...lineupButtons(state)] : [element('div', 'max-w-xl space-y-1', ...state.matches.filter(m => !m.titled).map(m => matchRow(m, state))), ...(state.winner && state.title ? [element('div', 'mt-4', titleCard(state))] : [])]));
            view.classList.toggle('grid', !!state.groups);
            view.classList.toggle('gap-4', !!state.groups);
            if (state.groups) view.style.gridTemplateColumns = state.swiss ? 'minmax(0, 1fr)' : `repeat(auto-fill, minmax(min(100%, ${Math.max(...state.groups.map(x => x.table.length)) <= 5 && rankingColumns(state.ranking).length <= 2 ? 26 : 60}rem), 1fr))`;
            view.scrollLeft = left;
            renderStage(state);
            setPreview('play-preview', state.played || state.log.length || state.labels.length || Object.keys(state.entry?.lineups || {}).length ? playDoc(state) : null);
        }

        const drawStage = state => state?.entry?.from ? stageNumber(state.entry.from, lastDraw) : undefined;
        // A link from one stage to another
        function stageLink(text, d) { const b = element('button', 'font-semibold text-pp-blue dark:text-blue-400 act mr-4', text); b.type = 'button'; b.addEventListener('click', () => isOpenChallenge(d) ? openChallenge(d.id) : openSavedDraw(d.id)); return b; }
        // The group stage a bracket came from, or the brackets made from this group stage
        function renderPlayLinks(state) {
            const draws = loadHistory(), box = document.getElementById('play-links');
            const link = (text, d) => stageLink(text, d);
            const parent = state.entry?.from && draws.find(d => d.id === state.entry.from), children = draws.filter(d => state.entry && d.from === state.entry.id);
            box.replaceChildren(...(parent ? [link(isOpenChallenge(parent) ? `Back to the ${OWN_NAME.includes(parent.type) ? CHALLENGES[parent.type] : 'open challenge'}` : isLeft(parent) ? 'Back to the bracket' : !isRanked(parent) ? 'Back to the round before' : isSwiss(parent) ? isSwiss(lastDraw) && lastDraw.swiss.round > 1 ? `Back to round ${parent.swiss.round}` : 'Back to the Swiss rounds' : 'Back to the groups', parent)] : []), ...children.map(d => link(state.swiss && !state.over && (isSwiss(d) || isSwiss({ format: d.waiting?.kind })) ? `Open round ${(d.swiss || d.waiting.swiss).round}` : `Open the ${isOneRound(state) && (d.waiting ? d.waiting.kind === 'round' : d.pad === false && d.format === 'bracket') ? 'next round' : isRanked(d) || isRankedKind(d.waiting?.kind) ? 'next stage' : 'bracket'}: ${drawTitle(d)}`, d)));
        }

        const markClasses = { b: 'font-bold', i: 'italic', u: 'underline underline-offset-2', s: 'line-through' };
        // A match as a button: both names in your markup, with the score or "vs" between them
        function matchRow(m, state) {
            const marks = side => sideMarkup(m, side, !state.groups), dim = side => m.result && m.result.win !== side && m.result.win !== null;
            const name = side => element('span', 'min-w-0 break-words ' + (side ? 'text-left ' : 'text-right ') + (m.result || m.off ? '' : 'font-semibold ') + (dim(side) ? 'text-slate-600 dark:text-slate-300 ' : '')
                + Object.entries(marks(side)).filter(([, on]) => on).map(([k]) => markClasses[k]).join(' '), m.sides[side]);
            const label = positionOf(state, m);
            const prefix = state.prefixes.get(m.key), prefixed = state.prefixes.size > 0;
            const b = element('button', 'w-full grid items-center gap-1 px-2 py-1 rounded-lg text-sm hover:bg-slate-200 dark:hover:bg-slate-700 transition',
                ...(label ? [element('span', 'text-center text-xs font-semibold text-slate-600 dark:text-slate-300 break-words', label)] : []),
                ...(prefixed ? [element('span', 'text-xs text-left text-slate-600 dark:text-slate-300', prefix || '')] : []),
                name(0), element('span', 'px-1 text-center whitespace-nowrap ' + (m.result ? 'font-bold rounded bg-slate-200 dark:bg-slate-700' : 'text-slate-600 dark:text-slate-300'), m.off ? '–' : m.result ? scoreFor(m.result, 0) : 'vs'), name(1));
            const arranged = arrangedText(state, m);
            state.wide ??= Math.max(...state.matches.map(x => x.result ? scoreFor(x.result, 0).length : 0));   // room for the longest score in every row
            b.style.gridTemplateColumns = `${prefixed ? '2.5rem ' : ''}minmax(0,1fr) ${state.wide > 4 ? Math.max(4.75, state.wide * 0.62) : 3}rem minmax(0,1fr)`;
            if (label) { b.firstElementChild.style.gridColumn = `${prefixed ? 2 : 1} / -1`; b.style.gridAutoFlow = 'row'; }   // above the "vs"
            if (arranged) { const note = element('span', 'text-center text-xs text-slate-600 dark:text-slate-300', arranged); note.style.gridColumn = `${prefixed ? 2 : 1} / -1`; b.append(note); }
            // Spaces between the parts, for screen readers; the grid does not show them
            [...b.children].slice(1).forEach(part => part.before(' '));
            b.type = 'button';
            b.dataset.match = m.key;
            b.disabled = !!m.off;
            if (m.result?.note) b.title = m.result.note;
            const text = b.textContent.trim(), r = m.result;
            b.setAttribute('aria-label', `${matchTitle(state, m)}: ${m.off || m.walkover ? `${text}, ${resultText(m)}` : !r ? `${label ? `${label} ` : ''}${arranged ? resultText(m).replace(/, no result yet$/, ` ${arranged}, no result yet`) : resultText(m)}`
                : `${text}, ${r.win === null ? `a tie${r.go === null ? '' : `, ${m.sides[r.go]} ${through(m)}`}` : `${m.sides[r.win]} won`}${r.how ? `, ${HOW[r.how].name.toLowerCase()}` : ''}`}`);
            return b;
        }

        // A match between two teams with its score so far, and the matches of their players under it
        function teamMatch(m, state) {
            const name = side => element('span', 'min-w-0 break-words font-bold ' + (side ? 'text-left' : 'text-right') + (m.off ? ' line-through' : m.result && m.result.win === 1 - side ? ' font-normal' : ''), m.sides[side]);
            const head = element('div', 'grid items-center gap-1 px-2 pt-1 text-sm', ...(state.prefixes.size ? [element('span', '')] : []), name(0), element('span', 'px-1 text-center font-bold whitespace-nowrap', m.off ? '–' : m.duel.started ? m.duel.score.join('–') : 'vs'), name(1));
            head.style.gridTemplateColumns = `${state.prefixes.size ? '2.5rem ' : ''}minmax(0,1fr) 3rem minmax(0,1fr)`;
            const lineup = element('button', 'px-2 py-1 text-xs font-semibold text-pp-blue dark:text-blue-400 act', m.duel.lineup.some(Boolean) ? 'Change line-ups' : 'Set line-ups');
            lineup.type = 'button'; lineup.dataset.lineup = m.key; lineup.setAttribute('aria-label', `${lineup.textContent}: ${m.title ? m.title.toLowerCase() : `round ${m.round}`}, ${m.sides.join(' vs ')}`);
            return element('div', 'mb-2 pb-1 rounded-lg bg-slate-100 dark:bg-slate-900/40', head, ...m.boards.map(b => matchRow(b, state)), ...(m.ties.length ? [element('p', 'pt-1 text-center text-xs font-semibold text-slate-600 dark:text-slate-300', 'Winners against each other'), ...m.ties.map(b => matchRow(b, state))] : []), ...(m.off || !state.swaps ? [] : [element('div', 'text-center', lineup)]));
        }
        // Under a table there is no picture of a final, so the players of the winning team have a box of their own above it
        function soloCard(state) {
            const card = element('section', 'min-w-0 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800', element('h3', 'px-4 py-1.5 font-title font-normal text-2xl leading-tight bg-pp-blue text-white', SOLO_MATCH),
                element('div', 'p-3 max-w-xl', element('p', 'px-2 pb-1 text-xs text-slate-600 dark:text-slate-300 break-words', `${state.winner} won, and its two players play each other.`), matchRow(state.decider, state)));
            card.id = 'solo-card'; card.style.gridColumn = '1 / -1';
            return card;
        }
        // The title match in the shape of a match between two teams
        const titleRow = state => { const { duel, matches, side } = state.title; return { key: duel.key, round: TITLE_ROUND, title: TITLE_MATCH, ids: duel.teams.map(t => t === null ? null : teamName(t)), sides: duel.names, off: false, duel, result: side < 0 ? null : { win: side }, boards: matches.filter(m => m.part === 'M'), ties: matches.filter(m => m.part === 'T' && m.known) }; };
        function titleCard(state) {
            const { title } = state, who = state.decider?.winner ?? state.winner, waits = state.decider && state.decider.side < 0;
            const text = waits ? `Whoever wins the partner match plays the reigning champion.` : !title.known ? state.reigningIssue || 'Enter the reigning champion in the options above.' : title.side < 0 ? `${who} won, and plays the reigning champion.` : title.side ? `${title.winner} kept the title.` : `${title.winner} won the title.`;
            const card = element('section', 'min-w-0 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800', element('h3', 'px-4 py-1.5 font-title font-normal text-2xl leading-tight bg-[#F6C927] text-[#1b1b1f]', TITLE_MATCH),
                element('div', 'p-3 max-w-xl', element('p', 'px-2 pb-1 text-xs text-slate-600 dark:text-slate-300 break-words', text), ...(!title.known ? [] : title.duel ? [teamMatch(titleRow(state), state)] : title.matches.map(m => matchRow(m, state)))));
            card.id = 'title-card'; card.style.gridColumn = '1 / -1';
            return card;
        }
        function groupCards(state) {
            return state.groups.map(ranked => {
                const { g, table, matches } = ranked, [fill, ink] = groupColour(g.letter), ties = state.groups.some(hasTies), rows = groupRows(g, ranked), columns = rankingColumns(state.ranking).map(id => rankingRule(id, state.teams));
                const card = element('section', 'min-w-0 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800');
                card.style.setProperty('--group', fill);
                const head = element('h3', 'px-4 py-1.5 font-title font-normal text-2xl leading-tight', groupName(state, g));
                Object.assign(head.style, { background: fill, color: ink });
                const col = (text, label) => { const th = element('th', 'font-normal', text); th.scope = 'col'; if (label) th.setAttribute('aria-label', label); return th; };
                const grid = element('table', 'group-grid', element('caption', 'sr-only', `Group ${g.letter}: standings and scores`),
                    element('thead', '', element('tr', 'text-slate-600 dark:text-slate-300', element('td', ''), ...rows.map((r, i) => col(String(i + 1), r.name)), col(ties ? 'W–T–L' : 'W–L', ties ? 'Won, tied and lost' : 'Won and lost'), ...columns.map(c => { const th = col(c.short, c.name); th.classList.add('px-2', 'whitespace-nowrap'); return th; }))),
                    element('tbody', '', ...rows.map(r => {
                        const th = element('th', '', element('span', 'inline-block w-7 font-normal text-slate-600 dark:text-slate-300', r.gone ? '–' : `${r.pos}${r.level && ranked.played ? '=' : ''}`), r.gone ? element('s', 'font-normal text-slate-600 dark:text-slate-300', r.name) : r.name, ...(r.gone ? [element('span', 'sr-only', ' (withdrew)')] : []), ...(state.pool ? [element('span', 'ml-2 text-xs font-normal text-slate-600 dark:text-slate-300', ` ${teamOf(state, r.id)}`)] : []));
                        th.scope = 'row';
                        return element('tr', '', th, ...r.cells.map((box, b) => rows[b] === r ? element('td', 'self', element('span', '')) : element('td', box.state || 'open', box.text)),
                            element('td', 'px-2 font-bold whitespace-nowrap', recordText(r, ties)), ...columns.map(c => element('td', 'px-2', c.show(c.value(r)))));
                    })));
                nameColumn(grid, rows.map(r => state.pool ? `${r.name}  ${teamOf(state, r.id)}` : r.name));
                const rounds = element('div', 'grid gap-x-6 gap-y-3');
                rounds.style.gridTemplateColumns = 'repeat(auto-fill, minmax(min(100%, 17rem), 1fr))';
                rounds.append(...shownRounds(g).map((r, i) => element('div', 'min-w-0', element('h4', 'px-2 text-xs font-bold text-slate-600 dark:text-slate-300', withTier(`Round ${i + 1}`, tierNumber(lastDraw.tierOrder, i))),
                    ...matches.filter(m => m.round === i + 1).flatMap(m => m.boards ? [teamMatch(m, state)] : [matchRow(m, state)]), ...(r.rest === null ? [] : [element('div', 'px-2 text-xs text-slate-600 dark:text-slate-300 break-words', `Sits out: ${r.rest}`)]))));
                const scroll = element('div', 'overflow-x-auto', grid);
                scroll.tabIndex = 0;
                scroll.setAttribute('role', 'region');
                scroll.setAttribute('aria-label', `Table of group ${g.letter}`);
                card.append(head, element('div', 'p-3 space-y-4', scroll, ...(ranked.complete && !state.pool ? levelBoxes(g, table) : []), rounds));
                return card;
            });
        }

        // The table of all teams in a team round robin by division, with a box for every division
        function teamCard(state) {
            const ranked = state.pool, { g, table } = ranked, ties = hasTies(ranked), rows = divisionRows(g, ranked), columns = rankingColumns(state.ranking).map(id => rankingRule(id));
            const card = element('section', 'min-w-0 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'), head = element('h3', 'px-4 py-1.5 font-title font-normal text-2xl leading-tight bg-pp-blue text-white', 'Teams');
            const col = (text, label) => { const th = element('th', 'font-normal px-2 whitespace-nowrap', text); th.scope = 'col'; if (label) th.setAttribute('aria-label', label); return th; };
            const grid = element('table', 'group-grid', element('caption', 'sr-only', 'Table of all teams, with the sets won and lost in every division'),
                element('thead', '', element('tr', 'text-slate-600 dark:text-slate-300', element('td', ''), ...Array.from({ length: g.divisions }, (_, p) => col(String(p + 1), `Division ${p + 1}${state.labels[p] ? `, ${state.labels[p]}` : ''}`)), col(ties ? 'W–T–L' : 'W–L', ties ? 'Won, tied and lost' : 'Won and lost'), ...columns.map(c => col(c.short, c.name)))),
                element('tbody', '', ...rows.map(r => {
                    const th = element('th', '', element('span', 'inline-block w-7 font-normal text-slate-600 dark:text-slate-300', r.gone ? '–' : `${r.pos}${r.level && ranked.played ? '=' : ''}`), r.gone ? element('s', 'font-normal text-slate-600 dark:text-slate-300', r.name) : r.name, ...(r.gone ? [element('span', 'sr-only', ' (withdrew)')] : []));
                    th.scope = 'row';
                    return element('tr', '', th, ...r.cells.map(c => element('td', c.state || 'open', c.text)), element('td', 'px-2 font-bold whitespace-nowrap', recordText(r, ties)), ...columns.map(c => element('td', 'px-2', c.show(c.value(r)))));
                })));
            nameColumn(grid, rows.map(r => r.name));
            const scroll = element('div', 'overflow-x-auto', grid);
            scroll.tabIndex = 0; scroll.setAttribute('role', 'region'); scroll.setAttribute('aria-label', 'Table of all teams');
            card.style.gridColumn = '1 / -1';
            card.append(head, element('div', 'p-3 space-y-4', scroll, ...(g.due ? [element('p', 'text-xs text-slate-600 dark:text-slate-300', UNEVEN_NOTE)] : []), ...(ranked.complete ? levelBoxes(g, table) : [])));
            return card;
        }
        const UNEVEN_NOTE = 'Some teams have more matches than others, so points and differences are compared per match.';

        // Swiss: one table for everyone with a box per round, and the matches with the newest round first
        function swissCard(state) {
            const ranked = state.groups[0], { g, table, matches } = ranked, ties = hasTies(ranked), rows = swissRows(g, ranked), columns = rankingColumns(state.ranking).map(id => rankingRule(id, state.teams)), [fill, ink] = groupColour('A');
            const card = element('section', 'min-w-0 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'), head = element('h3', 'px-4 py-1.5 font-title font-normal text-2xl leading-tight', `Round ${roundOf(state.swiss)}`);
            Object.assign(head.style, { background: fill, color: ink });
            const col = (text, label) => { const th = element('th', 'font-normal px-2 whitespace-nowrap', text); th.scope = 'col'; if (label) th.setAttribute('aria-label', label); return th; };
            const grid = element('table', 'group-grid', element('caption', 'sr-only', 'Standings, with the score of every round'),
                element('thead', '', element('tr', 'text-slate-600 dark:text-slate-300', element('td', ''), ...g.rounds.map((_, i) => col(`R${i + 1}`, `Round ${i + 1}`)), col(ties ? 'W–T–L' : 'W–L', ties ? 'Won, tied and lost' : 'Won and lost'), ...columns.map(c => col(c.short, c.name)))),
                element('tbody', '', ...rows.map(r => {
                    const th = element('th', '', element('span', 'inline-block w-7 font-normal text-slate-600 dark:text-slate-300', r.gone ? '–' : `${r.pos}${r.level && ranked.played ? '=' : ''}`), r.gone ? element('s', 'font-normal text-slate-600 dark:text-slate-300', r.name) : r.name, ...(r.gone ? [element('span', 'sr-only', ' (withdrew)')] : r.fate ? [element('span', `ml-2 text-xs font-semibold ${r.fate === 'through' ? 'text-emerald-800 dark:text-emerald-300' : 'text-slate-600 dark:text-slate-300'}`, ` ${r.fate}`)] : []));
                    th.scope = 'row';
                    return element('tr', '', th, ...r.cells.map(c => element('td', c.state || 'open', c.text)), element('td', 'px-2 font-bold whitespace-nowrap', recordText(r, ties)), ...columns.map(c => element('td', 'px-2', c.show(c.value(r)))));
                })));
            nameColumn(grid, rows.map(r => r.fate ? `${r.name} ${r.fate} ` : r.name));
            const rounds = element('div', 'space-y-4'), scroll = element('div', 'overflow-x-auto', grid), holds = id => (g.rosters ? teamHolder(state.log, g.rosters[id]) : holder(state.log, id)).name;
            rounds.append(...g.rounds.map((r, i) => {
                const list = element('div', 'grid gap-x-6 gap-y-1', ...matches.filter(m => m.round === i + 1).map(m => m.boards ? teamMatch(m, state) : matchRow(m, state)));
                list.style.gridTemplateColumns = 'repeat(auto-fill, minmax(min(100%, 20rem), 1fr))';
                return element('div', 'min-w-0', element('h4', 'px-2 pb-1 text-xs font-bold text-slate-600 dark:text-slate-300', withTier(`Round ${i + 1}`, tierNumber(lastDraw.tierOrder, i))), list, ...(r.rest === null ? [] : [element('div', 'px-2 pt-1 text-xs text-slate-600 dark:text-slate-300 break-words', `Bye: ${holds(r.rest)}`)]));
            }).reverse());
            scroll.tabIndex = 0; scroll.setAttribute('role', 'region'); scroll.setAttribute('aria-label', 'Standings');
            card.append(head, element('div', 'p-3 space-y-4', scroll, ...(state.complete || state.decider || state.title ? levelBoxes(g, table) : []), rounds));
            return card;
        }

        // Players who are level on everything once a group is finished: the host says who goes ahead, for example after a decider
        function levelBoxes(g, table) {
            const sets = new Map();
            table.filter(r => r.level).forEach(r => sets.set(r.set, [...(sets.get(r.set) || []), r]));
            const button = (text, id, others) => { const b = element('button', 'px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 break-words', text); b.type = 'button'; b.dataset.order = JSON.stringify([g.letter, id, others]); return b; };
            return [...sets.values()].map(rows => element('div', 'p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 space-y-2',
                element('p', 'font-semibold', `${listed(rows.map(r => r.name))} are level on everything. Who goes first?`),
                element('div', 'flex flex-wrap gap-2', ...rows.map(r => button(r.name, r.id, rows.map(x => x.id).filter(x => x !== r.id))))));
        }

        // The bracket picture with something to click on every match whose players are known
        function clickableBracket(state) {
            const { svg, hits } = bracketPicture(lastDraw.pairs, state.draw, lastDraw.event, pictureCaption(lastDraw), state.results, state.log);
            svg.setAttribute('role', 'group');
            hits.sort((a, b) => a.m.round - b.m.round || Number(a.m.key.split('.')[1]) - Number(b.m.key.split('.')[1]));   // the order in which they are played
            for (const { m, x, y, width, height } of hits) {
                if (!m.known) continue;
                const hit = document.createElementNS(SVG_NS, 'rect');
                Object.entries({ x: x - 2, y: y - 2, width: width + 4, height: height + 4, rx: 5, class: 'match-hit', role: 'button', tabindex: 0, 'data-match': m.key, 'aria-label': `${withPosition(state, m)}: ${resultText(m)}${arrangedText(state, m) ? `, ${arrangedText(state, m)}` : ''}` }).forEach(([k, v]) => hit.setAttribute(k, v));
                svg.append(hit);
            }
            const wrap = element('div', 'overflow-auto max-h-[75vh] rounded-xl border border-slate-300 dark:border-slate-700', svg);
            wrap.id = 'play-bracket';
            wrap.style.background = '#0f172a';
            return wrap;
        }

        // ---- the post ----
        const utcText = at => new Date(at * 1000).toUTCString().replace(/:\d\d GMT$/, ' UTC');
        function playDoc(state) {
            const event = lastDraw.event, ties = !!state.groups?.some(hasTies), side = (m, i) => ({ t: m.sides[i], ...sideMarkup(m, i, !state.groups) }), seed = (m, i) => m.tags && lastDraw.tags !== false ? i ? ` [${m.tags[1]}]` : `[${m.tags[0]}] ` : '';
            const replays = m => { const links = replaysOf(state.entry, m); return links.length ? [' (replays: ', ...links.flatMap((a, i) => [...(i ? [', '] : []), { a, t: String(i + 1), quiet: true }]), ')'] : []; };
            // "[0.0] Ann 2-1 Bob (a short explanation)", with the number in bold
            const line = m => {
                const label = positionOf(state, m) ? [`${positionOf(state, m)}: `] : [];
                if (!m.result) return [...label, seed(m, 0), side(m, 0), ' vs ', side(m, 1), seed(m, 1), ' (to be played)', ...replays(m)].filter(Boolean);
                const why = m.result?.note || (m.walkover ? [`${m.sides[1 - m.result.win]} withdrew`, holderNote(state, m)].filter(Boolean).join(': ') : '');
                return [...(state.prefixes.has(m.key) ? [{ b: state.prefixes.get(m.key) }, ' '] : []), ...label, ...[seed(m, 0), side(m, 0), ` ${scoreFor(m.result, 0, '-')} `, side(m, 1), seed(m, 1)].filter(Boolean), ...(why ? [` (${why})`] : []), ...replays(m)];
            };
            const blocks = [{ h: state.complete && !state.goOn ? 'Final results' : 'Results so far' }];
            const about = [['Community:', event.community], ['Tournament:', event.tournament], ['Round:', event.round], ['Winner:', state.winner], [`${SOLO_MATCH}:`, state.title && state.decider?.winner ? `won by ${state.decider.winner}` : ''], ['Champion:', state.champion], ['Through:', state.goOn && state.complete ? stillIn(state).map(p => p.name).join(', ') : ''], ['Third place:', state.third], [state.pool ? 'Divisions:' : 'Positions:', state.labels.join(', ')], ['Line-ups:', SWAPS[state.swaps]], [`${tierLabel(lastDraw)}:`, lastDraw.tierOrder?.join(', ')], ['Sets:', setLength(state)], ...(state.groups ? [] : playedLengths(state)), [`${TITLE_SETS}:`, state.titleSets ? firstTo(state.titleSets) : '']].filter(([, v]) => v).map(([title, v]) => [{ b: title }, ` ${v}`]);
            if (lastDraw.rulesHash) about.push([{ b: 'Format fingerprint:' }, ' ', { code: lastDraw.rulesHash }], ...changedLine(playChanges(readFormat(lastDraw.rules), { ...lastDraw, stage: drawStage(state) }, state)));
            if (about.length) blocks.push({ lines: about });
            const due = roundNames(state).flatMap(([round, name]) => [...(state.contacts[round] ? [[{ b: `Contact deadline for ${name.toLowerCase()}:` }, ` ${utcText(state.contacts[round])}`]] : []), ...(state.deadlines[round] ? [[{ b: `Deadline for ${name.toLowerCase()}:` }, ` ${utcText(state.deadlines[round])}`]] : [])]);
            if (due.length) blocks.push({ lines: due });
            const part = (title, matches) => { if (matches.length) blocks.push({ lines: [[{ b: title }]] }, { list: 'ul', items: matches.map(line) }); };
            // A match between two teams with its score, and the matches of their players under it
            const teamPart = m => {
                const team = side => ({ t: m.sides[side], b: m.result?.win === side, i: !!m.result && m.result.win === null, u: m.sides[side] !== m.ids[side] });
                blocks.push({ lines: [[team(0), m.duel.started ? ` ${m.duel.score.join('-')} ` : ' vs ', team(1), ...(m.duel.started && !m.result ? [' (not finished)'] : [])]] }, { list: 'ul', items: m.boards.map(line) }, ...(m.ties.length ? [{ lines: [['Winners against each other:']] }, { list: 'ul', items: m.ties.map(line) }] : []));
            };
            if (state.groups) {
                blocks.push({ lines: [[`${state.swiss?.until ? `${FATE_FIRST} ` : ''}${rankingText(state.ranking, state.diagonal, state.teams, !!state.swiss)}`]] });
                const extra = r => { const parts = rankingColumns(state.ranking).map(id => `${rankingRule(id, state.teams).short} ${RANKINGS[id].show(RANKINGS[id].value(r))}`); return parts.length ? ` (${parts.join(', ')})` : ''; };
                if (state.pool) {
                    if (state.pool.g.due) blocks.push({ lines: [[UNEVEN_NOTE]] });
                    blocks.push({ lines: [[{ b: 'Teams' }]] }, { list: 'ol', items: state.pool.table.map(r => [`${r.name}: ${recordText(r, hasTies(state.pool))}${extra(r)}${r.gone ? ', withdrew' : r.level ? ', level' : ''}`]) });
                }
                for (const { g, table, matches } of state.groups) {
                    blocks.push({ lines: [[{ b: g.swiss ? `Standings after round ${roundOf({ round: g.rounds.length, rounds: g.total, until: g.until })}` : `${groupName(state, g)}, standings` }]] }, { list: 'ol', items: table.map(r => [`${r.name}${state.pool ? ` (${teamOf(state, r.id)})` : ''}: ${recordText(r, ties)}${extra(r)}${r.gone ? ', withdrew' : `${r.fate ? `, ${r.fate}` : ''}${r.level ? ', level' : ''}`}`]) });
                    // A Swiss post has the newest round. The others were posted before.
                    if (g.swiss) {
                        const n = g.rounds.length, { rest } = g.rounds[n - 1], bye = rest === null ? [] : [[{ t: (g.rosters ? teamHolder(state.log, g.rosters[rest]) : holder(state.log, rest)).name, b: 1 }, ' has the bye']];
                        const now = matches.filter(m => m.round === n && !m.off);
                        if (g.rosters) { blocks.push({ lines: [[{ b: `Round ${n}` }]] }); now.forEach(teamPart); if (bye.length) blocks.push({ lines: bye }); }
                        else blocks.push({ lines: [[{ b: withTier(`Round ${n}`, tierNumber(lastDraw.tierOrder, n - 1)) }]] }, { list: 'ul', items: [...now.map(line), ...bye] });
                    } else if (g.rosters) shownRounds(g).forEach((_, i) => {
                        blocks.push({ lines: [[{ b: `Group ${g.letter}, round ${i + 1}` }]] });
                        matches.filter(x => x.round === i + 1 && !x.off).forEach(teamPart);
                    });
                    else shownRounds(g).forEach((_, i) => part(withTier(`${groupName(state, g)}, round ${i + 1}`, tierNumber(lastDraw.tierOrder, i)), matches.filter(m => m.round === i + 1 && !m.off)));
                }
            } else if (isTeamKind(state.knockout)) {
                // Every match between two teams with its score, and the matches of their players under it
                for (const round of state.rounds.filter(list => list[0].part === 'M').flatMap(list => list[0].duel.set ? [1, 2].map(n => list.filter(m => m.duel.set === n)) : [list])) {
                    const duels = [...new Set(round.map(m => m.duel))].filter(d => !d.bye && d.teams.every(Boolean) && (d.started || !d.needless));
                    if (duels.length) blocks.push({ lines: [[{ b: round[0].phase + (round[0].duel.set ? `, set ${round[0].duel.set}` : '') }]] });
                    for (const d of duels) {
                        const team = side => ({ t: d.names[side], b: d.side === side, s: d.side === 1 - side && d.out !== false, i: d.fate?.[side] === 'level', u: d.names[side] !== teamName(d.teams[side]) || d.fate?.[side] === 'through' }), rank = side => lastDraw.tags === false ? '' : side ? ` [${d.ranks[1]}]` : `[${d.ranks[0]}] `;
                        const own = state.all.filter(m => m.duel === d && m.known && !m.skip), ties = own.filter(m => m.part === 'T');
                        blocks.push({ lines: [[rank(0), team(0), d.started ? ` ${d.score.join('-')} ` : ' vs ', team(1), rank(1), ...(d.side < 0 && d.started ? [d.needless ? ' (no longer needed)' : ' (not decided yet)'] : [])].filter(Boolean)] }, { list: 'ul', items: own.filter(m => m.part === 'M').map(line) });
                        if (ties.length) blocks.push({ lines: [['Winners against each other:']] }, { list: 'ul', items: ties.map(line) });
                    }
                    const { points } = round[0]?.duel || {};
                    if (points && duels.some(d => d.side >= 0)) blocks.push({ lines: [[`Set points: ${[...points].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name} ${n}`).join(', ')}`]] });
                }
            } else if (state.knockout === 'gauntlet') {
                blocks.push({ lines: [[{ b: 'The gauntlet' }]] }, { list: 'ol', items: state.rounds.map(([m]) => [...(tierOf(state, m) ? [`${tierOf(state, m)}: `] : []), ...(m.known ? line(m) : [...(lastDraw.tags === false ? [] : [`[${m.tags[0]}] `]), `${m.sides[0]} vs the winner`])]) });
            } else state.rounds.flatMap(matches => matches[0].part === 'A' ? [matches.filter(m => m.part === 'A'), matches.filter(m => m.part === 'B')] : [matches]).forEach(matches => { part(withTier(matches[0].title, tierOf(state, matches[0])), matches.filter(m => m.known)); if (matches[0].points && matches.some(m => m.result)) blocks.push({ lines: [[`Set points: ${[...matches[0].points].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name} ${n}`).join(', ')}`]] }); });
            if (state.decider?.known) part(SOLO_MATCH, [state.decider]);
            if (state.title?.known && state.title.duel) { blocks.push({ lines: [[{ b: TITLE_MATCH }]] }); const m = titleRow(state); teamPart({ ...m, boards: m.boards.filter(b => !b.skip), ties: m.ties.filter(b => !b.skip) }); }
            else if (state.title?.known) part(TITLE_MATCH, state.title.matches);
            if (state.log.length) blocks.push({ lines: [[{ b: state.log.some(e => isBye(e.id)) ? 'Withdrawals and late players' : 'Withdrawals' }]] }, { list: 'ul', items: state.log.map(e => [`${utcText(e.at)}: ${withdrawalText(e)}`]) });
            return blocks;
        }
        // Why the player who lost by a walkover had left
        const holderNote = (state, m) => holder(state.log, m.ids[1 - m.result.win], m.key).gone?.note || '';

        // What the symbols in the post mean, to put in a post of its own. Kept out of the results, where every "*" stands for one match.
        const keyDoc = () => [
            { h: 'Key to the results' },
            { lines: [[{ b: 'Relative completion prefixes' }]] },
            { list: 'ul', items: [[{ b: '[0.0]' }, ' before a match means it was the first match of its round to finish (0), within the deadline (0).'], [{ b: '[1.1]' }, ' means it was the second to finish (1), after the deadline (1).']] },
            { lines: [[{ b: 'Seeds in a bracket' }]] },
            { list: 'ul', items: [['[7] is the seed. Whoever wins takes over the better seed of the two: [10→7] started as 10 and has beaten 7.']] },
            { lines: [[{ b: 'Player markup' }]] },
            { list: 'ul', items: [[{ t: 'Bold', b: 1 }, ' means the player won the match.'], [{ t: 'Underlined', u: 1 }, ' means the player goes through although bold alone would not show it, or was subbed in.'], [{ t: 'Struck through', s: 1 }, ' means the player was eliminated.'], [{ t: 'Italic', i: 1 }, ' means the player tied, or won one of the two sets of a Bo3 bracket.']] },
            { lines: [[{ b: 'Score symbols' }]] },
            { list: 'ul', items: [[{ code: '*A' }, ' (adjudged): the host decided the match in favour of this player.'], [{ code: '*D' }, ' (dead): a tie, and no coin flip was needed for anyone to go through.'], [{ code: '*F' }, ' (flip): the host decided the match by a coin flip in favour of this player.'],
                [{ code: '*F²' }, ' (weighted flip): the same, with a 75% to 25% chance.'], [{ code: '*W' }, ' (walkover): the opponent withdrew early, by choice or because of a ban.'], [{ code: 'U' }, ' (unknown): nobody can tell how many battles this player won.']] },
            { lines: [['The number after a symbol is the battles that were won: *W1-0. A symbol on its own means none.'], ['Tied battles are in the middle: 3-1-2 means 3 won, 1 tied and 2 lost.'], ['Every match that was not completed has one * in its score.']] }
        ];

        // ---- deadlines ----
        // Every round with its number and name
        const roundNames = state => [...(state.groups ? Array.from({ length: Math.max(...state.groups.map(x => shownRounds(x.g).length)) }, (_, i) => [i + 1, `Round ${i + 1}`])
            : state.rounds.filter(matches => !matches.every(m => m.bye)).map(matches => [matches[0].round, matches[0].phase || matches[0].title])), ...(state.solo ? [[SOLO_ROUND, SOLO_MATCH]] : []), ...(state.title ? [...new Map(state.title.matches.map(m => [m.round, m.phase]))] : [])];
        // Unix time to and from a date field, which has the time of this device
        const toField = at => { const d = new Date(at * 1000); return new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16); };
        const halfTyped = field => !!field.validity?.badInput;   // its value is empty then, as if nothing had been typed
        const fromField = text => unixTime(Math.floor(new Date(text).getTime() / 1000));
        function renderDeadlines(state) {
            const list = document.getElementById('deadline-list'), names = roundNames(state), set = names.filter(([r]) => state.deadlines[r]).length, contact = names.filter(([r]) => state.contacts[r]).length;
            document.getElementById('deadline-text').textContent = set || contact ? `Deadlines: ${set} of ${plural(names.length, 'round')} set${contact ? `, ${contact} with a contact deadline` : ''}` : 'Deadlines: none set';
            const mixed = names.filter(([r]) => state.contacts[r] && state.deadlines[r] && state.contacts[r] >= state.deadlines[r]).map(([, n]) => n);
            document.getElementById('deadline-problem').textContent = mixed.length ? `${listed(mixed)}: the contact deadline is not before the battle deadline.` : '';
            if (list.contains(document.activeElement) && list.dataset.draw === state.entry?.id) return;   // still typing
            list.dataset.draw = state.entry?.id || '';
            const field = (round, name, kind, text, at) => {
                const input = element('input', 'mt-1 block w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-normal text-slate-800 dark:text-slate-100');
                input.type = 'datetime-local'; input.dataset[kind] = round;
                if (at) input.value = toField(at);
                return element('label', 'block min-w-0 text-xs font-semibold text-slate-600 dark:text-slate-300', text, element('span', 'sr-only', `, ${name}`), input);
            };
            list.replaceChildren(...names.map(([round, name]) => element('div', 'min-w-0 space-y-2', element('p', 'text-sm font-bold text-slate-800 dark:text-slate-100', name),
                field(round, name, 'contact', 'Contact by (optional)', state.contacts[round]), field(round, name, 'round', 'Play by', state.deadlines[round]))));
        }

        // ---- how a group is ranked ----
        // New group stages start with the rules used last
        const rankingKey = swiss => swiss ? 'pp-ranking-swiss' : 'pp-ranking';
        function usualRanking(swiss = false) { const usual = swiss ? SWISS_RANKING : DEFAULT_RANKING; try { return cleanRanking(JSON.parse(localStorage.getItem(rankingKey(swiss)))) || usual; } catch (e) { return usual; } }
        const usualDiagonal = () => { try { return localStorage.getItem('pp-diagonal') === '1'; } catch (e) { return false; } };
        // The rules as rows with a tick box, a grip to drag and arrows. Used here and on the Announcement tab.
        function rankingRows(ranking, swiss = false, teams = false) {
            ranking = ranking.filter(r => swiss || !RANKINGS[r.id].swiss);
            const small = 'shrink-0 w-8 h-8 rounded-lg text-sm font-bold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40';
            return ranking.map(({ id, on }, i, all) => {
                const rule = rankingRule(id, teams), row = element('li', 'rank-row'), box = element('input', 'w-4 h-4 accent-pp-blue shrink-0');
                row.dataset.rule = id;
                box.type = 'checkbox'; box.checked = on;
                const grip = element('span', 'rank-grip');
                grip.innerHTML = '<svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor" aria-hidden="true"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></svg>';
                const move = (by, text) => { const b = element('button', small, text); b.type = 'button'; b.dataset.move = by; b.disabled = !all[i + by]; b.setAttribute('aria-label', `Move ${rule.name.toLowerCase()} ${by < 0 ? 'up' : 'down'}`); return b; };
                row.append(grip, element('label', 'flex-1 min-w-0 flex items-center gap-2 cursor-pointer', box, element('span', on ? '' : 'text-slate-600 dark:text-slate-300', element('span', 'block text-sm font-semibold', rule.name), element('span', 'block text-xs text-slate-600 dark:text-slate-300', rule.note))), move(-1, '↑'), move(1, '↓'));
                return row;
            });
        }
        function renderRanking(state) {
            const get = id => document.getElementById(id);
            get('ranking').classList.toggle('hidden', !state.groups);
            if (!state.groups) return;
            get('ranking-text').textContent = rankingText(state.ranking, state.diagonal, state.teams, !!state.swiss);
            get('ranking-list').replaceChildren(...rankingRows(state.ranking, !!state.swiss, state.teams));
            get('ranking-diagonal').checked = state.diagonal;
            const on = activeRules(state.ranking), bare = state.matches.filter(m => m.result && (m.result.a === null || m.result.b === null)).length;
            get('ranking-note').textContent = [!on.length && 'With nothing ticked everyone is level, and you choose the order when a group is finished.',
                bare && !state.teams && on.some(id => id.startsWith('battle')) && `The battles of ${plural(bare, 'match', 'matches')} are not fully known (U), so the unknown ones add nothing to the battle figures.`].filter(Boolean).join(' ');
        }
        // The order chosen by hand for level players belonged to the old rules, so it goes
        function saveRanking(ranking) {
            if (!saveResults(() => ({ ranking, order: {} }))) return;
            try { localStorage.setItem(rankingKey(!!lastDraw.drawn?.[0].swiss), JSON.stringify(ranking)); } catch (e) { /* storage blocked */ }
        }
        function setupRanking() {
            document.getElementById('ranking-diagonal').addEventListener('change', e => {
                const diagonal = e.target.checked;
                if (!saveResults(() => ({ diagonal, order: {} }))) return;
                try { localStorage.setItem('pp-diagonal', diagonal ? '1' : '0'); } catch (err) { /* storage blocked */ }
            });
            bindRankingList(document.getElementById('ranking-list'), saveRanking);
        }
        // save gets the rows in their new order, and shows them again
        function bindRankingList(list, save) {
            const rowsNow = () => [...list.children].map(li => ({ id: li.dataset.rule, on: li.querySelector('input').checked }));
            list.addEventListener('change', e => {
                const id = e.target.closest('li').dataset.rule;
                save(rowsNow());
                list.querySelector(`[data-rule="${id}"] input`)?.focus();
            });
            list.addEventListener('click', e => {
                const b = e.target.closest('[data-move]');
                if (!b) return;
                const rows = rowsNow(), id = b.closest('li').dataset.rule, i = rows.findIndex(r => r.id === id), by = Number(b.dataset.move);
                [rows[i], rows[i + by]] = [rows[i + by], rows[i]];
                save(rows);
                const again = [...list.querySelectorAll(`[data-rule="${id}"] [data-move]`)];
                (again.find(x => x.dataset.move === b.dataset.move && !x.disabled) || again.find(x => !x.disabled))?.focus();
                document.getElementById('sr-live').textContent = `${rankingRule(id, isTeamLeague(lastDraw)).name} is now number ${i + by + 1}.`;
            });
            // Dragging moves the rows it passes, not the row itself: the browser would let go of a row that is taken out of the page
            list.addEventListener('pointerdown', e => {
                const grip = e.target.closest('.rank-grip'), row = grip?.closest('li');
                if (!row || e.button) return;
                e.preventDefault();
                const before = JSON.stringify(rowsNow()), middle = li => { const box = li.getBoundingClientRect(); return box.top + box.height / 2; };
                grip.setPointerCapture?.(e.pointerId);
                row.classList.add('dragging');
                const drag = ev => {
                    for (let next; (next = row.nextElementSibling) && ev.clientY > middle(next);) list.insertBefore(next, row);
                    for (let last; (last = row.previousElementSibling) && ev.clientY < middle(last);) list.insertBefore(last, row.nextElementSibling);
                };
                const drop = () => {
                    ['pointermove', 'pointerup', 'pointercancel'].forEach(t => grip.removeEventListener(t, t === 'pointermove' ? drag : drop));
                    row.classList.remove('dragging');
                    const now = rowsNow();
                    if (JSON.stringify(now) !== before) save(now);
                };
                grip.addEventListener('pointermove', drag);
                grip.addEventListener('pointerup', drop);
                grip.addEventListener('pointercancel', drop);
            });
        }

        // ---- withdrawals ----
        // The name in an entry: a team that came in is kept with its players
        const loggedName = n => lastDraw?.teamSize ? teamName(n) : n;
        const withdrawalText = entry => { const e = { ...entry, in: loggedName(entry.in), out: loggedName(entry.out) }; return isBye(e.out) ? `${e.in} signed up late and took the place of ${e.out}${e.note ? ` (${e.note})` : ''}` : e.late ? e.in === e.out ? `${e.in} came back${e.note ? ` (${e.note})` : ''}` : `${e.in} came in for ${e.out}${e.note ? ` (${e.note})` : ''}` : `${e.out} dropped out, ${e.in ? `${e.in} came in` : `nobody came in${e.void ? ', and none of their matches count' : ''}`}${e.note ? ` (${e.note})` : ''}`; };
        function renderWithdrawals(state) {
            const get = id => document.getElementById(id), list = get('wd-log');
            list.replaceChildren(...state.log.map(e => {
                const time = element('time', 'text-slate-600 dark:text-slate-300', new Date(e.at * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
                time.dateTime = new Date(e.at * 1000).toISOString();
                return element('li', 'break-words', time, ` ${withdrawalText(e)}`);
            }));
            get('wd-undo').classList.toggle('hidden', !state.log.length);
            const nobody = !state.leavers.length && !state.empty.length;
            const free = freeBye(state);
            get('wd-late').classList.toggle('hidden', !free);
            if (!free || get('late-form').dataset.bye !== `${lastDraw.policyHash} ${free.id}`) closeLate();
            if (get('wd-form').dataset.draw !== lastDraw.policyHash) closeWithdrawal();   // it was opened for another draw
            get('wd-open').disabled = nobody;
            if (nobody) closeWithdrawal();
        }
        // A button that has to be clicked twice within five seconds, with nothing changed in between
        function askTwice(id, again, about, run) {
            const b = document.getElementById(id), usual = b.textContent;
            let timer = null, asked = '';
            const reset = () => { clearTimeout(timer); timer = null; b.textContent = usual; };
            b.addEventListener('click', () => {
                const sure = timer && asked === about();
                reset();
                if (sure) { run(); return; }
                asked = about(); b.textContent = again; timer = setTimeout(reset, 5000);
            });
        }
        async function copyResults() {
            const blocks = document.getElementById('play-preview')._blocks;
            if (!blocks) { showToast('Enter a result or a withdrawal first.', 'error'); return false; }
            const post = renderDoc(blocks, copyFormat);
            return markPosted(await copyText(post, copiedMessage(post, 'Results post copied.')));
        }
        const closeWithdrawal = () => { document.getElementById('wd-form').classList.add('hidden'); document.getElementById('wd-buttons').classList.remove('hidden'); };
        const closeLate = () => { document.getElementById('late-form').classList.add('hidden'); if (document.getElementById('wd-form').classList.contains('hidden')) document.getElementById('wd-buttons').classList.remove('hidden'); };
        function setupLate() {
            const get = id => document.getElementById(id);
            get('wd-late').addEventListener('click', () => {
                const free = freeBye(playState());
                if (!free) return;
                get('late-form').dataset.bye = `${lastDraw.policyHash} ${free.id}`;
                get('late-about').textContent = `They take the bye of ${free.player} (seed ${free.seed}), who is the lowest seed that still has one, and the two play each other in round 1.`;
                get('late-name').value = ''; get('late-problem').textContent = ''; get('late-at').value = toField(Date.now() / 1000);
                get('late-form').classList.remove('hidden'); get('wd-buttons').classList.add('hidden'); get('late-name').focus();
            });
            get('late-cancel').addEventListener('click', () => { closeLate(); get('wd-late').focus(); });
            get('late-form').addEventListener('submit', e => {
                e.preventDefault();
                const state = playState(), free = freeBye(state), name = parsePlayers(get('late-name').value)[0] || '', at = fromField(get('late-at').value);
                const problem = !free || get('late-form').dataset.bye !== `${lastDraw.policyHash} ${free.id}` ? 'That bye has just been taken. Close this and try again.' : !name ? 'Enter the name of the new player.' : !(at > 0) ? 'Enter the date and time.'
                    : /^~bye( \d+)?$/i.test(name) ? 'Names like "~BYE" are reserved for byes.' : /@(?:everyone|here)\b/i.test(name) ? 'That name could notify your whole Discord server. Remove the @ from it.'
                    : findDuplicateNames(state.holders.map(h => h.name), [name], true).length ? `${name} is already in the draw.` : '';
                get('late-problem').textContent = problem;
                if (problem) return;
                const entry = { at, id: free.id, out: free.id, in: name, kept: [], void: false, late: true, note: '' };
                if (!saveResults(d => ({ log: [...d.log, entry] }))) return;
                closeLate(); get('wd-open').focus();
                showToast(`${name} plays ${free.player} in round 1.`, 'success');
            });
        }
        // Substitutes who are not in yet, in the order they were drawn
        const freeSubstitutes = state => lastDraw.substitutes.map((name, i) => ({ name, number: i + 1 })).filter(s => !state.log.some(e => e.in === s.name));
        // The teams that can drop out or be replaced as a whole: at least one of their players still has a match to come, and none of their places is beyond filling
        const allTeams = () => { const title = lastDraw?.teamSize ? playState()?.title : null; return [...drawnTeams(), ...(title?.known && title.duel ? [title.places[1]] : [])]; };   // with the reigning champions
        const drawnTeams = () => !lastDraw?.teamSize ? [] : lastDraw.entrants || (lastDraw.drawn ? lastDraw.drawn.flatMap(g => g.players.map(n => g.rosters[n])) : lastDraw.pairs.flatMap(p => p.slice(0, 2)).filter(l => !isBye(l)));
        const wholeTeams = state => !state ? [] : allTeams().map(id => ({ id, name: teamName(holder(state.log, id).name), gone: holder(state.log, id).gone, players: teamMembers(id).map(n => state.holders.find(h => h.id === n)) }))
            .filter(t => t.players.every(p => (p.gone ? state.empty : state.leavers).includes(p.name)) && !(state.decider?.known && t.players.every(p => state.decider.ids.includes(p.id))));   // a team that has won cannot leave as a whole, or neither of its players would be the champion
        function setupWithdrawals() {
            const get = id => document.getElementById(id);
            const fields = () => {
                const choice = get('wd-in').value, state = playState(), whole = get('wd-out').value.startsWith('team ');
                get('wd-name-text').textContent = whole ? 'The new team, with its players' : 'Name of the new player';
                get('wd-name').placeholder = whole ? 'Team Aqua: Archie, Shelly' : '';
                get('wd-name-field').classList.toggle('hidden', choice !== 'other');
                get('wd-rest-field').classList.toggle('hidden', choice !== 'none' || !state?.groups || !!state.swiss || !!state.pool || !!lastDraw.teamSize && !whole);
                get('wd-note').textContent = choice !== 'none' ? whole ? 'The new team takes over the place, with the results already in it. Its players come in for the old ones in the order you list them.' : 'The new player takes over the place, with the results already in it. Matches already played keep the old name.'
                    : lastDraw?.teamSize ? whole ? state?.pool ? 'Their opponents win without playing. The team goes to the bottom of the table and cannot go through.' : state?.groups ? 'The team goes to the bottom of the group and cannot go through.' : 'Every match they still had to play is won by the other team.' : 'Their opponents win without playing. The rest of the team plays on.'
                    : state?.swiss ? 'Their opponent in this round wins without playing, and they are left out of the next rounds.' : state?.groups ? 'Someone who withdraws goes to the bottom of the group and cannot go through.' : 'Their opponent goes on without playing.';
                get('wd-problem').textContent = '';
            };
            // Who can come in. The substitutes of a team bracket are teams, so they only come in for a whole team.
            const incoming = state => {
                const subs = lastDraw.teamSize && !get('wd-out').value.startsWith('team ') ? [] : freeSubstitutes(state);
                get('wd-in').replaceChildren(...subs.map((s, i) => new Option(`${s.name} (substitute ${s.number}${i ? '' : ', next in line'})`, `sub ${s.number}`)), new Option('Someone else', 'other'), new Option('Nobody', 'none'));
            };
            get('wd-out').addEventListener('change', () => { const state = playState(); if (state) incoming(state); fields(); });
            get('wd-open').addEventListener('click', () => {
                const state = playState(), now = new Date();
                const teams = wholeTeams(state), of = n => { const t = lastDraw.teamSize ? allTeams().find(l => teamMembers(l).includes(state.holders.find(h => h.name === n)?.id)) : null; return t ? `${n}, ${teamName(holder(state.log, t).name)}` : n; };
                get('wd-out').replaceChildren(...state.leavers.map(n => new Option(of(n), n)), ...state.empty.map(n => new Option(`${of(n)} (already out, place still empty)`, n)), ...teams.map(t => new Option(`${t.name}, the whole team`, `team ${t.id}`)));
                incoming(state);
                get('wd-name').value = '';
                get('wd-reason').value = '';
                get('wd-rest').value = 'lose';
                get('wd-at').value = toField(now / 1000);
                fields();
                get('wd-form').dataset.draw = lastDraw.policyHash;
                get('wd-form').classList.remove('hidden');
                get('wd-buttons').classList.add('hidden');
                get('wd-out').focus();
            });
            get('wd-in').addEventListener('change', fields);
            get('wd-cancel').addEventListener('click', () => { closeWithdrawal(); get('wd-open').focus(); });
            get('wd-form').addEventListener('submit', e => {
                e.preventDefault();
                const state = playState(), out = get('wd-out').value, choice = get('wd-in').value, at = fromField(get('wd-at').value);
                const name = choice === 'none' ? '' : choice === 'other' ? parsePlayers(get('wd-name').value)[0] || '' : lastDraw.substitutes[Number(choice.slice(4)) - 1];
                if (out.startsWith('team ') && lastDraw.teamSize) { replaceTeam(state, out.slice(5), choice, name && parsePlayers(tidyTeams(choice === 'other' ? get('wd-name').value : name))[0] || '', at); return; }
                const place = state.holders.find(h => h.name === out), taken = state.holders.filter(h => h !== place || !h.gone).map(h => h.name);   // whoever left can come back to their own place
                const problem = !place ? 'That player is no longer in the draw.'
                    // Something may have changed since the form was opened
                    : place.gone && !state.empty.includes(out) ? `The place of ${out} can no longer be filled, because later matches have been played.` : !place.gone && !state.leavers.includes(out) ? `${out} has no matches left to drop out of.`
                    : !(at > 0) ? 'Enter the date and time.' : choice === 'none' ? (place.gone ? `${out} is already logged as out. Choose who comes in.` : '') : !name ? 'Enter the name of the new player.'
                    : /^~bye( \d+)?$/i.test(name) ? 'Names like "~BYE" are reserved for byes.' : /@(?:everyone|here)\b/i.test(name) ? 'That name could notify your whole Discord server. Remove the @ from it.'
                    : findDuplicateNames(taken, [name], true).length ? `${name} is already in the draw.` : '';
                get('wd-problem').textContent = problem;
                if (problem) return;
                const kept = name ? state.matches.filter(m => m.ids.includes(place.id) && m.result && !m.walkover).map(m => m.key) : [];
                const entry = { at, id: place.id, out, in: name, kept, void: !name && !!state.groups && !state.swiss && !lastDraw.teamSize && get('wd-rest').value === 'void', late: !!place.gone, note: cleanLabel(get('wd-reason').value) };
                if (!saveResults(d => ({ log: [...d.log, entry] }))) return;
                closeWithdrawal();
                get('wd-open').focus();
                showToast(`${withdrawalText(entry)}.`, 'success');
            });
            // A whole team drops out, or another team takes its place: one entry for every player, and one for the name of the team
            function replaceTeam(state, id, choice, line, at) {
                const team = wholeTeams(state).find(t => t.id === id), size = lastDraw.teamSize, others = state.holders.filter(h => !team?.players.includes(h)).map(h => h.name);
                const names = allTeams().filter(l => l !== id).map(l => teamName(holder(state.log, l).name)), fresh = line ? teamMembers(line) : [];
                const problem = !team ? 'That team has no matches left to drop out of.' : !(at > 0) ? 'Enter the date and time.' : choice === 'none' ? (team.players.every(p => p.gone) ? `${team.name} is already logged as out. Choose who comes in.` : '')
                    : !line ? 'Enter the new team.' : teamsProblem([line], true) || (fresh.length !== size ? `The new team needs ${size} players, and has ${fresh.length}.` : '')
                    || ([teamName(line), ...fresh].some(n => /^~bye( \d+)?$/i.test(n)) ? 'Names like "~BYE" are reserved for byes.' : /@(?:everyone|here)\b/i.test(line) ? 'That name could notify your whole Discord server. Remove the @ from it.'
                    : findDuplicateNames([...names, teamName(line)], [], true).concat(findDuplicateNames([...others, ...fresh], [], true)).map(n => `${n} is already in the draw.`)[0] || '');
                get('wd-problem').textContent = problem;
                if (problem) return;
                const kept = ids => line ? state.matches.filter(m => m.ids.some(x => ids.includes(x)) && m.result && !m.walkover).map(m => m.key) : [], note = cleanLabel(get('wd-reason').value), all = team.players.map(p => p.id);
                const entries = team.players.flatMap((p, i) => p.gone && !line ? [] : [{ at, id: p.id, out: p.name, in: fresh[i] || '', kept: kept([p.id]), void: false, late: !!p.gone, note }]);
                // The name on a match that was played stays: its first key stands for the whole match between the teams
                const duels = [...new Set((state.all || state.matches).map(m => m.duel))].filter(d => d && d.teams.includes(id) && (d.done || d.side >= 0));
                entries.unshift({ at, id, out: team.name, in: line, kept: line ? [...duels.map(d => d.key), ...(state.all || state.matches).filter(m => m.duel?.teams.includes(id) && m.result && !m.walkover).map(m => `${m.key}*`)] : [], void: !line && !!state.groups && !state.pool && get('wd-rest').value === 'void', late: !!line && !!team.gone, note });
                entries.forEach((e, i) => { if (i) e.more = true; });
                if (!saveResults(d => ({ log: [...d.log, ...entries] }))) return;
                closeWithdrawal();
                get('wd-open').focus();
                showToast(line ? `${teamName(line)} came in for ${team.name}.` : `${team.name} dropped out.`, 'success');
            }
            askTwice('wd-undo', 'Click again to undo it', () => JSON.stringify([lastDraw?.policyHash, lastSavedDraw()?.log.at(-1)]), () => {
                let gone = 0;
                saveResults(d => {
                    const log = d.log.slice(0, d.log.findLastIndex(e => !e.more));   // a whole team goes back in one step
                    if (lastDraw.drawn) return { log };
                    const results = unaffectedResults(lastDraw.pairs, d.results, kindOf(d), d.log, log, d.lineups);
                    gone = Object.keys(d.results).length - Object.keys(results).length;
                    return { log, results };
                });
                if (gone) showToast(`Undone. ${plural(gone, 'later result')} went with it, because other players are in ${gone === 1 ? 'that match' : 'those matches'} now.`, 'info');
            });
        }

        // ---- next stage ----
        // The next round of the same draw goes on with the tiers in the order that is known now. by: 1 if the first of them has been played, and is not counted by its round
        const nextTiers = by => { const list = lastDraw.tierOrder || []; return { tiers: [...list.slice(by), ...list.slice(0, by)].join(', '), tierDraw: false }; };
        // Whoever is left of a bracket that has no winner yet, in the order of their seeds now: one that stopped early, or a round that was drawn on its own. was: whether they were seeded
        function stillIn(state) {
            const seeded = new Set(parsePlayers(state.entry?.seeded || '')), team = isTeamKind(state.knockout), now = id => team ? teamHolder(state.log, id) : holder(state.log, id);
            return (state.goOn || lastStanding([state.all])).map(id => ({ id, ...now(id), letter: '-', was: seeded.has(id) })).filter(p => !p.gone).map((p, i) => ({ ...p, place: i + 1 }));
        }
        // What the next stage is made of. seeds and drawn: who is in it, in order. settings: for the groups, the rounds of a Swiss tournament and so on
        const canHaveExtra = state => !!state.groups && state.tables.length > 1;
        const STAGE_BYES = { byeCap: 'half-minus-one', fcfs: 1 };   // what a next stage starts with
        function stagePlan(state) {
            const get = id => document.getElementById(id), count = Number(get('stage-count').value), kind = get('stage-kind').value, bo3 = isBo3({ format: plainKind(kind) }), line = isGauntlet({ format: kind }), groups = isRR({ format: kind }), swiss = isSwiss({ format: kind }), mode = swiss ? 'full' : get('stage-mode').value, fixed = mode === 'fixed' && !groups;
            const tables = state.tables, extra = canHaveExtra(state) ? Number(get('stage-extra').value) || 0 : 0, more = extra ? bestOfPlace(tables, count + 1, extra, state.ranking, state.order.X) : null, tiers = state.groups ? [...qualifiers(tables, count, state.ranking), ...(more ? [more.through] : [])] : [stillIn(state)], people = tiers.flat(), n = people.length;
            const left = state.total - state.played, short = people.some(p => !p.id || p.gone), open = state.groups ? [] : state.matches.filter(m => m.result && m.side < 0 && m.result.how !== 'D');
            // A tie matters when it touches a place that goes through
            const level = (tables || []).filter(({ table }) => table.some(r => r.level && r.set <= count + (extra ? 1 : 0))).map(({ g }) => g.letter);
            // A team goes on with the players it has now
            const teams = state.teams || !!state.pool || isTeamKind(state.knockout);
            if (teams) tiers.forEach(t => t.forEach(p => { p.entry = p.line && `${p.name}: ${teamMembers(p.line).map(n => holder(state.log, n).name).join(', ')}`; }));
            const seeds = !tiers.length || mode === 'full' ? [] : mode === 'part' ? state.groups ? tiers[0] : people.filter(p => p.was) : line || groups || !state.groups ? people : fixedSeeds(tiers, bo3, /trio$/.test(kind) || /three$/.test(kind) && threeFits(n, 0, STAGE_BYES)), drawn = people.filter(p => !seeds.includes(p)), three = /trio$/.test(kind) || /three$/.test(kind) && threeFits(seeds.length, drawn.length, STAGE_BYES);
            const canPart = !bo3 && !line && !swiss && !fixed && count + extra > 1 && (tables?.length || 0) > 1, apart = canPart && get('stage-apart').checked;   // whether there is anybody to keep apart in a draw
            const G = Number(get('stage-groups').value) || 1, settings = groups ? { groups: G, groupMax: Math.min(MAX_GROUP_SIZE, Math.max(3, Math.ceil(n / G))) } : swiss ? { rounds: Number(get('stage-rounds').value) || 1 } : {};
            const problem = count < 2 && state.swiss?.until && !left ? 'Fewer than 2 players are through.' : short ? 'Too many players withdrew from one of the groups.' : left ? `${plural(left, 'match', 'matches')} still to be played.`
                : open.length ? `${open[0].sides.join(' and ')} tied. Click that match and choose who goes through.` : level.length ? state.pool ? 'Teams are level in the table. Choose who goes first there.' : `Players are level in ${level.length === 1 ? 'group' : 'groups'} ${listed(level)}. Choose who goes first there.` : more?.level.length ? `${listed(more.level.map(r => r.name))} are exactly level for the last ${more.places === 1 ? 'place' : `${more.places} places`}.` : n < 2 ? 'Fewer than 2 players are left.' : /trio$/.test(kind) && n < 4 ? `A three-way final needs at least 4 ${teams ? 'teams' : 'players'}.` : /double1?$/.test(kind) && n < 3 ? `Double elimination needs at least 3 ${teams ? 'teams' : 'players'}.`
                : groups && n < 3 ? 'Groups need at least 3 players.' : groups && n > MAX_GROUPS * MAX_GROUP_SIZE || swiss && n > MAX_SWISS_PLAYERS ? 'These are too many players for that.' : line ? gauntletProblem(people.map(p => p.entry || p.name), teams) : apart && groups ? groupsApartProblem([...seeds, ...drawn].map(p => p.letter), seeds.length, drawn.length, settings) : '';
            return { kind, three, extra, more, mode, fixed, tiers, seeds, drawn, problem, settings, groups, swiss, canPart, apart };
        }
        // The number of groups and of Swiss rounds that can be chosen for that many players
        function stageLengths(n, wanted, prefix = 'stage') {
            const get = id => document.getElementById(id.replace(/^stage/, prefix)), fill = (id, from, to, value) => { const select = get(id), was = wanted ? value : Number(select.value) || value; if (select.options.length !== to - from + 1 || Number(select.options[0].value) !== from) select.replaceChildren(...Array.from({ length: to - from + 1 }, (_, i) => new Option(String(from + i), String(from + i)))); select.value = String(Math.min(to, Math.max(from, was))); };
            const least = Math.max(1, Math.min(MAX_GROUPS, Math.ceil(n / MAX_GROUP_SIZE))), most = Math.max(least, Math.min(MAX_GROUPS, Math.floor(n / 3)));
            fill('stage-groups', least, most, wanted?.groups || Math.round(n / 4)); fill('stage-rounds', 1, MAX_SWISS_ROUNDS, wanted?.rounds || swissRounds(n));
        }
        const isOneRound = state => !!state && !state.groups && !state.knockout;   // a bracket that is not padded, so every round is a draw of its own
        // The next round of such a bracket: whoever goes on, with the seeds still seeded, in the order of the lists
        function nextOneRound(state) {
            const { seeded, players, event } = state.entry, all = [...state.all].filter(m => m.through !== null), now = id => holder(state.log, id);
            const left = state.total - state.played, open = state.matches.filter(m => m.result && m.side < 0 && m.result.how !== 'D');
            const on = new Set(all.map(m => m.through).filter(id => !now(id).gone)), names = list => parsePlayers(list).filter(id => on.has(id)).map(id => now(id).name);
            const next = { seeded: names(seeded), players: names(players) }, count = next.seeded.length + next.players.length;
            // "Round of 16" and "Top 16" say how many players are left. "1" or "Round 1" goes up by one. Without a number, count the rounds that were played.
            const number = event.round.match(/^(.*?)(\d+)$/), size = event.round.match(/^(.*\b(?:round of|top|last|best) )\d+$/i), draws = loadHistory();
            let played = 1;
            for (let d = state.entry; (d = draws.find(x => x.id === d.from)) && d.format === 'bracket' && d.pad === false && played < 99;) played++;
            return { ...next, count, round: size ? size[1] + count : number ? number[1] + (Number(number[2]) + 1) : `Round ${played + 1}`,
                problem: left ? `${plural(left, 'match', 'matches')} still to be played.` : open.length ? `${open[0].sides.join(' and ')} tied. Click that match and choose who goes through.` : count < 2 ? 'Fewer than 2 players are left.' : '' };
        }
        function renderStage(state) {
            const get = id => document.getElementById(id);
            const teams = !!state?.teams || !!state?.pool || isTeamKind(state?.knockout), oneTable = !!state?.swiss || !!state?.pool;
            const oneRound = isOneRound(state) && !!state.entry && lastDraw.pairs.length > 1;
            get('stage').classList.toggle('hidden', !(state?.groups && state.over) && !state?.goOn && !(oneRound && lastDraw.pairs.length > 2));
            get('next-round').classList.toggle('hidden', !oneRound && (!state?.swiss || state.over));
            get('next-round-about').textContent = `Set it up when all results are in. You then announce its draw time, post the player list${oneRound ? '' : ' with the points so far'}, and draw it, as for this round.${oneRound ? ' Seeds who won stay seeded. You can still move them on the Generate tab.' : ''}`;
            if (oneRound) {
                const next = nextOneRound(state), list = names => names.join(', ');
                get('next-round-title').textContent = 'Next round';
                get('next-round-note').textContent = next.problem ? '' : `${plural(next.count, 'player')} go on. ${next.seeded.length ? `Seeded: ${list(next.seeded)}. ${next.players.length ? `Unseeded: ${list(next.players)}.` : ''}` : `${list(next.players)}.`}`;
                get('next-round-problem').textContent = next.problem;
                get('btn-next-round').textContent = 'Set up the next round';
                get('btn-next-round').disabled = !!next.problem;
            }
            if (state?.swiss && !state.over) {
                const next = nextSwissRound(state);
                get('next-round-title').textContent = `Next: round ${roundOf(next)}`;
                get('next-round-note').textContent = next.problem ? '' : `${plural(next.names.length, teams ? 'team' : 'player')} go on. ${pointsText(state.teams ? next.names.map(teamName) : next.names, next)}`;
                get('next-round-problem').textContent = next.problem;
                get('btn-next-round').textContent = `Set up round ${next.round}`;
                get('btn-next-round').disabled = !!next.problem;
                return;
            }
            if (get('stage').classList.contains('hidden')) return;
            const was = state.swiss ? 'The Swiss rounds stay' : state.groups ? 'The groups stay' : oneRound ? 'This round stays' : 'The bracket stays', kinds = get('stage-kind');
            showKinds(kinds, teams);
            // It starts with what was announced for this stage
            const format = readFormat(state.entry?.rules), own = { ...lastDraw, stage: drawStage(state) }, announcedStage = announcedNext(format, own), isNew = get('stage').dataset.draw !== lastDraw.policyHash;
            get('stage').dataset.draw = lastDraw.policyHash;
            if (isNew) oldTrio(kinds, announcedStage?.kind);
            if (isNew && announcedStage) { kinds.value = announcedStage.kind; get('stage-mode').value = announcedStage.mode; get('stage-apart').checked = announcedStage.apart; }
            const again = isRankedKind(kinds.value), what = again ? 'another stage' : isGauntlet({ format: kinds.value }) ? 'a gauntlet' : 'a bracket';
            get('stage-title').textContent = oneRound ? 'Or go on with another kind of stage' : `Next stage: ${isRR({ format: kinds.value }) ? 'new groups' : isSwiss({ format: kinds.value }) ? 'Swiss' : what}`;
            get('stage-about').textContent = `${!state.groups ? 'Everyone who is left goes' : state.swiss?.until ? 'Everyone who is through goes' : oneTable ? `The best ${teams ? 'teams' : 'players'} go` : `The best ${teams ? 'teams' : 'players'} of each group go`} on to ${what}. ${was} in History as ${/stays$/.test(was) ? 'it is' : 'they are'}.`;
            get('stage-count-label').textContent = oneTable || !state.groups ? 'Going through' : 'Going through from each group';
            const select = get('stage-count');
            if (!state.groups) { const n = stillIn(state).length; select.replaceChildren(new Option(`${n}: everyone who is left`, String(n))); }
            else {
                const smallest = Math.min(256, ...state.tables.map(x => x.table.filter(r => !r.gone).length)), least = state.tables.length === 1 ? 2 : 1, before = isNew ? announcedStage?.through ?? 0 : Number(select.value);   // never the number from another draw
                const passed = state.swiss?.until ? state.groups[0].table.filter(r => r.fate === 'through').length : 0;   // then it is not a choice
                if (state.swiss?.until) select.replaceChildren(new Option(`${passed}: everyone with ${state.swiss.until} wins`, String(passed)));
                else select.replaceChildren(...Array.from({ length: Math.max(1, smallest - least + 1) }, (_, i) => new Option(String(i + least), String(i + least))));
                if (!state.swiss?.until) select.value = String(before >= least && before <= smallest ? before : Math.min(smallest, state.tables.length === 1 ? 4 : 2));
            }
            modeTexts(get('stage-mode'), kinds.value, !state.groups);
            const extras = get('stage-extra'), place = Number(select.value) + 1, there = (state.tables || []).filter(x => x.table[place - 1] && !x.table[place - 1].gone).length, most = !canHaveExtra(state) ? 0 : Math.min(there, state.tables.length - 1), wasExtra = isNew ? announcedStage?.extra || 0 : Number(extras.value) || 0;
            extras.replaceChildren(new Option('Nobody', '0'), ...Array.from({ length: most }, (_, i) => new Option(`The best ${i + 1}`, String(i + 1)))); extras.value = String(Math.min(wasExtra, most));
            get('stage-extra-label').textContent = `Also the best of place ${place}`; get('stage-extra-field').classList.toggle('hidden', !most);
            const many = (state.tables ? state.tables.length : 1) * Number(select.value) + Number(extras.value), sizeKey = `${many} ${kinds.value}`;
            stageLengths(many, isNew || get('stage').dataset.size !== sizeKey ? { groups: isNew && announcedStage?.groups, rounds: isNew && announcedStage?.rounds } : null);
            get('stage').dataset.size = sizeKey;
            const { kind, three, extra, more, mode, fixed, tiers, seeds, drawn, problem, canPart, apart, groups, swiss, settings } = stagePlan(state), players = tiers.flat().length, size = again || isGauntlet({ format: kind }) ? players : three ? 3 * 2 ** Math.max(1, Math.ceil(Math.log2(players / 3))) : 2 ** Math.ceil(Math.log2(players)), byes = size - players;
            const show = (id, on) => get(id).classList.toggle('hidden', !on), name = get('stage-name');
            show('stage-apart-field', canPart); show('stage-groups-field', groups); show('stage-rounds-field', swiss); show('stage-mode-field', !swiss);
            if (['Knockout', 'Second stage', 'Gauntlet'].includes(name.value) && document.activeElement !== name) name.value = again ? 'Second stage' : isGauntlet({ format: kind }) ? 'Gauntlet' : 'Knockout';
            get('stage-apart-text').textContent = groups ? 'Put players from the same group into different groups' : 'Keep players from the same group apart in round one';
            get('btn-stage').textContent = `Set up the ${groups ? 'groups' : swiss ? 'Swiss rounds' : isGauntlet({ format: kind }) ? 'gauntlet' : 'bracket'}`;
            const changes = stageChanges(format, own, { kind, through: Number(select.value), extra, mode: swiss ? announcedStage?.mode : mode, apart: get('stage-apart').checked, ...settings });
            formatBox('stage-format', changes.length > 0, changes.length ? `Different from the format you announced. ${changes.join('. ')}.` : announcedStage ? `This is the ${again ? 'stage' : 'bracket'} that you announced.` : '');
            const pick = (text, names) => { const b = element('button', 'px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 break-words', text); b.type = 'button'; b.dataset.pick = JSON.stringify(names); return b; };
            get('stage-level').replaceChildren(...(more && !(state.total - state.played) && (more.level.length || more.chosen) ? [element('div', 'p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 space-y-2', element('p', 'font-semibold', more.level.length ? `${listed(more.level.map(r => r.name))} are exactly level. Who goes through${more.places > 1 ? ' first' : ''}?` : 'You chose who goes through among players who were exactly level.'), element('div', 'flex flex-wrap gap-2', ...more.level.map(r => pick(`${r.name} (${r.letter}${r.place})`, [r.id, more.tied.filter(id => id !== r.id)])), ...(more.chosen ? [pick('Choose again', [])] : [])))] : []));
            const few = mode === 'part' && byes > seeds.length;
            get('stage-note').textContent = `${plural(players, teams ? 'team' : 'player')}${groups ? `, in ${groupSizesText(groupPlan(0, Math.max(players, 2 * settings.groups), settings).sizes)}` : byes ? `, so ${mode === 'full' || few && !seeds.length ? `${byes} drawn at random` : few ? `the ${seeds.length} seeds and ${byes - seeds.length} drawn at random` : `the top ${byes}`} ${byes === 1 ? 'has' : 'have'} a bye in the first round` : ''}. ${/three$/.test(kind) ? three ? 'It ends in a three-way final, because that means fewer byes. ' : 'It has one final match, because a three-way final would not mean fewer byes. ' : ''}` + (fixed
                ? `Everyone's place follows from the ${state.pool ? 'table' : state.groups ? 'groups' : 'seeds they have now'}, so there is nothing to draw. ` + (isGauntlet({ format: kind }) ? 'The best of them comes in last.' : state.groups && !oneTable ? 'Players from the same group only meet again as late as possible.' : '')
                : 'You announce a draw time and post the list as for any draw.' + (swiss ? ' Everyone starts again without points, and can meet anyone.' : groups ? `${seeds.length ? ' Seeds are spread over the groups.' : ''}${apart ? ' Players who come from the same group go to different groups, as far as there are enough of them.' : canPart ? ' Players from the same group can meet again.' : ''}`
                    : apart ? ' Every bracket in which nobody meets a player from their own group in the first round is equally likely.' : canPart || isBo3({ format: plainKind(kind) }) && state.groups?.length > 1 && Number(select.value) + extra > 1 ? ' Players from the same group can meet in the first round.' : ''));
            if (problem.startsWith('Too many')) { get('stage-players').replaceChildren(); get('stage-problem').textContent = problem; get('btn-stage').disabled = true; return; }
            const tag = p => p.letter === '-' || state.pool ? p.name : `${p.name} (${p.letter}${p.place})`, row = (title, list) => element('p', 'break-words', element('span', 'font-semibold', `${title}: `), list.map(tag).join(', '));
            get('stage-players').replaceChildren(...(state.played ? [...(seeds.length ? [row('Seeds, in order', seeds)] : []), ...(drawn.length ? [row('To be drawn', drawn)] : [])] : []));
            if (more?.level.length) get('stage-players').replaceChildren();
            get('stage-problem').textContent = state.played ? problem : '';
            get('btn-stage').disabled = !!problem;
        }

        // ---- entering a result ----
        const kindOf = entry => { const kind = bracketKind({ ...lastDraw, third: entry.third }); const solo = entry.solo && canSolo(lastDraw), plan = titlePlan(entry, solo); return solo || plan ? withAfter(kind, solo, plan?.title) : kind; };
        function saveResults(change) {
            const draws = loadHistory(), entry = draws.find(d => d.id === lastDraw?.policyHash);
            if (!entry) { showToast('This draw is no longer in History, so results cannot be saved. Generate it again first.', 'error'); return false; }
            // A group stage keeps the ranking it was started with, whatever is chosen for a later one
            const before = playState(), now = lastDraw.drawn && before, ranking = now ? { ranking: now.ranking, diagonal: now.diagonal } : {};
            const next = { ...entry, ...ranking, ...change(entry), updated: Date.now() }, all = Object.keys(next.results).length;
            if (next.playoff && now?.teams) next.results = keepPlayoffs(lastDraw.drawn, entry, next);
            const gone = all - Object.keys(next.results).length;
            // Somebody else is in the partner match or the title match now, or it is not known yet who will be. A line-up can change without that.
            const meet = state => new Map([...(state?.decider ? [state.decider] : []), ...(state?.title?.matches || [])].filter(m => m.known).map(m => [m.key, m.part === 'M' ? m.duel.teams.join('\n') : m.ids.join('\n')])), were = Object.keys(next.results).some(isAfterKey) ? meet(before) : null;
            let other = 0;
            for (let lost = were; lost;) {
                const are = meet(playState(next)), stay = Object.entries(next.results).filter(([key]) => !isAfterKey(key) || are.has(key) && are.get(key) === were.get(key)), n = Object.keys(next.results).length - stay.length;
                next.results = Object.fromEntries(stay); other += n; lost = n > 0;
            }
            storeHistory(draws.map(d => d === entry ? next : d));
            renderPlay();
            if (gone) showToast(`Other players are among the winners now, so ${plural(gone, 'result')} of their matches against each other ${gone === 1 ? 'was' : 'were'} removed.`, 'info');
            if (other) showToast(`Not the same players meet at the end any more, so ${plural(other, 'result')} from after the ${lastDraw.drawn ? 'table' : 'final'} ${other === 1 ? 'was' : 'were'} removed.`, 'info');
            return true;
        }
        function setResult(key, result) {
            let cleared = [];
            const saved = saveResults(d => {
                if (lastDraw.drawn) { const results = { ...d.results }; if (result) results[key] = result; else delete results[key]; return { results }; }
                const next = changeBracket(lastDraw.pairs, d.results, key, result, kindOf(d), d.log, d.lineups);
                cleared = next.cleared;
                return { results: next.results };
            });
            if (saved && cleared.length) showToast(`Someone else goes through now, so ${plural(cleared.length, 'later result')} on that path ${cleared.length === 1 ? 'was' : 'were'} removed.`, 'info');
            return saved;
        }

        function setupPlay() {
            const get = id => document.getElementById(id), dialog = get('match-dialog');
            let open = null, started = 0, bracket = false, players = '', back = () => {};
            const playersOf = key => JSON.stringify(playState()?.matches.find(x => x.key === key && x.known && !x.off)?.sides ?? null);
            // The form for everything that is not a plain score
            const battles = id => get(id).value.trim() === '' ? null : Number(get(id).value);
            const favourLabel = () => {
                const how = get('match-how').value, [a, b] = [battles('match-a'), battles('match-b')];
                if (how && how !== 'D') return 'In favour of';
                if (!how && (a === null || b === null)) return 'Who won';
                return bracket && (how === 'D' || a === b) ? 'Who goes through' : '';
            };
            const wording = label => label === 'Who goes through' && isAfterKey(open || '') ? 'Who wins' : label;
            const fields = () => {
                const label = favourLabel();
                get('match-favour-field').classList.toggle('hidden', !label);
                get('match-favour-text').textContent = wording(label);
            };
            // An untouched time keeps its seconds, so matches entered one after the other stay in order
            const details = () => ({ at: get('match-at').value === toField(started) ? started : fromField(get('match-at').value), note: cleanLabel(get('match-text').value) });
            const close = () => {
                open = null;
                dialog.classList.add('hidden');
                document.querySelectorAll('body > header, body > main, body > footer').forEach(x => { x.inert = false; });
                back();
            };
            const save = result => {
                const key = open;
                if (result && halfTyped(get('match-at'))) { get('match-problem').textContent = 'Finish the date and time, or empty the whole field if you do not know it.'; get('match-at').focus(); return; }
                if (playersOf(key) !== players) { close(); showToast('This match was changed in another tab, so nothing was saved. Open it again.', 'error'); return; }
                keepReplays(key);
                if (setResult(key, result)) close();
            };
            // The links are kept with whatever closes the window, except Cancel
            const keepReplays = key => {
                const m = playState()?.matches.find(x => x.key === key), links = replayLinks(get('match-replays').value);
                if (!m || links.join('\n') === replaysOf(lastSavedDraw(), m).join('\n')) return false;
                return saveResults(d => { const all = { ...d.replays }; if (links.length) all[key] = { who: m.ids.join('\n'), links }; else delete all[key]; return { replays: all }; });
            };
            const show = key => {
                const state = playState(), m = state?.matches.find(x => x.key === key && x.known && !x.off);
                if (!m) return;
                open = key;
                back = holdPlace(`#play-view [data-match="${key}"]`);
                players = playersOf(key);
                get('match-title').textContent = withPosition(state, m);
                const { bestOf, playAll: all } = setOf(state, m), need = battlesToWin(bestOf), r = m.walkover ? null : m.result, same = x => r && ['win', 'a', 'b', 't', 'how'].every(k => x[k] === r[k]);
                started = r?.at || Math.floor(Date.now() / 1000);
                get('match-at').value = toField(started);
                get('match-text').value = r?.note || '';
                get('match-replays').value = replaysOf(state.entry, m).join('\n'); replayNote();
                const quiet = 'px-3 py-2 rounded-xl text-base font-bold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700';
                const pick = (text, label, result, cls = quiet) => {
                    const b = element('button', cls + (same(result) ? ' ring-2 ring-emerald-600' : ''), text);
                    b.type = 'button'; b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', String(!!same(result)));
                    b.addEventListener('click', () => save({ ...result, ...details() }));
                    return b;
                };
                const plain = (win, a, b) => ({ win, go: null, a, b, t: 0, how: '' });
                get('match-sides').replaceChildren(...m.sides.map((name, side) => {
                    const scores = Array.from({ length: all ? Math.ceil(all / 2) : need }, (_, lost) => { const own = all ? all - lost : need, [a, b] = side ? [lost, own] : [own, lost]; return pick(`${a}–${b}`, `${a}–${b}, ${name} wins`, plain(side, a, b)); });
                    return element('div', 'min-w-0 flex flex-col gap-2', element('p', 'text-lg font-bold leading-tight text-center break-words text-slate-900 dark:text-white', name), ...(scores.length > 5 ? [element('div', 'grid grid-cols-2 gap-1.5 [&>button]:px-1', ...scores)] : scores),   // long sets: two columns, so it fits on a phone
                       
                        ...(!all && bestOf === 1 ? [] : [pick('Wins, battles unknown', `Wins, battles unknown: ${name}`, plain(side, null, null), quiet.replace('text-base font-bold', 'text-xs font-semibold'))]));
                }));
                get('match-tie').replaceChildren(...(all && all % 2 === 0 && !m.decide ? [pick(`${all / 2}–${all / 2}, a tie`, `${all / 2}–${all / 2}, a tie`, plain(null, all / 2, all / 2), quiet + ' w-full')] : []));
                [['match-a', 0], ['match-b', 1]].forEach(([id, side]) => get(id).setAttribute('aria-label', `Battles won by ${m.sides[side]}`));
                get('match-a').value = (r || m.result)?.a ?? ''; get('match-b').value = (r || m.result)?.b ?? ''; get('match-t').value = r?.t || '';
                get('match-how').value = (r || m.result)?.how || '';
                get('match-favour').replaceChildren(new Option('Choose…', ''), ...m.sides.map((n, i) => new Option(n, String(i))));
                get('match-favour').value = String(goesOn(r || m.result) ?? '');
                bracket = !state.groups || !!m.decide;
                fields();
                get('match-more').open = !!r && ![...dialog.querySelectorAll('[aria-pressed="true"]')].length || !!m.walkover;
                get('match-problem').textContent = '';
                const later = state.rounds ? changeBracket(lastDraw.pairs, state.results, key, null, state.kind, state.log, state.draw.lineups).cleared.length : 0;
                get('match-note').textContent = m.walkover ? `${resultText(m)}. Enter a result if they did play, or the battles that were completed.` : m.result && later ? `If someone else goes through, ${plural(later, 'later result')} on that path will be removed.` : '';
                get('match-clear').classList.toggle('hidden', !m.result || m.walkover);
                get('toast').classList.add('hidden');   // it would cover the buttons on a phone
                dialog.classList.remove('hidden');
                document.querySelectorAll('body > header, body > main, body > footer').forEach(x => { x.inert = true; });
                (dialog.querySelector('[aria-pressed="true"]') || dialog.querySelector('#match-sides button')).focus();
            };
            get('play-view').addEventListener('click', e => {
                const match = e.target.closest('[data-match]'), order = e.target.closest('[data-order]');
                if (match) show(match.dataset.match);
                if (order) { const [letter, id, others] = JSON.parse(order.dataset.order); saveResults(d => ({ order: { ...d.order, [letter]: pickNext(d.order[letter], id, others) } })); }
            });
            get('play-view').addEventListener('keydown', e => {
                const hit = e.target.closest('.match-hit');
                if (hit && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(hit.dataset.match); }
            });
            get('match-form').addEventListener('submit', e => {
                e.preventDefault();
                const [a, b, t] = ['match-a', 'match-b', 'match-t'].map(battles), how = get('match-how').value, label = favourLabel(), side = get('match-favour').value;
                const problem = [a, b, t].some(n => n !== null && !(Number.isInteger(n) && n >= 0 && n <= MAX_SCORE)) ? `Battles are whole numbers from 0 to ${MAX_SCORE}.`
                    : !how && a === 0 && b === 0 && !t ? 'Nothing was played. Choose what decided it, such as a dead match (*D).'
                    : !how && playState()?.playAll && a !== null && b !== null && a + b + (t ?? 0) !== playState().playAll ? `Every match here is ${playState().playAll} battles, and this adds up to ${a + b + (t ?? 0)}. Fill in the rest, or choose what decided it.`
                    : label && side === '' ? `${label === 'Who won' ? 'Not all battles are filled in, so choose who won' : label === 'In favour of' ? 'Choose who it was decided for' : `Choose ${wording(label).toLowerCase()}`}.` : '';
                get('match-problem').textContent = problem;
                if (problem) return;
                const chosen = label ? Number(side) : null, through = label === 'Who goes through';
                save({ win: through || how === 'D' ? null : chosen ?? (a > b ? 0 : a < b ? 1 : null), go: through ? chosen : null, a, b, t: t ?? 0, how, ...details() });
            });
            const replayNote = () => { const typed = get('match-replays').value.split(/\s+/).filter(Boolean).length, good = replayLinks(get('match-replays').value).length; get('match-replays-note').textContent = typed > good ? `${plural(typed - good, 'entry is', 'entries are')} not a new web address, and will be left out.` : ''; };
            get('match-replays').addEventListener('input', replayNote);
            get('match-replays-save').addEventListener('click', () => {
                const key = open;
                if (playersOf(key) !== players) { close(); showToast('This match was changed in another tab, so nothing was saved. Open it again.', 'error'); return; }
                const saved = keepReplays(key); close();
                if (saved) showToast('Replays saved.', 'success');
            });
            get('match-clear').addEventListener('click', () => save(null));
            get('match-cancel').addEventListener('click', close);
            get('match-backdrop').addEventListener('click', close);
            dialog.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); close(); } });

            get('match-how').addEventListener('change', e => {
                // Nothing played is the usual case, and an empty box means unknown
                if (e.target.value && battles('match-a') === null && battles('match-b') === null) { get('match-a').value = 0; get('match-b').value = 0; }
                fields();
            });
            ['match-a', 'match-b'].forEach(id => get(id).addEventListener('input', fields));
            const deadlineOf = field => field.dataset.contact ? ['contacts', field.dataset.contact] : ['deadlines', field.dataset.round];
            get('deadline-list').addEventListener('change', e => {
                if (halfTyped(e.target)) return;
                const at = fromField(e.target.value), [kind, round] = deadlineOf(e.target);
                saveResults(d => { const now = { ...d[kind] }; if (at) now[round] = at; else delete now[round]; return { [kind]: now }; });
            });
            // Left half typed: back to what is saved
            get('deadline-list').addEventListener('focusout', e => {
                const [kind, round] = deadlineOf(e.target), at = lastSavedDraw()?.[kind][round];
                if (halfTyped(e.target)) e.target.value = at ? toField(at) : '';
            });
            get('play-key').innerHTML = renderDoc(keyDoc().slice(1), 'html');
            get('btn-copy-key').addEventListener('click', () => { const post = renderDoc(keyDoc(), copyFormat); copyText(post, copiedMessage(post, 'Key copied.')); });
            // The usual reasons, one click away: they open the form with that reason chosen
            get('match-decided').replaceChildren(...['W', 'A', 'F', 'F2', 'D'].map(how => {
                const b = element('button', 'px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800', `${{ W: 'Walkover', A: 'Adjudged', F: 'Coin flip', F2: '75:25 flip', D: 'Dead match' }[how]} ${HOW[how].mark}`);
                b.type = 'button';
                b.addEventListener('click', () => {
                    get('match-more').open = true;
                    get('match-how').value = how;
                    get('match-how').dispatchEvent(new Event('change'));
                    get('match-problem').textContent = '';
                    get('match-more').scrollIntoView?.({ block: 'nearest' });
                    get(how === 'D' && !bracket ? 'match-a' : 'match-favour').focus();
                });
                return b;
            }));
            setupRanking();
            setupWithdrawals(); setupLate();
            get('play-best-of').addEventListener('change', e => { const n = Number(e.target.value.replace('all ', '')); saveResults(() => e.target.value.startsWith('all ') ? { playAll: n, order: {} } : { bestOf: n, playAll: 0, order: {} }); });
            get('btn-play-format').addEventListener('click', () => { if (lastDraw) saveResults(() => ({ ...playRules(readFormat(lastDraw.rules), { ...lastDraw, stage: drawStage(playState()) }), order: {} })); });
            get('btn-play-history').addEventListener('click', () => get('btn-history').click());
            // Rivals are kept apart unless the draw is to be entirely open
            get('stage-mode').addEventListener('change', e => { get('stage-apart').checked = e.target.value !== 'full'; });
            get('stage-level').addEventListener('click', e => { const b = e.target.closest('[data-pick]'), names = b && JSON.parse(b.dataset.pick); if (names) saveResults(d => ({ order: { ...d.order, X: names.length ? pickNext(d.order.X, ...names) : [] } })); });
            lengthMenus('play');
            get('play-lengths').addEventListener('change', e => { const k = e.target.id.split('-').at(-1); saveResults(d => ({ lengths: { ...d.lengths, [k]: Number(e.target.value) || undefined } })); });
            ['stage-count', 'stage-extra', 'stage-kind', 'stage-mode', 'stage-apart', 'stage-groups', 'stage-rounds'].forEach(id => get(id).addEventListener('change', () => renderStage(playState())));
            get('btn-next-round').addEventListener('click', () => {
                const now = playState();
                if (isOneRound(now) && now.entry && lastDraw.pairs.length > 1) {
                    const { problem, seeded, players, round } = nextOneRound(now);
                    if (!problem) startStage({ from: now.entry.id, kind: 'round', settings: nextTiers(1), rules: now.entry.rules, rulesHash: now.entry.rulesHash, seeded, players, author: now.entry.author, event: { ...lastDraw.event, round } });
                    return;
                }
                const state = now, next = state?.swiss && !state.over && state.entry && nextSwissRound(state);
                if (!next || next.problem) return;
                startStage({ from: state.entry.id, kind: lastDraw.format, settings: nextTiers(0), swiss: next, rules: state.entry.rules, rulesHash: state.entry.rulesHash, seeded: [], players: next.names, author: state.entry.author,
                    event: { ...lastDraw.event, round: String(next.round) } });
            });
            get('btn-stage').addEventListener('click', () => {
                const state = playState(), plan = state?.entry && !get('stage').classList.contains('hidden') && stagePlan(state);
                if (!plan || plan.problem) return;
                startStage({ settings: plan.settings, from: state.entry.id, kind: get('stage-kind').value, rules: state.entry.rules, rulesHash: state.entry.rulesHash, fixed: plan.fixed, seeded: plan.seeds.map(p => p.entry || p.name), players: plan.drawn.map(p => p.entry || p.name), author: state.entry.author,
                    groups: plan.apart ? new Map([...plan.seeds, ...plan.drawn].map(p => [p.entry || p.name, p.letter])) : null,
                    event: { ...lastDraw.event, round: cleanLabel(get('stage-name').value) } });
            });
            get('btn-copy-play').addEventListener('click', copyResults);
            get('play-parts').addEventListener('click', async e => {
                const b = e.target.closest('[data-part]'), i = Number(b?.dataset.part);
                if (b && await copyText(postParts('play-preview')[i], `Part ${i + 1} copied.`)) { partCopied('play-preview', i); markPosted(); }
            });
            askTwice('btn-clear-play', 'Click again to clear them', () => lastDraw?.policyHash || '', () => {
                saveResults(() => ({ results: {}, order: {} }));
            });
        }
