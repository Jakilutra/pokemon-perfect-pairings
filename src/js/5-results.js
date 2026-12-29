        function getOptions() {
            const format = document.getElementById('opt-format').value, apart = ['rr', 'swiss'].includes(format) ? '' : apartLetters(),
                swiss = format === 'swiss' ? swissOptions(parsePlayers(document.getElementById('gen-players').value), Number(document.getElementById('opt-rounds').value)) : undefined;
            return {
                version: apart || ['double', 'swiss'].includes(format) ? VERSION : drawVersion, swiss,
                apart, format, rules: announced.text, rulesHash: announced.hash,
                groups: Number(document.getElementById('opt-groups').value),
                groupMax: Number(document.getElementById('opt-group-max').value),
                pad: ['double', 'swiss'].includes(format) || document.getElementById('opt-pad').checked,
                reset: document.getElementById('opt-reset').checked,   // double elimination: a second set in the grand final if the player from the losers bracket wins the first
                byeCap: document.getElementById('opt-bye-cap').value,
                fcfs: Number(document.getElementById('opt-fcfs').value),
                at: document.getElementById('opt-at').checked,
                tags: document.getElementById('opt-tags').checked
            };
        }
        let regenQuiet = false;

        // "[1] Adam vs Derrick [4]": the first player's slot number goes before the name, the second's after it.
        // Optional "@" goes before player names (never byes), inside the round brackets: (@Sam vs Max)
        // In a post ('post'), names that would turn into Discord's @everyone or @here go without it
        const PINGS_ALL = /^(?:everyone|here)\b/i;
        const atSign = (name, at) => at && !isBye(name) && !name.startsWith('@') && !(at === 'post' && PINGS_ALL.test(name)) ? '@' : '';
        function formatMatch(p1, p2, r1, r2, tags = true, wrap = true, at = false) {
            const nm = n => {
                const a = atSign(n, at);
                return wrap && needsWrap(n) ? `(${a}${n})` : `${a}${n}`;
            };
            return `${tags ? `[${r1}] ` : ''}${nm(p1)} vs ${nm(p2)}${tags ? ` [${r2}]` : ''}`;
        }

        function canon(line) {
            return line.replace(/ vs\.? /gi, ' vs ');
        }

        // Two halves meeting at the final. Drawn with its own dark colours so it looks the same on screen and as a PNG.
        function renderBracket(pairs, opts, event = {}, caption = []) {
            const view = document.getElementById('bracket-view');
            const show = !isRanked(opts) && opts.pad !== false && pairs.length > 0;
            document.getElementById('bracket-section').classList.toggle('hidden', !show);
            view.replaceChildren(...(show ? [bracketPicture(pairs, opts, event, caption).svg] : []));
        }

        // Without results only byes are known in advance: whoever has one is already in round two. Also returns where each match is, to click on.
        function bracketPicture(pairs, opts, event, caption, results = {}, log = []) {
            const kind = bracketKind(opts) || true, two = isTwoLives(kind), played = bracketRounds(pairs, results, kind, log), hits = [];
            const scoreOf = (m, side) => m.result ? scorePart(m.result, side) : '', scores = played.flat().flatMap(m => [scoreOf(m, 0), scoreOf(m, 1)]).filter(Boolean);
            const scoreRoom = scores.length ? Math.ceil(Math.max(14, ...scores.map(t => textWidth(t, 14, 700)))) + 10 : 0;
            const size = pairs.length * 2, rounds = Math.round(Math.log2(size)), cols = rounds * 2 - 1;
            const slot = (name, rank) => ({ name: atSign(name, opts.at && 'post') + name,
                rank: opts.tags !== false && !isBye(name) ? rank : null, bye: isBye(name) });
            const slots = new Map(pairs.flatMap(([a, b, ra, rb]) => [[a, slot(a, ra)], [b, slot(b, rb)]]));
            // The two sides of a match, with the score of each if it has a result
            const entriesOf = m => m.ids.map((id, side) => id === null ? null : { ...slots.get(id), ...(m.sides[side] === id ? {} : slot(m.sides[side], slots.get(id).rank)), ...(m.result ? { won: m.side === side, score: scoreOf(m, side) } : {}) });
            const tagRoom = opts.tags === false ? 0 : textWidth(`[${size}]`, 10) + 8;
            const W = Math.ceil(Math.min(240, Math.max(128, ...[...slots.values(), ...log.filter(e => e.in).map(e => slot(e.in, null))].map(x => textWidth(x.name, 13, 600) + tagRoom + scoreRoom + 20)))), G = 28, H = 24, unit = 62, M = 16, top = 62 + caption.length * 15 + 28;
            const half = Math.max(1, size / 4) * unit, columns = two ? played.at(-1)[0].part === 'S' ? cols + 1 : cols : cols, gap = 58;   // gap: between the two brackets of a double elimination
            const width = Math.max(460, M * 2 + columns * W + (columns - 1) * G), height = two ? top + size * unit * 0.75 + gap + M : top + Math.max(half, unit * 2) + M;
            const mid = top + (height - top - M) / 2, left = (width - columns * W - (columns - 1) * G) / 2;
            const { svg, add } = startPicture(width, height, `Bracket for ${size} slots`, eventTitle(event, 'Bracket'), caption);
            // Each quarter of the bracket has a colour, so a path to the final is easy to follow
            const quarter = (side, r, i) => rounds > 2 && r < rounds - 2 ? GROUP_COLOURS[side * 2 + (i >= (size >> (r + 3)) ? 1 : 0)][0] : '#64748b';
            const label = r => bracketRoundName(r, size >> (r + 1));
            const box = (x, y, entry, colour = '#475569') => {   // y is the middle of the slot
                add('rect', { x, y: y - H / 2, width: W, height: H, rx: 4, fill: entry && !entry.bye ? '#1e293b' : '#0f172a', stroke: colour });
                if (entry && !entry.bye) add('rect', { x, y: y - H / 2, width: 4, height: H, rx: 2, fill: colour });
                if (!entry) return;
                add('text', { x: x + 11, y: y + 4, 'font-size': 13, 'font-weight': entry.bye ? 400 : 600, fill: entry.bye || entry.won === false ? '#94a3b8' : '#f1f5f9' }, shorten(entry.name, W - 19 - (entry.rank ? tagRoom : 0) - scoreRoom, 13, 600)).append(
                    Object.assign(document.createElementNS(SVG_NS, 'title'), { textContent: entry.name }));
                if (entry.rank) add('text', { x: x + W - 8 - scoreRoom, y: y + 4, 'font-size': 10, 'text-anchor': 'end', fill: '#94a3b8' }, `[${entry.rank}]`);
                if (entry.score) add('text', { x: x + W - 8, y: y + 5, 'font-size': 14, 'font-weight': 700, 'text-anchor': 'end', fill: entry.won ? '#fde047' : '#94a3b8' }, entry.score);
            };
            const champion = (x, y, name, room) => { if (name) add('text', { x, y, 'font-size': 26, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: '#F6C927' }, shorten(name, room, 26, 400, TITLE_FONT)); };
            const line = (x1, y1, x2, y2, stroke) => add('path', { d: `M${x1} ${y1}H${(x1 + x2) / 2}V${y2}H${x2}`, fill: 'none', stroke, 'stroke-width': 1.5 });
            const colX = c => left + c * (W + G);
            const head = (c, text) => add('text', { x: colX(c) + W / 2, y: top - 12, 'font-size': 18, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: '#e2e8f0' }, text);
            if (two) { drawTwoBrackets(); return { svg, hits }; }
            const centre = (r, i) => mid - half / 2 + (i + 0.5) * unit * 2 ** r;
            for (const side of [0, 1]) {
                for (let r = 0; r < rounds - 1; r++) {
                    const col = side ? cols - 1 - r : r, count = size >> (r + 2);
                    head(col, label(r));
                    for (let i = 0; i < count; i++) {
                        const n = side * count + i, y = centre(r, i);
                        const m = played[r][n], entries = entriesOf(m);
                        hits.push({ m, x: colX(col), y: y - H, width: W, height: H * 2 });
                        const colour = quarter(side, r, i);
                        box(colX(col), y - H / 2, entries[0], colour);
                        box(colX(col), y + H / 2, entries[1], colour);
                        const last = r === rounds - 2;
                        const py = last ? mid + (side ? H / 2 : -H / 2) : centre(r + 1, i >> 1) + (i % 2 ? H / 2 : -H / 2);
                        const next = side ? col - 1 : col + 1;
                        line(colX(col) + (side ? 0 : W), y, colX(next) + (side ? W : 0), py, colour);
                    }
                }
            }
            const c = rounds - 1;
            head(c, 'Final');
            const final = played[rounds - 1][0], finalists = entriesOf(final);
            hits.push({ m: final, x: colX(c), y: mid - H, width: W, height: H * 2 });
            box(colX(c), mid - H / 2, finalists[0], '#F6C927');
            box(colX(c), mid + H / 2, finalists[1], '#F6C927');
            champion(colX(c) + W / 2, mid - H - 12, final.winner, W + G * 2);
            return { svg, hits };

            // Double elimination: the winners bracket above the losers bracket, both from left to right, and then the grand final. Matches are numbered in the order of play,
            // so that a place in the losers bracket can say whose loser comes there.
            function drawTwoBrackets() {
                const number = new Map(played.flat().filter(m => !m.bye).map((m, i) => [m.key, i + 1])), low = top + size / 2 * unit + gap;
                const empty = m => m.ids.every(id => id !== null && isBye(id));
                // Follows a place back past the byes, to the match that decides who comes there
                const comes = ([r, i, lost]) => { const m = played[r][i]; return m.bye ? comes(m.sources[isBye(m.ids[0] ?? '') ? 1 : 0]) : lost ? `Loser of ${number.get(m.key)}` : ''; };
                const where = m => {
                    const r = m.round - 1, i = Number(m.key.split('.')[1]) - 1, before = played.slice(0, r).filter(x => x[0].part === m.part).length, last = 2 * (rounds - 1);
                    if (m.part === 'W') return { col: Math.max(0, 2 * before - 1), y: top + (i + 0.5) * unit * 2 ** before };
                    if (m.part === 'L') return { col: before, y: low + (i + 0.5) * unit * 2 ** (before >> 1) };
                    return { col: last + (m.part === 'S' ? 1 : 0), y: (top + low + size / 4 * unit + size / 4 * unit) / 2 };
                };
                for (const matches of played) {
                    const { col } = where(matches[0]), { part } = matches[0], up = part === 'W' ? top : part === 'L' ? low : where(matches[0]).y - H;
                    if (matches.every(empty)) continue;
                    add('text', { x: colX(col) + W / 2, y: up - (part === 'W' || part === 'L' ? 12 : 16), 'font-size': 18, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: '#e2e8f0' }, part === 'S' ? 'Second set' : matches[0].title);
                    matches.forEach((m, i) => {
                        if (empty(m)) return;
                        const { y } = where(m), x = colX(col), final = part === 'F' || part === 'S', colour = final ? '#F6C927' : part === 'W' && matches.length >= 4 ? GROUP_COLOURS[Math.floor(i * 4 / matches.length)][0] : '#64748b';
                        const unneeded = part === 'S' && m.skip && played.at(-2)[0].side === 0;   // the first set settled it
                        entriesOf(m).forEach((entry, side) => box(x, y + (side ? H / 2 : -H / 2), entry ? entry.bye && part === 'L' ? { name: 'bye', bye: true } : entry : m.sources && part !== 'S' && comes(m.sources[side]) ? { name: comes(m.sources[side]), bye: true } : unneeded ? { name: 'Not needed', bye: true } : null, colour));
                        if (number.has(m.key)) add('text', { x: x + 1, y: y - H - 4, 'font-size': 10, fill: '#94a3b8' }, String(number.get(m.key)));
                        hits.push({ m, x, y: y - H, width: W, height: H * 2 });
                        // Lines from the matches whose winner comes here
                        (part === 'S' ? [] : m.sources || []).forEach(([r, n, lost], side) => {
                            const from = played[r][n];
                            if (lost || empty(from)) return;
                            const at = where(from), end = y + (side ? H / 2 : -H / 2);
                            line(colX(at.col) + W, at.y, x, end, from.part === 'W' && played[r].length >= 4 ? GROUP_COLOURS[Math.floor(n * 4 / played[r].length)][0] : '#64748b');
                        });
                    });
                }
                const last = where(played.at(-1)[0]);
                champion(colX(last.col) + W / 2 - (played.at(-1)[0].part === 'S' ? (W + G) / 2 : 0), last.y + H + 34, bracketWinner(played), W * 2);
            }
        }

        function showBoxes(pairs, opts = {}) {
            const tags = opts.tags !== false && !isSwiss(opts), pad = opts.pad !== false;
            const wrap = document.getElementById('pair-boxes');
            wrap.replaceChildren(...pairs.map(([p1, p2, r1, r2], idx) => {
                const row = document.createElement('div');
                row.className = 'contents text-sm';
                const num = document.createElement('span');
                num.className = 'text-xs text-slate-500 dark:text-slate-400 text-right';
                num.textContent = idx + 1;
                row.append(num);
                [[p1, r1], [p2, r2]].forEach(([name, rank], i) => {
                    if (i) {
                        const vs = document.createElement('span');
                        vs.className = 'text-slate-500 dark:text-slate-400';
                        vs.textContent = 'vs';
                        row.append(vs);
                    }
                    const box = document.createElement('span');
                    box.className = 'min-w-0 flex items-baseline gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800';
                    const text = document.createElement('span');
                    text.className = 'font-semibold break-words min-w-0';
                    text.textContent = name;
                    if (tags) {
                        const seed = document.createElement('span');
                        seed.className = 'text-xs text-slate-500 dark:text-slate-400 shrink-0' + (i ? ' ml-auto' : '');
                        seed.textContent = `[${rank}]`;
                        if (i) box.append(text, seed); else box.append(seed, text);
                    } else {
                        box.append(text);
                    }
                    row.append(box);
                });
                return row;
            }));
            document.getElementById('pair-note').textContent = isSwiss(opts) ? `Listed from the most points down.${opts.bye ? ` ${opts.bye} has the bye, which counts as a win.` : ''}${opts.rematches ? ` ${plural(opts.rematches, 'rematch', 'rematches')} could not be avoided.` : ''} Enter the results on the Results tab, and set up the next round from there.` : 'Row numbers are matches. ' + (tags ? '[n] is the slot in the seed order, where [1] is the top seed. ' : '') +
                (pad ? `Winners of rows 1 and 2 meet, then rows 3 and 4, and so on.${isDouble(opts) ? ' Whoever loses goes on in the losers bracket, and is out after losing there.' : ''}`
                     : 'Players are paired first against last, second against second-last, and so on. There is no bracket beyond this round.');
        }

        let lastDraw = null;
        const drandUrl = round => `https://api.drand.sh/${DRAND_CHAIN}/public/${round}`;
        const pageUrl = () => location.protocol.startsWith('http') ? location.origin + location.pathname : '';

