        // ---- Rich posts: one document model, rendered as Markdown, BBCode or HTML ----
        const PREVIEW_BASE = 'text-xs sm:text-sm text-slate-800 dark:text-slate-100 break-words leading-relaxed bg-slate-50 dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700';
        let copyFormat = 'md'; // 'md' or 'bb'

        // ==== PURE ====
        function escMd(t, lineStart = false) {
            t = t.replace(/([\\`*_\[\]<>~])/g, '\\$1').replace(/\|\|/g, '\\|\\|');   // two bars hide a text as a spoiler on Discord
            if (lineStart) t = t.replace(/^([-+#])/, '\\$1').replace(/^(\d+)([.)])/, '$1\\$2');
            return t;
        }

        const mdUrl = u => u.replace(/[()\s]/g, c => ({ '(': '%28', ')': '%29', ' ': '%20' }[c]));

        // Discord does not make a link of [address](address), and turns a bare address into one by itself
        const bbUrl = url => url.replace(/[\[\]]/g, encodeURIComponent);   // a bracket would end the tag
        const mdLink = (url, text) => text === url ? mdUrl(url) : `[${escMd(text)}](${mdUrl(url)})`;

        // Inline parts: a string, {b}, {code}, {a: url, t: text}, {t: text, b, i, u, s} or {time: Unix time}, after which Discord shows how long that is from now
        function inlineOut(parts, fmt) {
            return parts.map((x, i) => {
                if (typeof x === 'string') return fmt === 'html' ? escapeHtml(x) : fmt === 'md' ? escMd(x, i === 0) : x.replace(/\[(?=[A-Za-z\/*])/g, '[\u200B');
                if (x.t !== undefined && x.a === undefined) {
                    // {t: text, b, i, u, s}: any mix of bold, italic, underlined and struck through. Markdown is Discord's, where __ underlines.
                    return [['b', '**', 'strong'], ['i', '*', 'em'], ['u', '__', 'u'], ['s', '~~', 's']].filter(([key]) => x[key])
                        .reduce((t, [key, md, tag]) => fmt === 'html' ? `<${tag}>${t}</${tag}>` : fmt === 'md' ? md + t + md : `[${key.toUpperCase()}]${t}[/${key.toUpperCase()}]`, inlineOut(fmt === 'md' ? ['', x.t] : [x.t], fmt));
                }
                if (x.b !== undefined) {
                    const t = inlineOut([x.b], fmt);
                    return fmt === 'html' ? `<strong>${t}</strong>` : fmt === 'md' ? `**${t}**` : `[B]${t}[/B]`;
                }
                if (x.time !== undefined) return utcText(x.time) + (fmt === 'md' ? ` (<t:${x.time}:R>)` : '');
                if (x.code !== undefined) {
                    return fmt === 'html' ? `<code>${escapeHtml(x.code)}</code>` : fmt === 'md' ? '`' + x.code + '`' : `[ICODE]${x.code}[/ICODE]`;
                }
                if (fmt === 'html') return `<a href="${escapeHtml(x.a)}" target="_blank" rel="noopener noreferrer">${escapeHtml(x.t)}</a>`;
                if (x.quiet && fmt === 'md') return `[${escMd(x.t)}](<${mdUrl(x.a)}>)`;   // without the big box that Discord shows under a link
                return fmt === 'md' ? mdLink(x.a, x.t) : `[URL=${bbUrl(x.a)}]${inlineOut([x.t], fmt)}[/URL]`;
            }).join('');
        }

        // Blocks: {h} heading, {lines} paragraph, {quote: true, lines} quote box, {list: 'ol'|'ul', items} list
        function renderDoc(blocks, fmt) {
            const out = blocks.map(b => {
                if (b.h !== undefined) {
                    return fmt === 'html' ? `<h2>${escapeHtml(b.h)}</h2>` : fmt === 'md' ? `## ${escMd(b.h)}` : `[HEADING=2]${b.h}[/HEADING]`;
                }
                if (b.list) {
                    const items = b.items.map(l => inlineOut(l, fmt));
                    if (fmt === 'html') return `<${b.list}>${items.map(i => `<li>${i}</li>`).join('')}</${b.list}>`;
                    if (fmt === 'md') return items.map((it, i) => (b.list === 'ol' ? `${i + (b.start || 1)}. ` : '- ') + it).join('\n');
                    return `[LIST${b.list === 'ol' ? '=1' : ''}]\n${items.map(i => '[*]' + i).join('\n')}\n[/LIST]`;
                }
                const lines = b.lines.map(l => inlineOut(l, fmt));
                if (b.quote) {
                    if (fmt === 'html') return `<blockquote>${lines.join('<br>')}</blockquote>`;
                    if (fmt === 'md') return lines.map((l, i) => '> ' + l + (i < lines.length - 1 ? '  ' : '')).join('\n');
                    return `[QUOTE]\n${lines.join('\n')}\n[/QUOTE]`;
                }
                if (fmt === 'html') return `<p>${lines.join('<br>')}</p>`;
                return lines.join(fmt === 'md' ? '  \n' : '\n');
            });
            return out.join(fmt === 'html' ? '' : '\n\n');
        }

        // A post's first lines are bold in Markdown and BBCode, so plain ones were copied as shown on a page
        const isScreenCopy = (raw, bb) => !bb && /^\s*(?:Version|Draw time):/im.test(raw) && !/^\s*\*\*(?:Version|Draw time):|^\s*> /im.test(raw);

        // Turn a pasted Markdown / BBCode / plain post back into plain lines, remembering which sit in a quote box
        function postLines(raw, bb) {
            // Copied off the screen: there is no markup left, so any symbol belongs to a name
            if (isScreenCopy(raw, bb)) return raw.replace(/\r/g, '').split('\n').map(l => { const text = l.replace(/\u200B/g, '').trim(); return { text, quote: false, raw: text }; });
            let t = raw.replace(/\r/g, '');
            // BBCode tags are only interpreted in BBCode posts, so a Markdown post whose player name looks like a tag stays intact
            if (bb) t = t
                .replace(/\[(\/?)QUOTE(?:=[^\]]*)?\]/gi, (m, c) => `\n\u0001${c ? 'E' : 'S'}\n`)
                .replace(/\[\*\]\s*/g, '\n- ')
                .replace(/\[\/?(?:B|I|U|ICODE|CODE|HEADING(?:=\d)?|LIST(?:=[^\]]*)?|URL(?:=[^\]]*)?)\]/gi, '');
            let inQuote = false;
            const out = [];
            for (let line of t.split('\n')) {
                if (line === '\u0001S') { inQuote = true; continue; }
                if (line === '\u0001E') { inQuote = false; continue; }
                let quote = inQuote;
                const m = !bb && line.match(/^\s*>\s?(.*)$/);   // in BBCode, ">" and "#" can only be part of a name
                if (m) { quote = true; line = m[1]; }
                const raw = line.replace(/\u200B/g, '').trim(); // a name copied from the screen has to be kept exactly as shown
                line = line.trim();
                if (!bb) line = line.replace(/^(?:#{1,6}|-#)\s+/, '');
                if (!quote && !/^(?:[-*+]|\d+[.)])\s/.test(line) && !/^(?:\*\*)?(?:community|tournament|round):/i.test(line)) line = line.replace(/\*\*/g, '').replace(/`/g, '');
                if (!bb) line = line.replace(/\\([\\`*_\[\]<>~|#+\-.)])/g, '$1');
                out.push({ text: line.replace(/\u200B/g, '').trim(), quote, raw });
            }
            return out;
        }

        // The parts of a draw that a post can state. The host writes every post, so they must not contradict each other
        const COMMITTED = { ts: 'draw time', hash: 'list fingerprint', policyHash: 'policy fingerprint', version: 'version', apart: 'list of kept-apart groups', formatHash: 'format fingerprint', format: 'format', groups: 'number of groups', groupMax: 'maximum group size', swissRound: 'Swiss round', swissUntil: 'number of wins or losses that ends it', three: 'three-way final', left: 'number of players left at the end', tiers: 'list of tiers', tierOrder: 'order of the tiers', swissFrom: 'points, opponents or byes', decider: 'grand final', pad: 'bracket setting', byeCap: 'bye limit',
            fcfs: 'First-Come-First-Serve percentage', community: 'community', tournament: 'tournament', round: 'round' };
        const EVENT_KEYS = ['community', 'tournament', 'round'];
        const listed = items => items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items.join('');

        // Every different value that a run of lines gives for each part
        function statedValues(lines) {
            const plain = lines.map(l => l.text).join('\n');
            const all = (re, value, text = plain) => [...new Set([...text.matchAll(re)].map(value))];
            const sha = m => m[1].toLowerCase();
            // Only the line that gives the draw time, if there is one: a player can be called "Unix timestamp 1700000000"
            const timeLines = lines.filter(l => !l.quote && /^draw time:/i.test(l.text)).map(l => l.text).join('\n');
            const found = {
                ts: all(/Unix timestamp\s*:?\s*(\d{9,})/gi, m => m[1], timeLines || plain),
                // The policy line also says "fingerprint", so take it out before looking for the list's
                hash: all(/fingerprint[^\n]*?\b([0-9a-f]{64})\b/gi, sha, plain.replace(/(?:draw policy|format) fingerprint[^\n]*/gi, '')),
                policyHash: all(/draw policy fingerprint[^\n]*?\b([0-9a-f]{64})\b/gi, sha),
                version: all(/^version:\s*(\d+)$/gim, m => m[1]),
                apart: all(/^kept apart in (?:round one|the groups):\s*([A-P\- ]+?)\s*\(the group of each player, in list order\)$/gim, m => cleanApart(m[1])),
                formatHash: all(/^format fingerprint:[\s`]*([0-9a-f]{64})\b/gim, sha),
                format: all(/^(?:format:\s*(?:(round robin)|(double elimination)|(swiss)|(bo3 bracket)|(team bracket)|(team round robin)(?! by division)|(gauntlet)|(team swiss)|(team gauntlet)|team round robin (by division)|(order)$|(team double elimination)|(team bo3 bracket))|bracket:\s*(?:not )?padded|maximum bye percentage:)/gim, m => m[1] ? 'rr' : m[2] ? 'double' : m[3] ? 'swiss' : m[4] ? 'bo3' : m[5] ? 'teams' : m[6] ? 'teamrr' : m[7] ? 'gauntlet' : m[8] ? 'teamswiss' : m[9] ? 'teamgauntlet' : m[10] ? 'teamdiv' : m[11] ? 'order' : m[12] ? 'teamdouble' : m[13] ? 'teambo3' : 'bracket'), left: all(/^ends with:\s*(\d+) (?:players|teams) left/gim, m => m[1]), three: all(/^final:\s*three-way/gim, () => 'yes'),
                tiers: all(/^tiers?:\s*(.+) \((?:one for each round, in (this order|an order that is drawn)|every round)\)$/gim, m => tiersText({ tiers: m[1], tierDraw: /^an/i.test(m[2] ?? '') })), tierOrder: all(/^order of the tiers:\s*(.+)$/gim, m => cleanTiers(m[1]).join(', ')),
                swissRound: all(/^swiss round:\s*(\d+ of \d+)$/gim, m => m[1]), swissUntil: all(/^swiss ends at:\s*(.+)$/gim, m => m[1].match(/^(\d+) wins or \1 losses$/i)?.[1] ?? 'unread'), swissFrom: [],
                decider: all(/^grand final:\s*(one set|a second set)/gim, m => m[1].toLowerCase() === 'one set' ? 'one set' : 'a second set'),
                groups: all(/^groups:\s*(\d+)$/gim, m => m[1]),
                groupMax: all(/^maximum group size:\s*(\d+)$/gim, m => m[1]),
                pad: all(/^(?:bracket:\s*(not )?padded|maximum bye percentage:)/gim, m => !m[1]),
                byeCap: all(/^maximum bye percentage:\s*(50% \[?-1\]?|25%|10%|0%)/gim, m => /^50/.test(m[1]) ? 'half-minus-one' : ({ '25%': '0.25', '10%': '0.10', '0%': '0' })[m[1]]),
                fcfs: all(/^(?:fcfs|first-come-first-serve) percentage:\s*(100|62\.5|0)%/gim, m => String(parseFloat(m[1]) / 100))
            };
            if (['double', 'bo3', 'teams', 'teamdouble', 'teambo3'].some(f => found.format.includes(f))) found.format = found.format.filter(f => f !== 'bracket');   // it has the lines of a bracket too
            for (const key of EVENT_KEYS) {
                const re = new RegExp(`^(?:\\*\\*)?${key}:(?:\\*\\*)?\\s+(.*)$`, 'i');
                found[key] = [...new Set(lines.filter(l => !l.quote).map(l => l.text.match(re)?.[1].trim()).filter(Boolean))];
            }
            return found;
        }

        // Lines that only a pairings post has: it gives the list fingerprint under another label, and the drand randomness
        const PAIRINGS_LINE = /^(?:list fingerprint:|drand quicknet round #\d+:)/i;

        // The player list post is the one published before the draw. Returns its lines, or null if the paste has none
        function listPostLines(lines) {
            for (let i = 0; i < lines.length; i++) {
                if (lines[i].quote || !/^final player list$/i.test(lines[i].text)) continue;
                // It runs to the next post's heading or, if that was not copied, to a line only a later post would have
                let versions = 0;
                const rest = lines.slice(i + 1);
                const end = rest.findIndex(l => !l.quote && (/^(?:final player list|pairings|drawn order|pairings announcement)$/i.test(l.text)
                    || PAIRINGS_LINE.test(l.text) || (/^version:/i.test(l.text) && ++versions > 1)));
                const section = end < 0 ? rest : rest.slice(0, end);
                if (section.some(l => /^(?:version|draw time):|fingerprint of this list/i.test(l.text))) return section;
            }
            // A list post copied without its heading still counts, unless a pairings post is mixed in with it
            const headless = lines.some(l => /fingerprint of this list/i.test(l.text)) && !lines.some(l => PAIRINGS_LINE.test(l.text));
            return headless ? lines : null;
        }

        // A list entry. Markdown and BBCode write "-" or "1.", and some browsers copy a shown list with bullets
        const LIST_ITEM = /^(?:[-*+•◦‣]|\d+[.)])\s+(.+)$/;

        // A post that leaves its settings to the format announcement gets them back from there, as if it had said them itself
        const SETTINGS_LINE = /^settings:\s*as in the format announcement\b/i;
        function withAnnounced(lines, rules) {
            const f = rules ? readFormat(rules) : null, said = f && announcedLines(f).map(lineText);
            return lines.flatMap((l, i) => {
                if (!said || l.quote || !SETTINGS_LINE.test(l.text)) return [l];
                const after = lines.slice(i + 1), end = after.findIndex(x => /fingerprint|^(?:seeded|unseeded) (?:players|teams)\b|^names$|^draw audit/i.test(x.text)), own = new Set((end < 0 ? after : after.slice(0, end)).map(x => lineLabel(x.text)));
                return [l, ...said.filter(t => !own.has(lineLabel(t))).map(text => ({ text, quote: false, raw: text }))];
            });
        }

        // known: the text of a format announcement that was pasted before
        function parsePost(raw, known = '') {
            const bb = /(^|[^\\])\[(?:QUOTE|HEADING|LIST)/i.test(raw); // an escaped \[ in a Markdown post is a player name, not a BBCode tag
            const pasted = postLines(raw, bb), { lines: posted, announcement } = takeFormat(pasted), rules = announcement?.text || known, short = posted.some(l => !l.quote && SETTINGS_LINE.test(l.text)), lines = short ? withAnnounced(posted, rules) : posted;
            const plain = lines.map(l => l.text).join('\n');
            const listPart = listPostLines(lines);
            const all = statedValues(lines);
            const own = listPart && statedValues(listPart);
            const res = { listPost: !!listPart };
            if (announcement) res.announcement = announcement;
            if (short && !(rules && readFormat(rules))) res.needsFormat = true;   // its settings are only in the announcement
            // A single line about byes does not say which kind of bracket it is
            if (res.needsFormat && !posted.some(l => !l.quote && /^format:/i.test(l.text))) for (const from of [all, own]) if (from) from.format = from.pad = [];
            // Whether it says that groups are kept apart, even if the letters cannot be read. A whole bracket list post that does not say so keeps nobody apart.
            res.keepsApart = (listPart ?? lines).some(l => /^kept apart in (?:round one|the groups):|^the draw policy is committed\b.*\bthe groups kept apart\b/i.test(l.text));
            const nobodyApart = !!own?.ts.length && !isSwiss({ format: own.format[0] }) && !res.keepsApart;
            // The same goes for the fingerprint of an announced format
            res.formatUnread = !own?.formatHash.length && (listPart ?? lines).some(l => /^format fingerprint\b/i.test(l.text)) && !all.formatHash.length;
            const noFormat = !!own?.ts.length && !(listPart ?? []).some(l => /^format fingerprint\b/i.test(l.text));
            for (const key of Object.keys(COMMITTED)) {
                const eventName = EVENT_KEYS.includes(key);
                // The list post wins. Its fingerprints and event names are the commitment, so nothing posted later may fill a gap in them
                const silent = eventName || (key === 'apart' && nobodyApart) || (key === 'formatHash' && noFormat) || (['three', 'left', 'tiers'].includes(key) && !!own?.ts.length) || (key === 'swissUntil' && !!own?.ts.length && isSwiss({ format: own.format[0] }));   // the list post not giving it means something too
                const value = own && (own[key].length || silent || key === 'hash' || key === 'policyHash') ? own[key][0] : all[key][0];
                if (value !== undefined) res[key] = value;
                const different = new Set(all[key]);
                // Named later but not in the list post, or cut short there
                if ((silent || key === 'formatHash') && own && different.size && !own[key].length) different.add('');
                if (different.size > 1) (res.conflicts = res.conflicts || []).push(key);
            }
            if (all.ts.length) {
                res.timestamps = all.ts;
                res.ambiguousTs = all.ts.length > 1;
            }

            const missing = missingParts(pasted);
            if (missing.length) res.missingParts = missing;

            const versions = [...plain.matchAll(/^Version:\s*(\d+)$/gim)].map(m => Number(m[1]));
            if (versions.length) res.rules = Math.max(...versions);

            const seeded = [], unseeded = [], listLines = new Set();
            let section = null, bare = null, sawList = false;
            // A post copied as it appears on screen has no bullets or numbers, so each line up to the next part is a name
            const afterList = /^(?:sha-256 fingerprint|draw policy fingerprint|the draw policy is committed|check the result|standings before this round|final player list$|pairings$|drawn order$|(?:player list|pairings), part \d+ of \d+$)/i;
            for (const line of listPart ?? lines) {
                const { text, quote } = line;
                if (!text) continue;
                const heading = !quote && (text.match(/^(seeded|unseeded) (?:players|teams)\b/i) || own?.format[0] === 'order' && text.match(/^(names)$/i));
                if (heading) {
                    section = heading[1].toLowerCase() === 'seeded' ? seeded : unseeded;
                    bare = null;
                    sawList = true;
                    continue;
                }
                if (!section) continue;
                const item = text.match(LIST_ITEM);
                bare ??= !item;
                const name = quote ? null : bare ? (afterList.test(text) ? null : line.raw) : item?.[1].trim();
                if (name) { section.push(name); listLines.add(line); }
                else section = null;
            }
            if (sawList) {
                if (seeded.length + unseeded.length) { res.seeded = seeded; res.unseeded = unseeded; }
                else res.namesUnread = true;
            }

            // The points that a Swiss round was paired from
            if (listPart && isSwiss(res) && res.swissRound && !/^1 of/.test(res.swissRound)) {
                const start = listPart.findIndex(l => /^standings before this round/i.test(l.text)), items = [];
                for (const l of start < 0 ? [] : listPart.slice(start + 1)) {
                    if (!l.text || /^standings before this round/i.test(l.text)) continue;
                    if (l.quote || /^sha-256 fingerprint/i.test(l.text)) break;
                    const text = l.text.match(LIST_ITEM)?.[1].trim() ?? l.text;
                    if (SWISS_LINE.test(text)) { items.push(text); listLines.add(l); }
                }
                res.swissFrom = readSwissLines(items, isTeamSwiss(res) ? res.unseeded?.map(teamName) : res.unseeded) || 'unread';
            }

            // The substitute quote box is read on its own, so its names are never mistaken for pairings
            const subs = [], subLines = new Set();
            let inSubs = false;
            for (const l of lines) {
                if (!l.text) continue;
                if (/^\**substitutes \(priority order\)(?:, continued)?:?\**$/i.test(l.text)) { inSubs = true; continue; }
                const item = inSubs && l.text.replace(/^~~(.*)~~$/, '$1').replace(/^\[s\](.*)\[\/s\]$/i, '$1').match(/^\d+[.)]\s+(.+)$/);
                if (item) { subs.push(item[1].trim()); subLines.add(l); }
                else inSubs = false;
            }
            if (subs.length) res.substitutes = subs;

            const screen = isScreenCopy(raw, bb), vs = / vs\.? /i;
            const candidates = lines.filter(l => !subLines.has(l) && !listLines.has(l) && vs.test(l.text));
            // A round robin's headings are part of what is checked: they say which round a match is in
            const heading = l => l.text.replace(/^\*\*(Group (?:[1-9]|1[0-2])?[A-P](?::|, round \d+| \(continued\))|Round \d+|Sits out:|Bye:)\*\*/, '$1');
            // The line of two teams is bold, to stand out from the lines of their players
            if (all.format.some(f => isTeamLeague({ format: f })) && !bb) lines.forEach(l => { if (l.quote && /^\*\*(?:\\.|[^*\\])+\*\*$/.test(l.raw) && / vs /i.test(l.text)) l.text = l.text.slice(2, -2); });
            if (all.format.includes('rr') || all.format.includes('teamrr') || all.format.includes('teamdiv') || !all.format.length && lines.some(l => /^Group [A-P](?:: .|, round \d+$| \(continued\)$)/.test(heading(l)))) {
                res.format ??= 'rr';
                lines.forEach(l => { if (!subLines.has(l) && !listLines.has(l) && RR_LABEL.test(heading(l))) { l.text = heading(l); if (!candidates.includes(l)) candidates.push(l); } });
                candidates.sort((a, b) => lines.indexOf(a) - lines.indexOf(b));
                // "Round 1" above the first group is a note by the host
                const start = candidates.findIndex(l => /^Group (?:[1-9]|1[0-2])?[A-P]: /.test(l.text));
                for (let i = start - 1; i >= 0; i--) if (/^Round \d+$/.test(candidates[i].text)) candidates.splice(i, 1);
            }
            if (all.format.some(f => isSwiss({ format: f }))) {
                lines.forEach(l => { if (!subLines.has(l) && !listLines.has(l) && (l.quote || screen) && /^Bye: /.test(heading(l))) { l.text = heading(l); if (!candidates.includes(l)) candidates.push(l); } });
                candidates.sort((a, b) => lines.indexOf(a) - lines.indexOf(b));
            }
            if (all.format[0] === 'order') { const items = lines.filter(l => l.quote && !subLines.has(l) && /^\d+[.)]\s+\S/.test(l.text)); if (items.length) candidates.splice(0, candidates.length, ...items); }
            let pairs = candidates.filter(l => l.quote && !/fingerprint[^\n]*[0-9a-f]{64}/i.test(l.text)).map(l => l.text);
            if (!pairs.length) {
                pairs = candidates.filter(l => !l.quote && !/^(?:\*\*)?(?:version|community|tournament|round|author):/i.test(l.text) && (screen || !LIST_ITEM.test(l.text))
                    && !/ — (?:admitted|substitute)\b/i.test(l.text)   // the admission audit, copied without its bullets
                    && !/^(?:(?:draw time|draw policy|check it|verify|drand|list fingerprint|bracket|randomness|unseeded)\b[^:]*:|check the result|the final player list)/i.test(l.text)).map(l => l.text);
            }
            if (pairs.length) res.pairings = pairs;
            return res;
        }

        function b64urlEncode(str) {
            let bin = '';
            new TextEncoder().encode(str).forEach(b => { bin += String.fromCharCode(b); });
            return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        }

        function b64urlDecode(s) {
            s = s.replace(/-/g, '+').replace(/_/g, '/');
            while (s.length % 4) s += '=';
            return new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
        }
        // ==== END PURE ====

        const verifyUrl = payload => `${pageUrl()}#v=${b64urlEncode(JSON.stringify(payload))}`;

        function announcementDoc(ts) {
            const blocks = [
                { h: 'Pairings announcement' },
                { lines: [
                    [{ b: 'Draw time:' }, ` ${new Date(ts * 1000).toUTCString()} (Unix timestamp `, { code: String(ts) }, ')'],
                    [{ b: 'Randomness:' }, ` drand quicknet round #${roundFor(ts).round}`]
                ] },
                { lines: [['The final player list (including unseeded signup order), its SHA-256 fingerprint and the draw-policy fingerprint will be posted before this time.']] },
                { quote: true, lines: [['The published draw settings (the First-Come-First-Serve percentage, and the bye limit or the number and size of groups) determine which unseeded players get in. First-Come-First-Serve places are reserved in signup order; remaining places and substitute priority are determined by ', { code: 'SHA-256(randomness + "|" + name)' }, '.']] }
            ];
            if (pageUrl()) blocks.push({ lines: [['Check the result at ', { a: pageUrl(), t: pageUrl() }]] });
            return blocks;
        }

        // Community, tournament, round and author: a heading for the posts. All but the author are in the fingerprints.
        function eventBlocks(opts) {
            const lines = [['Community:', 'gen-community'], ['Tournament:', 'gen-tournament'], ['Round:', 'gen-round'], ['Author:', 'gen-author']]
                .map(([title, id]) => [title, document.getElementById(id).value.replace(/\s+/g, ' ').trim()])
                .filter(([, v]) => v).map(([title, v]) => [{ b: title }, ` ${v}`]);
            return [{ lines: [[{ b: 'Version:' }, ` ${versionOf(opts)}`], ...lines] }];
        }

        const groupSettings = (d, size) => [...(isTeamRR(d) ? [[{ b: 'Format:' }, ' team round robin'], ...leagueLines(d, size)] : isTeamDiv(d) ? [[{ b: 'Format:' }, ' team round robin by division'], [{ b: 'Players per team:' }, ` ${size}`], [{ b: 'Each division:' }, ` ${DIVISION_RULE}`]] : [[{ b: 'Format:' }, ' round robin']]), [{ b: 'Groups:' }, ` ${d.groups}`], [{ b: 'Maximum group size:' }, ` ${d.groupMax}`],
            [{ b: 'First-Come-First-Serve percentage:' }, ` ${Number(d.fcfs) * 100}%`]];

        const deciderText = reset => reset === false ? 'one set' : 'a second set if the player from the losers bracket wins the first';
        const BO3_ROUNDS = 'two sets against different opponents, then a tiebreaker for whoever is at 1-1';
        const teamLines = (size, through = true) => [[{ b: 'Players per team:' }, ` ${size}`], [{ b: 'Each match:' }, ` ${teamsText(size, through)}`]];
        const endLines = d => isThree(d) ? [[{ b: 'Final:' }, ` ${ofTeams(THREE_RULE, d)}`]] : isLeft(d) ? [[{ b: 'Ends with:' }, ` ${leftText(d)}`]] : [];
        const doubleLines = (d, size) => isOrder(d) ? [[{ b: 'Format:' }, ' order']] : isGauntlet(d) ? [[{ b: 'Format:' }, isTeamGauntlet(d) ? ' team gauntlet' : ' gauntlet'], ...(isTeamGauntlet(d) ? [[{ b: 'Players per team:' }, ` ${size}`], [{ b: 'Each match:' }, ` ${teamsText(size)}`]] : []), [{ b: 'Order:' }, ` ${GAUNTLET_ORDER}`]] : isTeams(d) ? [[{ b: 'Format:' }, ' team bracket'], ...teamLines(size), ...endLines(d)] : (isThree(d) || isLeft(d)) && !isBo3(d) ? endLines(d) : isBo3(d) ? [[{ b: 'Format:' }, isTeamBo3(d) ? ' team Bo3 bracket' : ' Bo3 bracket'], ...(isTeamBo3(d) ? teamLines(size, false) : []), [{ b: 'Each round:' }, ` ${BO3_ROUNDS}`], ...endLines(d)] : isDouble(d) ? [[{ b: 'Format:' }, isTeamDouble(d) ? ' team double elimination' : ' double elimination'], ...(isTeamDouble(d) ? teamLines(size, false) : []), [{ b: 'Grand final:' }, ` ${deciderText(d.reset)}`]] : [];
        const leagueLines = (d, size) => [[{ b: 'Players per team:' }, ` ${size}`], [{ b: 'Each match:' }, ` ${teamPoints(d.playoff)}`]];
        const swissSettings = (d, size) => [...(isTeamSwiss(d) ? [[{ b: 'Format:' }, ' team Swiss'], ...leagueLines(d, size)] : [[{ b: 'Format:' }, ' Swiss']]), [{ b: 'Swiss round:' }, ` ${d.swiss.round} of ${d.swiss.rounds}`], ...(d.swiss.until ? [[{ b: 'Swiss ends at:' }, ` ${untilText(d.swiss.until)}`]] : [])];
        const tierPostLines = (d, order) => hasTiers(d) ? [[{ b: `${tierLabel(d)}:` }, ` ${tiersText(d)}`], ...(order && d.tierDraw ? [[{ b: 'Order of the tiers:' }, ` ${order.join(', ')}`]] : [])] : [];
        const apartLine = (opts, seeded) => apartOf(opts) ? [[{ b: isRR(opts) ? 'Kept apart in the groups:' : 'Kept apart in round one:' }, ` ${apartText(apartOf(opts), seeded)} (the group of each player, in list order)`]] : [];

        // ---- settings that were announced are not said again ----
        // The settings of a draw as its posts give them
        const settingLines = (d, size) => [...doubleLines(d, size), ...(isSwiss(d) ? swissSettings(d, size) : isRR(d) ? groupSettings(d, size) : isBare(d) ? [] : [[{ b: 'Bracket:' }, d.pad === false ? ' not padded to a power of 2 (first plays last)' : ` ${slotsText(d)}`]]),
            ...(isRanked(d) || isBare(d) || d.pad === false ? [] : [[{ b: 'Maximum bye percentage:' }, ` ${byeText(d.byeCap)}`], [{ b: 'First-Come-First-Serve percentage:' }, ` ${Number(d.fcfs) * 100}%`]]), ...tierPostLines(d)];
        const lineText = line => line.map(x => typeof x === 'string' ? x : x.b ?? x.code ?? x.t).join(''), lineLabel = text => text.split(':')[0];
        // The same for a format, as if it was drawn exactly as announced
        const announcedLines = f => settingLines({ ...f, three: f.three === true, swiss: isSwiss(f) ? { round: 1, rounds: f.rounds, until: f.until } : undefined }, f.teamSize);
        const AS_ANNOUNCED = [{ b: 'Settings:' }, ' as in the format announcement'];
        // Leaves out every line that the announcement settles, so that it is the only place for them. Whatever it did not settle, or is different now, stays.
        // A later stage has other settings than the first, and then all of them are given: every label of the announcement has to be in this draw too.
        function asAnnounced(lines, d) {
            const f = d.rulesHash ? readFormat(d.rules) : null, own = f ? announcedLines(f).map(lineText) : [], labels = new Set(lines.map(l => lineLabel(lineText(l))));
            if (!own.length || own.some(t => !labels.has(lineLabel(t)))) return lines;
            const left = lines.filter(l => /^Swiss round:/.test(lineText(l)) || !own.includes(lineText(l)));
            return left.length < lines.length ? [AS_ANNOUNCED, ...left] : lines;
        }

        function listPostDoc(ts, seeded, unseeded, hash, policyFingerprint, opts) {
            const settings = settingLines(opts, teamSizeOf([...seeded, ...unseeded])), short = asAnnounced(settings, opts);
            const blocks = [
                { h: 'Final player list' },
                ...eventBlocks(opts),
                { lines: [
                    [{ b: 'Draw time:' }, ` ${new Date(ts * 1000).toUTCString()} (Unix timestamp `, { code: String(ts) }, ')'],
                    ...short, ...apartLine(opts, seeded.length),
                    ...(opts.rulesHash ? changedLine(drawChanges(readFormat(opts.rules), { ...opts, stage: stageNow(), counts: [seeded.length, unseeded.length] })) : [])
                ] }
            ];
            if (seeded.length) blocks.push({ lines: [[{ b: `Seeded ${hasTeams(opts) ? 'teams' : 'players'} (in seed order)` }]] }, { list: 'ol', items: seeded.map(n => [n]) });
            if (unseeded.length) blocks.push({ lines: [[{ b: isOrder(opts) ? 'Names' : `Unseeded ${hasTeams(opts) ? 'teams' : 'players'}` }]] }, { list: isSwiss(opts) ? 'ol' : 'ul', items: unseeded.map(n => [n]) });
            if (isSwiss(opts) && opts.swiss.round > 1) blocks.push({ lines: [[{ b: 'Standings before this round' }]] }, { list: 'ol', items: swissLines(isTeamSwiss(opts) ? unseeded.map(teamName) : unseeded, opts.swiss).map(l => [l]) });
            blocks.push({ quote: true, lines: [['SHA-256 fingerprint of this list: ', { code: hash }], ['Draw policy fingerprint: ', { code: policyFingerprint }], ...(opts.rulesHash ? [['Format fingerprint: ', { code: opts.rulesHash }]] : [])] });
            if (short !== settings) blocks.push({ quote: true, lines: [['The draw policy fingerprint covers this list, the draw time and every setting, those of the format announcement as well. Publish a new commitment if anything must change.']] });
            else blocks.push({ quote: true, lines: [['The draw policy is committed with this fingerprint. ' + (hasTiers(opts) ? 'Changing the tiers also changes it. ' : '') + (isBare(opts) ? `Changing the format${opts.rulesHash ? ' or the format announcement' : ''}` : '') + (isBare(opts) ? '' : (isSwiss(opts) ? 'Changing the round, the points, who already met, who had a bye' : isRR(opts) ? `Changing the format, the number of groups, the maximum group size${apartOf(opts) ? ', the groups kept apart' : ''}` : `Changing ${isDouble(opts) ? 'the format, the grand final' : isBo3(opts) || isTeams(opts) ? `the format${isThree(opts) ? ', the three-way final' : isLeft(opts) ? ', the number of teams left' : ''}` : isThree(opts) ? 'bracket padding, the three-way final' : isLeft(opts) ? 'bracket padding, the number of players left' : 'bracket padding'}, the maximum bye percentage` + (apartOf(opts) ? ', the groups kept apart' : '')) + (opts.rulesHash ? ', the format announcement' : '') + (isSwiss(opts) ? ' or the number of rounds' : ' or the First-Come-First-Serve percentage')) + ' changes the policy fingerprint. Publish a new commitment if any setting must change.']] });
            if (pageUrl()) blocks.push({ lines: [['Check the result at ', { a: pageUrl(), t: pageUrl() }]] });
            return blocks;
        }

        const MAX_LINK = 8000;
        // A link to the Verify tab with the whole draw in it
        function drawLink() {
            const rr = isRR(lastDraw), swiss = isSwiss(lastDraw), pairings = document.getElementById('plain-text-output').value.split(/\r?\n/).filter(Boolean);
            return verifyUrl({ t: lastDraw.ts, s: lastDraw.seeded, u: lastDraw.players, c: pairings.join('\n'), h: lastDraw.hash, g: lastDraw.policyHash, cm: lastDraw.event.community, tn: lastDraw.event.tournament, rd: lastDraw.event.round, ...(lastDraw.pad === false ? { p: 0 } : {}), ...(lastDraw.version > 1 ? { v: lastDraw.version } : {}), ...(apartOf(lastDraw) ? { a: apartOf(lastDraw) } : {}), ...(lastDraw.rulesHash ? { x: lastDraw.rulesHash } : {}), ...(hasTiers(lastDraw) ? { y: [lastDraw.tiers, lastDraw.tierDraw ? 1 : 0, ...(lastDraw.tierDraw ? [lastDraw.tierOrder.join(', ')] : [])] } : {}), ...(rr ? { k: lastDraw.format, n: lastDraw.groups, m: lastDraw.groupMax } : isBo3(lastDraw) || isTeams(lastDraw) || isBare(lastDraw) ? { k: lastDraw.format, ...(isThree(lastDraw) ? { l: 3 } : isLeft(lastDraw) ? { j: lastDraw.left } : {}) } : isThree(lastDraw) ? { l: 3 } : isLeft(lastDraw) ? { j: lastDraw.left } : isDouble(lastDraw) ? { k: lastDraw.format, e: lastDraw.reset === false ? 1 : 2 } : swiss ? { k: lastDraw.format, w: [lastDraw.swiss.round, lastDraw.swiss.rounds, lastDraw.swiss.points, lastDraw.swiss.met, lastDraw.swiss.byes, ...(lastDraw.swiss.until ? [lastDraw.swiss.until] : [])] } : {}), q: lastDraw.byeCap || 'half-minus-one', f: lastDraw.fcfs ?? 0, r: lastDraw.substitutes.join('\n') });
        }
        function resultsDoc() {
            if (!lastDraw || !/^\d+$/.test(lastDraw.ts)) return null;
            const ts = Number(lastDraw.ts);
            const { round } = roundFor(ts);
            const pairings = document.getElementById('plain-text-output').value.split(/\r?\n/).filter(Boolean);
            const rr = isRR(lastDraw), swiss = isSwiss(lastDraw), plan = lastDraw.plan;
            const postLine = l => l.pair ? [l.teams ? { b: rrLine(l) } : rrLine(l, true, lastDraw.at && 'post')] : [{ b: l.head }, ...(l.players ? [rrLine(l, true, lastDraw.at && 'post').slice(l.head.length)] : [])];
            const blocks = [
                { h: isOrder(lastDraw) ? 'Drawn order' : 'Pairings' },
                ...eventBlocks(lastDraw),
                { lines: [
                    [{ b: 'Draw time:' }, ` ${new Date(ts * 1000).toUTCString()} (Unix timestamp `, { code: lastDraw.ts }, ')'],
                    [{ b: `drand quicknet round #${round}:` }, ' ', { code: lastDraw.seed }],
                    [{ b: 'Check it:' }, ' ', { a: drandUrl(round), t: drandUrl(round) }],
                    [{ b: 'List fingerprint:' }, ' ', { code: lastDraw.hash }],
                    // How large the bracket is stands below, with how many players got in
                    ...asAnnounced(settingLines(lastDraw, lastDraw.teamSize), lastDraw).filter(l => !/^Bracket: (?!not )/.test(lineText(l))),
                    ...apartLine(lastDraw, lastDraw.seededCount), ...tierPostLines(lastDraw, lastDraw.tierOrder).slice(1),
                    [{ b: 'Draw policy fingerprint:' }, ' ', { code: lastDraw.policyHash }],
                    ...(lastDraw.rulesHash ? [[{ b: 'Format fingerprint:' }, ' ', { code: lastDraw.rulesHash }]] : [])
                ] },
                ...(swiss || isOrder(lastDraw) ? [] : isGauntlet(lastDraw) ? [{ h: 'Draw audit summary' }, { lines: [[hasTeams(lastDraw) ? 'Teams entering:' : 'Players entering:', lastDraw.pairs.length + 1], ['Matches:', lastDraw.pairs.length], ['Seeded entrants:', lastDraw.seededCount], ['Unseeded entrants:', lastDraw.admittedUnseeded.length]].map(([title, n]) => [{ b: title }, ` ${n}`]) }] : [{ h: 'Draw audit summary' },
                { lines: [
                    ...(rr ? [[{ b: 'Group sizes:' }, ` ${groupSizesText(plan.sizes)}${plan.divisions ? ` in each of ${plan.divisions} divisions` : ''}`]] : [[{ b: 'Bracket slots:' }, ` ${lastDraw.bracketSize}`]]),
                    [{ b: hasTeams(lastDraw) ? 'Teams entering:' : 'Players entering:' }, ` ${lastDraw.seededCount + lastDraw.admittedUnseeded.length}`],
                    ...(rr ? [[{ b: 'Rounds:' }, ` ${plan.rounds}`], [{ b: 'Matches:' }, ` ${plan.matches}`]]
                        : [[{ b: 'Byes:' }, ` ${lastDraw.bracketSize - lastDraw.seededCount - lastDraw.admittedUnseeded.length}`]]),
                    [{ b: 'Seeded entrants:' }, ` ${lastDraw.seededCount}`],
                    [{ b: 'Unseeded entrants:' }, ` ${lastDraw.admittedUnseeded.length}`],
                    [{ b: 'First-Come-First-Serve admissions:' }, ` ${!rr && lastDraw.pad === false ? 'N/A' : lastDraw.admissionRecords.filter(x => x.status === 'Admitted (First-Come-First-Serve)').length}`],
                    [{ b: 'SHA-256 admissions:' }, ` ${!rr && lastDraw.pad === false ? 'N/A' : lastDraw.admissionRecords.filter(x => x.status === 'Admitted (SHA-256)').length}`],
                    [{ b: 'Substitutes:' }, ` ${lastDraw.substitutes.length}`]
                ] }]),
                // How each player got in only says something when somebody did not
                ...(lastDraw.substitutes.length ? [{ h: 'Unseeded admission audit' }, { list: 'ul', items: lastDraw.admissionRecords.map(x => [`${x.name} — ${x.status}`]) }] : []),
                ...(isTeamSwiss(lastDraw) ? [...byTeamMatch(pairings.slice(0, lastDraw.posted.length), lastDraw.posted).map(lines => ({ quote: true, lines: lines.map((l, i) => [i ? l : { b: l }]) })), ...pairings.slice(lastDraw.posted.length).map(l => ({ quote: true, lines: [[{ b: 'Bye:' }, l.slice(4)]] }))] : isTeamBracket(lastDraw) || isTeamGauntlet(lastDraw) ? byTeamMatch(pairings, lastDraw.posted).map((lines, i) => ({ quote: true, lines: [...(isTeamBo3(lastDraw) && i % lastDraw.pairs.length === 0 ? [[{ b: i ? 'Set 2' : 'Set 1' }]] : []), ...lines.map(l => [l])] })) : rr ? lastDraw.drawn.map(g => ({ quote: true, rounds: true, again: [{ b: `Group ${g.letter} (continued)` }], lines: groupLines(g).map(postLine) })) : lastDraw.second ? [{ quote: true, lines: [[{ b: 'Set 1' }], ...pairings.slice(0, lastDraw.pairs.length).map(l => [l])] }, { quote: true, lines: [[{ b: 'Set 2' }], ...pairings.slice(lastDraw.pairs.length).map(l => [l])] }] : [{ quote: true, lines: pairings.map(l => swiss && l.startsWith('Bye: ') && !lastDraw.pairs.some(([a]) => l.startsWith(`${a} vs `)) ? [{ b: 'Bye:' }, l.slice(4)] : [l]) }]),
                ...(lastDraw.substitutes?.length ? [{ quote: true, again: [{ b: 'Substitutes (priority order), continued:' }], lines: [[{ b: 'Substitutes (priority order):' }], ...lastDraw.substitutes.map((n, i) => [`${i + 1}. ${n}`]), ['Replacement procedure: if an entrant withdraws before the tournament begins, the highest-priority available substitute takes that place. Mark the substitute as used on the post; for further withdrawals, take the next unused one.']] }] : [])
            ];
            if (pageUrl()) {
                const link = drawLink();
                // The link holds the whole draw. With many matches it would be too long for a browser or a post, so then there is none.
                if (!(rr || swiss || isOrder(lastDraw)) || link.length <= MAX_LINK) blocks.push({ optional: true, lines: [[{ b: 'Verify:' }, ' ', { a: link, t: 'check this draw in the verifier' }]] });
            }
            return blocks;
        }

        function buildResultsPost() {
            const doc = resultsDoc();
            return doc ? renderDoc(doc, copyFormat) : document.getElementById('plain-text-output').value;
        }

        function renderPreview(el) {
            const source = el.dataset.source === '1';
            const clip = el.dataset.clip ? ' ' + el.dataset.clip : '';   // e.g. a height limit with its own scrollbar
            if (!el._blocks) {
                el.className = PREVIEW_BASE + clip;
                el.textContent = el.dataset.empty || '';
                return;
            }
            el.className = PREVIEW_BASE + clip + (source ? ' font-mono whitespace-pre-wrap' : ' rich');
            if (source) el.textContent = renderDoc(el._blocks, copyFormat);
            else el.innerHTML = renderDoc(el._blocks, 'html'); // every piece is escaped in inlineOut / renderDoc
        }

        function setPreview(id, blocks) {
            const el = document.getElementById(id);
            el._blocks = blocks;
            renderPreview(el);
            if (PART_BOXES[id]) showParts(id);
            renderSeries();
        }

