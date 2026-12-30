
        // ============================================================
        // OPEN CHALLENGE: a format without pairings. Players challenge whoever they like, so nothing is drawn and there is nothing to verify.
        // ============================================================
        // An entry in History with an id like "open-1767000000000-4f2a":
        //   type     'possession' or 'points';  auto: a challenge is locked in at once, instead of when it is accepted
        //   start, limit   the points that everybody starts with, and the points at which somebody is out
        //   pending  challenges without a result: {a: who asked, b: the other, locked, at}
        //   events   what happened, in order. A battle: {a, b, r: the result as in a bracket, p: the points that both gained or lost}. Somebody who drops out: {out, at, note}.
        // Where everybody stands is always worked out again from the events, so an earlier result can be corrected.
        const isOpenChallenge = d => /^open-\d{1,15}-[0-9a-f]{4}$/.test(d?.id ?? '');
        const MAX_CHALLENGERS = 200, MAX_POINTS = 1e6;
        const cleanPoints = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_POINTS ? Math.round(v * 100) / 100 : null;
        const signedPoints = n => n > 0 ? `+${n.toLocaleString('en-GB')}` : n < 0 ? `−${Math.abs(n).toLocaleString('en-GB')}` : '0';
        function cleanChallenge(d) {
            const text = (v, max) => typeof v === 'string' ? v.slice(0, max) : '', time = v => Number.isSafeInteger(v) && v > 0 && v < 8e15 ? v : Date.now(), list = (v, max) => (Array.isArray(v) ? v : []).slice(0, max).filter(x => x && typeof x === 'object');
            if (typeof d.players !== 'string' || d.players.length > 1e5) return null;
            const names = parsePlayers(d.players), known = new Set(names), two = x => known.has(x.a) && known.has(x.b) && x.a !== x.b, event = d.event || {}, start = cleanPoints(d.start) ?? 100, limit = cleanPoints(d.limit) ?? 0;
            if (names.length < 2 || names.length > MAX_CHALLENGERS || findDuplicateNames(names, [], true).length || limit >= start) return null;
            const type = d.type === 'points' ? 'points' : 'possession';
            return { id: d.id, format: 'open', type, auto: d.auto === true, start, limit, name: text(d.name, 200), created: time(d.created), updated: time(d.updated), author: text(d.author, 200), players: d.players, bestOf: BEST_OF.includes(d.bestOf) ? d.bestOf : 3,
                event: { community: cleanLabel(text(event.community, 200)), tournament: cleanLabel(text(event.tournament, 200)), round: '' },
                pending: list(d.pending, 5000).filter(two).map(x => ({ a: x.a, b: x.b, locked: x.locked === true, at: unixTime(x.at) })),
                events: list(d.events, 1e4).map(x => {
                    if (known.has(x.out)) return { out: x.out, at: unixTime(x.at), note: cleanLabel(text(x.note, 300)) };
                    const r = two(x) ? cleanResult(x.r) : null, p = Array.isArray(x.p) ? x.p.map(cleanPoints) : [];
                    return r && r.how !== 'D' && (r.win !== null || type === 'points') ? { a: x.a, b: x.b, r, p: [p[0] ?? 0, p[1] ?? 0] } : null;
                }).filter(Boolean),
                // What every entry in History has
                ts: '', seeded: '', seed: '', from: '', results: {}, log: [], rules: '', rulesHash: '', verified: false, unchecked: false };
        }

        // Where everybody stands. players: {name, out, place, won, tied, lost, points, over: whose possession they are in or null, lives: extra lives}.
        // final: {top, under, won: sets that the one under has won}. steps: for every event what came of it, or why it does not count.
        function challengeState(d) {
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
            const table = [...all].sort((p, q) => p.out - q.out || (p.out ? p.place - q.place : (q.name === champion) - (p.name === champion) || rank(q) - rank(p)));
            return { possession, players, table, held: held_, final, champion, over: alive().length < 2, left: alive().length, steps, problem };
        }

        // The rules in the words of a post
        function challengeRules(d) {
            const lock = d.auto ? 'A challenge is locked in at once.' : 'A challenge is locked in once it is accepted.';
            return d.type === 'points'
                ? [`Challenge anyone who is still in. ${lock}`, `Everyone starts with ${d.start.toLocaleString('en-GB')} points, and every battle trades some.`, `Whoever falls to ${d.limit.toLocaleString('en-GB')} or below is out.`, 'The last one left wins.']
                : [`Challenge anyone who is not on your side. ${lock}`, 'Whoever loses goes under the winner, with everyone they had themselves.', 'Those who are under someone battle for them: whoever they beat goes under the same player.', 'A loss while you are under someone puts you out.',
                    'Whoever has all the others gets an extra life, and the others go free. An extra life takes the place of one loss.', 'When two are left and one is under the other, it is the final: the one under needs to win twice, the other once.'];
        }

        // The picture: a card for everyone who is free, with whoever is under them, or the table of points
        function challengePicture(d, state = challengeState(d)) {
            const M = 16, title = eventTitle(d.event, 'Open challenge'), names = parsePlayers(d.players), out = state.table.filter(x => x.out).map(x => x.name), caption = [`Open challenge, ${d.type}`, state.champion ? `Winner: ${state.champion}` : `${state.left} of ${names.length} still in, ${plural(d.events.filter(e => e.out === undefined).length, 'battle')} played`];
            const colourOf = name => GROUP_COLOURS[names.indexOf(name) % GROUP_COLOURS.length], top = 62 + caption.length * 15;
            const finish = (svg, add, y, width, lines) => lines.forEach((line, i) => add('text', { x: M, y: y + 14 + i * 16, 'font-size': 12, fill: '#94a3b8' }, line));
            const room = n => out.length ? wrapText(`Out: ${out.join(', ')}`, n - 2 * M, 12) : [];
            if (!state.possession) {
                const rows = state.table, nameW = Math.min(240, Math.max(90, ...rows.map(x => Math.ceil(textWidth(x.name, 14, 600)) + 12))), ties = rows.some(x => x.tied), width = Math.max(300, 2 * M + 44 + nameW + 140, Math.min(640, 2 * M + 1 + Math.ceil(textWidth(title, 30, 400, TITLE_FONT)))), H = 30, height = top + 26 + rows.length * H + 20;
                const { svg, add } = startPicture(width, height, `Points of ${plural(rows.length, 'player')}`, title, caption);
                [['Player', M + 44, 'start'], [ties ? 'W–T–L' : 'W–L', width - M - 82, 'end'], ['Points', width - M - 12, 'end']].forEach(([t, x, anchor]) => add('text', { x, y: top + 16, 'font-size': 12, 'text-anchor': anchor, fill: '#94a3b8' }, t));
                rows.forEach((x, i) => {
                    const y = top + 26 + i * H, dim = x.out ? '#94a3b8' : '#f1f5f9';
                    if (i % 2 === 0) add('rect', { x: M, y, width: width - 2 * M, height: H, rx: 4, fill: '#1e293b' });
                    add('text', { x: M + 30, y: y + 20, 'font-size': 13, 'text-anchor': 'end', fill: '#94a3b8' }, x.out ? '–' : String(rows.findIndex(z => !z.out && z.points === x.points) + 1));
                    add('text', { x: M + 44, y: y + 20, 'font-size': 14, 'font-weight': 600, fill: dim, ...(x.out ? { 'text-decoration': 'line-through' } : {}) }, shorten(x.name, nameW, 14, 600));
                    add('text', { x: width - M - 82, y: y + 20, 'font-size': 13, 'text-anchor': 'end', fill: '#cbd5e1' }, ties ? `${x.won}–${x.tied}–${x.lost}` : `${x.won}–${x.lost}`);
                    add('text', { x: width - M - 12, y: y + 20, 'font-size': 14, 'font-weight': 700, 'text-anchor': 'end', fill: x.name === state.champion ? '#fde047' : dim }, x.points.toLocaleString('en-GB'));
                });
                return svg;
            }
            const free = state.table.filter(x => !x.out && !x.over), W = Math.min(260, Math.max(170, ...names.map(n => Math.ceil(textWidth(n, 18, 600)) + 74))), GAP = 14, heightOf = x => 38 + Math.max(1, state.held[x.name].length) * 24 + 10;
            const cols = Math.min(free.length, Math.max(1, Math.round(Math.sqrt(free.length * 1.3)))), rows = [];
            for (let i = 0; i < free.length; i += cols) rows.push(free.slice(i, i + cols));
            const width = Math.max(320, 2 * M + cols * W + (cols - 1) * GAP, Math.min(640, 2 * M + 1 + Math.ceil(textWidth(title, 30, 400, TITLE_FONT)))), foot = room(width), tall = rows.reduce((n, r) => n + Math.max(...r.map(heightOf)) + GAP, 0), height = top + tall + (foot.length ? 10 + foot.length * 16 : 0) + 14;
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
        }

        // The post with the rules, the standings and everything that was played
        function challengeDoc(d, state = challengeState(d)) {
            const line = (label, value) => [{ b: `${label}:` }, ` ${value}`], blocks = [{ h: 'Open challenge' }], total = parsePlayers(d.players).length;
            blocks.push({ lines: [...(d.event.community ? [line('Community', d.event.community)] : []), ...(d.event.tournament ? [line('Tournament', d.event.tournament)] : []), ...(d.author ? [line('Host', d.author)] : []), line('Type', d.type), line('Sets', firstTo(d.bestOf)), line('Players', String(total))] });
            blocks.push({ lines: [[{ b: 'Rules' }]] }, { list: 'ul', items: challengeRules(d).map(t => [t]) });
            if (state.champion) blocks.push({ lines: [line('Winner', state.champion)] });
            else if (state.over) blocks.push({ lines: [['Nobody is left. The host decides who wins.']] });
            const record = x => x.tied ? `${x.won}–${x.tied}–${x.lost}` : `${x.won}–${x.lost}`, still = state.table.filter(x => !x.out), out = state.table.filter(x => x.out);
            if (state.possession) {
                blocks.push({ lines: [[{ b: 'Where everyone stands' }]] }, { list: 'ul', items: still.filter(x => !x.over).map(x => [{ b: x.name }, `${x.lives ? ` (${plural(x.lives, 'extra life', 'extra lives')})` : ''}${state.held[x.name].length ? ` has ${listed(state.held[x.name])}` : state.champion ? '' : ', nobody under them'}`]) });
                if (state.final) blocks.push({ lines: [[{ b: 'Final:' }, ` ${state.final.top} vs ${state.final.under}. ${state.final.won ? 'The next win decides it.' : `${state.final.top} needs one win, ${state.final.under} needs two.`}`]] });
            } else blocks.push({ lines: [[{ b: 'Points' }]] }, { list: 'ol', items: still.map(x => [{ b: x.name }, `: ${x.points.toLocaleString('en-GB')} (${record(x)})`]) });
            if (out.length) blocks.push({ lines: [[{ b: 'Out:' }, ' ', ...out.flatMap((x, i) => [...(i ? [', '] : []), { t: x.name, s: 1 }])]] });
            const waiting = [['Locked in', true], ['Waiting for an answer', false]];
            for (const [title, locked] of waiting) { const list = d.pending.filter(x => x.locked === locked && !state.problem(x.a, x.b)); if (list.length) blocks.push({ lines: [[{ b: title }]] }, { list: 'ul', items: list.map(x => [locked ? `${x.a} vs ${x.b}` : `${x.a} challenges ${x.b}`]) }); }
            if (d.events.length) blocks.push({ lines: [[{ b: 'So far' }]] }, { list: 'ol', items: state.steps.map(s => challengeLine(d, s)) });
            return blocks;
        }
        const challengeScore = r => r.a === null && r.b === null && !r.how ? r.win === 0 ? 'beat' : r.win === 1 ? 'lost to' : 'tied with' : scoreFor(r, 0, '-');
        // One thing that happened: who, the score, the points, and what came of it
        function challengeLine(d, { event: e, problem, said }) {
            const after = [...(problem ? [`does not count: ${problem.replace(/\.$/, '')}`] : said)].join(', '), note = (e.r ? e.r.note : e.note) || '';
            if (e.out !== undefined) return [`${e.out} dropped out`, ...(note ? [` (${note})`] : []), ...(after ? [`: ${after}`] : [])];
            const points = side => d.type === 'points' ? ` (${signedPoints(e.p[side])})` : '';
            return [{ t: e.a, b: e.r.win === 0 }, `${points(0)} ${challengeScore(e.r)} `, { t: e.b, b: e.r.win === 1 }, `${points(1)}${note ? ` (${note})` : ''}${after ? `: ${after}` : ''}`];
        }
