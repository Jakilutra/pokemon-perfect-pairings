        'use strict';
        // ============================================================
        // PAST TOURNAMENTS: results from before this tool, or from without it. A host pastes the old post, and it goes into the archive.
        // ============================================================
        // They are kept like a finished draw that has a date and no fingerprint, so the server needs nothing new for them, and nobody can take one for a draw that can be checked.
        // The post is under "results" as it was pasted, and the address of its thread under "announcement".
        const isPast = d => d.state === 'finished' && d.draw_time > 0 && !d.policy_hash;
        const day = t => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
        const webLink = v => /^https?:\/\/[^\s<>"']{3,1000}$/i.test(String(v).trim()) ? String(v).trim() : '';
        const isForum = text => /\[\/?(?:b|url|user|heading|spoiler|list|table|size|center|quote)\b[^\]\n]*\]/i.test(text);

        // ---------- how an old post looks ----------
        // The BBCode of the forum, made into elements one by one, so nothing in a post can act as HTML. What is not a tag here, such as [Gen 1], stays as it is.
        const OWN_PICTURES = /^https:\/\/(?:www\.)?pokemonperfect\.com\//i;   // pictures from elsewhere are links, so that opening a tournament tells no other site who reads it
        const hiddenPart = (title, ...inside) => make('details', 'old-spoiler', make('summary', '', title), make('div', '', ...inside));
        function forumPost(text) {
            const span = () => make('span'), box = cls => () => make('div', cls), heading = v => make(Number(v) > 2 ? 'h5' : 'h4');
            const TAGS = { b: () => make('strong'), u: () => make('u'), i: () => make('em'), s: () => make('s'), icode: () => make('code'), code: () => make('pre'), heading, center: box('text-center'), left: box(''), right: box('text-right'), indent: box('pl-6'), size: span, color: span, font: span, user: () => make('strong'), quote: () => make('blockquote'),
                url: v => { const a = make('a'); if (webLink(v)) { a.href = webLink(v); a.rel = 'nofollow noopener'; } return a; }, list: v => make(v === '1' ? 'ol' : 'ul'), '*': () => make('li'), table: () => make('table'), tr: () => make('tr'), th: () => make('th'), td: () => make('td'), ispoiler: () => hiddenPart('Spoiler'), spoiler: v => hiddenPart(v || 'Spoiler') };
            const names = Object.keys(TAGS).filter(t => t !== '*').join('|'), OPEN = new RegExp(`^\\[(${names})(?:=([^\\]]*)|\\s[^\\]]*)?\\]`, 'i'), CLOSE = new RegExp(`^\\[\\/(${names})\\]`, 'i');
            const top = make('div', 'rich old-post'), stack = [{ tag: '', el: top }], here = () => { const { tag, el } = stack.at(-1); return /spoiler$/.test(tag) ? el.lastChild : el; };
            const put = e => here().append(e), close = tag => { const at = stack.findLastIndex(x => x.tag === tag); if (at > 0) stack.length = at; };
            // A line break next to a part that has a line of its own would be an empty line
            const source = text.replace(/\r\n?/g, '\n').replace(/(\[\/?(?:spoiler|heading|center|list|table|tr|quote|left|right|indent)\b[^\]]*\]|\[\/t[dh]\])[ \t]*\n/gi, '$1').replace(/\n+(?=\[\/(?:list|spoiler|quote|table|tr)\]|\[\*\])/gi, '').replace(/\n{3,}/g, '\n\n').trim();
            for (let i = 0; i < source.length;) {
                const rest = source.slice(i, i + 3000); let m;
                if (rest[0] === '\n') { put(make('br')); i++; continue; }
                if (rest[0] !== '[') { const n = rest.search(/[[\n]/); const t = n < 0 ? rest : rest.slice(0, n); put(t); i += t.length; continue; }
                if ((m = rest.match(/^\[attach\b[^\]]*\]\d+\[\/attach\]/i))) { i += m[0].length; continue; }   // a file of the forum, which only the forum can show
                if ((m = rest.match(/^\[img\b([^\]]*)\]\s*([^[\s]+)\s*\[\/img\]/i))) {
                    const url = webLink(m[2]), size = m[1].match(/(\d{1,4})x(\d{1,4})/);
                    if (OWN_PICTURES.test(url)) { const img = make('img'); img.src = url; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; if (size) { img.width = Number(size[1]); img.height = Number(size[2]); } put(img); }
                    else if (url) { const a = make('a', '', 'Picture'); a.href = url; a.rel = 'nofollow noopener'; put(a); }
                    i += m[0].length; continue;
                }
                if ((m = rest.match(/^\[date\](\d{1,10})\[\/date\]/i))) { put(when(Number(m[1]))); i += m[0].length; continue; }
                if ((m = rest.match(/^\[url\]\s*([^[\]\s]+)\s*\[\/url\]/i))) { const a = make('a', '', m[1]); if (webLink(m[1])) { a.href = webLink(m[1]); a.rel = 'nofollow noopener'; } put(a); i += m[0].length; continue; }
                if ((m = rest.match(/^\[hr\](?:\[\/hr\])?/i))) { put(make('hr')); i += m[0].length; continue; }
                if (rest.startsWith('[*]')) { const list = stack.findLastIndex(x => x.tag === 'list'), item = stack.findLastIndex(x => x.tag === '*'); if (item > list) stack.length = item; if (list >= 0) { const el = make('li'); here().append(el); stack.push({ tag: '*', el }); } i += 3; continue; }
                if ((m = rest.match(CLOSE))) { close(m[1].toLowerCase()); i += m[0].length; continue; }
                if ((m = rest.match(OPEN))) { const tag = m[1].toLowerCase(), el = TAGS[tag]((m[2] || '').replace(/^['"]|['"]$/g, '')); put(el); stack.push({ tag, el }); i += m[0].length; continue; }
                put('['); i++;
            }
            return top;
        }
        // A message from Discord: its headings, quotes and lists by the line, and what stands between two bars as a part to open
        function chatPost(text) {
            const spoken = text.replace(/\r\n?/g, '\n').replace(/<t:(\d{1,10})(?::\w)?>/g, (_, t) => when(Number(t))).replace(/<a?:(\w+):\d+>/g, ':$1:').replace(/<@!?\d+>/g, '@player');
            const lines = part => part.split('\n').map(l => {
                const m = l.match(/^(#{1,3} |-# |> |[-*] )?([^]*)$/), body = inline(m[2], true);
                return /^#/.test(m[1] || '') ? make(m[1].length > 3 ? 'h5' : 'h4', '', ...body) : m[1] === '> ' ? make('div', 'old-quote', ...body) : m[1] === '-# ' ? make('div', 'text-xs', ...body) : m[1] ? make('div', 'pl-4', '• ', ...body) : make('div', 'min-h-[1em]', ...body);
            });
            const parts = spoken.split('||');
            return make('div', 'rich old-post', ...parts.flatMap((p, i) => i % 2 && i < parts.length - 1 ? /\n/.test(p.trim()) ? [hiddenPart('Scores and other spoilers', ...lines(p.replace(/^> /, '> ').trim()))] : [hiddenPart('Spoiler', ...lines(p.trim()))] : lines(p.replace(/^\n|\n$/g, ''))));
        }
        const oldPost = text => isForum(text) ? forumPost(text) : chatPost(text);

        // ---------- what a post says ----------
        const bare = t => String(t).replace(/\[\/?(?:b|u|i|s|user|url|size|color|font|center|icode|heading|img|td|th|tr|table)\b[^\]]*\]/gi, '').replace(/\*\*|__|~~|`|\|\|/g, '').replace(/\\([^\sA-Za-z0-9])/g, '$1').trim();
        const FORMATS = ['team double elimination', 'team round robin', 'team bracket', 'double elimination', 'single elimination', 'round robin', 'Swiss', 'Bo3 bracket', 'gauntlet'];
        // Reads what it can. The host sees all of it, and can correct it before anything is published.
        function readPast(text) {
            const said = name => bare(text.match(new RegExp(`^[\\s>]*(?:\\[B\\]|\\*\\*)?${name}:(?:\\[/B\\]|\\*\\*)?[ \\t]*(.+)$`, 'im'))?.[1] || ''), users = part => [...part.matchAll(/\[USER=\d+\]@?([^[\]]+)\[\/USER\]/gi)].map(m => m[1].trim());
            const spoilers = [...text.matchAll(/\[SPOILER(?:=([^\]]*))?\]([^]*?)\[\/SPOILER\]/gi)].map(m => ({ title: (m[1] || '').replace(/^['"]|['"]$/g, ''), body: m[2] }));
            // The title: of a message, as this tool writes it, or from "→ Master Tournament #2", which makes this one #1
            const head = text.match(/^#{1,2} (.+)$/m), next = bare(text.split('\n').find(l => /→/.test(l))?.split('→').pop() || '').match(/^(.{3,80}?) ?#(\d+)$/);
            const title = said('Tournament') || (head && bare(head[1]).replace(/\s*\((?:signups|brackets|results|round \d+|finals?)\).*$/i, '')) || (next && Number(next[2]) > 1 ? `${next[1]} #${Number(next[2]) - 1}` : '');
            const list = spoilers.find(s => /signups|players|entrants|participants/i.test(s.title))?.body || text.match(/signups\W*\n((?:[\s>]*\d+[.,)] .+\n?){2,})/i)?.[1] || '';
            const numbered = list.split('\n').map(l => bare(l.replace(/^[\s>]*\d+[.,)]\s*/, '')).replace(/\s*\((?:sub(?:stitute)?|late)\)$/i, '').replace(/^@/, '')).filter(n => n && !/^<@/.test(n)), all = [...new Map(users(list).length > 1 ? users(list).map(n => [same(n), n]) : numbered.length > 1 ? numbered.map(n => [same(n), n]) : users(text).map(n => [same(n), n])).values()];
            const row = [...text.matchAll(/\[TR\]([^]*?)\[\/TR\]/gi)].map(m => m[1]).find(r => /\b1st\b/i.test(bare(r))), final = spoilers.find(s => /^finals? scores/i.test(s.title))?.body.split('\n').find(l => !/bronze|third/i.test(l) && users(l).length) || '';
            const cheer = text.match(/congratulations to\W*([^|!\n]{2,60})/i)?.[1] || '';
            const winner = said('Winner') || said('Champion') || (row && users(row)[0]) || users((final.match(/\[B\]\s*\[USER[^]*?\[\/B\]/i) || [''])[0])[0] || (/^\d+>?\s*$/.test(cheer) ? '' : bare(cheer).replace(/^@/, '').trim());
            const times = [...text.matchAll(/\[DATE\](\d{9,10})\[\/DATE\]|<t:(\d{9,10})(?::\w)?>/gi)].map(m => Number(m[1] || m[2])).filter(t => t < now() + 86400);
            return { title, community: said('Community'), winner, date: times.length ? Math.max(...times) : 0, about: FORMATS.find(f => bare(text).toLowerCase().includes(f.toLowerCase())) || '', players: all };
        }

        // ---------- the form ----------
        let editing = null, typedFields = new Set();   // editing: {id, tournament, version} of one that is on the list already. typedFields: what the host wrote, which reading the post again leaves alone
        const PAST_FIELDS = ['title', 'community', 'date', 'winner', 'about', 'host', 'link', 'players'];
        const pastField = k => get(`past-${k}`), lineList = text => [...new Map(text.split('\n').map(l => l.trim()).filter(Boolean).map(n => [same(n), n])).values()];
        function fillPast(values, all = false) {
            for (const [k, v] of Object.entries(values)) if (v !== undefined && (all || !typedFields.has(k))) pastField(k).value = v;
        }
        function startPast(t = null, d = null) {
            editing = d ? { id: d.id, tournament: t.id, version: d.version } : null;
            typedFields = new Set(d ? PAST_FIELDS : []);
            get('add-title').textContent = d ? `Edit ${t.title}` : 'Add a past tournament';
            get('past-post').value = d ? d.posts.results || '' : '';
            fillPast(d ? { title: d.tournament || d.title, community: d.community, date: new Date(d.draw_time * 1000).toISOString().slice(0, 10), winner: d.winner, about: d.about, host: d.host, link: webLink(d.posts.announcement || ''), players: d.names.join('\n') }
                : { title: '', community: communities()[0]?.name || 'Pokémon Perfect', date: '', winner: '', about: '', host: me?.name || '', link: '', players: '' }, true);
            get('past-problem').textContent = ''; get('btn-past').textContent = d ? 'Publish the changes' : 'Publish to the archive';
            previewPast(); show('add'); get('add-title').focus({ preventScroll: true }); window.scrollTo(0, 0);
        }
        function previewPast() {
            const text = get('past-post').value, names = lineList(pastField('players').value), unnamed = (text.match(/<@!?\d+>/g) || []).length;
            get('past-fields').classList.toggle('hidden', !text.trim() && !editing);
            const bracket = pastBracketBox(text);
            get('past-bracket').replaceChildren(bracket || make('p', 'text-sm text-slate-600 dark:text-slate-300', 'No bracket: this needs the score of every match of a single elimination bracket, each on a line of its own such as "[1] Ann 3-1 Bob [8]".'));
            get('past-preview').replaceChildren(...(text.trim() ? [oldPost(text)] : []));
            get('past-players-text').textContent = names.length ? `Players, one per line (${names.length})` : 'Players, one per line';
            get('past-note').textContent = !text.trim() || isForum(text) ? '' : unnamed ? `Discord only gives numbers for ${many(unnamed, 'mention')}, which show as "@player". The forum post has the names.` : /\*\*|^[>#] /m.test(text) ? '' : 'This looks like text copied from a page, so its formatting is gone. Copy the source of the post to keep it.';
        }
        function readPasted() {
            const text = get('past-post').value, r = readPast(text), bracket = pastBracket(text);
            r.winner ||= bracket?.champion || ''; if (bracket && r.players.length < 2) r.players = bracket.players;
            fillPast({ title: r.title, ...(r.community ? { community: r.community } : {}), winner: r.winner, about: r.about, players: r.players.join('\n'), ...(r.date ? { date: new Date(r.date * 1000).toISOString().slice(0, 10) } : {}) });
            previewPast();
        }
        // What is wrong with the form, or null and what goes to the server
        function pastEntry() {
            const v = k => pastField(k).value.trim(), text = get('past-post').value.trim(), at = Date.parse(`${v('date')}T12:00:00Z`) / 1000, names = lineList(v('players')), link = webLink(v('link'));
            const problem = !text ? ['post', 'Paste the post with the results first.'] : text.length > 400000 ? ['post', 'This post is too long for the list. Leave out a part of it.'] : !v('title') ? ['title', 'Give the tournament a name.'] : !(at > 0) ? ['date', 'Enter the date on which it ended. If you do not know it exactly, choose one that is close.'] : at > now() + 86400 ? ['date', 'This date is still to come. Tournaments that are under way are published from My draws.']
                : names.length > 2000 ? ['players', 'The list holds up to 2,000 players.'] : v('link') && !link ? ['link', 'The address of the thread has to start with https://.'] : null;
            if (problem) return { problem };
            const title = v('title').slice(0, 200), about = v('about').slice(0, 200);
            return { title, body: { id: editing?.id || freshId(), tournament: editing?.tournament || freshId(), version: editing?.version || 0, state: 'finished', final: true, draw_time: at, picture: '', draw: JSON.stringify({ past: true }),
                summary: { community: v('community').slice(0, 200), tournament: title, round: '', title, host: v('host').slice(0, 200), about, status: '', winner: v('winner').slice(0, 200), players: names.length, teams: /^team/i.test(about), names: names.map(n => n.slice(0, 200)), format_hash: '', policy_hash: '', verify: '', posts: { results: text, ...(link ? { announcement: link } : {}) } } } };
        }
        const freshId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
        let sameAsked = '';
        async function publishPast() {
            const button = get('btn-past'), say = text => { get('past-problem').textContent = text; }, { problem, title, body } = pastEntry();
            if (problem) { say(problem[1]); (problem[0] === 'post' ? get('past-post') : pastField(problem[0])).focus(); return; }
            // The server puts draws with the name of a tournament that is under way into that one
            const twin = !editing && all.find(t => same(t.title) === same(title) && same(t.community) === same(body.summary.community));
            if (twin && !twin.archived) { say(`"${twin.title}" is under way on this list already. Give this one another name, such as one with its number or year.`); pastField('title').focus(); return; }
            if (twin && sameAsked !== same(title)) { sameAsked = same(title); say(`"${twin.title}" is in the archive already. Press the button again if this is another tournament.`); return; }
            button.disabled = true; say('Publishing…');
            try {
                const r = await ask('publish', body);
                if (r.status !== 200) throw new Error(r.error);
                say(''); sameAsked = ''; added = title;
                if (location.hash === `#${r.tournament}`) await load(); else location.hash = `#${r.tournament}`;
            } catch (e) { say(e.message || 'That did not work. Try again.'); }
            button.disabled = false;
        }
        let added = '';   // the name of the one that was just published, to say so on its page

        // ---------- a past tournament on the page ----------
        function pastStage(d, t) {
            const parts = [make('p', 'text-sm text-slate-600 dark:text-slate-300', [kind(d), size(d)].filter(Boolean).join(', ')), make('div', 'road', make('p', 'road-box rounded-2xl text-xl font-bold', progress(d)))], link = webLink(d.posts?.announcement || ''), buttons = [];
            if (added) { const done = make('p', 'font-semibold text-emerald-800 dark:text-emerald-300', `${added} is in the archive.`), more = make('a', 'start-small inline-flex items-center', 'Add another one'); more.href = '#add'; done.setAttribute('role', 'status'); parts.unshift(make('div', 'flex flex-wrap items-center gap-x-5 gap-y-2', done, more)); added = ''; }
            parts.push(make('p', 'text-sm text-slate-700 dark:text-slate-200', `Ended on ${day(d.draw_time)}. This tournament was not drawn with this tool, so there is no draw to check.`));
            if (link) { const a = make('a', 'px-4 py-2.5 rounded-xl text-sm font-semibold bg-pp-blue text-white shadow-sm hover:brightness-90 transition', 'Open the thread'); a.href = link; a.rel = 'noopener'; buttons.push(a); }
            if (t.mine) { const b = make('button', 'start-small', 'Edit'); b.type = 'button'; b.addEventListener('click', () => startPast(t, d)); buttons.push(b, takeOff(d)); }
            if (buttons.length) parts.push(make('div', 'flex flex-wrap items-center gap-x-5 gap-y-2', ...buttons));
            // Closed, as the scores in the post are
            const bracket = pastBracketBox(d.posts?.results || ''), folds = [bracket && fold('Bracket', bracket), d.names.length && fold(`${d.teams ? 'Teams' : 'Players'} (${d.names.length})`, make('ul', d.teams ? 'names teams' : 'names', ...d.names.map(n => make('li', '', n))))].filter(Boolean);
            if (folds.length) parts.push(make('div', 'border-b border-pp-border dark:border-slate-700', ...folds));
            if (d.posts?.results) parts.push(make('div', 'post leading-relaxed text-slate-700 dark:text-slate-200 overflow-x-auto', oldPost(d.posts.results)));
            return make('section', 'stage py-6 space-y-4', ...parts);
        }
        function setupPast() {
            get('past-post').addEventListener('input', readPasted);
            for (const k of PAST_FIELDS) pastField(k).addEventListener('input', () => { typedFields.add(k); if (k === 'players') previewPast(); });
            get('past-form').addEventListener('submit', e => { e.preventDefault(); publishPast(); });
            get('btn-past-cancel').addEventListener('click', () => { if (location.hash === '#add') location.hash = ''; else load(); });
        }
