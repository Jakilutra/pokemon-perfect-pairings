
        // ============================================================
        // OPEN CHALLENGE: formats without pairings. Players challenge each other, or the order is fixed, so nothing is drawn and there is nothing to verify.
        // ============================================================
        // An entry in History with an id like "open-1767000000000-4f2a":
        //   type     one of CHALLENGES;  auto: a challenge is locked in at once, instead of when it is accepted
        //   start, limit   the points that everybody starts with, and the points at which somebody is out
        //   mostLives  possession: the most extra lives that somebody can have (null: any number). Whoever has all the others while they have that many wins.
        //   wins, first    king of the hill: the defences in a row that win it (0: it goes on), and whether the first player in the list starts as the champion
        //   leaders, needed, tries   gym challenge: the gym leaders as "Brock: Rock", one per line, the badges that somebody needs to finish and the attempts at each gym (0: all of them, and any number)
        //   pending  challenges without a result: {a: who asked, b: the other, locked, at, arranged: as for a match in a bracket}
        //   contactDays, playDays   how long two players have to contact each other and to play, from when their challenge is locked in or it is their turn (0: no deadline)
        //   events   what happened, in order. A battle: {a, b, r: the result as in a bracket, p: the points that both gained or lost}. Somebody who drops out: {out, at, note}.
        // Where everybody stands is always worked out again from the events, so an earlier result can be corrected.
        const isOpenChallenge = d => /^open-\d{1,15}-[0-9a-f]{4}$/.test(d?.id ?? '');
        const CHALLENGES = { points: 'Points', possession: 'Possession', king: 'King of the hill', gym: 'Gym challenge', stay: 'Open Gauntlet', gauntlet: 'Gauntlet' }, OWN_NAME = ['king', 'gym', 'stay', 'gauntlet'];
        // gauntlet: one in the order of the list. It is a format of its own on the Generate tab now, so new ones are no longer started here, but those that were go on.
        const inTurn = d => d.type === 'king' || d.type === 'stay', isStairs = d => d.type === 'stay' || d.type === 'gauntlet';   // challengers wait for their turn; the picture and the post go match by match
        const challengeName = d => OWN_NAME.includes(d.type) ? CHALLENGES[d.type] : 'Open challenge';
        const MAX_CHALLENGERS = 200, MAX_POINTS = 1e6, MAX_GYMS = 40;
        // "Brock: Rock" is the leader Brock, whose gym is Rock
        const gymLeaders = text => parsePlayers(text).map(l => { const at = l.indexOf(': '); return at < 1 ? { name: l.replace(/:$/, ''), gym: '' } : { name: l.slice(0, at).trim(), gym: l.slice(at + 2).trim() }; });
        const cleanPoints = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_POINTS ? Math.round(v * 100) / 100 : null;
        const signedPoints = n => n > 0 ? `+${n.toLocaleString('en-GB')}` : n < 0 ? `−${Math.abs(n).toLocaleString('en-GB')}` : '0';
        function cleanChallenge(d) {
            const text = (v, max) => typeof v === 'string' ? v.slice(0, max) : '', time = v => Number.isSafeInteger(v) && v > 0 && v < 8e15 ? v : Date.now(), list = (v, max) => (Array.isArray(v) ? v : []).slice(0, max).filter(x => x && typeof x === 'object');
            if (typeof d.players !== 'string' || d.players.length > 1e5) return null;
            const type = Object.hasOwn(CHALLENGES, d.type) ? d.type : 'possession', count = (v, max) => Number.isInteger(v) && v > 0 && v <= max ? v : 0, leaders = type === 'gym' ? text(d.leaders, 1e4) : '', gyms = gymLeaders(leaders).map(g => g.name);
            const names = parsePlayers(d.players), known = new Set([...names, ...gyms]), two = x => known.has(x.a) && known.has(x.b) && x.a !== x.b, event = d.event || {}, start = cleanPoints(d.start) ?? 100, limit = cleanPoints(d.limit) ?? 0;
            if (names.length < (type === 'gym' ? 1 : 2) || names.length > MAX_CHALLENGERS || findDuplicateNames(names, gyms, true).length || (type === 'points' && limit >= start) || (type === 'gym' && (!gyms.length || gyms.length > MAX_GYMS))) return null;
            const days = v => typeof v === 'number' && v > 0 && v <= 365 ? Math.round(v * 24) / 24 : 0;
            return { ...keptPub(d), id: d.id, format: 'open', type, contactDays: days(d.contactDays), playDays: days(d.playDays), auto: d.auto === true || type === 'gauntlet', start, limit, ...(type === 'possession' ? { mostLives: Number.isInteger(d.mostLives) && d.mostLives >= 0 && d.mostLives <= 99 ? d.mostLives : null } : {}), ...(type === 'king' ? { wins: count(d.wins, 99), first: d.first === true } : type === 'gym' ? { leaders, needed: count(d.needed, gyms.length), tries: count(d.tries, 99) } : {}), name: text(d.name, 200), created: time(d.created), updated: time(d.updated), author: text(d.author, 200), players: d.players, bestOf: BEST_OF.includes(d.bestOf) ? d.bestOf : 3,
                event: { community: cleanLabel(text(event.community, 200)), tournament: cleanLabel(text(event.tournament, 200)), round: '' },
                pending: list(d.pending, 5000).filter(two).map(x => ({ a: x.a, b: x.b, locked: x.locked === true, at: unixTime(x.at), ...(cleanArranged(x.arranged) ? { arranged: cleanArranged(x.arranged) } : {}) })),
                events: list(d.events, 1e4).map(x => {
                    if (known.has(x.out)) return { out: x.out, at: unixTime(x.at), note: cleanLabel(text(x.note, 300)) };
                    const r = two(x) ? cleanResult(x.r) : null, p = Array.isArray(x.p) ? x.p.map(cleanPoints) : [];
                    return r && r.how !== 'D' && (r.win !== null || type === 'points') ? { a: x.a, b: x.b, r, p: [p[0] ?? 0, p[1] ?? 0] } : null;
                }).filter(Boolean),
                // What every entry in History has
                ts: '', seeded: '', seed: '', from: '', results: {}, log: [], rules: '', rulesHash: '', verified: false, unchecked: false };
        }

        // One battle after the other, for the types with rules of their own. rules: {problem(a, b), battle(winner, loser, said), leave(player, said), over()}
        // Returns for every event what came of it, or why it does not count.
        function playThrough(d, players, rules) {
            const past = why => why.replace(/^It is over/, 'It was already over').replace('The next match is', 'The match then was').replace(/ (is|are) (out|the champion)/, (_, verb, rest) => ` ${verb === 'is' ? 'was' : 'were'} ${rest}`).replace(/ already has /, ' already had ').replace(/ has (already|used)/, ' had $1');
            return d.events.map(e => {
                const said = [];
                if (e.out !== undefined) {
                    const x = players.get(e.out), problem = rules.over() ? 'It was already over.' : x.out ? `${e.out} was already out.` : '';
                    if (!problem) rules.leave(x, said);
                    return { event: e, problem, said };
                }
                const why = rules.problem(e.a, e.b), [x, y] = [players.get(e.a), players.get(e.b)], [w, l] = e.r.win ? [y, x] : [x, y];
                if (!why) { w.won++; l.lost++; rules.battle(w, l, said); }
                return { event: e, problem: why && past(why), said };
            });
        }
        const newPlayer = name => ({ name, out: false, place: 0, won: 0, tied: 0, lost: 0 });
        const cannotMeet = (players, a, b) => { const two = [players.get(a), players.get(b)], gone = two.filter(z => z?.out).map(z => z.name); return two.some(z => !z) || a === b ? 'Choose two different players.' : gone.length ? `${listed(gone)} ${gone.length > 1 ? 'are' : 'is'} out.` : ''; };

        // King of the hill: one champion, and everyone else can challenge them. Whoever beats the champion is the new one.
        function kingState(d) {
            const names = parsePlayers(d.players), players = new Map(names.map(n => [n, { ...newPlayer(n), titles: 0, defences: 0, best: 0 }])), alive = () => [...players.values()].filter(x => !x.out);
            let king = null, run = 0, champion = null;
            const crown = x => { king = x.name; run = 0; x.titles++; };
            if (d.first) crown(players.get(names[0]));
            const problem = (a, b) => champion ? 'It is over.' : cannotMeet(players, a, b) || (king && a !== king && b !== king ? `${king} is the champion, and has to be one of the two.` : '');
            const steps = playThrough(d, players, { problem, over: () => !!champion,
                battle(w, l, said) {
                    if (w.name !== king) { said.push(king ? `${w.name} takes the title` : `${w.name} is the first champion`); crown(w); return; }
                    w.defences++; w.best = Math.max(w.best, ++run);
                    if (d.wins && run >= d.wins) { champion = king; w.place = 1; said.push(`${king} wins with ${plural(run, 'defence')} in a row`); } else said.push(`${king} defends the title${run > 1 ? `, ${run} in a row` : ''}`);
                },
                leave(x, said) {
                    x.out = true;
                    if (king === x.name) { king = null; run = 0; said.push('nobody has the title, so the next battle decides it'); }
                    if (alive().length === 1) { champion = alive()[0].name; if (king !== champion) { crown(alive()[0]); } said.length = 0; said.push(`${champion} wins`); }
                } });
            const byPlace = (p, q) => p.out - q.out || (q.name === champion) - (p.name === champion) || (q.name === king) - (p.name === king) || q.best - p.best || q.defences - p.defences || q.won - p.won || p.lost - q.lost, table = [...players.values()].sort(byPlace);
            return { players, table, byPlace, king, run, champion, over: !!champion || alive().length < 2, left: alive().length, steps, problem,
                about: king ? `${king} has the title, ${run ? `${plural(run, 'defence')} in a row` : 'not defended yet'}` : 'Nobody has the title', note: champion || king ? '' : 'Nobody has the title. The next battle decides who gets it.' };
        }

        // Open Gauntlet: the first two who come forward play, and the winner stays on. Anyone who has not been in yet can challenge them. Whoever loses is out, and the last one left wins.
        function stayState(d) {
            const names = parsePlayers(d.players), players = new Map(names.map(n => [n, newPlayer(n)])), matches = [], alive = () => [...players.values()].filter(x => !x.out);
            let king = null, champion = null;
            const goOut = x => { x.place = alive().length; x.out = true; };
            const settle = said => { const left = alive(); if (left.length === 1) { champion = king = left[0].name; left[0].place = 1; said.push(`${champion} wins`); } };
            const problem = (a, b) => champion ? 'It is over.' : cannotMeet(players, a, b) || (king && a !== king && b !== king ? `${king} has stayed on, and has to be one of the two.` : '');
            const steps = playThrough(d, players, { problem, over: () => !!champion,
                battle(w, l, said) { matches.push({ low: king, winner: w.name }); goOut(l); king = w.name; if (alive().length > 1) said.push(`${king} stays on${w.won > 1 ? `, ${w.won} wins in a row` : ''}`); settle(said); },
                leave(x, said) { goOut(x); if (king === x.name) { king = null; said.push('nobody is on, so the next two who come forward play'); } if (alive().length === 1) said.length = 0; settle(said); } });
            // The one who stayed on is written below the one who came in. In the first match it is the first of the two.
            steps.filter(s => s.event.r && !s.problem).forEach(({ event: { a, b, r } }, i) => { const m = matches[i]; m.low ??= a; m.high = m.low === a ? b : a; m.r = r; m.flip = a !== m.low; });
            const run = king ? players.get(king).won : 0, waiting = alive().filter(x => x.name !== king).map(x => x.name), turn = champion ? null : d.pending.find(x => x.locked && !problem(x.a, x.b));
            const plan = [...matches, ...(champion ? [] : [{ low: king || turn?.b || null, high: turn?.a || null }])];
            const byPlace = (p, q) => p.out - q.out || (p.out ? p.place - q.place : (q.name === king) - (p.name === king) || q.won - p.won), table = [...players.values()].sort(byPlace);
            return { players, table, byPlace, king, run, waiting, plan, champion, over: !!champion, left: alive().length, steps, problem, about: champion ? plural(matches.length, 'match', 'matches') : `${king ? `${king} is on` : 'Nobody is on'}, ${waiting.length} still to come`, note: champion || king ? '' : 'Nobody is on. The first two who come forward play each other.' };
        }

        // Gauntlet: the two lowest seeds meet, and the winner meets the next one up, until somebody has met the top seed. The list has the top seed first.
        function gauntletState(d) {
            const names = parsePlayers(d.players), players = new Map(names.map((n, i) => [n, { ...newPlayer(n), seed: i + 1 }])), waiting = [...names], matches = [], alive = () => [...players.values()].filter(x => !x.out);
            let climber = waiting.pop(), champion = null;
            const goOut = x => { x.place = alive().length; x.out = true; };
            const settle = said => { if (!waiting.length) { champion = climber; players.get(champion).place = 1; said.push(`${champion} wins`); } };
            const problem = (a, b) => { const next = waiting.at(-1); return champion ? 'It is over.' : cannotMeet(players, a, b) || ([a, b].includes(climber) && [a, b].includes(next) ? '' : `The next match is ${climber} vs ${next}.`); };
            const steps = playThrough(d, players, { problem, over: () => !!champion,
                battle(w, l, said) { matches.push({ low: climber, high: waiting.pop(), winner: w.name }); goOut(l); climber = w.name; if (waiting.length) said.push(`${climber} meets ${waiting.at(-1)} next`); settle(said); },
                leave(x, said) { goOut(x); if (x.name === climber) climber = waiting.pop(); else waiting.splice(waiting.indexOf(x.name), 1); settle(said); } });
            steps.filter(s => s.event.r && !s.problem).forEach((s, i) => { matches[i].r = s.event.r; matches[i].flip = s.event.a !== matches[i].low; });
            const next = champion ? null : { low: climber, high: waiting.at(-1) };
            // Those that are still to come, with only the one who is waiting known
            const plan = [...matches, ...(next ? [next, ...waiting.slice(0, -1).reverse().map(high => ({ low: null, high }))] : [])];
            const byPlace = (p, q) => p.out - q.out || (p.out ? p.place - q.place : p.seed - q.seed), table = [...players.values()].sort(byPlace);
            return { players, table, byPlace, next, plan, champion, over: !!champion, left: alive().length, steps, problem, about: countsText(matchCounts(matches.map(m => m.r)), plan.length), note: next ? `Next: ${next.low} vs ${next.high}.` : '' };
        }

        // Gym challenge: players challenge gym leaders and get a badge for every one they beat. Both have a record.
        // In every player: badges: the leaders they beat, met: their won and lost battles by leader, finished: 1 for the first to have the badges they need.
        function gymState(d) {
            const names = parsePlayers(d.players), leaders = gymLeaders(d.leaders).map(g => ({ ...newPlayer(g.name), leader: true, gym: g.gym })), challengers = names.map(n => ({ ...newPlayer(n), badges: [], met: new Map(), finished: 0 })), players = new Map([...challengers, ...leaders].map(x => [x.name, x]));
            const goal = d.needed || leaders.length, needs = d.needed ? String(d.needed) : 'all';
            const enough = x => d.needed ? x.badges.length >= d.needed : x.badges.length > 0 && leaders.every(g => g.out || x.badges.includes(g.name));
            const finish = said => { const done = challengers.filter(x => !x.out && !x.finished && enough(x)), place = challengers.filter(x => x.finished).length + 1; done.forEach(x => { x.finished = place; said.push(`${x.name} finishes ${place === 1 ? 'first' : `in place ${place}`}`); }); };
            const sides = (a, b) => { const two = [players.get(a), players.get(b)]; return two[0]?.leader ? two.reverse() : two; };
            const problem = (a, b) => {
                const [x, g] = sides(a, b), why = cannotMeet(players, a, b);
                if (why) return why;
                if (x.leader || !g.leader) return 'Choose a player and a gym leader.';
                if (x.finished) return `${x.name} has already finished.`;
                if (x.badges.includes(g.name)) return `${x.name} already has the badge of ${g.name}.`;
                return d.tries && (x.met.get(g.name)?.lost || 0) >= d.tries ? `${x.name} has used ${d.tries > 1 ? `all ${d.tries} attempts` : 'the only attempt'} at the gym of ${g.name}.` : '';
            };
            const steps = playThrough(d, players, { problem, over: () => false,
                battle(w, l, said) {
                    const [x, g] = sides(w.name, l.name), met = x.met.get(g.name) || { won: 0, lost: 0 };
                    met[x === w ? 'won' : 'lost']++; x.met.set(g.name, met);
                    if (x === w) { x.badges.push(g.name); said.push(`${x.name} earns the badge of ${g.name}, ${x.badges.length} of ${goal}`); finish(said); }
                },
                leave(x, said) { x.out = true; if (x.leader) { said.push(`the gym of ${x.name} is closed`); if (!d.needed) finish(said); } } });
            const first = challengers.filter(x => x.finished === 1).map(x => x.name), done = challengers.filter(x => x.finished).length, rate = x => x.won + x.lost ? x.won / (x.won + x.lost) : 0;
            const byPlace = (p, q) => p.out - q.out || !p.finished - !q.finished || p.finished - q.finished || q.badges.length - p.badges.length || rate(q) - rate(p) || q.won - p.won, table = [...challengers].sort(byPlace);
            const over = !challengers.some(x => leaders.some(g => !problem(x.name, g.name)));
            return { players, table, byPlace, leaders, goal, needs, champion: first.length ? listed(first) : null, over, left: challengers.filter(x => !x.out).length, steps, problem, about: `${done} of ${plural(names.length, 'player')} finished`, note: over && !done ? 'Nobody can play on, and nobody has finished.' : '' };
        }

        // The challenges that are open after something changed. In king of the hill and an open gauntlet they are a queue for whoever is the champion or has stayed on then, and in a gauntlet the next match follows from the results.
        function openChallenges(d) {
            if (d.type === 'gauntlet') { const { next } = gauntletState(d); const was = next && d.pending.find(x => x.a === next.low && x.b === next.high); return next ? [{ a: next.low, b: next.high, locked: true, at: 0, ...(was?.arranged ? { arranged: was.arranged } : {}) }] : []; }
            if (!inTurn(d)) return d.pending;
            const { king, players, champion } = challengeState(d), seen = new Set();
            if (champion) return [];
            return d.pending.map(x => king ? { ...x, b: king } : x)
                .filter(x => x.a !== x.b && !players.get(x.a).out && !players.get(x.b).out && !seen.has(king ? x.a : `${x.a}\n${x.b}`) && seen.add(king ? x.a : `${x.a}\n${x.b}`));
        }

        // Since when the time for an open challenge counts, or null: while it is not locked in, and with a queue until it is their turn
        function startOfTime(d, i) {
            const x = d.pending[i], last = Math.max(0, ...d.events.map(e => (e.out === undefined ? e.r.at : e.at) || 0)), begun = Math.floor(d.created / 1000);
            if (!x.locked || (inTurn(d) && i > 0)) return null;
            return d.type === 'gauntlet' ? last || begun : Math.max(x.at || begun, inTurn(d) ? last : 0);
        }
        // {contact, battle}: the deadlines of an open challenge, 0 if it has none
        function challengeDeadlines(d, i) {
            const from = startOfTime(d, i), after = days => from !== null && days ? Math.round(from + days * 86400) : 0;
            return { contact: after(d.contactDays), battle: after(d.playDays) };
        }

        // Where everybody stands. players: {name, out, place, won, tied, lost, points, over: whose possession they are in or null, lives: extra lives}.
        // final: {top, under, won: sets that the one under has won}. steps: for every event what came of it, or why it does not count.
        function challengeState(d) {
            const own = { king: kingState, stay: stayState, gauntlet: gauntletState, gym: gymState }[d.type];
            if (own) return own(d);
            const names = parsePlayers(d.players), possession = d.type !== 'points', players = new Map(names.map(name => [name, { name, out: false, place: 0, won: 0, tied: 0, lost: 0, points: d.start, over: null, lives: 0 }]));
            let final = null, champion = null;
            const alive = () => [...players.values()].filter(x => !x.out), held = name => alive().filter(x => x.over === name), side = x => x.over ?? x.name;
            const goOut = (...list) => { const place = alive().length - list.length + 1; list.forEach(x => { x.out = true; x.over = null; x.place = place; }); };
            // Why these two cannot battle now, or nothing
            const problem = (a, b) => {
                const x = players.get(a), y = players.get(b);
                if (!x || !y || a === b) return 'Choose two different players.';
                if (champion) return 'It is over.';
                const gone = [x, y].filter(z => z.out).map(z => z.name);
                if (gone.length) return `${listed(gone)} ${gone.length > 1 ? 'are' : 'is'} out.`;
                if (!possession || final || side(x) !== side(y)) return '';
                return x.over && y.over ? `${a} and ${b} are both under ${x.over}.` : x.over ? `${a} is under ${b}.` : `${b} is under ${a}.`;
            };
            // After every change: somebody who has everyone gets an extra life, and two players of whom one is under the other play the final
            const settle = said => {
                const left = alive(), free = left.filter(x => !x.over);
                if (left.length <= 1) { champion = left[0]?.name ?? null; final = null; if (champion) { left[0].place = 1; left[0].over = null; said.push(`${champion} wins`); } return; }
                if (!possession || final || free.length !== 1) return;
                const top = free[0], others = left.filter(x => x !== top);
                if (others.length === 1) { final = { top: top.name, under: others[0].name, won: 0 }; said.push(`the final: ${top.name} needs one win, ${others[0].name} needs two`); return; }
                if (typeof d.mostLives === 'number' && top.lives >= d.mostLives) { goOut(...others); champion = top.name; top.place = 1; said.push(`${top.name} had everyone${d.mostLives ? ` with ${plural(d.mostLives, 'extra life', 'extra lives')}` : ''}, and wins`); return; }
                top.lives++; others.forEach(x => { x.over = null; });
                said.push(`${top.name} had everyone, so they get an extra life and the others are free`);
            };
            const steps = d.events.map(e => {
                const said = [];
                if (e.out !== undefined) {
                    const x = players.get(e.out);
                    if (champion || x.out) return { event: e, problem: champion ? 'It was already over.' : `${e.out} was already out.`, said };
                    const freed = held(e.out);
                    goOut(x); freed.forEach(y => { y.over = null; });
                    if (freed.length) said.push(`${listed(freed.map(y => y.name))} ${freed.length > 1 ? 'are' : 'is'} free`);
                    settle(said);
                    return { event: e, problem: '', said };
                }
                const why = problem(e.a, e.b), x = players.get(e.a), y = players.get(e.b);
                if (why) return { event: e, problem: why.replace(/^It is over/, 'It was already over').replace(/ (is|are) (out|under|both under)/, (_, verb, rest) => ` ${verb === 'is' ? 'was' : 'were'} ${rest}`), said };
                const w = e.r.win === null ? null : e.r.win ? y : x, l = w === null ? null : w === x ? y : x;
                if (w) { w.won++; l.lost++; } else { x.tied++; y.tied++; }
                if (!possession) {
                    [x, y].forEach((z, i) => { z.points = Math.round((z.points + e.p[i]) * 100) / 100; });
                    const under = [x, y].filter(z => z.points <= d.limit);
                    if (under.length) { goOut(...under); said.push(`${listed(under.map(z => z.name))} ${under.length > 1 ? 'are' : 'is'} out`); }
                } else if (final && l.name === final.under) { goOut(l); said.push(`${l.name} is out`); }
                else if (final) { if (++final.won === 2) { goOut(l); said.push(`${l.name} is out`); } else said.push('one more win each decides it'); }
                else if (l.over) { goOut(l); said.push(`${l.name} is out`); }
                else if (l.lives) { l.lives--; said.push(`${l.name} loses an extra life`); }
                else {
                    const to = side(w), with_ = held(l.name);
                    [l, ...with_].forEach(z => { z.over = to; });
                    said.push(`${l.name} goes under ${to}${with_.length ? `, with ${listed(with_.map(z => z.name))}` : ''}`);
                }
                settle(said);
                return { event: e, problem: '', said };
            });
            const all = [...players.values()], held_ = Object.fromEntries(all.filter(x => !x.out && !x.over).map(x => [x.name, held(x.name).map(y => y.name)]));
            // Those still in first: by points, or by how many they have and their extra lives. Then the others, the last to go out first.
            const rank = possession ? x => x.over ? -1 : held_[x.name].length * 1e3 + x.lives : x => x.points;
            const byPlace = (p, q) => p.out - q.out || (p.out ? p.place - q.place : (q.name === champion) - (p.name === champion) || rank(q) - rank(p)), table = [...all].sort(byPlace);
            const note = champion ? '' : alive().length < 2 ? 'Nobody is left, so you decide who wins.' : final ? `The final: ${final.top} vs ${final.under}. ${final.won ? 'One win each, so the next one decides it.' : `${final.top} needs one win, ${final.under} needs two.`}` : '';
            return { possession, about: `${alive().length} of ${names.length} still in`, note, players, table, byPlace, held: held_, final, champion, over: alive().length < 2, left: alive().length, steps, problem };
        }

        // The rules in the words of a post
        function challengeRules(d) {
            const days = n => plural(Math.round(n * 100) / 100, 'day'), from = d.type === 'gauntlet' ? 'after the match before' : inTurn(d) ? 'from when it is your turn' : 'from when the challenge is locked in';
            const time = [d.contactDays && `contact your opponent within ${days(d.contactDays)}`, d.playDays && `play within ${days(d.playDays)}`].filter(Boolean).join(' and ');
            return [...typeRules(d), ...(time ? [`${time[0].toUpperCase()}${time.slice(1)}, counted ${from}.`] : [])];
        }
        function typeRules(d) {
            if (d.type === 'gauntlet') return ['The two lowest seeds meet first. The winner meets the next one up, and so on.', 'Whoever loses is out.', 'The winner of the match with the top seed wins the gauntlet.'];
            const lock = d.auto ? 'A challenge is locked in at once.' : 'A challenge is locked in once it is accepted.';
            if (d.type === 'king') return [d.first ? 'The first player in the list starts as the champion.' : 'The first battle decides who is the first champion.', `Anyone can challenge the champion. ${lock} Challengers take their turn in that order.`, 'Whoever beats the champion is the new champion. Whoever lost can challenge again.',
                d.wins ? `The champion wins with ${plural(d.wins, 'defence')} in a row.` : 'It goes on until the host ends it. The longest run of defences counts, then all defences.'];
            if (d.type === 'stay') return ['The first two who come forward play each other, and the winner stays on.', `Anyone who has not been in yet can challenge the winner. ${lock} Challengers take their turn in that order.`, 'Whoever loses is out, so everyone gets one try.', 'The last one left wins.'];
            if (d.type === 'gym') return [`Players challenge the gym leaders in any order. ${lock}`, 'Whoever beats a gym leader earns their badge.', d.tries ? `Everyone has ${plural(d.tries, 'attempt')} at each gym.` : 'Whoever loses can try the same gym again.', `The first with ${d.needed ? plural(d.needed, 'badge') : 'all badges'} wins, and the others can still finish after that.`];
            return d.type === 'points'
                ? [`Challenge anyone who is still in. ${lock}`, `Everyone starts with ${d.start.toLocaleString('en-GB')} points, and every battle trades some.`, `Whoever falls to ${d.limit.toLocaleString('en-GB')} or below is out.`, 'The last one left wins.']
                : [`Challenge anyone who is not on your side. ${lock}`, 'Whoever loses goes under the winner, with everyone they had themselves.', 'Those who are under someone battle for them: whoever they beat goes under the same player.', 'A loss while you are under someone puts you out.',
                    d.mostLives === 0 ? 'Whoever has all the others wins.' : `Whoever has all the others gets an extra life, and the others go free. An extra life takes the place of one loss.${d.mostLives ? ` Whoever has all the others while they have ${plural(d.mostLives, 'extra life', 'extra lives')} wins.` : ''}`, 'When two are left and one is under the other, it is the final: the one under needs to win twice, the other once.'];
        }

        // The picture: a card for everyone who is free, with whoever is under them, or the table of points
        function challengePicture(d, state = challengeState(d)) {
            const M = 16, title = eventTitle(d.event, challengeName(d)), names = parsePlayers(d.players), out = state.table.filter(x => x.out).map(x => x.name), caption = [OWN_NAME.includes(d.type) ? CHALLENGES[d.type] : `Open challenge, ${d.type}`, state.champion && (state.over || d.type !== 'gym') ? `Winner: ${state.champion}` : `${state.about}${d.type === 'gauntlet' ? '' : `, ${plural(challengeCounts(state).processed, 'match', 'matches')} processed`}`], titleW = Math.min(640, 2 * M + 1 + Math.ceil(textWidth(title, 30, 400, TITLE_FONT)));
            const colourOf = name => GROUP_COLOURS[names.indexOf(name) % GROUP_COLOURS.length], top = 62 + caption.length * 15;
            const finish = (svg, add, y, width, lines) => lines.forEach((line, i) => add('text', { x: M, y: y + 14 + i * 16, 'font-size': 12, fill: '#94a3b8' }, line));
            const room = n => [...(state.waiting?.length && state.king ? wrapText(`Still to come: ${state.waiting.join(', ')}`, n - 2 * M, 12) : []), ...(out.length ? wrapText(`Out: ${out.join(', ')}`, n - 2 * M, 12) : [])];
            if (isStairs(d)) return gauntletPicture();
            if (d.type === 'gym') return gymPicture();
            if (!state.possession) {
                const rows = state.table, nameW = Math.min(240, Math.max(90, ...rows.map(x => Math.ceil(textWidth(x.name, 14, 600)) + 12))), ties = rows.some(x => x.tied), king = d.type === 'king', columns = [[ties ? 'W–T–L' : 'W–L', x => ties ? `${x.won}–${x.tied}–${x.lost}` : `${x.won}–${x.lost}`, 70], ...(king ? [['Titles', x => x.titles, 56], ['Defences', x => x.defences, 72], ['Longest run', x => x.best, 84]] : [['Points', x => x.points.toLocaleString('en-GB'), 70]])], colW = columns.reduce((n, c) => n + c[2], 0), width = Math.max(300, 2 * M + 44 + nameW + colW, titleW), H = 30, height = top + 26 + rows.length * H + 20;
                const { svg, add } = startPicture(width, height, `${king ? 'Record' : 'Points'} of ${plural(rows.length, 'player')}`, title, caption);
                const right = columns.map((_, i) => width - M - 12 - columns.slice(i + 1).reduce((n, c) => n + c[2], 0));
                [['Player', M + 44, 'start'], ...columns.map((c, i) => [c[0], right[i], 'end'])].forEach(([t, x, anchor]) => add('text', { x, y: top + 16, 'font-size': 12, 'text-anchor': anchor, fill: '#94a3b8' }, t));
                rows.forEach((x, i) => {
                    const y = top + 26 + i * H, dim = x.out ? '#94a3b8' : '#f1f5f9';
                    if (i % 2 === 0) add('rect', { x: M, y, width: width - 2 * M, height: H, rx: 4, fill: '#1e293b' });
                    add('text', { x: M + 30, y: y + 20, 'font-size': 13, 'text-anchor': 'end', fill: '#94a3b8' }, x.out ? '–' : king ? (x.name === (state.champion || state.king) ? '★' : String(i + 1)) : String(rows.findIndex(z => !z.out && z.points === x.points) + 1));
                    add('text', { x: M + 44, y: y + 20, 'font-size': 14, 'font-weight': 600, fill: dim, ...(x.out ? { 'text-decoration': 'line-through' } : {}) }, shorten(x.name, nameW, 14, 600));
                    columns.forEach((c, k) => { const last = k === columns.length - 1; add('text', { x: right[k], y: y + 20, 'font-size': last ? 14 : 13, 'text-anchor': 'end', ...(last ? { 'font-weight': 700, fill: x.name === (state.champion || state.king) ? '#fde047' : dim } : { fill: '#cbd5e1' }) }, String(c[1](x))); });
                });
                return svg;
            }
            const free = state.table.filter(x => !x.out && !x.over), W = Math.min(260, Math.max(170, ...names.map(n => Math.ceil(textWidth(n, 18, 600)) + 74))), GAP = 14, heightOf = x => 38 + Math.max(1, state.held[x.name].length) * 24 + 10;
            const cols = Math.min(free.length, Math.max(1, Math.round(Math.sqrt(free.length * 1.3)))), rows = [];
            for (let i = 0; i < free.length; i += cols) rows.push(free.slice(i, i + cols));
            const width = Math.max(320, 2 * M + cols * W + (cols - 1) * GAP, titleW), foot = room(width), tall = rows.reduce((n, r) => n + Math.max(...r.map(heightOf)) + GAP, 0), height = top + tall + (foot.length ? 10 + foot.length * 16 : 0) + 14;
            const { svg, add } = startPicture(width, height, `Who is under whom, ${plural(state.left, 'player')} left`, title, caption);
            let y = top;
            for (const row of rows) {
                const x0 = (width - row.length * W - (row.length - 1) * GAP) / 2;
                row.forEach((x, i) => {
                    const left = x0 + i * (W + GAP), h = heightOf(x), [fill, ink] = colourOf(x.name), under = state.held[x.name], lives = x.lives ? `+${x.lives}` : '';
                    add('rect', { x: left, y, width: W, height: h, rx: 8, fill: '#1e293b' });
                    add('path', { d: `M${left} ${y + 32}V${y + 8}a8 8 0 0 1 8 -8H${left + W - 8}a8 8 0 0 1 8 8V${y + 32}Z`, fill });
                    add('text', { x: left + 10, y: y + 24, 'font-size': 20, 'font-family': TITLE_FONT, fill: ink }, shorten(x.name, W - 20 - (lives ? 42 : 0), 20, 400, TITLE_FONT));
                    if (lives) add('text', { x: left + W - 10, y: y + 22, 'font-size': 14, 'font-weight': 700, 'text-anchor': 'end', fill: ink }, `♥ ${lives}`);
                    if (!under.length) add('text', { x: left + 12, y: y + 53, 'font-size': 12, fill: '#94a3b8' }, x.name === state.champion ? 'Winner' : 'Nobody under them');
                    under.forEach((n, k) => {
                        const c = colourOf(n)[0];
                        add('rect', { x: left + 10, y: y + 40 + k * 24, width: 4, height: 18, rx: 2, fill: c });
                        add('text', { x: left + 20, y: y + 54 + k * 24, 'font-size': 13, 'font-weight': 600, fill: '#f1f5f9' }, shorten(n, W - 32, 13, 600));
                    });
                });
                y += Math.max(...row.map(heightOf)) + GAP;
            }
            finish(svg, add, y, width, foot);
            return svg;

            // A staircase from the first match at the bottom to the top seed
            function gauntletPicture() {
                const n = state.plan.length, H = 24, STEP = Math.min(44, 560 / Math.max(1, n - 1)), UP = 2 * H + 22, W = Math.min(260, Math.max(170, ...names.map(x => Math.ceil(textWidth(x, 13, 600)) + 74))), width = Math.max(320, 2 * M + W + (n - 1) * STEP, titleW), foot = room(width), low = top + 14 + (n - 1) * UP, height = low + 2 * H + 24 + (foot.length ? 8 + foot.length * 16 : 0);
                const { svg, add } = startPicture(width, height, `${CHALLENGES[d.type]} of ${plural(names.length, 'player')}`, title, caption);
                state.plan.forEach((m, k) => {
                    const x = M + k * STEP, y = low - k * UP, last = k === n - 1, colour = last && (d.type === 'gauntlet' || state.champion) ? '#F6C927' : '#64748b';
                    if (!last) add('path', { d: `M${x + W - 14} ${y}V${y - 22}`, fill: 'none', stroke: colour, 'stroke-width': 1.5 });
                    [m.high, m.low].forEach((name, i) => {
                        const won = m.winner && m.winner === name, by = y + i * H, side = i === (m.flip ? 1 : 0) ? 1 : 0;
                        add('rect', { x, y: by, width: W, height: H, rx: 4, fill: name ? '#1e293b' : '#0f172a', stroke: colour });
                        if (!name) return;
                        add('text', { x: x + 10, y: by + 16, 'font-size': 13, 'font-weight': 600, fill: m.winner && !won ? '#94a3b8' : '#f1f5f9' }, shorten(name, W - 74, 13, 600));
                        if (state.players.get(name).seed) add('text', { x: x + W - 40, y: by + 16, 'font-size': 10, 'text-anchor': 'end', fill: '#94a3b8' }, `[${state.players.get(name).seed}]`);
                        if (m.r) add('text', { x: x + W - 8, y: by + 17, 'font-size': 14, 'font-weight': 700, 'text-anchor': 'end', fill: won ? '#fde047' : '#94a3b8' }, scorePart(m.r, side));
                    });
                });
                finish(svg, add, low + 2 * H + 10, width, foot);
                return svg;
            }
            // The gym leaders down the side and the players across the top. A box has the wins and losses of that player at that gym.
            function gymPicture() {
                const { leaders, table } = state, CELL = 42, H = 34, long = Math.min(150, Math.max(...table.map(x => textWidth(x.name, 13, 600)))), up = Math.ceil(long * 0.72) + 14, over = Math.ceil(long * 0.72) + 10, tag = g => g.gym ? shorten(g.gym, 160, 11) : '';
                const nameW = Math.ceil(Math.min(180, Math.max(60, ...leaders.map(g => Math.max(textWidth(g.name, 14, 600), textWidth(tag(g), 11)))))) + 16, left = M + nameW + 52, foot = [...wrapText(`Each box has the wins and losses of the player above it at that gym. Green: badge earned.`, Math.max(320, left + table.length * CELL + over) - 2 * M, 12), ...room(Math.max(320, left + table.length * CELL + over))];
                const width = Math.max(320, left + table.length * CELL + over, titleW), y0 = top + up, height = y0 + (leaders.length + 2) * H + 14 + foot.length * 16 + 12, record = x => `${x.won}–${x.lost}`;
                const { svg, add } = startPicture(width, height, `${plural(leaders.length, 'gym leader')} and ${plural(table.length, 'player')}`, title, caption);
                const mid = i => left + i * CELL + CELL / 2, text = (x, y, t, more) => add('text', { x, y, 'font-size': 13, 'text-anchor': 'middle', fill: '#cbd5e1', ...more }, t);
                text(M + nameW + 24, y0 - 8, 'W–L', { 'font-size': 12, fill: '#94a3b8' });
                table.forEach((x, i) => text(mid(i) - 2, y0 - 8, shorten(x.name, 150, 13, 600), { 'text-anchor': 'start', 'font-weight': 600, transform: `rotate(-46 ${mid(i) - 2} ${y0 - 8})`, fill: x.out ? '#94a3b8' : x.finished ? '#fde047' : '#f1f5f9', ...(x.out ? { 'text-decoration': 'line-through' } : {}) }));
                leaders.forEach((g, r) => {
                    const y = y0 + r * H, [fill] = GROUP_COLOURS[r % GROUP_COLOURS.length];
                    add('rect', { x: M, y, width: left + table.length * CELL - M, height: H - 2, rx: 4, fill: '#1e293b' });
                    add('rect', { x: M, y, width: 5, height: H - 2, rx: 2, fill });
                    add('text', { x: M + 12, y: y + (g.gym ? 14 : 21), 'font-size': 14, 'font-weight': 600, fill: g.out ? '#94a3b8' : '#f1f5f9', ...(g.out ? { 'text-decoration': 'line-through' } : {}) }, shorten(g.name, nameW - 14, 14, 600));
                    if (g.gym) add('text', { x: M + 12, y: y + 27, 'font-size': 11, fill: '#94a3b8' }, tag(g));
                    text(M + nameW + 24, y + 21, record(g), { 'font-weight': 700, fill: '#f1f5f9' });
                    table.forEach((x, i) => {
                        const met = x.met.get(g.name), badge = x.badges.includes(g.name);
                        add('rect', { x: left + i * CELL + 2, y: y + 3, width: CELL - 4, height: H - 8, rx: 4, fill: badge ? '#166534' : '#0f172a' });
                        if (met) text(mid(i), y + 21, `${met.won}–${met.lost}`, { 'font-weight': 600, fill: badge ? '#ffffff' : '#fca5a5' });
                    });
                });
                [['Badges', x => String(x.badges.length), { 'font-weight': 700, 'font-size': 15, fill: '#fde047' }], ['W–L', record, {}]].forEach(([label, value, more], k) => {
                    const y = y0 + (leaders.length + k) * H + 21;
                    add('text', { x: M + 12, y, 'font-size': 13, fill: '#94a3b8' }, label);
                    table.forEach((x, i) => text(mid(i), y, value(x), more));
                });
                finish(svg, add, y0 + (leaders.length + 2) * H, width, foot);
                return svg;
            }
        }

        // The post with the rules, the standings and everything that was played
        function challengeDoc(d, state = challengeState(d)) {
            const line = (label, value) => [{ b: `${label}:` }, ` ${value}`], blocks = [{ h: challengeName(d) }], total = parsePlayers(d.players).length;
            blocks.push({ lines: [...(d.event.community ? [line('Community', d.event.community)] : []), ...(d.event.tournament ? [line('Tournament', d.event.tournament)] : []), ...(d.author ? [line('Host', d.author)] : []), ...(OWN_NAME.includes(d.type) ? [] : [line('Type', d.type)]), line('Sets', firstTo(d.bestOf)), ...(state.leaders ? [line('Gym leaders', String(state.leaders.length))] : []), line('Players', String(total))] });
            blocks.push({ lines: [[{ b: 'Rules' }]] }, { list: 'ul', items: challengeRules(d).map(t => [t]) });
            if (state.champion) blocks.push({ lines: [line(d.type === 'gym' && !state.over ? 'First to finish' : 'Winner', state.champion)] });
            else if (state.over && !OWN_NAME.includes(d.type)) blocks.push({ lines: [['Nobody is left. The host decides who wins.']] });
            const record = x => x.tied ? `${x.won}–${x.tied}–${x.lost}` : `${x.won}–${x.lost}`, still = state.table.filter(x => !x.out), out = state.table.filter(x => x.out);
            if (d.type === 'king') {
                if (!state.champion) blocks.push({ lines: [line('Champion', state.king ? `${state.king}, ${state.run ? `${plural(state.run, 'defence')} in a row` : 'not defended yet'}` : 'nobody, the next battle decides it')] });
                blocks.push({ lines: [[{ b: 'Records' }]] }, { list: 'ol', items: still.map(x => [{ b: x.name }, `: ${record(x)}, ${plural(x.titles, 'title')}, ${plural(x.defences, 'defence')}${x.best > 1 ? `, at most ${x.best} in a row` : ''}`]) });
            } else if (isStairs(d)) {
                const shown = state.plan.filter(m => m.r || d.type === 'gauntlet');
                if (d.type === 'stay' && !state.champion) blocks.push({ lines: [line('On now', state.king ? `${state.king}${state.run ? `, ${plural(state.run, 'win')}${state.run > 1 ? ' in a row' : ''}` : ''}` : 'nobody, the first two who come forward play'), line('Still to come', state.waiting.join(', '))] });
                if (shown.length) blocks.push({ lines: [[{ b: 'The gauntlet' }]] }, { list: 'ol', items: shown.map(m => m.r ? [{ t: m.low, b: m.winner === m.low, s: m.winner !== m.low }, ` ${scoreFor(m.flip ? { ...m.r, win: 1 - m.r.win, a: m.r.b, b: m.r.a } : m.r, 0, '-')} `, { t: m.high, b: m.winner === m.high, s: m.winner !== m.high }] : [`${m.low || 'the winner'} vs ${m.high} (to be played)`]) });
            } else if (d.type === 'gym') {
                blocks.push({ lines: [[{ b: 'Gym leaders' }]] }, { list: 'ul', items: state.leaders.map(g => [{ t: g.name, b: 1, s: g.out }, `${g.gym ? ` (${g.gym})` : ''}: ${record(g)}${g.out ? ', closed' : ''}`]) });
                blocks.push({ lines: [[{ b: 'Players' }]] }, { list: 'ol', items: still.map(x => [{ b: x.name }, `: ${plural(x.badges.length, 'badge')} (${record(x)})${x.finished ? `, finished ${x.finished === 1 ? 'first' : `in place ${x.finished}`}` : ''}${x.badges.length ? `. Beat ${listed(x.badges)}` : ''}`]) });
            } else if (state.possession) {
                blocks.push({ lines: [[{ b: 'Where everyone stands' }]] }, { list: 'ul', items: still.filter(x => !x.over).map(x => [{ b: x.name }, `${x.lives ? ` (${plural(x.lives, 'extra life', 'extra lives')})` : ''}${state.held[x.name].length ? ` has ${listed(state.held[x.name])}` : state.champion ? '' : ', nobody under them'}`]) });
                if (state.final) blocks.push({ lines: [[{ b: 'Final:' }, ` ${state.final.top} vs ${state.final.under}. ${state.final.won ? 'The next win decides it.' : `${state.final.top} needs one win, ${state.final.under} needs two.`}`]] });
            } else blocks.push({ lines: [[{ b: 'Points' }]] }, { list: 'ol', items: still.map(x => [{ b: x.name }, `: ${x.points.toLocaleString('en-GB')} (${record(x)})`]) });
            if (out.length && !isStairs(d)) blocks.push({ lines: [[{ b: 'Out:' }, ' ', ...out.flatMap((x, i) => [...(i ? [', '] : []), { t: x.name, s: 1 }])]] });
            const waiting = [['Locked in', true], ['Waiting for an answer', false]];
            if (d.type !== 'gauntlet') for (const [title, locked] of waiting) { const list = d.pending.filter(x => x.locked === locked && !state.problem(x.a, x.b)); if (list.length) blocks.push({ lines: [[{ b: title }]] }, { list: 'ul', items: list.map(x => { const { battle } = challengeDeadlines(d, d.pending.indexOf(x)), at = arrangedFor(x.arranged, [x.a, x.b])?.at; return [locked ? `${x.a} vs ${x.b}` : `${x.a} challenges ${x.b}`, ...(at ? [', scheduled for ', { time: at }] : battle ? [', to be played by ', { time: battle }] : [])]; }) }); }
            if (d.events.length && (!isStairs(d) || d.events.some(e => e.out !== undefined || e.r.note))) blocks.push({ lines: [[{ b: 'So far' }]] }, { list: 'ol', items: state.steps.map(s => challengeLine(d, s)) });
            return blocks;
        }
        const challengeCounts = state => matchCounts(state.steps.filter(s => s.event.r && !s.problem).map(s => s.event.r));   // of everything that counts
        const challengeScore = r => r.a === null && r.b === null && !r.how ? r.win === 0 ? 'beat' : r.win === 1 ? 'lost to' : 'tied with' : scoreFor(r, 0, '-');
        // One thing that happened: who, the score, the points, and what came of it
        function challengeLine(d, { event: e, problem, said }) {
            const after = [...(problem ? [`does not count: ${problem.replace(/\.$/, '')}`] : said)].join(', '), note = (e.r ? e.r.note : e.note) || '';
            if (e.out !== undefined) return [`${e.out} dropped out`, ...(note ? [` (${note})`] : []), ...(after ? [`: ${after}`] : [])];
            const points = side => d.type === 'points' ? ` (${signedPoints(e.p[side])})` : '';
            return [{ t: e.a, b: e.r.win === 0 }, `${points(0)} ${challengeScore(e.r)} `, { t: e.b, b: e.r.win === 1 }, `${points(1)}${note ? ` (${note})` : ''}${after ? `: ${after}` : ''}`];
        }
