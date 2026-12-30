
        // ============================================================
        // TEAM ROUND ROBIN BY DIVISION: the first players of all teams are drawn into groups, then the second players, and so on. Every result counts for the team.
        // ============================================================
        // Two teams meet whenever their players are in the same group. A table that is the same for every draw of that size says which numbers share a group in each division,
        // so that all teams meet one another as evenly as possible. The draw gives the teams their numbers, so chance alone decides who meets whom.
        const isTeamDiv = opts => opts?.format === 'teamdiv';
        const oneTable = opts => isSwiss(opts) || isTeamDiv(opts);   // everyone is ranked in a single table
        const MAX_DIVISION_TEAMS = 64, EVEN_STEPS = 300;
        const DIVISION_RULE = 'the first players of all teams are one division, the second players are the next, and so on. Every division is drawn into groups, and everyone in a group plays everyone else in it once. All results count for the team, in one table for all teams. Teams meet one another as evenly as possible';
        // table[p][i]: the group of number i in division p, all counted from 0. n teams, G groups in every division, k divisions. The first S numbers are for the seeds.
        // It starts with number c + r x G in group (c + p x r) mod G, and then swaps two numbers in one division, EVEN_STEPS times. It takes the swap that lowers the total below the most,
        // or raises it the least, and not one from the last 8 to 14 steps unless that gives the best table so far. The best one of all is used.
        // The total: the squares of how often every two numbers meet, added up, and n times the squares of how many matches every number has. Seeds of one row never share a group.
        const evenTables = new Map();
        function evenTable(n, G, k, S = 0) {
            const key = [n, G, k, S].join();
            if (evenTables.has(key)) return evenTables.get(key);
            const row = i => Math.floor(i / G), apart = (i, j) => i < S && j < S && row(i) === row(j);
            const table = Array.from({ length: k }, (_, p) => Array.from({ length: n }, (_, i) => (i % G + p * row(i)) % G));
            const meet = Array.from({ length: n }, () => new Int32Array(n)), total = new Int32Array(n);
            for (const g of table) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && g[i] === g[j]) { meet[i][j]++; total[i]++; }
            // What a swap of i and j in one division does to the total
            const change = (g, i, j) => {
                let sum = 0, more = 0;   // more: the matches that i gains and j loses
                for (let z = 0; z < n; z++) {
                    if (z === i || z === j) continue;
                    if (g[z] === g[i]) { if (apart(z, j)) return Infinity; sum += 2 - 2 * meet[i][z] + 2 * meet[j][z]; more--; }
                    else if (g[z] === g[j]) { if (apart(z, i)) return Infinity; sum += 2 - 2 * meet[j][z] + 2 * meet[i][z]; more++; }
                }
                return sum + n * ((total[i] + more) ** 2 - total[i] ** 2 + (total[j] - more) ** 2 - total[j] ** 2);
            };
            const swap = (g, i, j) => {
                const move = (from, to, z) => { meet[from][z]--; meet[z][from]--; meet[to][z]++; meet[z][to]++; total[from]--; total[to]++; };
                for (let z = 0; z < n; z++) if (z !== i && z !== j) { if (g[z] === g[i]) move(i, j, z); else if (g[z] === g[j]) move(j, i, z); }
                [g[i], g[j]] = [g[j], g[i]];
            };
            let now = 0, best = 0, kept = table.map(g => [...g]);   // the total, compared with the start
            const until = new Int32Array(k * n * n);
            for (let step = 1; step <= EVEN_STEPS; step++) {
                let least = Infinity, take = null;
                for (let p = 0; p < k; p++) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
                    if (table[p][i] === table[p][j]) continue;
                    const d = change(table[p], i, j);
                    if (d < least && (until[(p * n + i) * n + j] < step || now + d < best)) { least = d; take = [p, i, j]; }
                }
                if (!take) break;
                const [p, i, j] = take;
                swap(table[p], i, j);
                now += least;
                until[(p * n + i) * n + j] = step + 8 + step % 7;
                if (now < best) { best = now; kept = table.map(g => [...g]); }
            }
            // The larger groups come first
            const out = kept.map(g => {
                const size = Array.from({ length: G }, (_, x) => g.filter(y => y === x).length), order = size.map((_, x) => x).sort((a, b) => size[b] - size[a] || a - b);
                return g.map(x => order.indexOf(x));
            });
            if (evenTables.size > 30) evenTables.clear();
            evenTables.set(key, out);
            return out;
        }
        // How often two teams meet, as {least, most}, and whether they all have as many matches
        function howEven(table, G = 1, S = 0) {   // seeds that are kept apart are left out of the first two
            const n = table[0].length, meets = [], total = Array(n).fill(0);
            for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const m = table.filter(g => g[i] === g[j]).length; if (!(j < S && Math.floor(i / G) === Math.floor(j / G))) meets.push(m); total[i] += m; total[j] += m; }
            return { least: Math.min(...meets), most: Math.max(...meets), same: total.every(t => t === total[0]) };
        }
        function evenText(table, G, S) {
            const { least, most, same } = howEven(table, G, S), times = m => m === 1 ? 'once' : m === 2 ? 'twice' : `${m} times`;
            const how = most === 0 ? '' : least === most ? `Every two teams meet ${times(least)}.` : least ? `Every two teams meet ${least === 1 && most === 2 ? 'once or twice' : `${least} to ${most} times`}.` : `Two teams meet at most ${times(most)}.`;
            return how + (S > 1 && G > 1 ? ' Seeds are kept apart.' : '') + (same ? '' : ' Some teams have more matches than others, so points are compared per match.');
        }
        function divisionPlan(seededCount, unseededCount, opts, size) {
            const plan = groupPlan(seededCount, unseededCount, opts);
            if (plan.places > MAX_DIVISION_TEAMS) throw new Error(`A team round robin by division can have up to ${MAX_DIVISION_TEAMS} teams.`);
            return { ...plan, divisions: size, matches: plan.matches * size };
        }

        async function computeByDivision(randomness, seededTeams, unseededTeams, opts) {
            const everyone = [...seededTeams, ...unseededTeams], problem = teamsProblem(everyone);
            if (problem) throw new Error(problem);
            const size = teamSizeOf(everyone), plan = divisionPlan(seededTeams.length, unseededTeams.length, opts, size);
            const { admitted, substitutes, proof } = admitUnseeded(await hashUnseeded(randomness, unseededTeams), plan.admitted, opts.fcfs);
            const bySignup = admitted.sort((a, b) => a.index - b.index).map(p => p.name), pick = randomStream(randomness, 'groups'), numbers = [];
            // The seeds get the first numbers, one row of seeds after the other, and everyone else gets the rest
            for (let i = 0; i < seededTeams.length; i += plan.groups) numbers.push(...await shuffled(seededTeams.slice(i, i + plan.groups), pick));
            numbers.push(...await shuffled(bySignup, pick));
            const entrants = [...seededTeams, ...bySignup], numberOf = new Map(numbers.map((l, i) => [l, i])), table = evenTable(entrants.length, plan.groups, size, seededTeams.length);
            const groups = await Promise.all(table.flatMap((column, p) => plan.sizes.map(async (_, g) => {
                const letter = `${p + 1}${groupLetter(g)}`, players = entrants.filter(l => column[numberOf.get(l)] === g).map(l => teamMembers(l)[p]);
                return { letter, division: p, players, rounds: await drawGroupRounds(players, randomStream(randomness, `schedule ${letter}`)) };
            })));
            const lines = groups.flatMap(g => groupLines(g));
            const streams = await Promise.all(['groups', ...groups.map(g => `schedule ${g.letter}`)].map(async purpose => {
                const input = streamText(randomness, purpose, 0);
                return { name: purpose === 'groups' ? '(all teams)' : `(group ${purpose.slice(9)})`, input, hash: await sha256Hex(input), status: purpose === 'groups' ? 'Random numbers: which number every team gets' : 'Random numbers: who plays whom in which round' };
            }));
            return { format: opts.format, plan, groups, entrants, numbers, lines, singleLines: null, matches: lines.map(l => rrLine(l, true, opts.at && 'post')), substitutes, streams,
                proof: [...seededTeams.map(name => ({ name, input: '(seeded)', hash: '— (always plays)' })), ...proof], admittedUnseeded: bySignup, pairs: [], bracketSize: plan.places };
        }

        // ---- The table of the teams ----
        // Every match of a player counts for the team that has their place. ranked: the groups with their results. "standings" ranks it like any other table.
        function teamTable(entrants, ranked, order, ranking, log, bestOf, diagonal, playAll) {
            const lineOf = new Map(entrants.flatMap(l => teamMembers(l).map(n => [n, l]))), due = new Map(entrants.map(l => [teamName(l), 0]));
            const pooled = ranked.flatMap(({ g, matches }) => matches.map(m => ({ ...m, division: g.division, ids: m.ids.map(id => teamName(lineOf.get(id))) })));
            pooled.forEach(m => m.ids.forEach(id => due.set(id, due.get(id) + 1)));
            const uneven = new Set(due.values()).size > 1;
            const g = { letter: 'A', players: entrants.map(teamName), rosters: Object.fromEntries(entrants.map(l => [teamName(l), l])), rounds: [], pooled, divisions: teamSizeOf(entrants), due: uneven ? due : null };
            return { g, ...standings(g, {}, order, ranking, log, bestOf, diagonal, playAll) };
        }
        // Its lines, with a box for every division: the sets that player has won and lost
        function divisionRows(g, { table, matches }) {
            return table.map(row => ({ ...row, cells: Array.from({ length: g.divisions }, (_, p) => {
                const own = matches.filter(m => m.division === p && m.result && m.ids.includes(row.id)).map(m => m.result.win === null ? 0 : m.ids[m.result.win] === row.id ? 1 : -1), won = own.filter(x => x > 0).length, lost = own.filter(x => x < 0).length, tied = own.length - won - lost;
                return own.length ? { text: [won, ...(tied ? [tied] : []), lost].join('–'), state: won > lost ? 'won' : lost > won ? 'lost' : 'tied' } : { text: '·' };
            }) }));
        }
