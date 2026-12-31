        // ============================================================
        // SWISS: one round at a time, paired from the points so far and the drand randomness
        // ============================================================
        const isTeamSwiss = opts => opts?.format === 'teamswiss';   // teams in place of players, see 2-teams.js
        const isSwiss = opts => opts?.format === 'swiss' || isTeamSwiss(opts);
        const isRanked = opts => isRR(opts) || isSwiss(opts);   // everyone keeps playing and is ranked in a table, instead of a bracket
        const MAX_SWISS_ROUNDS = 20, MAX_SWISS_PLAYERS = 256;
        // What a round is paired from, as text that is committed. Players are numbered from 1 in list order.
        //   points  the set points of every player ("4,2,2,0"), met  who already played whom ("1-5,2-7"), byes  who had a bye ("3"). All empty in round 1.
        const SWISS_TEXT = { points: /^\d+(?:\.\d)?(?:,\d+(?:\.\d)?)*$/, met: /^\d+-\d+(?:,\d+-\d+)*$/, byes: /^\d+(?:,\d+)*$/ };
        const numbersIn = text => text ? text.split(',').map(Number) : [];
        const pairsIn = text => text ? text.split(',').map(p => p.split('-').map(Number)) : [];
        // How long it goes on: a number of rounds, or (until) as many as it takes for everyone to win or lose that many. Whoever has, does not play on.
        // Without ties that is over after 2 x until - 1 rounds, and there are never more. In a menu that is written as "w3".
        const UNTIL = [2, 3, 4, 5, 6, 7], mostRounds = until => 2 * until - 1, untilText = n => `${n} wins or ${n} losses`;
        const swissLength = value => /^w\d+$/.test(value) ? { until: Number(value.slice(1)), rounds: mostRounds(Number(value.slice(1))) } : { until: 0, rounds: Number(value) }, lengthValue = s => s.until ? `w${s.until}` : String(s.rounds);
        const roundOf = s => `${s.round} of ${s.until ? 'up to ' : ''}${s.rounds}`;
        function lengthOptions(first = []) {
            const menu = (label, options) => { const g = document.createElement('optgroup'); g.label = label; g.append(...options); return g; };
            return [...first, menu('Everyone plays every round', Array.from({ length: MAX_SWISS_ROUNDS }, (_, i) => new Option(plural(i + 1, 'round'), String(i + 1)))), menu('Until everyone is through or out', UNTIL.map(n => new Option(`${untilText(n)} (up to ${mostRounds(n)} rounds)`, `w${n}`)))];
        }
        const FATE_FIRST = 'Whoever is through comes first and whoever is out comes last, and in both the better record of wins and losses counts before anything else.';
        // What the table says about someone: 'through', 'out', or nothing yet
        const swissFate = (row, until) => !until || row.gone ? '' : row.won + (row.byes || 0) >= until ? 'through' : row.lost >= until ? 'out' : '';
        // Why such a round cannot be paired, or nothing
        // size: the players in a team. Results have room for 1000 matches between players in a round, and the winners' matches of level teams are numbered from 1001.
        function swissProblem(s, count, size = 1) {
            if (count < 2) return 'Enter at least 2 players.';
            if (count > MAX_SWISS_PLAYERS) return `Swiss works with up to ${MAX_SWISS_PLAYERS} players.`;
            if (Math.floor(count / 2) * size > 1000) return `Team Swiss with ${size} players per team works with up to ${2 * Math.floor(1000 / size) + 1} teams.`;
            if (!Number.isInteger(s.round) || !Number.isInteger(s.rounds) || s.round < 1 || s.rounds > MAX_SWISS_ROUNDS || s.round > s.rounds) return `The round has to be from 1 to the number of rounds, which is at most ${MAX_SWISS_ROUNDS}.`;
            if (s.until && (!UNTIL.includes(s.until) || s.rounds !== mostRounds(s.until))) return `It ends at ${UNTIL[0]} to ${UNTIL.at(-1)} wins or losses, after one round less than twice that number at most.`;
            for (const [k, re] of Object.entries(SWISS_TEXT)) if (s[k] && !re.test(s[k])) return `Could not read the ${{ points: 'points', met: 'list of who already met', byes: 'list of byes' }[k]}.`;
            if (s.points && numbersIn(s.points).length !== count) return `There are points for ${numbersIn(s.points).length} players, but ${count} players in the list.`;
            const there = n => n >= 1 && n <= count;
            if (!pairsIn(s.met).every(([a, b]) => there(a) && there(b) && a < b) || !numbersIn(s.byes).every(there)) return 'The numbers of who already met, or had a bye, do not fit the player list.';
            return '';
        }

        // Everyone plays. With an odd number, the bye goes to one of the players with the fewest points who have not had one: the one with the lowest hash.
        // Then every possible pair (i, j) gets a random number, and of all ways to pair everybody up the page takes the one with
        //   1. the fewest rematches, 2. the lowest sum of squared differences in points, 3. the lowest sum of the random numbers.
        // No player is treated differently from another with the same points and opponents, whatever the order of the list.
        const swissText = (randomness, ...what) => ['swiss', randomness, ...what].join('|');
        async function computeSwiss(randomness, seededPlayers, players, opts) {
            const s = opts.swiss, count = players.length, teams = isTeamSwiss(opts), shown = teams ? teamName : n => n, problem = seededPlayers.length ? 'Swiss has no seeds. Put everyone in the list of unseeded players.' : swissProblem(s, count, teams ? teamSizeOf(players) : 1) || (teams ? teamsProblem(players) : '');
            if (problem) throw new Error(problem);
            const points = s.points ? numbersIn(s.points).map(p => Math.round(p * 10)) : players.map(() => 0), had = new Set(numbersIn(s.byes)), met = new Set(pairsIn(s.met).map(p => p.join('-')));
            const everyone = players.map((_, i) => i + 1), at = i => points[i - 1], name = i => shown(players[i - 1]), line = i => players[i - 1], streams = [];
            let bye = 0;
            if (count % 2) {
                const without = everyone.filter(i => !had.has(i)), pool = without.length ? without : everyone, least = Math.min(...pool.map(at));
                const drawn = await Promise.all(pool.filter(i => at(i) === least).map(async i => { const input = swissText(randomness, 'bye', i); return { i, name: name(i), input, hash: await sha256Hex(input) }; }));
                drawn.sort(byHash);
                bye = drawn[0].i;
                streams.push(...drawn.map((d, n) => ({ ...d, status: n ? 'Could have had the bye' : 'Has the bye (lowest hash)' })));
            }
            const playing = everyone.filter(i => i !== bye), n = playing.length, hashes = new Map();
            await Promise.all(playing.flatMap((i, a) => playing.slice(a + 1).map(async j => { hashes.set(`${i}-${j}`, await sha256Hex(swissText(randomness, i, j))); })));
            const numbers = 2n ** 64n * BigInt(n), widest = BigInt(Math.max(...points) - Math.min(...points)), rematch = numbers * (widest * widest * BigInt(n) + 1n);
            const cost = (i, j) => (met.has(`${i}-${j}`) ? rematch : 0n) + BigInt((at(i) - at(j)) ** 2) * numbers + BigInt('0x' + hashes.get(`${i}-${j}`).slice(0, 16));
            const costs = playing.map((i, a) => playing.map((j, b) => a < b ? cost(i, j) : 0n)), most = costs.flat().reduce((m, c) => c > m ? c : m, 0n);
            const mates = heaviestMatching(n, (a, b) => most + 1n - (a < b ? costs[a][b] : costs[b][a]));
            const drawn = mates.map((b, a) => [a, b]).filter(([a, b]) => a < b).map(([a, b]) => [playing[a], playing[b]]);
            // Listed from the most points down
            const high = ([i, j]) => Math.max(at(i), at(j)), low = ([i, j]) => Math.min(at(i), at(j));
            drawn.sort((p, q) => high(q) - high(p) || low(q) - low(p) || p[0] - q[0]);
            for (const [i, j] of drawn) streams.push({ name: `${name(i)} vs ${name(j)}`, input: swissText(randomness, i, j), hash: hashes.get(`${i}-${j}`), status: `Pair ${i}-${j}` + (met.has(`${i}-${j}`) ? ', a rematch that could not be avoided' : '') });
            const pairs = drawn.map(([i, j]) => [line(i), line(j), i, j]), posted = teams ? teamPairs(pairs) : pairs;
            const lines = [...posted.map(([a, b, i]) => ({ pair: [a, b], ...(teams && i ? { teams: true } : {}) })), ...(bye ? [{ players: [name(bye)], head: 'Bye:', teams }] : [])];
            return { format: opts.format, lines, posted, matches: lines.map(l => rrLine(l, true, opts.at && 'post')), pairs, bye: bye ? line(bye) : null, rematches: drawn.filter(([i, j]) => met.has(`${i}-${j}`)).length,
                substitutes: [], streams, proof: [], admittedUnseeded: [...players], bracketSize: count };
        }

        // ---- from one round to the next ----
        // The Swiss tournament that the list on the Generate tab goes on with, or null for a first round:
        // {names, round, rounds, points, met, byes, play, carry}. names: the list that the numbers belong to.
        // play: {ids, players, past} for the results. A place keeps the name it had in round 1 as its id, also when a substitute has it now. ids: of the players in the list, players: of everyone who ever
        // played, done: the ones who are through or out already, past: the rounds before, as {matches: [[id, id]], rest: id or null}.
        // For teams an id is the name that the team had first, and rosters has the line that belongs to it. carry: the results and rules so far, for the entry of the new round.
        let swissFrom = null;
        // For the players who are in the list now: whoever was taken out is left out, and a new name starts without points
        const firstPlay = (names, teams) => { const ids = teams ? names.map(teamName) : [...names]; return { ids, players: [...ids], past: [], ...(teams ? { rosters: Object.fromEntries(names.map(l => [teamName(l), l])) } : {}) }; };
        const swissHolder = (play, log, id) => play.rosters ? teamHolder(log, play.rosters[id]) : holder(log, id);
        function swissOptions(names, { rounds, until }, teams = false) {
            if (!swissFrom || !!swissFrom.play.rosters !== teams) return { round: 1, rounds, until, points: '', met: '', byes: '', play: firstPlay(names, teams) };
            const was = new Map(swissFrom.names.map((n, i) => [n, i])), now = new Map(names.map((n, i) => [was.get(n), i + 1])), points = numbersIn(swissFrom.points), { play } = swissFrom, taken = new Set(play.players), rosters = teams ? { ...play.rosters } : null;
            const ids = names.map(n => { if (was.has(n)) return play.ids[was.get(n)]; let id = teams ? teamName(n) : n; while (taken.has(id)) id += '\u200B'; taken.add(id); if (teams) rosters[id] = n; return id; });
            const here = list => list.map(n => now.get(n - 1)).filter(Boolean);
            return { round: swissFrom.round, rounds, until, points: names.map(n => points[was.get(n)] ?? 0).join(','),
                met: pairsIn(swissFrom.met).map(here).filter(p => p.length === 2).map(p => p.sort((a, b) => a - b)).sort((p, q) => p[0] - q[0] || p[1] - q[1]).map(p => p.join('-')).join(','),
                byes: here(numbersIn(swissFrom.byes)).sort((a, b) => a - b).join(','), play: { ids, players: [...taken], past: play.past, done: play.done || [], ...(teams ? { rosters } : {}) } };
        }
        // The places of players who were in an earlier round and are not in the list of this one, and have not left according to the log either
        function swissLeavers(play, log) {
            const here = new Set([...play.ids, ...(play.done || [])]);
            return play.players.filter(id => !here.has(id)).map(id => ({ id, ...swissHolder(play, log, id) })).filter(x => !x.gone);
        }
        // What the entry of a new round starts with. Whoever was taken off the list has left, so they do not come back in the round after.
        function swissCarry({ play }) {
            const carry = swissFrom?.carry || {}, log = cleanLog(carry.log), at = Math.floor(Date.now() / 1000);
            return { ...carry, log: [...log, ...swissLeavers(play, log).flatMap(x => [{ id: x.line || x.id, name: x.name }, ...(x.line ? teamMembers(x.line).map(id => ({ id, ...holder(log, id) })).filter(p => !p.gone) : [])]
                .map((p, i) => ({ at, id: p.id, out: p.name, in: '', kept: [], void: false, late: false, note: '', ...(i ? { more: true } : {}) })))] };
        }
        // The same from a saved round, for drawing it again: the results of the rounds before it
        const carryOf = d => ({ results: Object.fromEntries(Object.entries(d.results).filter(([key]) => !isAfterKey(key) && Number(key.split('.')[1]) < d.swiss.round)), log: d.log, deadlines: d.deadlines, contacts: d.contacts, bestOf: d.bestOf, playAll: d.playAll, ranking: d.ranking, diagonal: d.diagonal, labels: d.labels, swaps: d.swaps, playoff: d.playoff, solo: d.solo, defence: d.defence, reigning: d.reigning, titleSets: d.titleSets, lineups: Object.fromEntries(Object.entries(d.lineups).filter(([key]) => !isAfterKey(key) && Number(key.split('.')[1]) < d.swiss.round)) });
        // What is different in the list from the round before, for the host
        function swissChanges(names, { play }) {
            const list = all => { const l = play.rosters ? all.map(teamName) : all; return l.length > 5 ? `${l.slice(0, 5).join(', ')} and ${l.length - 5} more` : listed(l); }, played = new Set(play.past.flatMap(r => [...r.matches.flat(), r.rest])), log = cleanLog(swissFrom?.carry?.log), left = swissLeavers(play, log).map(x => x.name);
            // Whoever is through or out already is no newcomer, and has no place in the later rounds
            const added = names.filter((_, i) => !played.has(play.ids[i])), done = (play.done || []).map(id => swissHolder(play, log, id).name), back = added.filter(n => findDuplicateNames([play.rosters ? teamName(n) : n], done, true).length), fresh = added.filter(n => !back.includes(n));
            return [back.length && `Already through or out: ${list(back)}. Take ${back.length > 1 ? 'them' : 'this name'} off the list, or ${back.length > 1 ? 'they start' : 'it starts'} again with 0 points.`, left.length && `Taken off the list: ${list(left)}. They count as having left the tournament.`, fresh.length && `New, with 0 points: ${list(fresh)}.`,
                fresh.length && 'If that is a new spelling, a substitute or someone coming back, open the round before this one in History, log who came in on the Results tab, and set up this round again. Then the points and opponents stay with them.'].filter(Boolean).join(' ');
        }
        // The rounds so far with the new one, in the shape of one group, so that results, standings and withdrawals work as they do for groups
        function swissGroup(s, { pairs, bye }, names) {
            const id = new Map(names.map((n, i) => [n, s.play.ids[i]]));
            return { letter: 'A', swiss: true, total: s.rounds, until: s.until || 0, players: s.play.players, rounds: [...s.play.past, { matches: pairs.map(([a, b]) => [id.get(a), id.get(b)]), rest: bye === null ? null : id.get(bye) }], ...(s.play.rosters ? { rosters: s.play.rosters } : {}) };
        }
        // The start of the next round, from the results
        function nextSwissRound(state) {
            const { g, table } = state.groups[0], left = state.total - state.played, there = new Map(table.filter(r => !r.gone && !r.fate).map(r => [r.id, r])), ids = g.players.filter(id => there.has(id)), at = new Map(ids.map((id, i) => [id, i + 1]));
            const problem = left ? `${plural(left, 'match', 'matches')} still to be played.` : ids.length < 2 ? 'Fewer than 2 players are left.' : '';
            const met = g.rounds.flatMap(r => r.matches).map(p => p.map(id => at.get(id))).filter(p => p[0] && p[1]).map(p => p.sort((a, b) => a - b)).sort((p, q) => p[0] - q[0] || p[1] - q[1]).map(p => p.join('-'));
            return { problem, names: ids.map(id => there.get(id)).map(r => g.rosters ? `${r.name}: ${teamMembers(r.line).map(n => holder(state.log, n).name).join(', ')}` : r.name), round: g.rounds.length + 1, rounds: g.total, until: g.until || 0, points: ids.map(id => String(RANKINGS.setPoints.value(there.get(id)))).join(','), met: [...new Set(met)].join(','),
                byes: [...new Set(g.rounds.map(r => at.get(r.rest)).filter(Boolean))].sort((a, b) => a - b).join(','), play: { ids, players: g.players, done: table.filter(r => r.fate).map(r => r.id), past: g.rounds.map(r => ({ matches: r.matches.map(p => [...p]), rest: r.rest })), ...(g.rosters ? { rosters: g.rosters } : {}) },
                carry: { labels: state.labels, swaps: state.swaps, playoff: !!state.playoff, solo: state.solo, defence: !!state.title, reigning: state.reigning, titleSets: state.titleSets, lineups: state.draw.lineups, results: state.results, log: state.log, deadlines: state.deadlines, contacts: state.contacts, bestOf: state.bestOf, playAll: state.playAll, ranking: state.ranking, diagonal: state.diagonal } };
        }
        // Read from storage or a file, for a list of that many players. null: not usable
        function cleanSwiss(raw, names, teams = false) {
            if (!raw || typeof raw !== 'object') return null;
            const text = v => typeof v === 'string' ? v : '', s = { round: raw.round, rounds: raw.rounds, until: raw.until || 0, points: text(raw.points), met: text(raw.met), byes: text(raw.byes) };
            if (swissProblem(s, names.length)) return null;
            const list = v => Array.isArray(v) && v.length <= 5000 && v.every(n => typeof n === 'string' && n) && new Set(v).size === v.length, p = raw.play || {}, known = list(p.players) && new Set(p.players);
            const fits = known && list(p.ids) && p.ids.length === names.length && p.ids.every(n => known.has(n)) && Array.isArray(p.past) && p.past.length === s.round - 1
                && (!teams || p.rosters && typeof p.rosters === 'object' && p.players.every(id => typeof p.rosters[id] === 'string' && p.rosters[id].length < 2000 && teamMembers(p.rosters[id]).length === teamSizeOf(names)))
                && p.past.every(r => r && Array.isArray(r.matches) && r.matches.every(m => Array.isArray(m) && m.length === 2 && m[0] !== m[1] && m.every(n => known.has(n))) && (r.rest === null || known.has(r.rest)));
            // Without usable earlier rounds the draw itself is still right, but there is no table to go with it
            return fits ? { ...s, play: { ids: [...p.ids], players: [...p.players], done: list(p.done) ? p.done.filter(n => known.has(n)) : [], past: p.past.map(r => ({ matches: r.matches.map(m => [...m]), rest: r.rest })), ...(teams ? { rosters: Object.fromEntries(p.players.map(id => [id, p.rosters[id]])) } : {}) } } : s.round === 1 ? { ...s, play: firstPlay(names, teams) } : null;
        }

        // The lines in the posts: "Ash: 4 points, met 5, 9, had a bye"
        const SWISS_LINE = /^(.*): (\d+(?:\.\d)?) points?(?:, met (\d+(?:, \d+)*))?(, had a bye)?$/;
        function swissLines(names, s) {
            const points = numbersIn(s.points), met = pairsIn(s.met), byes = new Set(numbersIn(s.byes));
            return names.map((name, i) => { const others = met.flatMap(([a, b]) => a === i + 1 ? [b] : b === i + 1 ? [a] : []).sort((a, b) => a - b); return `${name}: ${points[i]} ${points[i] === 1 ? 'point' : 'points'}${others.length ? `, met ${others.join(', ')}` : ''}${byes.has(i + 1) ? ', had a bye' : ''}`; });
        }
        // Back from the lines. null: not readable, or not the players of the list
        function readSwissLines(lines, names) {
            const found = lines.map(l => l.match(SWISS_LINE));
            if (!found.length || found.some(m => !m) || (names && (names.length !== found.length || found.some((m, i) => m[1] !== names[i])))) return null;
            const met = found.flatMap((m, i) => (m[3] ? m[3].split(', ').map(Number) : []).map(o => [i + 1, o]));
            if (met.some(([a, b]) => a === b || !met.some(([c, d]) => c === b && d === a))) return null;   // both have to say it
            return { points: found.map(m => String(Number(m[2]))).join(','), met: met.filter(([a, b]) => a < b).map(p => p.join('-')).join(','), byes: found.flatMap((m, i) => m[4] ? [i + 1] : []).join(',') };
        }

        // "4 points: Ash, Misty. 2 points: Brock."
        function pointsText(names, s) {
            const by = new Map(), points = numbersIn(s.points);
            names.forEach((n, i) => by.set(points[i], [...(by.get(points[i]) || []), n]));
            return [...by].sort((a, b) => b[0] - a[0]).map(([p, list]) => `${p} ${p === 1 ? 'point' : 'points'}: ${list.join(', ')}.`).join(' ');
        }

        // The usual number of rounds: after that many, at most one player has won everything
        const swissRounds = count => Math.min(MAX_SWISS_ROUNDS, Math.max(1, Math.ceil(Math.log2(Math.max(2, count)))));

        // Pairs up everyone in a complete graph so that the sum of the weights is as high as possible. weight(a, b) is a BigInt above 0, a and b count from 0, and n is even.
        // Returns the partner of each. This is Edmonds' blossom algorithm with dual labels, in about n^3 steps: groups of an odd number of players ("flowers") are treated as one.
        function heaviestMatching(n, weight) {
            const N = 2 * n + 1, grid = make => Array.from({ length: N + 1 }, (_, i) => make(i));
            // Every edge (u, v) between two groups stands for an edge (fromU, fromV) between two players, with its weight. Players are 1 to n, flowers n + 1 and up.
            const fromU = grid(i => new Int32Array(N + 1).fill(i)), fromV = grid(() => Int32Array.from({ length: N + 1 }, (_, j) => j)), w = grid(() => Array(N + 1).fill(0n));
            const label = Array(N + 1).fill(0n), mate = new Int32Array(N + 1), slack = new Int32Array(N + 1), root = new Int32Array(N + 1), parent = new Int32Array(N + 1), side = new Int32Array(N + 1), seen = new Int32Array(N + 1);
            const flower = grid(() => []), holds = grid(() => new Int32Array(n + 1));
            let last = n, queue = [], stamp = 0, most = 0n;
            const gap = (u, v) => label[fromU[u][v]] + label[fromV[u][v]] - w[fromU[u][v]][fromV[u][v]] * 2n;   // 0: this edge can be used
            const closer = (u, x) => { if (!slack[x] || gap(u, x) < gap(slack[x], x)) slack[x] = u; };
            const findSlack = x => { slack[x] = 0; for (let u = 1; u <= n; u++) if (w[u][x] > 0n && root[u] !== x && side[root[u]] === 0) closer(u, x); };
            const visit = x => { if (x <= n) queue.push(x); else flower[x].forEach(visit); };
            const setRoot = (x, b) => { root[x] = b; if (x > n) flower[x].forEach(y => setRoot(y, b)); };
            const turn = b => { flower[b] = [flower[b][0], ...flower[b].slice(1).reverse()]; };
            const placeIn = (b, x) => { const i = flower[b].indexOf(x); if (i % 2 === 0) return i; turn(b); return flower[b].length - i; };
            const setMate = (u, v) => {
                mate[u] = fromV[u][v];
                if (u <= n) return;
                const x = holds[u][fromU[u][v]], i = placeIn(u, x);
                for (let k = 0; k < i; k++) setMate(flower[u][k], flower[u][k ^ 1]);
                setMate(x, v);
                flower[u] = [...flower[u].slice(i), ...flower[u].slice(0, i)];
            };
            const augment = (u, v) => {
                for (;;) {
                    const next = root[mate[u]];
                    setMate(u, v);
                    if (!next) return;
                    setMate(next, root[parent[next]]);
                    u = root[parent[next]]; v = next;
                }
            };
            const meeting = (u, v) => {
                for (++stamp; u || v; [u, v] = [v, u]) {
                    if (!u) continue;
                    if (seen[u] === stamp) return u;
                    seen[u] = stamp;
                    u = root[mate[u]];
                    if (u) u = root[parent[u]];
                }
                return 0;
            };
            const bloom = (u, top, v) => {
                let b = n + 1;
                while (b <= last && root[b]) b++;
                if (b > last) last++;
                label[b] = 0n; side[b] = 0; mate[b] = mate[top]; flower[b] = [top];
                const climb = x => { while (x !== top) { const y = root[mate[x]]; flower[b].push(x, y); visit(y); x = root[parent[y]]; } };
                climb(u); turn(b); climb(v);
                setRoot(b, b);
                for (let x = 1; x <= last; x++) w[b][x] = w[x][b] = 0n;
                holds[b].fill(0);
                for (const f of flower[b]) {
                    for (let x = 1; x <= last; x++) if (w[b][x] === 0n || (w[f][x] > 0n && gap(f, x) < gap(b, x))) {
                        fromU[b][x] = fromU[f][x]; fromV[b][x] = fromV[f][x]; w[b][x] = w[f][x];
                        fromU[x][b] = fromU[x][f]; fromV[x][b] = fromV[x][f]; w[x][b] = w[x][f];
                    }
                    for (let x = 1; x <= n; x++) if (holds[f][x]) holds[b][x] = f;
                }
                findSlack(b);
            };
            const wilt = b => {
                flower[b].forEach(y => setRoot(y, y));
                const x = holds[b][fromU[b][parent[b]]], i = placeIn(b, x);
                for (let k = 0; k < i; k += 2) {
                    const f = flower[b][k], next = flower[b][k + 1];
                    parent[f] = fromU[next][f]; side[f] = 1; side[next] = 0; slack[f] = 0;
                    findSlack(next); visit(next);
                }
                side[x] = 1; parent[x] = parent[b];
                for (let k = i + 1; k < flower[b].length; k++) { side[flower[b][k]] = -1; findSlack(flower[b][k]); }
                root[b] = 0;
            };
            const useEdge = (eu, ev) => {
                const u = root[eu], v = root[ev];
                if (side[v] === -1) {
                    parent[v] = eu; side[v] = 1;
                    const next = root[mate[v]];
                    slack[v] = slack[next] = 0; side[next] = 0; visit(next);
                } else if (side[v] === 0) {
                    const top = meeting(u, v);
                    if (!top) { augment(u, v); augment(v, u); return true; }
                    bloom(u, top, v);
                }
                return false;
            };
            const grow = () => {   // two more players get a partner, or everybody has one
                side.fill(-1); slack.fill(0); queue = [];
                for (let x = 1; x <= last; x++) if (root[x] === x && !mate[x]) { parent[x] = 0; side[x] = 0; visit(x); }
                if (!queue.length) return false;
                for (;;) {
                    for (let h = 0; h < queue.length; h++) {
                        const u = queue[h];
                        if (side[root[u]] === 1) continue;
                        for (let v = 1; v <= n; v++) if (w[u][v] > 0n && root[u] !== root[v]) { if (gap(u, v) > 0n) closer(u, root[v]); else if (useEdge(u, v)) return true; }
                    }
                    queue = [];
                    let step = null;
                    const atMost = x => { if (step === null || x < step) step = x; };
                    for (let b = n + 1; b <= last; b++) if (root[b] === b && side[b] === 1) atMost(label[b] / 2n);
                    for (let x = 1; x <= last; x++) if (root[x] === x && slack[x]) { if (side[x] === -1) atMost(gap(slack[x], x)); else if (side[x] === 0) atMost(gap(slack[x], x) / 2n); }
                    for (let u = 1; u <= n; u++) { if (side[root[u]] === 0) { if (label[u] <= step) return false; label[u] -= step; } else if (side[root[u]] === 1) label[u] += step; }
                    for (let b = n + 1; b <= last; b++) if (root[b] === b) { if (side[b] === 0) label[b] += step * 2n; else if (side[b] === 1) label[b] -= step * 2n; }
                    for (let x = 1; x <= last; x++) if (root[x] === x && slack[x] && root[slack[x]] !== x && gap(slack[x], x) === 0n && useEdge(fromU[slack[x]][x], fromV[slack[x]][x])) return true;
                    for (let b = n + 1; b <= last; b++) if (root[b] === b && side[b] === 1 && label[b] === 0n) wilt(b);
                }
            };
            for (let u = 1; u <= n; u++) {
                root[u] = u; holds[u][u] = u;
                for (let v = 1; v <= n; v++) if (u !== v) { w[u][v] = weight(u - 1, v - 1); if (w[u][v] > most) most = w[u][v]; }
            }
            label.fill(most, 1, n + 1);
            while (grow());
            return Array.from(mate.slice(1, n + 1), v => v - 1);
        }
