
        // ============================================================
        // ROUND ROBIN: groups, and a timetable for every group, all drawn from the drand randomness
        // ============================================================
        const MAX_GROUPS = 16, MAX_GROUP_SIZE = 20;
        const isRR = opts => opts?.format === 'rr' || isTeamRR(opts) || isTeamDiv(opts);
        const isTeamRR = opts => opts?.format === 'teamrr';   // the same draw with teams in place of players, see 2-teams.js
        const isDouble = opts => opts?.format === 'double' || opts?.format === 'teamdouble';   // a bracket with a losers bracket. It is drawn like any other bracket.
        const isBo3 = opts => opts?.format === 'bo3' || opts?.format === 'teambo3';         // a bracket in which everyone has two opponents a round, and a tiebreaker if they win one of the two sets. The slots are drawn like those of any other bracket.
        const PADDED = ['double', 'teamdouble', 'bo3', 'teambo3', 'teams', 'swiss', 'teamswiss', 'gauntlet', 'teamgauntlet', 'order'];   // the formats that do not ask whether the bracket is padded
        // The opponent of one of the better seeds in the second set: one seed away from the usual one. 1 v 16 and 2 v 15 are followed by 1 v 15 and 2 v 16.
        // Six is the last round before a three-way final, where three seeds share the other three: then it is 1 v 4, 2 v 6 and 3 v 5, so that a single bye goes to the seeds 1 and 2 as in any other round.
        const secondOpponent = (seed, size) => size === 2 ? 3 - seed : size === 6 ? [4, 6, 5, 1, 3, 2][seed - 1] : seed % 2 ? size - seed : size + 2 - seed;
        const OTHER_FORMATS = ['rr', 'teamrr', 'teamdiv', ...PADDED], formatOf = f => OTHER_FORMATS.includes(f) ? f : 'bracket';   // every format but single elimination
        const groupLetter = i => String.fromCharCode(65 + i);
        const plural = (n, one, many = one + 's') => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

        // How many get in and how large each group is. Groups differ by at most one player, and the first ones get the extra player.
        function groupPlan(seededCount, unseededCount, opts) {
            const groups = Number(opts.groups), max = Number(opts.groupMax), total = seededCount + unseededCount;
            const places = Math.min(total, groups * max);
            if (seededCount > places) throw new Error(`${plural(groups, 'group')} of up to ${max} ${groups === 1 ? 'has' : 'have'} only ${plural(places, 'place')}, which is fewer than the ${seededCount} seeded players.`);
            if (total < groups * 2) throw new Error(`${groups} groups need at least ${groups * 2} players, two for each. Choose fewer groups or add players.`);
            const sizes = Array.from({ length: groups }, (_, g) => Math.floor(places / groups) + (g < places % groups ? 1 : 0));
            const roundsIn = n => n + n % 2 - 1;   // an odd group has one player sitting out each round
            return { groups, places, sizes, roundsIn, rounds: Math.max(...sizes.map(n => n % 2 ? (n - 1) / 2 : n - 1)),   // as they are shown, see shownRounds
                 matches: sizes.reduce((sum, n) => sum + n * (n - 1) / 2, 0),
                admitted: places - seededCount, substitutes: total - places };
        }

        // Endless random numbers for one purpose: SHA-256("round robin|randomness|purpose|0"), then |1, |2 and so on, each cut into eight 32-bit numbers
        // A bracket that keeps group rivals apart starts it with "kept apart" instead
        const streamText = (randomness, purpose, block, kind = 'round robin') => `${kind}|${randomness}|${purpose}|${block}`;
        function randomStream(randomness, purpose, kind) {
            let block = 0, numbers = [];
            // A whole number from 0 to m - 1, each equally likely: a number from the uneven end of the range is skipped
            return async function pick(m) {
                const limit = Math.floor(2 ** 32 / m) * m;
                for (;;) {
                    if (!numbers.length) {
                        const hashes = await Promise.all(Array.from({ length: 16 }, (_, i) => sha256Hex(streamText(randomness, purpose, block + i, kind))));
                        block += 16;
                        numbers = hashes.flatMap(h => h.match(/.{8}/g).map(x => parseInt(x, 16))).reverse();
                    }
                    const x = numbers.pop();
                    if (x < limit) return x % m;
                }
            };
        }
        async function shuffled(list, pick) {
            const out = [...list];
            for (let i = out.length - 1; i > 0; i--) { const j = await pick(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
            return out;
        }

        const TIMETABLE_STEP_LIMIT = 20000;   // about 20 times more than the slowest of over a million test runs
        // Who meets whom in which round, for n places. Repairs a half-filled timetable at random until every pair is in it, so any timetable can come up.
        async function drawTimetable(n, pick, stepLimit = TIMETABLE_STEP_LIMIT) {
            const size = n + n % 2, rounds = size - 1;   // the extra place of an odd group means sitting out
            for (;;) {
                const opponent = Array.from({ length: rounds }, () => Array(size).fill(-1));
                const metIn = Array.from({ length: size }, () => Array(size).fill(-1));
                const remove = (r, a, b) => { opponent[r][a] = opponent[r][b] = metIn[a][b] = metIn[b][a] = -1; };
                for (let step = 0; step < stepLimit; step++) {
                    const gaps = [];
                    opponent.forEach((row, r) => row.forEach((o, x) => { if (o < 0) gaps.push([r, x]); }));
                    if (!gaps.length) return opponent;
                    const [r, x] = gaps[await pick(gaps.length)];
                    const newOpponent = await pick(2) === 0;
                    const options = [];
                    for (let y = 0; y < size; y++) if (y !== x && (newOpponent ? metIn[x][y] : opponent[r][y]) < 0) options.push(y);
                    const y = options[await pick(options.length)];
                    if (opponent[r][y] >= 0) remove(r, y, opponent[r][y]);
                    if (metIn[x][y] >= 0) remove(metIn[x][y], x, y);
                    opponent[r][x] = y; opponent[r][y] = x; metIn[x][y] = metIn[y][x] = r;
                }
            }
        }

        // One group's rounds, with the order of the matches and of the two names in each also drawn
        async function drawGroupRounds(players, pick) {
            const table = await drawTimetable(players.length, pick), rounds = [];
            for (const row of table) {
                const matches = [];
                let rest = null;
                row.forEach((o, x) => {
                    if (players[x] === undefined) rest = players[o];
                    else if (x < o && players[o] !== undefined) matches.push([players[x], players[o]]);
                });
                const ordered = await shuffled(matches, pick);
                for (const m of ordered) if (await pick(2) === 1) m.reverse();
                rounds.push({ matches: ordered, rest });
            }
            return rounds;
        }

        async function computeRoundRobin(randomness, seededPlayers, unseededPlayers, opts) {
            if (isTeamDiv(opts)) return computeByDivision(randomness, seededPlayers, unseededPlayers, opts);
            const teams = isTeamRR(opts), problem = teams ? teamsProblem([...seededPlayers, ...unseededPlayers]) : '';
            if (problem) throw new Error(problem);
            const plan = groupPlan(seededPlayers.length, unseededPlayers.length, opts);
            const { admitted, substitutes, proof } = admitUnseeded(await hashUnseeded(randomness, unseededPlayers), plan.admitted, opts.fcfs);
            const bySignup = admitted.sort((a, b) => a.index - b.index).map(p => p.name);

            // Rows of one player per group: seeds in seed order, then the others shuffled. Each row is shuffled over the groups.
            const pick = randomStream(randomness, 'groups');
            // To keep players from an earlier group apart, it starts again, with the next random numbers, as soon as a row puts too many of them into a group.
            const apart = apartOf(opts), all = [...seededPlayers, ...unseededPlayers];
            if (apart && apart.length !== all.length) throw new Error(`Keeping groups apart needs one group letter for every player: ${all.length}, not ${apart.length}.`);
            const letterOf = new Map(all.map((n, i) => [n, apart[i]])), most = apart ? mostOf([...seededPlayers, ...bySignup].map(n => letterOf.get(n)), plan.groups) : null;
            let members;
            for (let tries = 1; ; tries++) {
                const line = [...seededPlayers, ...await shuffled(bySignup, pick)], counts = plan.sizes.map(() => ({}));
                let broken = false;
                members = plan.sizes.map(() => new Set());
                for (let i = 0; i < line.length && !broken; i += plan.groups) {
                    const row = await shuffled(line.slice(i, i + plan.groups), pick);
                    row.forEach((name, g) => members[g].add(name));
                    broken = !!apart && tries <= GROUP_TRIES && !fitsRow(row.map(n => letterOf.get(n)), counts, most);
                }
                if (!broken) break;
            }

            // Inside a group, players are listed in the order of the published lists, so the order tells nothing about the draw
            const listOrder = [...seededPlayers, ...bySignup];
            const groups = await Promise.all(members.map(async (set, g) => {
                const letter = groupLetter(g), players = listOrder.filter(n => set.has(n));
                const rounds = await drawGroupRounds(players, randomStream(randomness, `schedule ${letter}`));
                return teams ? teamGroup(letter, players, rounds) : { letter, players, rounds };
            }));
            const lines = groups.flatMap(g => groupLines(g)), singleLines = !teams && groups.some(inTwos) ? groups.flatMap(g => groupLines(g, true)) : null;
            const streams = await Promise.all(['groups', ...groups.map(g => `schedule ${g.letter}`)].map(async purpose => {
                const input = streamText(randomness, purpose, 0);
                return { name: purpose === 'groups' ? '(all groups)' : `(group ${purpose.slice(-1)})`, input, hash: await sha256Hex(input),
                    status: purpose === 'groups' ? 'Random numbers: who goes in which group' : 'Random numbers: who plays whom in which round' };
            }));
            return { format: opts.format, plan, groups, lines, singleLines, matches: lines.map(l => rrLine(l, true, opts.at && 'post')), substitutes, streams,
                proof: [...seededPlayers.map(name => ({ name, input: '(seeded)', hash: '— (always plays)' })), ...proof],
                admittedUnseeded: bySignup, pairs: [], bracketSize: plan.places };
        }

        // In a group with an odd number of players someone sits out every drawn round. So those rounds are shown together, in such a way that everybody has exactly two matches
        // in each: for a match of the last drawn round, take the two rounds in which its players sit out, and add the match itself. That uses every match once.
        // The draw itself, and the keys of the results, keep the single rounds.
        const inTwos = g => !g.swiss && g.players.length % 2 === 1;
        // Which round a match is shown in, from its drawn round and its place there (both count from 0)
        function shownRound(g, r, i) {
            if (!inTwos(g)) return r + 1;
            const last = g.rounds.length - 1;
            return (r === last ? i : g.rounds[last].matches.findIndex(m => m.includes(g.rounds[r].rest))) + 1;
        }
        function shownRounds(g) {
            if (!inTwos(g)) return g.rounds;
            const out = Array.from({ length: (g.players.length - 1) / 2 }, () => ({ matches: [], rest: null }));
            g.rounds.forEach((round, r) => round.matches.forEach((m, i) => out[shownRound(g, r, i) - 1].matches.push(m)));
            return out;
        }

        // Every published line of a group. The headings are checked with the matches, so a line that is moved to another round or group is noticed.
        // single: with every round on its own, as they were posted before
        const groupLines = (g, single = false) => [{ players: g.players, head: `Group ${g.letter}:`, teams: !!g.rosters }, ...(single ? g.rounds : shownRounds(g)).flatMap((r, i) => [
            { head: `Round ${i + 1}`, before: `Group ${g.letter}, round ${i + 1}` },   // "before": how the first round robin posts wrote it
            ...r.matches.flatMap(pair => g.rosters ? [{ pair, teams: true }, ...teamBoards(g, pair).map(b => ({ pair: b }))] : [{ pair }]),
            ...(r.rest === null ? [] : [{ players: [r.rest], head: 'Sits out:', teams: !!g.rosters }])])];
        const rrName = (name, wrap, at) => { const n = atSign(name, at) + name; return wrap && needsWrap(name) ? `(${n})` : n; };
        // The names of teams never get an "@"
        const rrLine = (l, wrap = true, at = false) => l.pair ? l.pair.map(n => rrName(n, wrap, at && !l.teams)).join(' vs ')
            : l.players ? `${l.head} ${l.players.map(n => rrName(n, wrap, at && !l.teams)).join(', ')}` : l.head;
        // The lines above that are not matches, and the bye of a Swiss round. A group by division has the division first: "Group 1A"
        const RR_LABEL = /^(?:Group (?:[1-9]|1[0-2])?[A-P](?::(?= )|, round \d+$)|Round \d+$|Sits out:(?= )|Bye:(?= ))/;
        // Any way a host may write a line: with or without "@" and round brackets, and either player first
        const rrVariants = l => l.before ? [l.head, l.before] : (l.pair ? [l, { pair: [...l.pair].reverse() }] : [l]).flatMap(x =>
            [true, false].flatMap(w => [true, 'post', false].map(a => canon(rrLine(x, w, a)))));

        const groupSizesText = sizes => {
            const big = sizes[0], small = sizes[sizes.length - 1], bigs = sizes.filter(n => n === big).length;
            const part = (count, n) => `${plural(count, 'group')} of ${n}`;
            return big === small ? part(sizes.length, big) : `${part(bigs, big)} and ${part(sizes.length - bigs, small)}`;
        };

        function showGroups(groups, tiers = []) {
            const make = (tag, cls, ...content) => { const el = document.createElement(tag); if (cls) el.className = cls; el.append(...content); return el; };
            const most = Math.max(0, ...groups.map(g => g.players.length)), view = document.getElementById('group-view');
            // Small groups sit side by side. The rounds of a large one do.
            view.style.gridTemplateColumns = `repeat(auto-fill, minmax(min(100%, ${most <= 5 ? 17 : most <= 8 ? 24 : 60}rem), 1fr))`;
            document.getElementById('group-who').textContent = groups[0]?.rosters ? 'teams' : 'players';
            view.replaceChildren(...groups.map(g => {
                const [fill, ink] = groupColour(g.letter), meets = groupGrid(g);
                const card = make('section', 'min-w-0 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800');
                card.style.setProperty('--group', fill);
                const head = make('h4', 'px-4 py-1.5 font-title font-normal text-2xl leading-tight', `Group ${g.letter}`);
                Object.assign(head.style, { background: fill, color: ink });
                const table = make('table', 'group-grid', make('caption', 'sr-only', `Group ${g.letter}: the round in which each pair meets`),
                    make('thead', '', make('tr', 'text-slate-600 dark:text-slate-300', make('td', ''), ...g.players.map((name, i) => { const th = make('th', 'font-normal', String(i + 1)); th.scope = 'col'; th.setAttribute('aria-label', name); return th; }))),
                    make('tbody', '', ...g.players.map((name, a) => {
                        const th = make('th', '', make('span', 'inline-block w-6 font-normal text-slate-600 dark:text-slate-300', String(a + 1)), name);
                        th.scope = 'row';
                        return make('tr', '', th, ...g.players.map((_, b) => a === b ? make('td', 'self', make('span', '')) : make('td', '', String(meets[a][b]))));
                    })));
                nameColumn(table, g.players);
                const rounds = make('div', 'grid gap-x-6 gap-y-3');
                rounds.style.gridTemplateColumns = 'repeat(auto-fill, minmax(min(100%, 13rem), 1fr))';
                rounds.append(...shownRounds(g).map((r, i) => {
                    const round = make('div', 'min-w-0 space-y-0.5', make('h5', 'text-xs font-bold text-slate-600 dark:text-slate-300', withTier(`Round ${i + 1}`, tierNumber(tiers, i))));
                    r.matches.forEach(([a, b]) => round.append(make('div', 'text-sm break-words', make('span', 'font-semibold', a), make('span', 'text-slate-600 dark:text-slate-300', ' vs '), make('span', 'font-semibold', b)), ...(g.rosters ? teamBoards(g, [a, b]).map(([x, y]) => make('div', 'pl-4 text-xs text-slate-600 dark:text-slate-300 break-words', `${x} vs ${y}`)) : [])));
                    if (r.rest !== null) round.append(make('div', 'text-xs text-slate-600 dark:text-slate-300 break-words', `Sits out: ${r.rest}`));
                    return round;
                }));
                const scroll = make('div', 'overflow-x-auto', table);
                if (most > 8) scroll.tabIndex = 0;
                card.append(head, make('div', 'p-3 space-y-4', scroll, rounds));
                return card;
            }));
        }
