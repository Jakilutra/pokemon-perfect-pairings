
        // ============================================================
        // TEAMS: a bracket in which every entrant is a team, written on one line as "Team Rocket: Jessie, James"
        // ============================================================
        // The whole line is the entrant: it is what gets hashed and drawn. The players meet in the order in which they are listed: first against first, second against second.
        const isTeams = opts => opts?.format === 'teams';
        const isTeamLeague = opts => isTeamRR(opts) || isTeamSwiss(opts);   // teams that are ranked in a table
        const isTeamGauntlet = opts => opts?.format === 'teamgauntlet';
        // Double elimination and a Bo3 bracket with teams in place of players: the same draw, and every match in them is one between two teams
        const isTeamDouble = opts => opts?.format === 'teamdouble', isTeamBo3 = opts => opts?.format === 'teambo3', isTeamBracket = opts => isTeams(opts) || isTeamDouble(opts) || isTeamBo3(opts);
        const hasTeams = opts => isTeamBracket(opts) || isTeamLeague(opts) || isTeamDiv(opts) || isTeamGauntlet(opts);
        const MIN_TEAM = 2, MAX_TEAM = 12;
        const teamName = line => isBye(line) ? line : line.split(': ')[0];
        const teamMembers = line => { const at = line.indexOf(': '); return isBye(line) || at < 1 ? [] : line.slice(at + 2).split(',').map(n => n.trim()).filter(Boolean); };
        const teamSizeOf = lines => lines.length ? teamMembers(lines[0]).length : 0;
        // Everyone who can be named in a list of teams: the teams and their players
        const teamNames = lines => lines.flatMap(l => [teamName(l), ...teamMembers(l)]);
        // through: false where a team can lose and go on, or win and not be through yet
        const teamsText = (size, through = true) => `every player meets one opponent, and the team that wins more matches ${through ? 'goes through' : 'wins'}${size % 2 ? '' : '. If it is level, the winners from both teams play each other'}`;
        const TEAM_POINTS = 'every player meets one opponent. The team that wins more matches gets 2 points, and both get 1 if it is level';
        const TEAM_PLAYOFF = 'every player meets one opponent, and the team that wins more matches gets 2 points. If it is level, the winners from both teams play each other to decide it. Both teams get 1 point if nobody won';
        const teamPoints = playoff => playoff ? TEAM_PLAYOFF : TEAM_POINTS;
        // The matches that follow when two teams are level: the winners from both teams meet, in the order of their teams, until one team is ahead. boards: the matches of all players.
        // meet(a, b, n, since) makes the nth of them between two places. side: the team that is ahead, or -1. open: something is still to be played. last: the matches that decided it
        function winnersMeet(boards, meet) {
            const more = [];
            for (let now = boards; ;) {
                const [x, y] = [0, 1].map(side => now.filter(m => m.side === side)), open = now.filter(m => m.side < 0 && !m.result).length;
                if (Math.abs(x.length - y.length) > open) return { side: x.length > y.length ? 0 : 1, more, last: now, open: false };
                if (open || !x.length) return { side: -1, more, last: now, open: open > 0 };
                const since = Math.max(...now.map(m => m.since || m.at));
                now = x.map((m, n) => meet(m.ids[0], y[n].ids[1], more.length + n, since));
                more.push(...now);
            }
        }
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
        // Whether they can be changed at all is for the host to say. Nothing: every team plays in the order of its list.
        const SWAPS = { order: 'the order can change from match to match', subs: 'the order can change from match to match, with substitutes from outside the team' }, cleanSwaps = v => Object.hasOwn(SWAPS, v ?? '') ? v : '';
        function cleanLineups(raw) {
            const out = {}, side = s => s && typeof s === 'object' && typeof s.team === 'string' && Array.isArray(s.who) && s.who.length <= MAX_TEAM && s.who.every(n => typeof n === 'string' && cleanLabel(n)) ? { team: s.team.slice(0, 2000), who: s.who.map(n => cleanLabel(n).slice(0, 200)) } : null;
            if (raw && typeof raw === 'object' && !Array.isArray(raw)) for (const [key, two] of Object.entries(raw).slice(0, 1e4)) {
                const both = /^(?:[A-P]\.)?(?:[1-9]\d?|10[123])\.[1-9]\d{0,5}$/.test(key) && Array.isArray(two) ? [side(two[0]), side(two[1])] : [];
                if (both.some(Boolean)) out[key] = both;
            }
            return out;
        }
        // Whether a line-up still applies to a match of two players: the team is the one it was made for, or it was replaced after this match had been played ("A.1.2*" in the log)
        function lineupApplies(log, line, own, now, key) {
            if (own.team === now) return true;
            let at = line;
            for (const e of log) if (e.id === line && e.in) { if (at === own.team) return e.kept.includes(`${key}*`); at = e.in; }
            return false;
        }
        // Who plays: somebody with a place in the team, by the name that was drawn there, or a substitute from outside, who leaves with the team. now: who holds the place of the team
        const inTeam = (log, line, id, key, now) => teamMembers(line).includes(id) ? { id, ...holder(log, id, key) } : { id, name: id, gone: now.gone, sub: true };
        const seatOf = (log, line, n, key, now, own) => inTeam(log, line, own && own.who[n] !== undefined && lineupApplies(log, line, own, now.name, key) ? own.who[n] : teamMembers(line)[n], key, now);
        // Every match between two teams of a group, in the shape of a match between two players: a and b are the player matches that each team won, and t the ones that were a tie.
        // playoff: a level match is decided by the winners' matches, which are kept from A.1.1001 on, ten numbers for every match between two teams. They only decide who gets the team points.
        // It has a result once all of them do. boards: those matches, which are what results are kept for. given: how many each team won by a walkover or an adjudged win.
        function teamMatches(g, results, log, lineups = {}, playoff = false) {
            const size = teamMembers(g.rosters[g.players[0]]).length;
            return g.rounds.flatMap((round, r) => round.matches.map((ids, i) => {
                const lines = ids.map(n => g.rosters[n]), first = i * size + 1, keyOf = n => `${g.letter}.${r + 1}.${first + n}`, now = lines.map(l => holder(log, l, keyOf(0))), names = now.map(x => teamName(x.name)), off = now.some(x => x.gone?.void), lineup = lineups[keyOf(0)] || [];
                const boards = Array.from({ length: size }, (_, n) => {
                    const key = keyOf(n), given = off ? null : cleanResult(results[key]), who = lines.map((line, side) => seatOf(log, line, n, key, now[side], lineup[side])), walkover = given || off ? null : walkoverIn(who, log), result = given || walkover;
                    return { key, round: shownRound(g, r, i), title: `Group ${g.letter}, round ${shownRound(g, r, i)}: ${names.join(' vs ')}`, place: n, ids: who.map(x => x.id), subs: who.map(x => !!x.sub), sides: who.map(x => x.name), off, known: !off, result, walkover: !!walkover, at: result?.at || 0, side: goesOn(result) ?? -1, winner: isSide(result?.win) ? who[result.win].name : null };
                });
                const won = side => boards.filter(b => b.result?.win === side), score = [0, 1].map(s => won(s).length), complete = !off && boards.every(b => b.result);
                const more = playoff && complete ? winnersMeet(boards, (a, b, n, since) => {
                    const key = `${g.letter}.${r + 1}.${1001 + 10 * i + n}`, who = [a, b].map((id, side) => inTeam(log, lines[side], id, key, now[side]));
                    return { ...boards[0], ...playedMatch(key, [a, b], since, results, log, true, who), title: `${boards[0].title}, tiebreaker`, place: n, part: 'T', subs: who.map(x => !!x.sub), decide: true };
                }) : null;
                const ties = more ? more.more : [], done = complete && !more?.open, awarded = (list, side) => list.filter(b => b.side === side && ['W', 'A'].includes(b.result.how)).length;
                const win = !more ? score[0] === score[1] ? null : score[0] > score[1] ? 0 : 1 : more.side < 0 ? null : more.side, total = [0, 1].map(s => score[s] + ties.filter(b => b.side === s).length);
                const m = { key: boards[0].key, round: boards[0].round, ids, sides: names, off, known: !off, walkover: false, at: 0, boards, ties, given: [0, 1].map(s => won(s).filter(b => b.result.how === 'W' || b.result.how === 'A').length),
                    result: done ? { win, go: null, a: score[0], b: score[1], t: boards.length - score[0] - score[1], how: '', at: 0, note: '' } : null };
                m.shown = m.result && { ...m.result, a: total[0], b: total[1] };   // the score with the winners' matches
                // Whether a team only won because of matches that were given to it
                m.owed = done && win !== null && ties.length ? more.last.filter(b => b.side === win).length - awarded(more.last, win) <= more.last.filter(b => b.side === 1 - win).length : null;
                m.duel = { key: m.key, teams: lines, holds: now.map(x => x.name), lineup, names, score: total, side: m.result ? m.result.win ?? -1 : -1, done, started: boards.some(b => b.result), gone: [] };
                [...boards, ...ties].forEach(b => { b.duel = m.duel; });
                return m;
            }));
        }
        // Results of winners' matches in which other players meet after something was changed belong to nobody any more
        function keepPlayoffs(groups, before, after) {
            const who = (d, results) => new Map(groups.flatMap(g => teamMatches(g, results, d.log, d.lineups, true)).flatMap(m => m.ties).map(m => [m.key, m.ids.join('\n')])), was = who(before, before.results);
            for (let kept = after.results; ;) {
                const now = who(after, kept), next = Object.fromEntries(Object.entries(kept).filter(([key]) => Number(key.split('.')[2]) < 1000 || now.has(key) && now.get(key) === was.get(key)));
                if (Object.keys(next).length === Object.keys(kept).length) return next;
                kept = next;
            }
        }

        // ---- Matches between two teams in a bracket ----
        // Every match between two teams is made of the matches between their players, and those are what results are kept for. It takes two rounds of them:
        // all players, and after that the winners' matches for teams that are level. A level team of 4 has two winners on each side. If those are level again, the two winners of that meet, and so on.
        // Every player match has: duel: {teams: the two places, names: as they are called now, ranks: their seeds, with the ones they took over, side: which team wins or -1, score: matches won, gone: the players of the team that is out}
        const extraBoards = size => { let extra = 0; for (let k = size; k && k % 2 === 0; k /= 2) extra += k / 2; return extra; };   // the most matches that a level score can lead to
        function teamContext(pairs, results, log, lineups) {
            const size = teamSizeOf(pairs.flatMap(p => p.slice(0, 2)).filter(l => !isBye(l)));
            return { size, extra: extraBoards(size), results, log, lineups };
        }
        // Match i of a round. two: the teams, as {id: the line of the team, a bye or null, at: since when that is known, seat}. phase: what the round is called, title: the same for the match, more: the same for the winners' matches.
        // later: it may never be played, so it does not count until both teams are known
        function teamMeeting({ size, extra, results, log, lineups }, round, i, two, { phase, title = phase, more: [tie, ties] = [', tiebreaker', ', tiebreakers'], since = 0, forThird = false, later = false }) {
            const at = Math.max(since, two[0].at, two[1].at), bye = two.some(t => t.id !== null && isBye(t.id));
            const places = two.map(t => t.id === null ? Array(size).fill(null) : isBye(t.id) ? Array(size).fill(t.id) : teamMembers(t.id));
            const start = `${round}.${i * size + 1}`, lineup = lineups[start] || [], holds = two.map(t => t.id === null || isBye(t.id) ? null : holder(log, t.id, start));
            // seats: who is in the match, for both sides
            const play = (key, seats, since) => ({ ...playedMatch(key, seats.map(x => x.id), since, results, log, true, seats), subs: seats.map(x => !!x.sub) });
            const all = Array.from({ length: size }, (_, n) => { const key = `${round}.${i * size + n + 1}`; return { ...play(key, two.map((t, side) => holds[side] ? seatOf(log, t.id, n, key, holds[side], lineup[side]) : { id: places[side][n], name: places[side][n], gone: null }), at), place: n }; });
            const won = (list, side) => list.filter(m => m.side === side);
            const { side, more } = winnersMeet(all, (a, b, n, since) => { const key = `${round + 1}.${i * extra + n + 1}`; return play(key, [a, b].map((x, side) => inTeam(log, two[side].id, x, key, holds[side])), since); });
            const names = two.map(t => t.id === null ? null : isBye(t.id) ? t.id : teamName(holder(log, t.id, all[0].key).name));
            const duel = { key: all[0].key, teams: two.map(t => t.id), holds: holds.map(h => h && h.name), lineup, names, ranks: two.map(t => t.seat?.tag ?? ''), side, bye, score: [0, 1].map(s => won([...all, ...more], s).length), gone: [], started: !bye && [...all, ...more].some(m => m.result) };
            const versus = names.every(Boolean) ? `: ${names.join(' vs ')}` : '';
            // Once a match between two teams is decided, what was not played is not needed
            const about = (m, second) => ({ ...m, round: round + second, part: second ? 'T' : 'M', title: `${title}${versus}${second ? tie : ''}`, phase: second ? phase + ties : phase, sources: null, duel, forThird, out: false, skip: !m.known && !m.bye && (!!second || later) || side >= 0 && m.known && !m.result });
            return { duel, side, at: Math.max(at, ...[...all, ...more].map(m => m.since)), boards: all.map(m => about(m, 0)),
                ties: Array.from({ length: extra }, (_, n) => about(more[n] || { key: `${round + 1}.${i * extra + n + 1}`, ids: [null, null], sides: [null, null], bye: false, known: false, result: null, walkover: false, at: 0, since: 0, side: -1, through: null, dropped: null, winner: null }, 1)) };
        }
        // Who won it all, kept with the first match of the last round
        const crown = (boards, ties, duel) => Object.assign(ties[0] || boards[0], duel?.side >= 0 ? { championId: duel.teams[duel.side], champion: duel.names[duel.side] } : { champion: null });
        // The partner match: once a team of 2 has won it all, its two players can play each other, so that there is a single champion. It is a setting of the results, and changes nothing about the draw.
        // It has a number of its own for its round, which no bracket or group comes to: the longest is a gauntlet of 100 players, with 99 rounds.
        const SOLO_MATCH = 'Partner match', SOLO_RULE = 'the two players of the winning team play each other, to decide a single champion', SOLO_ROUND = 103, SOLO_KEY = `${SOLO_ROUND}.1`, SOLO_KIND = '+solo';
        // Only for a draw that a single team can win: not one that stops early, has several groups, or is a Swiss tournament in which everyone with enough wins is through
        const canSolo = draw => hasTeams(draw) && draw.teamSize === 2 && !isLeft(draw) && !(isTeamRR(draw) && Number(draw.groups) > 1) && !(isTeamSwiss(draw) && draw.swiss?.until);
        // line: the team that won, or null while nobody has. since: when that was known
        function soloMatch(line, since, results, log) {
            return { ...playedMatch(SOLO_KEY, line ? teamMembers(line) : [null, null], line ? since : 0, results, log, true), round: SOLO_ROUND, title: SOLO_MATCH, phase: SOLO_MATCH, part: 'C', sources: null, out: false, skip: false, decide: true };
        }
        function bracketSolo(rounds, results, log) {
            const own = rounds.filter(r => !isForThird(r));
            return soloMatch(own.at(-1)[0].championId ?? null, Math.max(...own.flat().map(m => m.since)), results, log);
        }
        const playersOf = id => id === null || isBye(id) ? [] : teamMembers(id);

        // The rounds of a team bracket in single elimination. With a match for third place, the losers of the semifinals meet in the same way after the final.
        // In a gauntlet there is one match between two teams in every round: whoever comes in against whoever won the one before.
        // end: how many teams are left at the end, if there is no ordinary final. next: who goes on from a match, as {id, at, seat}
        function teamRounds(pairs, results, log, lineups = {}, third = false, line = false, end = 1) {
            const rounds = [], context = teamContext(pairs, results, log, lineups);
            const seatsOf = list => list.flatMap(([a, b, ra, rb]) => [[a, ra], [b, rb]].map(([id, seed]) => ({ id, at: 0, seat: { seed, tag: String(seed) } })));
            let seats = seatsOf(line ? pairs.slice(0, 1) : pairs);
            third = third && seats.length > 2;
            const last = line ? pairs.length : Math.round(Math.log2(seats.length / end)), thirds = [];
            for (let r = 0; r < last + (third ? 1 : 0); r++) {
                const forThird = r === last;
                if (forThird) seats = thirds;
                const semi = third && seats.length === 4, phase = line ? r === last - 1 ? 'Final' : `Match ${r + 1}` : forThird ? THIRD_PLACE : end > 1 ? `Round ${r + 1}` : bracketRoundName(r + 1, seats.length / 2), first = [], after = [], next = [];
                for (let i = 0; i < seats.length / 2; i++) {
                    const two = [seats[2 * i], seats[2 * i + 1]], { duel, side, at, boards, ties } = teamMeeting(context, 2 * r + 1, i, two, { phase, forThird });
                    if (side >= 0 && !duel.bye && !semi) duel.gone = playersOf(two[1 - side].id);
                    first.push(...boards); after.push(...ties);
                    next.push(side < 0 ? { id: null, at: two[0].at > two[1].at ? two[0].at : two[1].at } : { id: two[side].id, seat: seatsAfter(two.map(t => t.seat), side)[0], at });
                    duel.next = next.at(-1); if (end > 1) duel.late = seats.length / 2;
                    if (semi) thirds.push(side < 0 ? { ...next.at(-1) } : { ...next.at(-1), id: two[1 - side].id, seat: seatsAfter(two.map(t => t.seat), side)[1] });
                    if (end === 1 && seats.length === 2 && (!line || r === last - 1)) { duel.final = !forThird; crown(boards, ties, duel); }
                }
                rounds.push(first); if (context.extra) rounds.push(after);
                seats = line && r < last - 1 ? [seatsOf([pairs[r + 1]])[0], ...next] : next;
            }
            return rounds;
        }

        // A bracket of teams that ends in a three-way final. threeWayRounds decides how that goes, and each of its matches is one between two teams.
        const duelsOf = round => [...new Set(round.map(m => m.duel))];
        // The last matches between teams of a bracket that stops early. The winners' matches are a round of their own, so it can be the one before the last.
        const lastDuels = rounds => duelsOf(rounds.findLast(r => r[0].part === 'M'));
        // A match between two teams in the shape of one between two players, for the rules that are the same for both
        const asOne = (m, two) => { const { duel, side } = m, ids = two.map(t => t.id); return { ids, sides: duel.names, bye: duel.bye, known: !duel.bye && ids.every(id => id !== null), result: side >= 0 && !duel.bye ? duel : null, at: 0, since: m.at, side, through: side < 0 ? null : ids[side], dropped: side < 0 ? null : ids[1 - side], winner: side < 0 ? null : duel.names[side], teams: m }; };
        // The matches of the players in one round of a three-way final, and then their winners' matches if there can be any
        function threeWayTeams(list, extra) {
            const { champion, championId, last, points } = list[0];
            for (const m of list) {
                Object.assign(m.teams.duel, { out: false, final: true, late: 1, needless: m.skip });
                // Somebody has won it already, so this one is not needed
                if (m.skip) [...m.teams.boards, ...m.teams.ties].forEach(b => { if (!b.result) { b.skip = true; b.known = false; } });
            }
            const { boards, ties, duel } = list[0].teams;
            duel.points = points; Object.assign(ties[0] || boards[0], { champion, last }, championId ? { championId } : {});
            return [list.flatMap(m => m.teams.boards), ...(extra ? [list.flatMap(m => m.teams.ties)] : [])];
        }
        function teamThreeRounds(pairs, results, log, lineups = {}, third = false) {
            const context = teamContext(pairs, results, log, lineups), rounds = teamRounds(pairs, results, log, lineups, false, false, 3), three = lastDuels(rounds).map(d => d.next), before = Math.round(Math.log2(pairs.length / 3)) + 1;
            for (const list of threeWayRounds(three, before + 1, results, log, third, (round, i, two, info) => asOne(teamMeeting(context, 2 * round - 1, i, two, info), two))) rounds.push(...threeWayTeams(list, context.extra));
            return rounds;
        }

        // Double elimination with teams. The rounds are those of bracketShape, each with the matches of all players and then the winners' matches.
        // A duel has a few things more: out: whoever loses it is out, final: the grand final and its second set, number: its place in the order of play, and comes: where a team that is not known yet will come from
        function teamDoubleRounds(pairs, results, log, lineups = {}, kind = 'reset') {
            const context = teamContext(pairs, results, log, lineups), shape = bracketShape(pairs.length * 2, kind), played = [], rounds = [], none = { id: null, at: 0 };
            for (const [r, { title, part, from }] of shape.entries()) {
                const before = part === 'S' ? played[r - 1][0] : null;
                played.push(from.map((sources, i) => {
                    const two = !sources ? [0, 1].map(s => ({ id: pairs[i][s], at: 0, seat: { seed: pairs[i][2 + s], tag: String(pairs[i][2 + s]) } }))
                        : before ? before.side === 1 ? [0, 1].map(s => ({ id: before.ids[s], at: before.at, seat: before.seats[s] })) : [none, none]   // the second set: only if the team from the losers bracket won, and each keeps its side
                            : sources.map(([round, match, lost]) => { const m = played[round][match], side = m.side < 0 ? -1 : lost ? 1 - m.side : m.side; return { id: side < 0 ? null : m.ids[side], at: m.at, seat: m.after[lost ? 1 : 0] }; });
                    const seats = two.map(t => t.id === null ? null : t.seat), m = teamMeeting(context, 2 * r + 1, i, two.map((t, s) => ({ ...t, seat: seats[s] })), { phase: title, later: part === 'S' }), { duel, side } = m;
                    duel.out = part === 'L' || part === 'S' || part === 'F' && (kind === 'double' || side === 0);
                    duel.final = part === 'F' || part === 'S'; duel.late = duel.final ? 1 : title === 'Losers final' || part === 'W' && from.length === 1 ? 2 : Infinity;
                    if (side >= 0 && duel.out) duel.gone = playersOf(two[1 - side].id);
                    return { ...m, ids: two.map(t => t.id), seats, after: seatsAfter(seats, side), sources, part };
                }));
                rounds.push(played[r].flatMap(m => m.boards)); if (context.extra) rounds.push(played[r].flatMap(m => m.ties));
            }
            // "Loser of 5": back past the byes, to the match that decides who comes there
            const real = played.flat().filter(m => !m.duel.bye); real.forEach((m, n) => { m.duel.number = n + 1; });
            const comes = ([r, i, lost]) => { const m = played[r][i]; return m.duel.bye ? m.sources ? comes(m.sources[isBye(m.ids[0] ?? '') ? 1 : 0]) : '' : `${lost ? 'Loser' : 'Winner'} of ${m.duel.number}`; };
            played.flat().forEach(m => { m.duel.comes = m.ids.map((id, s) => id === null && m.sources && m.part !== 'S' ? comes(m.sources[s]) : ''); });
            const last = played.at(-1)[0], first = played.at(-2)?.[0];
            crown(last.boards, last.ties, last.part === 'S' && first.side === 0 ? first.duel : last.duel);
            return rounds;
        }

        // A Bo3 bracket with teams. bo3Rounds decides who meets whom and who goes through, and here each of its matches is one between two teams. So a round has four parts:
        // both sets, their winners' matches, the tiebreakers for teams at 1-1, and the winners' matches of those. set: which of the two sets a duel is, fate: what it means for each side
        function teamBo3Rounds(pairs, results, log, lineups = {}, third = false, three = false) {
            const context = teamContext(pairs, results, log, lineups);
            const meet = (round, i, two, info) => {
                const m = teamMeeting(context, 2 * round - 1, i, two.map(t => ({ ...t, seat: { tag: t.tag ?? '' } })), { ...info, more: [', winners\' match', ', winners\' matches'] });
                return asOne(m, two);
            };
            return bo3Rounds(pairs, results, log, third, meet, three).flatMap(list => {
                if (list[0].part === 'R') return threeWayTeams(list, context.extra);
                for (const m of list) {
                    const { duel, boards, ties } = m.teams, count = pairs.length / 2 ** (Math.ceil(m.round / 2) - 1);
                    Object.assign(duel, { fate: m.fate, out: m.out, needless: !!m.needless, set: { A: 1, B: 2 }[m.part] || 0, final: count === 1 && !m.forThird, late: m.forThird ? 2 : count });
                    if (m.out && m.side >= 0) duel.gone = playersOf(m.dropped);
                    if (count <= 1 && m === list[0]) Object.assign(crown(boards, ties, null), m.champion ? { championId: m.championId, champion: m.champion } : {});
                }
                return [list.flatMap(m => m.teams.boards), ...(context.extra ? [list.flatMap(m => m.teams.ties)] : [])];
            });
        }
