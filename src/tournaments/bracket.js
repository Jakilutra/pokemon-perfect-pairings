        // ============================================================
        // THE BRACKET OF A PAST TOURNAMENT, drawn from the scores in its post
        // ============================================================
        // Lines such as "[0.0] [1] Ann 3-1 Bob [8]" are enough. Who meets whom next comes from the names, so the rounds need no names of their own.
        const PAST_SIDE = '(?:\\*[A-Za-z]{0,2}[²³]?\\d{0,3}|\\d{1,3})';
        const PAST_LINE = new RegExp(`^(\\s*(?:\\[\\d+\\.\\d+\\]\\s*)?(?:(\\p{L}[\\p{L}\\d .'–-]{1,40}):\\s*)?(?:\\[(\\d+(?:→\\d+)*)\\]\\s*)?)(\\S.*?)\\s+(${PAST_SIDE})(?:\\s?[-–]\\s?\\d{1,3})?\\s?[-–]\\s?(${PAST_SIDE})\\s+(\\S.*)$`, 'u');

        // The lines of a post as plain text, with a mark for each letter: 1 bold, 2 struck through
        function markedLines(text) {
            const forum = isForum(text), BOLD = '\u0001', OUT = '\u0002', END = { [BOLD]: '\u0003', [OUT]: '\u0004' };
            let t = text.replace(/\r\n?/g, '\n').replace(/[\u0001-\u0004]/g, '');
            if (forum) t = t.replace(/\[table\b[^]*?\[\/table\]/gi, '\n').replace(/\[(img|attach)\b[^\]]*\][^[]*\[\/\1\]/gi, '').replace(/\[spoiler(?:=([^\]]*))?\]/gi, (_, name) => `\n${(name || '').replace(/^['"]|['"]$/g, '')}\n`).replace(/\[\/?(?:spoiler|heading|list|quote|center)\b[^\]]*\]|\[\*\]/gi, '\n')
                .replace(/\[b\]/gi, BOLD).replace(/\[\/b\]/gi, END[BOLD]).replace(/\[s\]/gi, OUT).replace(/\[\/s\]/gi, END[OUT]).replace(/\[\/?(?:i|u|icode|code|size|color|font|left|right|indent|user|url|ispoiler|date|hr)\b[^\]]*\]/gi, '').replace(/\u200B/g, '');
            else t = t.replace(/\|\|/g, '').replace(/^[ \t]*(?:> ?|[-*•] |\d+\. |#{1,3} )+/gm, '').replace(/<a?(:\w+:)\d+>/g, '$1').replace(/:[A-Za-z]\w+:/g, '').replace(/`/g, '');
            return t.split('\n').map(line => {
                let plain = '', on = 0; const marks = [];
                for (let i = 0; i < line.length; i++) {
                    const c = line[i], two = line.slice(i, i + 2);
                    if (c === BOLD) on |= 1; else if (c === OUT) on |= 2; else if (c === END[BOLD]) on &= ~1; else if (c === END[OUT]) on &= ~2;
                    else if (!forum && (two === '**' || two === '~~' || two === '__')) { on ^= { '**': 1, '~~': 2, __: 0 }[two]; i++; }
                    else { if (!forum && c === '\\' && /[^\sA-Za-z0-9]/.test(line[i + 1] || ' ')) i++; plain += line[i]; marks.push(on); }
                }
                return { plain, marks };
            });
        }
        const PAST_BYE = /^~?bye\b/i, tidyName = s => s.trim().replace(/^\((.+)\)\s*bye$/i, '$1').replace(/^\((.+)\)$/, '$1').replace(/^@/, '').trim();
        function pastMatches(text) {
            const found = []; let part = '';
            for (const { plain, marks } of markedLines(text)) {
                const m = plain.length < 600 && plain.match(PAST_LINE);
                if (!m) { const t = plain.trim(); if (t && t.length < 60 && !/^\[/.test(t)) part = t; continue; }
                const [, before, label = '', tagA = '', a, sa, sb, rest] = m, tail = rest.match(/^(.+?)\s*\[(\d+(?:→\d+)*)\]/), b = tail ? tail[1] : rest.replace(/^(.+?)\s+\(.*$/, '$1'), from = plain.length - rest.length;
                // Most of a name has to be in bold or struck through for that to count
                const has = (bit, at, n) => { const some = marks.slice(at, at + n); return some.filter(x => x & bit).length > n / 2; }, A = [1, 2].map(bit => has(bit, before.length, a.length)), B = [1, 2].map(bit => has(bit, from, b.length)), num = s => s[0] === '*' ? Infinity : Number(s);
                const win = A[1] !== B[1] ? (A[1] ? 1 : 0) : A[0] !== B[0] ? (A[0] ? 0 : 1) : num(sa) === num(sb) ? -1 : num(sa) > num(sb) ? 0 : 1, names = [a, b].map(tidyName);
                if (names.some(n => !n || n.length > 60) || same(names[0]) === same(names[1])) continue;
                found.push({ names, keys: names.map(same), tags: [tagA, tail ? tail[2] : ''], scores: [sa, sb], win, third: /^(?:bronze|third|3rd)/i.test(label || part), sure: !!(/final|bronze|third|3rd|round/i.test(label) || tagA || tail || A[0] || A[1] || B[0] || B[1]) });
            }
            const some = found.some(m => m.sure) ? found.filter(m => m.sure) : found;
            // A post can have the same result twice
            return some.filter((m, i) => !some.slice(0, i).some(x => x.keys.join('\n') === m.keys.join('\n') && x.scores.join() === m.scores.join()));
        }

        // {final, third, rounds, champion}, or null if the matches are not those of one single elimination bracket. Each match gets "feeds": the matches its two players won before it.
        function pastBracket(text) {
            const matches = pastMatches(text);
            return matches.length < 2 || matches.length > 200 || matches.some(m => m.win < 0 || /^<@/.test(m.names[0]) || /^<@/.test(m.names[1])) ? null : growBracket(matches) || growBracket([...matches].reverse());
        }
        function growBracket(list) {
            const out = new Set(), won = new Map(), used = new Set(), all = []; let third = null;
            for (const x of list) {
                const m = { ...x, feeds: [null, null] }, gone = m.keys.filter(k => out.has(k)).length;
                if (m.third || gone === 2) { if (third) return null; third = m; continue; }
                if (gone) return null;   // somebody who had lost plays on
                m.keys.forEach((k, side) => { const f = won.get(k); if (f) { m.feeds[side] = f; used.add(f); } });
                if (!PAST_BYE.test(m.names[1 - m.win])) out.add(m.keys[1 - m.win]);
                won.set(m.keys[m.win], m); all.push(m);
            }
            // Somebody who came in later for a player who had won is known by the seed that was taken over
            for (const m of all) m.keys.forEach((_, side) => {
                const seed = !m.feeds[side] && m.tags[side].includes('→') && m.tags[side].split('→').at(-1), from = seed ? all.filter(x => x !== m && !used.has(x) && all.indexOf(x) < all.indexOf(m) && x.tags.some(t => t.split('→').at(-1) === seed)) : [];
                if (from.length === 1) { m.feeds[side] = from[0]; used.add(from[0]); }
            });
            const roots = all.filter(m => !used.has(m)), depth = m => 1 + Math.max(0, ...m.feeds.filter(Boolean).map(depth));
            if (roots.length !== 1 || all.length < 2 || depth(roots[0]) > 7) return null;
            return { final: roots[0], third, rounds: depth(roots[0]), champion: roots[0].names[roots[0].win], players: [...new Map(all.flatMap(m => m.names.map(n => [same(n), n]))).values()].filter(n => !PAST_BYE.test(n)) };
        }

        // As the brackets of the pairings page: two halves that meet at the final
        let pastRuler;
        function pastPicture({ final, third, rounds, champion }) {
            const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), TITLE = "'Jersey 15', system-ui, sans-serif", COLOURS = ['#C2410C', '#1D68C4', '#2E7D32', '#F6C927'];
            const add = (tag, attrs, text) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); if (text !== undefined) el.textContent = text; svg.append(el); return el; };
            pastRuler ??= typeof CanvasRenderingContext2D === 'function' && document.createElement('canvas').getContext('2d');
            const wide = (text, size, weight = 400) => { if (!pastRuler) return text.length * size * 0.58; pastRuler.font = `${weight} ${size}px system-ui, sans-serif`; return pastRuler.measureText(text).width; };
            const cut = (text, room, ...font) => { if (wide(text, ...font) <= room) return text; const c = [...text]; while (c.length && wide(c.join('') + '…', ...font) > room) c.pop(); return c.join('') + '…'; };
            const every = []; (function walk(m, r, i) { every.push({ m, r, i }); m.feeds.forEach((f, side) => { if (f) walk(f, r - 1, i * 2 + side); }); })(final, rounds - 1, 0);
            const shown = [...every.map(x => x.m), ...(third ? [third] : [])], most = (list, size, weight) => Math.max(0, ...list.filter(Boolean).map(t => wide(t, size, weight))), H = 26, G = 26, M = 12, unit = 70, tagOf = t => t ? wide(`[${t}]`, 10) + 8 : 0;
            const scoreRoom = Math.ceil(most(shown.flatMap(m => m.scores), 14, 700)) + 10, W = Math.ceil(Math.min(250, Math.max(120, ...shown.flatMap(m => m.names.map((n, side) => wide(n, 13, 600) + tagOf(m.tags[side]))).map(n => n + 21 + scoreRoom))));
            const cols = rounds * 2 - 1, half = 2 ** Math.max(0, rounds - 2) * unit, width = 2 * M + cols * W + (cols - 1) * G, heads = Math.max(half / 2 - unit / 2 + H + 14, H + 44), mid = M + 18 + heads, height = mid + Math.max(half / 2 - unit / 2 + H, third ? 86 + H : H) + M, colX = c => M + c * (W + G);
            Object.entries({ width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `Bracket, won by ${champion}. The scores are also in the post below.`, 'font-family': 'system-ui, sans-serif' }).forEach(([k, v]) => svg.setAttribute(k, v));
            add('rect', { width, height, fill: '#0f172a' });
            const head = (x, y, text) => add('text', { x: x + W / 2, y, 'font-size': 18, 'font-family': TITLE, 'text-anchor': 'middle', fill: '#e2e8f0' }, text);
            const draw = (m, x, y, colour) => m.names.forEach((name, side) => {
                const at = y + (side ? H / 2 : -H / 2), won = m.win === side, bye = PAST_BYE.test(name);
                add('rect', { x, y: at - H / 2, width: W, height: H, rx: 4, fill: bye ? '#0f172a' : '#1e293b', stroke: colour }); if (!bye) add('rect', { x, y: at - H / 2, width: 4, height: H, rx: 2, fill: colour });
                const text = add('text', { x: x + 11, y: at + 4, 'font-size': 13, 'font-weight': bye ? 400 : 600, fill: won ? '#f1f5f9' : '#94a3b8' }, cut(name.replace(/^~/, ''), W - 19 - tagOf(m.tags[side]) - scoreRoom, 13, 600)); const full = document.createElementNS(NS, 'title'); full.textContent = name; text.append(full);
                if (m.tags[side]) add('text', { x: x + W - 8 - scoreRoom, y: at + 4, 'font-size': 10, 'text-anchor': 'end', fill: '#94a3b8' }, `[${m.tags[side]}]`);
                if (!bye) add('text', { x: x + W - 8, y: at + 5, 'font-size': 14, 'font-weight': 700, 'text-anchor': 'end', fill: won ? '#fde047' : '#94a3b8' }, m.scores[side]);
            });
            // Where a match stands: its column, and its height within its half
            const place = (r, i) => { if (r === rounds - 1) return [rounds - 1, mid]; const count = 2 ** (rounds - 2 - r), right = i >= count; return [right ? cols - 1 - r : r, mid - half / 2 + (i % count + 0.5) * unit * 2 ** r]; };
            const named = (r, count) => count === 1 ? 'Final' : r < 2 ? `Round ${r + 1}` : count === 2 ? 'Semifinals' : count === 4 ? 'Quarterfinals' : `Round ${r + 1}`;
            for (let r = 0; r < rounds; r++) for (const c of new Set([r, cols - 1 - r])) if (every.some(x => x.r === r && place(r, x.i)[0] === c)) head(colX(c), mid - heads, named(r, 2 ** (rounds - 1 - r)));
            for (const { m, r, i } of every) {
                const [c, y] = place(r, i), last = r === rounds - 1, count = 2 ** (rounds - 1 - r), colour = last ? '#F6C927' : rounds > 2 && count > 2 ? COLOURS[Math.floor(i * 4 / count)] : '#64748b';
                if (!last) { const [nc, ny] = place(r + 1, i >> 1), right = c >= rounds, x1 = colX(c) + (right ? 0 : W), x2 = colX(nc) + (right ? W : 0); add('path', { d: `M${x1} ${y}H${(x1 + x2) / 2}V${ny + (i % 2 ? H / 2 : -H / 2)}H${x2}`, fill: 'none', stroke: colour, 'stroke-width': 1.5 }); }
                draw(m, colX(c), y, colour);
            }
            add('text', { x: colX(rounds - 1) + W / 2, y: mid - H - 12, 'font-size': 26, 'font-family': TITLE, 'text-anchor': 'middle', fill: '#F6C927' }, cut(champion, W + G, 20));
            if (third) { const y = mid + 86; head(colX(rounds - 1), y - H - 10, 'Third place'); draw(third, colX(rounds - 1), y, '#cd7f32'); }
            svg.style.minWidth = `${Math.round(width * 0.8)}px`;   // a little smaller where that saves scrolling
            return svg;
        }
        function pastBracketBox(text) {
            const bracket = pastBracket(text); if (!bracket) return null;
            const box = make('div', 'picture overflow-x-auto rounded-xl', pastPicture(bracket)); box.tabIndex = 0; box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Bracket');
            return box;
        }
