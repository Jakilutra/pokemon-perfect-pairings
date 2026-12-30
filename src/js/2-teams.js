
        // ============================================================
        // TEAMS: a bracket in which every entrant is a team, written on one line as "Team Rocket: Jessie, James"
        // ============================================================
        // The whole line is the entrant: it is what gets hashed and drawn. The players meet in the order in which they are listed: first against first, second against second.
        const isTeams = opts => opts?.format === 'teams';
        const hasTeams = opts => isTeams(opts) || isTeamRR(opts);
        const MIN_TEAM = 2, MAX_TEAM = 12;
        const teamName = line => isBye(line) ? line : line.split(': ')[0];
        const teamMembers = line => { const at = line.indexOf(': '); return isBye(line) || at < 1 ? [] : line.slice(at + 2).split(',').map(n => n.trim()).filter(Boolean); };
        const teamSizeOf = lines => lines.length ? teamMembers(lines[0]).length : 0;
        // Everyone who can be named in a list of teams: the teams and their players
        const teamNames = lines => lines.flatMap(l => [teamName(l), ...teamMembers(l)]);
        const teamsText = size => `every player meets one opponent, and the team that wins more matches goes through${size % 2 ? '' : '. If it is level, the winners from both teams play each other'}`;
        const TEAM_POINTS = 'every player meets one opponent. The team that wins more matches gets 2 points, and both get 1 if it is level';
        // What each position in a team is for, such as its tier: "RBY OU, GSC OU". The first label is for the first player of every team.
        const cleanLabels = (raw, size = MAX_TEAM) => (Array.isArray(raw) ? raw.filter(t => typeof t === 'string') : String(raw ?? '').split(/[,\n]/)).map(t => cleanLabel(t.replace(/,/g, ' ')).slice(0, 40).trim()).filter(Boolean).slice(0, size);
        // Why these lines are not teams, or nothing
        function teamsProblem(lines, ignoreAt = false) {
            const odd = lines.find(l => !teamMembers(l).length), size = teamSizeOf(lines);
            if (odd) return `"${odd.length > 60 ? `${odd.slice(0, 60)}…` : odd}" has no players. Write every team on one line, like this: Team Rocket: Jessie, James`;
            const other = lines.find(l => teamMembers(l).length !== size);
            if (other) return `Every team needs the same number of players. ${teamName(lines[0])} has ${size}, and ${teamName(other)} has ${teamMembers(other).length}.`;
            if (lines.length && (size < MIN_TEAM || size > MAX_TEAM)) return `A team has ${MIN_TEAM} to ${MAX_TEAM} players. ${teamName(lines[0])} has ${size}.`;
            const twice = findDuplicateNames(lines.map(teamName), [], ignoreAt).concat(findDuplicateNames(lines.flatMap(teamMembers), [], ignoreAt));
            return twice.length ? `${listed(twice)} ${twice.length === 1 ? 'is' : 'are'} in the list twice. Every team and every player needs a name of their own.` : '';
        }
        // Lists are often written with the players under the name of their team. This puts every team on one line, and leaves whatever it does not understand as it is.
        //   Team Rocket        Team Rocket:        Team Rocket
        //   - Jessie           Jessie                 Jessie
        //   - James            James                  James
        function tidyTeams(raw) {
            const rows = raw.replace(/\u200B/g, '').split(/\r?\n/).map(l => ({ bullet: /^\s*[-*•+]\s+\S/.test(l), indent: /^(?:\t| {2,})\S/.test(l), text: l.replace(/^\s*[-*•+]\s+/, '').replace(/\s+/g, ' ').trim() }));
            const one = t => { const m = t.match(/^(.+?): (.+)$/) || t.match(/^([^:]+):(?!\/\/)(\S.*)$/); return m ? `${m[1].trim()}: ${m[2].split(',').map(n => n.trim()).filter(Boolean).join(', ')}` : null; };
            const out = [];
            let team = null, block = [];
            const close = () => { if (team !== null) out.push(block.length ? `${team}: ${block.join(', ')}` : team); team = null; block = []; };
            const under = rows.some(r => r.bullet || r.indent), blank = rows.some((r, i) => !r.text && rows.slice(0, i).some(x => x.text) && rows.slice(i).some(x => x.text)) || rows.some(r => /:$/.test(r.text));
            for (const r of rows) {
                if (!r.text) { if (!under) close(); continue; }
                const whole = one(r.text);
                if (whole && !(team !== null && (r.bullet || r.indent))) { close(); out.push(whole); continue; }
                const head = /:$/.test(r.text) || (under ? !r.bullet && !r.indent : team === null);
                if (head) { close(); team = r.text.replace(/:$/, '').trim(); }
                else block.push(r.text);
            }
            close();
            return under || blank || out.length === rows.filter(r => r.text).length ? out.join('\n') : raw;
        }
        // The lines of a pairings post: both teams with their slots, and then their players against each other
        const teamPairs = pairs => pairs.flatMap(([a, b, ra, rb]) => { const [x, y] = [teamMembers(a), teamMembers(b)]; return [[teamName(a), teamName(b), ra, rb], ...(isBye(a) || isBye(b) ? [] : x.map((n, i) => [n, y[i], 0, 0]))]; });
        // The same lines per match between two teams
        const byTeamMatch = (lines, posted) => posted.reduce((out, [, , rank], i) => { if (rank) out.push([]); out.at(-1).push(lines[i]); return out; }, []);

        // ---- Team round robin ----
        // A group goes by the names of its teams. rosters: the whole line of every team, by its name.
        const teamGroup = (letter, lines, rounds) => ({ letter, players: lines.map(teamName), rosters: Object.fromEntries(lines.map(l => [teamName(l), l])),
            rounds: rounds.map(r => ({ matches: r.matches.map(m => m.map(teamName)), rest: r.rest === null ? null : teamName(r.rest) })) });
        // The matches of the players when two teams meet
        const teamBoards = (g, [a, b]) => { const y = teamMembers(g.rosters[b]); return teamMembers(g.rosters[a]).map((n, i) => [n, y[i]]); };
        // Line-ups: who plays in which position when two teams meet, kept under the first match of their players, as [one side, the other], each {team, who} or null for the usual order.
        // who has a place in the team by the name that was drawn there, so that the withdrawal log goes on applying, or the name of a substitute from outside.
        // team is the line of the team it was made for: if another one takes over the place, it no longer applies to what is still to be played.
        function cleanLineups(raw) {
            const out = {}, side = s => s && typeof s === 'object' && typeof s.team === 'string' && Array.isArray(s.who) && s.who.length <= MAX_TEAM && s.who.every(n => typeof n === 'string' && cleanLabel(n)) ? { team: s.team.slice(0, 2000), who: s.who.map(n => cleanLabel(n).slice(0, 200)) } : null;
            if (raw && typeof raw === 'object' && !Array.isArray(raw)) for (const [key, two] of Object.entries(raw).slice(0, 1e4)) {
                const both = /^[A-P]\.[1-9]\d?\.[1-9]\d{0,5}$/.test(key) && Array.isArray(two) ? [side(two[0]), side(two[1])] : [];
                if (both.some(Boolean)) out[key] = both;
            }
            return out;
        }
        // Every match between two teams of a group, in the shape of a match between two players: a and b are the player matches that each team won, and t the ones that were a tie.
        // It has a result once all of them do. boards: those matches, which are what results are kept for. given: how many each team won by a walkover or an adjudged win.
        function teamMatches(g, results, log, lineups = {}) {
            const size = teamMembers(g.rosters[g.players[0]]).length;
            return g.rounds.flatMap((round, r) => round.matches.map((ids, i) => {
                const lines = ids.map(n => g.rosters[n]), first = i * size + 1, keyOf = n => `${g.letter}.${r + 1}.${first + n}`, now = lines.map(l => holder(log, l, keyOf(0))), names = now.map(x => teamName(x.name)), off = now.some(x => x.gone?.void), lineup = lineups[keyOf(0)] || [];
                // Who sits where. A match that was played keeps the player who was in it.
                const seat = (side, id, n, played) => {
                    const own = lineup[side], other = own && (own.team === now[side].name || played) ? own.who[n] : undefined;
                    if (other === undefined || other === id) return { id, ...holder(log, id, keyOf(n)) };
                    return teamMembers(lines[side]).includes(other) ? { id: other, ...holder(log, other, keyOf(n)) } : { id: other, name: other, gone: now[side].gone, sub: true };
                };
                const boards = teamBoards(g, ids).map((two, n) => {
                    const key = keyOf(n), given = off ? null : cleanResult(results[key]), who = two.map((p, side) => seat(side, p, n, !!given)), walkover = given || off ? null : walkoverIn(who, log), result = given || walkover;
                    return { key, round: shownRound(g, r, i), title: `Group ${g.letter}, round ${shownRound(g, r, i)}: ${names.join(' vs ')}`, place: n, ids: who.map(x => x.id), subs: who.map(x => !!x.sub), sides: who.map(x => x.name), off, known: !off, result, walkover: !!walkover, at: result?.at || 0, side: goesOn(result) ?? -1, winner: isSide(result?.win) ? who[result.win].name : null };
                });
                const won = side => boards.filter(b => b.result?.win === side), score = [0, 1].map(s => won(s).length), done = !off && boards.every(b => b.result);
                const m = { key: boards[0].key, round: boards[0].round, ids, sides: names, off, known: !off, walkover: false, at: 0, boards, given: [0, 1].map(s => won(s).filter(b => b.result.how === 'W' || b.result.how === 'A').length),
                    result: done ? { win: score[0] === score[1] ? null : score[0] > score[1] ? 0 : 1, go: null, a: score[0], b: score[1], t: boards.length - score[0] - score[1], how: '', at: 0, note: '' } : null };
                m.duel = { key: m.key, teams: lines, holds: now.map(x => x.name), lineup, names, score, side: m.result ? m.result.win ?? -1 : -1, done, started: boards.some(b => b.result), gone: [] };
                boards.forEach(b => { b.duel = m.duel; });
                return m;
            }));
        }

        // The rounds of a team bracket. Every match between two teams is made of the matches between their players, and those are what results are kept for. Then there are two kinds of rounds:
        // all players, and after that the winners' matches for teams that are level. A level team of 4 has two winners on each side. If those are level again, the two winners of that meet, and so on.
        // Every player match has: duel: {teams: the two places, names: as they are called now, ranks: their slots, side: which team goes through or -1, score: matches won, gone: the players of the team that is out}
        function teamRounds(pairs, results, log) {
            const rounds = [], size = teamSizeOf(pairs.flatMap(p => p.slice(0, 2)).filter(l => !isBye(l)));
            let extra = 0; for (let k = size; k && k % 2 === 0; k /= 2) extra += k / 2;   // the most matches that a level score can lead to
            let seats = pairs.flatMap(([a, b, ra, rb]) => [{ id: a, rank: ra, at: 0 }, { id: b, rank: rb, at: 0 }]);
            for (let r = 0; seats.length > 1; r++) {
                const name = bracketRoundName(r + 1, seats.length / 2), first = [], after = [], next = [];
                for (let i = 0; i < seats.length / 2; i++) {
                    const two = [seats[2 * i], seats[2 * i + 1]], at = Math.max(two[0].at, two[1].at), bye = two.some(t => t.id !== null && isBye(t.id));
                    const places = two.map(t => t.id === null ? Array(size).fill(null) : isBye(t.id) ? Array(size).fill(t.id) : teamMembers(t.id));
                    const all = Array.from({ length: size }, (_, n) => playedMatch(`${2 * r + 1}.${i * size + n + 1}`, [places[0][n], places[1][n]], at, results, log, true)).map((m, n) => ({ ...m, place: n })), more = [];
                    const won = (list, side) => list.filter(m => m.side === side);
                    let side = -1, now = all;
                    for (;;) {
                        side = [0, 1].findIndex(s => won(now, s).length > now.length / 2);
                        if (side >= 0 || now.some(m => m.side < 0)) break;
                        // Level, and nothing left to play: the winners from both teams meet, in the order of their teams
                        const [left, right] = [0, 1].map(s => won(now, s).map(m => m.ids[s])), since = Math.max(...now.map(m => m.since));
                        now = left.map((id, n) => playedMatch(`${2 * r + 2}.${i * extra + more.length + n + 1}`, [id, right[n]], since, results, log, true));
                        more.push(...now);
                    }
                    const names = two.map(t => t.id === null ? null : isBye(t.id) ? t.id : teamName(holder(log, t.id, all[0].key).name));
                    const duel = { key: all[0].key, teams: two.map(t => t.id), names, ranks: two.map(t => t.rank ?? 0), side, bye, score: [0, 1].map(s => won([...all, ...more], s).length), gone: side < 0 || bye ? [] : teamMembers(two[1 - side].id), started: !bye && [...all, ...more].some(m => m.result) };
                    const versus = names.every(Boolean) ? `: ${names.join(' vs ')}` : '';
                    // Once a team is through, what was not played is not needed
                    const about = (m, tie) => ({ ...m, round: 2 * r + 1 + tie, part: tie ? 'T' : 'M', title: `${name}${versus}${tie ? ', tiebreaker' : ''}`, phase: tie ? `${name}, tiebreakers` : name, sources: null, duel, out: false, skip: !m.known && !m.bye && !!tie || side >= 0 && m.known && !m.result });
                    first.push(...all.map(m => about(m, 0)));
                    for (let n = 0; n < extra; n++) after.push(about(more[n] || { key: `${2 * r + 2}.${i * extra + n + 1}`, ids: [null, null], sides: [null, null], bye: false, known: false, result: null, walkover: false, at: 0, since: 0, side: -1, through: null, dropped: null, winner: null }, 1));
                    next.push(side < 0 ? { id: null, at } : { ...two[side], at: Math.max(at, ...[...all, ...more].map(m => m.since)) });
                    if (seats.length === 2) (after[0] || first[0]).champion = side < 0 ? null : names[side];
                }
                rounds.push(first); if (extra) rounds.push(after);
                seats = next;
            }
            return rounds;
        }
