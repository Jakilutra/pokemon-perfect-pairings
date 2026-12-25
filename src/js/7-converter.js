        // Translate a post written by this page between Markdown and BBCode, swapping listed names on the way.
        // Names are swapped in one pass (so swaps never chain) and only in visible text, never in links or code.
        const isBBCode = text => /(^|[^\\])\[\/?(b|s|quote|list|code|icode|url|heading)(=[^\]]*)?\]/i.test(text);
        function convertPost(text, from, to) {
            const bb = isBBCode(text), out = bb ? 'md' : 'bb';
            const map = new Map();
            from.forEach((n, i) => { if (n && to[i]) map.set(n, to[i]); });
            const alts = [...map.keys()].sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
            const names = alts.length ? new RegExp(`(?<![\\p{L}\\p{N}_-])(?<![\\p{L}\\p{N}]\\.)(?:${alts.join('|')})(?![\\p{L}\\p{N}_-])(?!\\.[\\p{L}\\p{N}])`, 'gu') : null;
            const changes = new Map();   // one entry per player, however often they are mentioned
            const literal = (t, lineStart) => {
                if (names) t = t.replace(names, m => { changes.set(m, map.get(m)); return map.get(m); });
                return out === 'md' ? escMd(t, lineStart) : inlineOut([t], 'bb');
            };
            const inline = line => {
                const tokens = bb
                    ? /\[(\/?)(B|S)\]|\[ICODE\](.*?)\[\/ICODE\]|\[URL=([^\]]*)\](.*?)\[\/URL\]/gi
                    : /\\([\\`*_\[\]<>~#+\-.)])|(\*\*|~~)|`([^`]*)`|\[((?:\\.|[^\]\\])*)\]\(([^)\s]*)\)/g;
                let res = '', run = '', last = 0;
                const open = {};
                const flush = () => { if (run) res += literal(run.replace(/\u200B/g, ''), res === ''); run = ''; };
                for (const m of line.matchAll(tokens)) {
                    run += line.slice(last, m.index); last = m.index + m[0].length;
                    if (!bb && m[1] !== undefined) { run += m[1]; continue; }
                    flush();
                    if (bb && m[2]) res += m[2].toUpperCase() === 'B' ? '**' : '~~';
                    else if (bb && m[3] !== undefined) res += '`' + m[3] + '`';
                    else if (bb) res += `[${escMd(m[5])}](${mdUrl(m[4])})`;
                    else if (m[2]) { const tag = m[2] === '**' ? 'B' : 'S'; res += open[tag] ? `[/${tag}]` : `[${tag}]`; open[tag] = !open[tag]; }
                    else if (m[3] !== undefined) res += `[ICODE]${m[3]}[/ICODE]`;
                    else res += `[URL=${m[5]}]${m[4].replace(/\\(.)/g, '$1')}[/URL]`;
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
                    if ((m = line.match(/^\s*\[\*\](.*)$/))) done.push((list === 'ol' ? `${++n}. ` : '- ') + inline(m[1]));
                    else if ((m = line.match(/^\s*\[HEADING(?:=\d)?\](.*?)\[\/HEADING\]\s*$/i))) done.push('## ' + inline(m[1]));
                    else done.push(inline(line));
                } else {
                    line = line.replace(/ {2,}$/, '');
                    if ((m = line.match(/^\s*>\s?(.*)$/))) { closeList(); (box = box || []).push(inline(m[1])); continue; }
                    closeBox();
                    if ((m = line.match(/^\s*(?:([-*+])|\d+[.)])\s+(.*)$/))) {
                        const type = m[1] ? 'ul' : 'ol';
                        if (list !== type) { closeList(); list = type; done.push(type === 'ol' ? '[LIST=1]' : '[LIST]'); }
                        done.push('[*]' + inline(m[2]));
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
            ['tp-preview', 'list-preview', 'res-preview'].forEach(id => renderPreview(document.getElementById(id)));
        }

