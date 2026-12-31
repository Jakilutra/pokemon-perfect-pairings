
        // ============================================================
        // THE TITLE MATCH: whoever wins the tournament plays the reigning champion, who was not in it
        // ============================================================
        // It is a setting of the results, like the match for third place, and changes nothing about the draw. Its matches have rounds of their own, which no bracket or group comes to:
        // 101 for the match itself, or for all players if it is between two teams, and 102 for the winners' matches if two teams are level. 103 is the match between two partners, see soloMatch.
        const TITLE_MATCH = 'Title match', TITLE_RULE = 'the winner plays the reigning champion for the title', REIGNING = 'Reigning champion', TITLE_SETS = 'Sets in the title match', TITLE_ROUND = 101, TITLE_KIND = '+title:';
        const isAfterKey = key => /^10[123]\.\d+$/.test(key);
        const cleanReigning = v => cleanLabel(v).slice(0, 2000);
        // Only for a draw that one player or one team can win. Rounds that are drawn one by one have a winner once a single match is left.
        const canTitle = draw => !isOrder(draw) && !isLeft(draw) && !(isRR(draw) && !isTeamDiv(draw) && Number(draw.groups) > 1) && !(isSwiss(draw) && draw.swiss?.until) && !(!isRanked(draw) && bracketKind(draw) === false && draw.pairs?.length > 1);
        // Why somebody cannot be the reigning champion, or nothing. size: how many players a team has, or 0 if the champion is one player. taken: the teams and the players of the draw
        function reigningProblem(text, size, taken) {
            if (!text) return '';
            const players = size ? teamMembers(text) : [text], names = size ? [teamName(text), ...players] : players;
            if (size && teamsProblem([text], true)) return teamsProblem([text], true);
            if (size && players.length !== size) return `The champions need ${size} players, and ${teamName(text)} has ${players.length}.`;
            if (names.some(n => /^~bye( \d+)?$/i.test(n))) return 'Names like "~BYE" are reserved for byes.';
            if (/@(?:everyone|here)\b/i.test(text)) return 'That name could notify your whole Discord server. Remove the @ from it.';
            const there = (list, own) => own.find(n => list.some(x => findDuplicateNames([x], [n], true).length)), twice = (size && there(taken.teams, [teamName(text)])) || there(taken.players, players);
            return twice ? `${twice} is in this draw. The title match is against somebody who is not.` : '';
        }
        // who: the place of the winner, as a player or as the line of a team, or null while there is none. since: when that was known. rival: the reigning champion, or '' if nobody was named
        // Gives {matches, side: 0 if the winner takes the title, 1 if the champion keeps it, or -1, winner, known, duel: if it is between two teams}
        function titleOf({ who, since, rival, size }, results, log, lineups = {}) {
            const places = [who, rival || null], known = places.every(Boolean), at = who === null ? 0 : since;
            if (!size) {
                const m = { ...playedMatch(`${TITLE_ROUND}.1`, places, at, results, log, true), round: TITLE_ROUND, title: TITLE_MATCH, phase: TITLE_MATCH, part: 'C', titled: true, sources: null, out: false, skip: false, decide: true };
                return { matches: [m], known, side: m.side, winner: m.winner, duel: null, places };
            }
            const { duel, side, boards, ties } = teamMeeting({ size, extra: extraBoards(size), results, log, lineups }, TITLE_ROUND, 0, places.map((id, i) => ({ id, at: i ? 0 : at })), { phase: TITLE_MATCH });
            Object.assign(duel, { out: false, final: true, late: 1 });
            return { matches: [...boards, ...ties].map(m => ({ ...m, titled: true, decide: true })), known, side, winner: side < 0 ? null : duel.names[side], duel, places };
        }
        // The place that won a bracket, or null. The same as bracketWinner, which gives the name.
        function winnersPlace(rounds) {
            const own = rounds.filter(r => !isForThird(r)), last = own.at(-1)[0];
            if ('champion' in last || last.part === 'T') return last.championId ?? null;
            return last.part === 'S' && own.at(-2)[0].side === 0 ? own.at(-2)[0].through : last.through;
        }
        // title: {rival, size}. solo: the match between the two partners who won, if there is one. Then its winner plays for the title.
        const bracketTitle = (rounds, solo, title, results, log, lineups) => titleOf({ ...title, who: solo ? solo.through : winnersPlace(rounds), since: solo ? solo.since : Math.max(...rounds.filter(r => !isForThird(r)).flat().map(m => m.since)) }, results, log, lineups);
        // What comes after a bracket is written behind its kind, to see which results still belong to the same players
        const withAfter = (kind, solo, title) => `${kind}${solo ? SOLO_KIND : ''}${title ? TITLE_KIND + JSON.stringify(title) : ''}`;
        function roundsWithTitle(pairs, results, kind, log, lineups) {
            const at = kind.indexOf(TITLE_KIND), before = kind.slice(0, at), rounds = bracketRounds(pairs, results, { true: true, false: false }[before] ?? before, log, lineups), solo = before.endsWith(SOLO_KIND);
            return [...rounds, bracketTitle(solo ? rounds.slice(0, -1) : rounds, solo ? rounds.at(-1)[0] : null, JSON.parse(kind.slice(at + TITLE_KIND.length)), results, log, lineups).matches];
        }
        // The title match of the open draw as {rival, size}, or null if there is none. text: what the host typed, and problem: why it cannot be played like that
        function titlePlan(entry, solo) {
            if (!entry?.defence || !canTitle(lastDraw)) return null;
            const size = lastDraw.teamSize && !solo ? lastDraw.teamSize : 0, text = cleanReigning(entry.reigning), lines = drawnTeams(), ids = lines.length ? lines.flatMap(teamMembers) : lastDraw.drawn ? lastDraw.drawn.flatMap(g => g.players) : lastDraw.pairs.flatMap(p => p.slice(0, 2)).filter(n => !isBye(n));
            const own = size ? [text, ...teamMembers(text)] : [text], came = entry.log.filter(e => e.in && !own.includes(e.id));   // the champion can have a substitute too
            const problem = reigningProblem(text, size, { teams: [...lines, ...came.filter(e => lines.includes(e.id)).map(e => e.in)].map(teamName), players: [...ids, ...came.filter(e => !lines.includes(e.id)).map(e => e.in)] });
            return { text, problem, title: { rival: problem ? '' : text, size } };
        }
        const keptText = title => `${title.winner}${title.side === 1 ? ' (kept the title)' : ''}`;
