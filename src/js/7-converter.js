        // Translate a post written by this page between Markdown and BBCode, swapping listed names on the way.
        // Names are swapped in one pass (so swaps never chain) and only in visible text, never in links or code.
        // BBCode always closes its tags (a piece of a list has "[*]"). A lone "[S]" in a Discord post is somebody's clan tag.
        const isBBCode = text => /(^|[^\\])\[(?:\/(?:b|i|u|s|quote|list|code|icode|url|heading)|\*)\]/i.test(text);
        // Lines this page writes itself. They hold no player names, so a player called May or Bracket must not change them
        const OWN_LINE = new RegExp('^(?:(?:version|community|tournament|round|draw time|randomness|format|groups|kept apart in round one|kept apart in the groups|maximum group size|group sizes|rounds|matches|bracket|maximum bye percentage|first-come-first-serve percentage|drand quicknet round #\\d+'
            + '|check it|verify|final|ends with|through|order|set points|grand final|each round|each match|each division|divisions|positions|tiers|order of the tiers|best of the next place(?: in the second stage)?|sets in the (?:quarterfinals|semifinals|final|grand final|three-way final|winners final and losers final|last round before the three-way final)|players per team|teams entering|swiss round|ranking|walkovers and adjudged wins|going through from each group|places in the bracket|(?:places|groups|rounds|sets) in the second stage|going through from (?:each group of )?the second stage|sets in the bracket|format fingerprint|changed from the announced format|(?:contact )?deadline for [^:]+|contact deadline|battle deadline|(?:contact )?reminder|positions|line-ups|third-place match|swiss ends at|sets|list fingerprint|draw policy fingerprint|sha-256 fingerprint of this list|bracket slots|players entering|byes|seeded entrants|unseeded entrants'
            + '|first-come-first-serve admissions|sha-256 admissions|substitutes|substitutes \\(priority order\\)(?:, continued)?|replacement procedure|name conversions):'
            + '|(?:final player list|standings before this round(?: \\(continued\\))?|format announcement|other rules(?: \\(continued\\))?|results so far|final results|withdrawals|pairings|pairings announcement|draw audit summary|unseeded admission audit|(?:seeded (?:players|teams) \\(in seed order\\)|unseeded (?:players|teams))(?: \\(continued\\))?|still to be played|not in touch yet|overdue|(?:player list|pairings|results|format announcement|reminder), part \\d+ of \\d+)$'
            + '|check the result at |ranked by |whoever is through comes first |contact your opponent |these rules are committed with |the draw policy is committed with |the final player list \\(including |the published bye limit and |the published draw settings \\()', 'i');
        const STATUS = / — (?:admitted|substitute)(?: \([^)]*\))?$/i;   // the end of a line in the admission audit
        // "12 May" and "May 12th" are dates, even with a player called May
        const MONTH_OR_DAY = /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?)$/i;
        const isDate = (word, before, after) => MONTH_OR_DAY.test(word) && (/(?:^|\s)\d{1,2}(?:st|nd|rd|th)?(?: of)? $/i.test(before) || /^ \d{1,2}(?:st|nd|rd|th)?(?![\w\]])/i.test(after)) && !/^\)? vs\.? /i.test(after);
        // Where "__" and "*" really underline or slant something: in pairs, around text, and not inside a word such as "snake__case" or "2*3*4"
        function pairedMarks(line, tokens) {
            const paired = new Set(), open = {}, word = /[\p{L}\p{N}]/u;
            for (const m of line.matchAll(tokens)) {
                const mark = m[2];
                if (mark !== '__' && mark !== '*') continue;
                const before = line[m.index - 1] || ' ', after = line[m.index + mark.length] || ' ';
                if (open[mark] !== undefined && !/\s/.test(before) && !word.test(after)) { paired.add(open[mark]).add(m.index); open[mark] = undefined; }
                else if (open[mark] === undefined && !/\s/.test(after) && !word.test(before)) open[mark] = m.index;
            }
            return paired;
        }
        function convertPost(text, from, to) {
            const bb = isBBCode(text), out = bb ? 'md' : 'bb';
            const map = new Map();
            from.forEach((n, i) => { if (n && to[i]) map.set(n, to[i]); });
            const alts = [...map.keys()].sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
            const names = alts.length ? new RegExp(`(?<![\\p{L}\\p{N}_-])(?<![\\p{L}\\p{N}]\\.)(?:${alts.join('|')})(?![\\p{L}\\p{N}_-])(?!\\.[\\p{L}\\p{N}])`, 'gu') : null;
            const changes = new Map();   // one entry per player, however often they are mentioned
            const literal = (t, lineStart, keep) => {
                if (names && !keep) {
                    const start = t.match(/^(?:Group (?:[1-9]|1[0-2])?[A-P](?::|, round \d+$| \(continued\)$)|Round \d+$|Sits out:|Bye:)/)?.[0].length || 0;   // a round robin's own headings
                    const end = STATUS.test(t) ? t.search(STATUS) : t.length, body = t.slice(start, end);
                    t = t.slice(0, start) + body.replace(names, (m, at) => {
                        if (isDate(m, body.slice(0, at), body.slice(at + m.length))) return m;
                        changes.set(m, map.get(m));
                        return map.get(m);
                    }) + t.slice(end);
                }
                return out === 'md' ? escMd(t, lineStart) : inlineOut([t], 'bb');
            };
            const inline = (line, isItem = false) => {
                const keep = !isItem && OWN_LINE.test(line.replace(bb ? /\[\/?(?:B|ICODE)\]/gi : /\*\*|\\/g, '').trim());
                const tokens = bb
                    ? /\[(\/?)(B|S|U|I)\]|\[ICODE\](.*?)\[\/ICODE\]|\[URL=([^\]]*)\](.*?)\[\/URL\]|(https?:\/\/[^\s<>[\]*]+(?<![.,;:!?)'"]))/gi
                    : /\\([\\`*_\[\]<>~|#+\-.)])|(\*\*|~~|__|\*)|`([^`]*)`|\[((?:\\.|[^\]\\])*)\]\(([^)\s]*)\)|(https?:\/\/[^\s<>[\]*]+(?<![.,;:!?)'"]))/g;
                let res = '', run = '', last = 0;
                let open = [], reopen = [];
                const TAGS = { '**': 'B', '~~': 'S', __: 'U', '*': 'I' }, MARKS = { B: '**', S: '~~', U: '__', I: '*' }, paired = bb ? null : pairedMarks(line, tokens);
                const start = tag => { res += `[${tag}]`; open.push(tag); };
                const flush = () => { if (run) { reopen.forEach(start); reopen = []; res += literal(run.replace(/\u200B/g, ''), res === '', keep); } run = ''; };
                for (const m of line.matchAll(tokens)) {
                    run += line.slice(last, m.index); last = m.index + m[0].length;
                    if (!bb && m[1] !== undefined) { run += m[1]; continue; }
                    if (!bb && (m[2] === '__' || m[2] === '*') && !paired.has(m.index)) { run += m[2]; continue; }
                    flush();
                    if (m[6]) { const url = bb ? m[6] : m[6].replace(/\\(.)/g, '$1'); res += bb ? url : `[URL=${bbUrl(url)}]${url}[/URL]`; }   // a bare address
                    else if (bb && m[2]) res += MARKS[m[2].toUpperCase()];
                    else if (bb && m[3] !== undefined) res += '`' + m[3] + '`';
                    else if (bb) res += mdLink(m[4], m[5]);
                    else if (m[2]) {
                        // BBCode closes the last opened first, but "***x***" closes them in either order. Whatever is open inside is closed too, and opened again if more text follows.
                        const tag = TAGS[m[2]], at = open.indexOf(tag);
                        if (reopen.includes(tag)) reopen = reopen.filter(x => x !== tag);
                        else if (at < 0) start(tag);
                        else { const inside = open.slice(at + 1); open.splice(at).reverse().forEach(x => { res += `[/${x}]`; }); reopen = [...inside, ...reopen]; }
                    }
                    else if (m[3] !== undefined) res += `[ICODE]${m[3]}[/ICODE]`;
                    else res += `[URL=${bbUrl(m[5])}]${m[4].replace(/\\(.)/g, '$1')}[/URL]`;
                }
                run += line.slice(last);
                flush();
                return res;
            };
            const lines = text.replace(/\r/g, '').replace(bb ? /\[\/QUOTE\](?=[^\n])/gi : /$^/, '$&\n').split('\n');
            const done = [];
            let box = null, list = null, n = 0;   // box: quote lines being collected
            const closeBox = () => {
                if (!box) return;
                done.push(out === 'bb' ? `[QUOTE]\n${box.join('\n')}\n[/QUOTE]` : box.map((l, i) => '> ' + l + (i < box.length - 1 ? '  ' : '')).join('\n'));
                box = null;
            };
            const closeList = () => { if (list && out === 'bb') done.push('[/LIST]'); list = null; };
            for (let line of lines) {
                let m;
                if (bb) {
                    if ((m = line.match(/^\s*\[QUOTE[^\]]*\](.*)$/i))) { closeList(); box = []; line = m[1]; if (!line) continue; }
                    if (box) {
                        const end = /\[\/QUOTE\]\s*$/i.test(line);
                        line = line.replace(/\[\/QUOTE\]\s*$/i, '');
                        if (line || !end) box.push(inline(line));
                        if (end) closeBox();
                        continue;
                    }
                    if ((m = line.match(/^\s*\[LIST(=1)?\]\s*$/i))) { list = m[1] ? 'ol' : 'ul'; n = 0; continue; }
                    if (/^\s*\[\/LIST\]\s*$/i.test(line)) { list = null; continue; }
                    if ((m = line.match(/^\s*\[\*\](.*)$/))) done.push((list === 'ol' ? `${++n}. ` : '- ') + inline(m[1], true));
                    else if ((m = line.match(/^\s*\[HEADING(?:=\d)?\](.*?)\[\/HEADING\]\s*$/i))) done.push('## ' + inline(m[1]));
                    else done.push(inline(line));
                } else {
                    line = line.replace(/ {2,}$/, '').replace(/^-# /, '');   // small text, which only Discord has
                    if ((m = line.match(/^\s*>\s?(.*)$/))) { closeList(); (box = box || []).push(inline(m[1])); continue; }
                    closeBox();
                    if ((m = line.match(/^\s*(?:([-*+])|\d+[.)])\s+(.*)$/))) {
                        const type = m[1] ? 'ul' : 'ol';
                        if (list !== type) { closeList(); list = type; done.push(type === 'ol' ? '[LIST=1]' : '[LIST]'); }
                        done.push('[*]' + inline(m[2], true));
                        continue;
                    }
                    closeList();
                    if ((m = line.match(/^#{1,6}\s+(.*)$/))) done.push(`[HEADING=2]${inline(m[1])}[/HEADING]`);
                    else done.push(inline(line));
                }
            }
            closeBox(); closeList();
            // Markdown needs two trailing spaces to keep neighbouring plain lines apart
            const plainLine = l => l && !/^(>|- |\d+\. |## )/.test(l);
            let result = out === 'md' ? done.map((l, i) => plainLine(l) && plainLine(done[i + 1]) ? l + '  ' : l).join('\n') : done.join('\n');
            if (changes.size) result += '\n\n' + renderDoc([{ lines: [[{ b: 'Name conversions:' }]] }, { list: 'ul', items: [...changes].sort((a, b) => a[0].localeCompare(b[0], undefined, { sensitivity: 'base', numeric: true })).map(([a, b]) => [`${a} → ${b}`]) }], out);
            return { text: result, count: changes.size, format: out };
        }

        function refreshPreviews() {
            ['tp-preview', 'list-preview', 'res-preview', 'play-preview', 'ch-preview', 'remind-preview', 'ch-remind-preview'].forEach(id => renderPreview(document.getElementById(id)));
            Object.keys(PART_BOXES).forEach(showParts);
        }

