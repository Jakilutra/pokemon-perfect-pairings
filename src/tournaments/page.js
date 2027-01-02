        const SERVER = 'tournaments-api.php', get = id => document.getElementById(id);
        let all = [], token = '', me = null, view = { community: null, archive: false, search: '' };

        async function ask(what, body) {
            const res = await fetch(`${SERVER}?do=${what}`, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-PP-Token': token }, body: JSON.stringify(body) });
            const data = await res.json();
            if (data?.app !== 'pokemon-perfect-tournaments') throw new Error('No public list');
            return data;
        }

        // Everything that hosts wrote goes in as text, never as HTML
        function make(tag, cls, ...children) { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...children.filter(c => c !== '' && c !== null && c !== undefined && c !== false)); return e; }
        const many = (n, one, more = one + 's') => `${n.toLocaleString('en-GB')} ${n === 1 ? one : more}`;
        const when = t => new Date(t * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
        // "3 hours", with the one unit that says most
        function span(seconds) {
            const s = Math.abs(seconds);
            return s < 90 ? 'a minute' : s < 5400 ? many(Math.round(s / 60), 'minute') : s < 172800 ? many(Math.round(s / 3600), 'hour') : many(Math.round(s / 86400), 'day');
        }
        const now = () => Date.now() / 1000;
        const same = text => text.trim().toLocaleLowerCase('en');

        // Where a draw has got to, in a few words
        function progress(d) {
            if (d.winner) return `Winner: ${d.winner}`;
            if (d.state === 'announced' || d.state === 'listed' && d.draw_time) return d.draw_time > now() ? `${d.state === 'listed' ? 'Players posted, draw' : 'Draw'} in ${span(d.draw_time - now())}` : 'Draw time has passed';
            return d.status || { listed: 'Open', drawn: 'Drawn', playing: 'Under way', finished: 'Finished' }[d.state];
        }
        const kind = d => d.about.charAt(0).toUpperCase() + d.about.slice(1);
        const size = d => d.players ? many(d.players, d.teams ? 'team' : 'player') : '';

        // ---------- the list ----------
        function communities() {
            const found = new Map();
            for (const t of all) { const key = same(t.community), c = found.get(key) || { key, name: t.community || 'Other', n: 0 }; c.n++; found.set(key, c); }
            return [...found.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
        }

        function renderList() {
            const groups = communities(), chosen = view.community !== null && groups.find(c => c.key === view.community);
            const chip = 'px-3.5 py-2 rounded-full text-sm font-semibold border transition ';
            const button = (cls, act, ...children) => { const b = make('button', cls, ...children); b.type = 'button'; b.addEventListener('click', act); return b; };
            get('communities').classList.toggle('hidden', !groups.length);
            get('communities').replaceChildren(...(view.community !== null && chosen ? [(() => {
                const b = button(chip + 'bg-pp-blue border-pp-blue text-white', () => { view.community = null; renderList(); get('communities').querySelector('button')?.focus(); }, `${chosen.name} (${chosen.n.toLocaleString('en-GB')})`, make('span', 'ml-2', '×'));
                b.lastChild.setAttribute('aria-hidden', 'true'); b.setAttribute('aria-label', `Show all communities, not only ${chosen.name}`);
                return b;
            })()] : groups.map(c => button(chip + 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-pp-blue', () => { view.community = c.key; renderList(); get('communities').querySelector('button').focus(); }, `${c.name} (${c.n.toLocaleString('en-GB')})`))));

            const words = same(view.search).split(/\s+/).filter(Boolean);
            const fits = all.filter(t => (view.community === null || !chosen || same(t.community) === view.community) && words.every(w => same([t.title, t.community, ...t.draws.flatMap(d => [d.round, d.winner, d.host, d.about])].join(' ')).includes(w)));
            const shown = fits.filter(t => t.archived === view.archive);
            get('shelves').replaceChildren(...[[false, 'Current'], [true, 'Archive']].map(([archive, name]) => {
                const b = button('shelf', () => { view.archive = archive; renderList(); get('shelves').children[Number(archive)].focus(); }, `${name} (${fits.filter(t => t.archived === archive).length})`);
                b.setAttribute('aria-pressed', String(view.archive === archive));
                return b;
            }));
            // Under way: whichever draw comes next first. Archive: the newest first.
            const next = t => Math.min(...t.draws.filter(d => ['announced', 'listed'].includes(d.state) && d.draw_time > now()).map(d => d.draw_time), Infinity);
            const newest = t => t.draws.every(isPast) ? Math.max(0, ...t.draws.map(d => d.draw_time)) : Math.max(t.updated, ...t.draws.map(d => d.updated));   // a past one by when it ended, and not by when it was added
            shown.sort((a, b) => (view.archive ? 0 : (next(a) === next(b) ? 0 : next(a) - next(b))) || newest(b) - newest(a));
            get('tournaments').replaceChildren(...shown.map(t => {
                const last = t.draws.at(-1), link = make('h3', 't-title font-title text-2xl leading-tight text-slate-900 dark:text-white', t.title || 'Tournament'), row = make('a', 'row',
                    make('div', 'min-w-0', link, make('p', 'text-sm text-slate-600 dark:text-slate-300 break-words', [view.community === null || !chosen ? t.community : '', last && (view.community === null && t.community ? last.about : kind(last)), last && size(last), t.draws.length > 1 ? many(t.draws.length, 'draw') : ''].filter(Boolean).join(', '))),
                    last ? make('div', 'min-w-0 sm:text-right', make('p', 'font-semibold text-slate-900 dark:text-white break-words', progress(last)), make('p', 'text-sm text-slate-600 dark:text-slate-300 break-words', [last.round && (/^\d+$/.test(last.round) ? `Round ${last.round}` : last.round), isPast(last) ? `ended ${day(last.draw_time)}` : last.draw_time ? `draw ${when(last.draw_time)}` : `updated ${when(last.updated)}`].filter(Boolean).join(', '))) : '');
                row.href = `#${t.id}`;
                return make('li', '', row);
            }));
            const elsewhere = fits.length;
            get('empty').classList.toggle('hidden', shown.length > 0);
            get('empty').textContent = !all.length ? 'No tournaments have been published yet.' : words.length && !elsewhere ? 'No tournaments match your search.' : view.archive ? 'Nothing in the archive yet.' : `No tournaments are under way. ${many(elsewhere, 'tournament')} in the archive.`;
        }

        // ---------- posts, with their formatting ----------
        // The Markdown that the pairings page writes, and no more than that. It is made into elements one by one, so nothing in a post can act as HTML.
        // bare: whether an address by itself becomes a link, which it does not in a list or a quote, where the names of players are
        function inline(text, bare = false) {
            const top = { el: document.createElement('span'), mark: '' }, stack = [top], TAGS = { '**': 'strong', '__': 'u', '~~': 's', '*': 'em' }, here = () => stack.at(-1);
            let plain = '';
            const flush = () => { if (plain) here().el.append(plain); plain = ''; }, put = e => { flush(); here().el.append(e); };
            for (let i = 0; i < text.length;) {
                const rest = text.slice(i), code = rest.match(/^`([^`]*)`/), link = rest.match(/^\[((?:\\.|[^\]\\])*)\]\(<?(https?:\/\/[^\s()<>]+)>?\)/) || bare && /(^|\s)$/.test(text.slice(0, i)) && rest.match(/^()(https?:\/\/[^\s<>*~]+)$/);
                const mark = here().mark && rest.startsWith(here().mark) ? here().mark : Object.keys(TAGS).find(m => rest.startsWith(m));
                if (/^\\[^\sA-Za-z0-9]/.test(rest)) { plain += rest[1]; i += 2; }
                else if (code) { put(make('code', '', code[1])); i += code[0].length; }
                else if (link) { const a = make('a', '', link[1].replace(/\\(.)/g, '$1') || link[2]); a.href = link[2]; a.rel = 'nofollow noopener'; put(a); i += link[0].length; }
                else if (/^ \(<t:\d+:R>\)/.test(rest)) i += rest.indexOf(')') + 1;   // how long that is from now, which only Discord can show
                else if (mark) {
                    flush();
                    if (here().mark === mark) stack.pop();
                    else { const el = make(TAGS[mark]); here().el.append(el); stack.push({ el, mark }); }
                    i += mark.length;
                } else { plain += text[i]; i++; }
            }
            flush();
            return [...top.el.childNodes];
        }
        const linesOf = (lines, each) => lines.flatMap((l, i) => i ? [make('br'), ...each(l)] : each(l));

        // Posts from before they were published with their formatting, and the text of a format: the name of each line stands out, and so does a line of its own
        function plainBlocks(text) {
            const named = l => { const m = l.match(/^([A-Z][^:]{0,40}:)( .+)$/); return m ? [make('strong', '', m[1]), m[2]] : [l]; };
            return text.split(/\n{2,}/).map(b => b.split('\n').filter(l => l.trim())).filter(b => b.length).map((lines, i) => lines.length === 1 && !/[:.]/.test(lines[0]) && !/^\[|\d-\d| vs /.test(lines[0]) ? make(i ? 'h5' : 'h4', '', lines[0]) : make('p', '', ...linesOf(lines, named)));
        }
        function richBlocks(text) {
            return text.split('\n\n').filter(b => b.trim()).map(b => {
                const lines = b.split('\n').map(l => l.replace(/ +$/, '')), all = re => lines.every(l => re.test(l)), cut = re => lines.map(l => l.replace(re, ''));
                if (/^## /.test(b) && lines.length === 1) return make('h4', '', ...inline(b.slice(3)));
                if (all(/^> ?/)) return make('blockquote', '', ...linesOf(cut(/^> ?/), l => inline(l)));
                if (all(/^- /)) return make('ul', '', ...cut(/^- /).map(l => make('li', '', ...inline(l))));
                if (all(/^\d+\. /)) { const ol = make('ol', '', ...cut(/^\d+\. /).map(l => make('li', '', ...inline(l)))); ol.start = parseInt(b, 10); return ol; }
                return make('p', '', ...linesOf(lines, l => inline(l, true)));
            });
        }
        const post = text => make('div', 'rich', ...(/^## /.test(text) ? richBlocks : plainBlocks)(text));

        // ---------- one tournament ----------
        const fold = (title, what, open = false) => { const d = make('details', 'pp-details border-t border-pp-border dark:border-slate-700', make('summary', 'py-3 text-base font-semibold', title), make('div', 'post pb-5 leading-relaxed text-slate-700 dark:text-slate-200', what)); d.open = open; return d; };
        const code = text => make('code', 'break-all', text), roundOf = ts => Math.max(1, Math.ceil((ts - 1692803367) / 3) + 1);   // the round of drand quicknet that belongs to a time

        // When the list was published, against the draw time: what this site can and cannot show
        function facts(d) {
            const out = [], fact = (name, ...text) => out.push(make('dt', 'font-semibold text-slate-900 dark:text-white', name), make('dd', 'min-w-0 break-words text-slate-700 dark:text-slate-200', ...text)), against = (...all) => { fact(...all); out.at(-1).className = 'min-w-0 break-words font-semibold text-amber-700 dark:text-amber-400'; };   // whatever speaks against the draw stands out
            if (d.draw_time) {
                fact('Draw time', when(d.draw_time) + (d.draw_time > now() ? `, in ${span(d.draw_time - now())}` : ''));
                fact('Unix timestamp', code(String(d.draw_time)));
                fact('Random number', 'drand quicknet round ', code(String(roundOf(d.draw_time))));
            }
            if (d.format_at && d.draw_time) fact('Format published', when(d.format_at));
            if (d.list_at) (d.draw_time && !inTime(d) ? against : fact)('Player list published', when(d.list_at) + (!d.draw_time ? '' : d.list_at < d.draw_time ? `, ${span(d.draw_time - d.list_at)} before the draw` : ', after the draw time. So this site cannot show that it was posted in time: look for the post on the forum.'));
            for (const [list, what] of [[d.other_formats, 'format'], [d.other_lists, 'player list']]) for (const x of list) {
                const wasLate = d.draw_time && d.list_at > d.draw_time && what === 'player list';
                against(what === 'format' ? 'Earlier format' : 'Earlier player list', `Another ${what} was published ${when(x.at)} and then replaced${wasLate ? ' after the draw time' : ''}. Its fingerprint was `, code(x.hash));
            }
            if (d.policy_hash) fact('Draw policy fingerprint', code(d.policy_hash));
            if (d.format_hash) fact('Format fingerprint', code(d.format_hash));
            return make('dl', 'facts grid gap-x-6 gap-y-1.5 sm:grid-cols-[max-content_minmax(0,1fr)] text-sm', ...out);
        }

        // The four steps of a draw, as on the pairings page, and in the box how it stands
        function road(d) {
            if (!d.draw_time) return make('div', 'road', make('p', 'road-box rounded-2xl text-xl font-bold', progress(d)));
            const order = /^order/.test(d.about), names = ['Announce', 'Players', 'Draw', ...(order ? [] : ['Results'])], over = d.state === 'finished' || order && d.state === 'drawn', at = Math.min(names.length - 1, { announced: 1, listed: 2, drawn: 3, playing: 3, finished: 3 }[d.state]);
            const steps = make('ol', '', ...names.map((name, i) => {
                const done = i < at || over, li = make('li', 'step', make('span', 'step-mark', done ? '\u2713' : String(i + 1)), make('span', 'step-name', name), make('span', 'step-state', done ? 'Done' : i === at ? 'Now' : ''));
                li.firstChild.setAttribute('aria-hidden', 'true'); li.dataset.state = done ? 'done' : i === at ? 'now' : 'later'; if (i === at) li.setAttribute('aria-current', 'step');
                return li;
            }));
            return make('div', 'road', steps, make('div', 'road-box', make('p', 'text-xl sm:text-2xl font-bold', progress(d)), inTime(d) && make('p', 'mt-1 text-sm', `The player list was published ${span(d.draw_time - d.list_at)} before the draw.`)));
        }
        const inTime = d => d.draw_time && d.list_at && d.list_at < d.draw_time;

        const takeOff = d => twice('Take it off the list', async () => { const r = await ask('remove', { id: d.id }); if (r.status !== 200 && r.status !== 404) throw new Error(r.error); await load(); });
        function stage(d, t) {
            if (isPast(d)) return pastStage(d, t);
            const round = /^\d+$/.test(d.round) ? `Round ${d.round}` : d.round, head = make('div', 'space-y-1', (round || t.draws.length > 1) && make('h3', 'font-title text-2xl leading-tight text-slate-900 dark:text-white break-words', round || kind(d)), make('p', 'text-sm text-slate-600 dark:text-slate-300', [round || t.draws.length === 1 ? kind(d) : '', size(d)].filter(Boolean).join(', ')));
            const parts = [head, road(d)];
            if (d.picture) {
                const img = make('img'); img.src = `${SERVER}?do=picture&id=${d.id}&v=${d.version}`; img.alt = `${d.title}: ${d.about}. ${progress(d)}. The same is written out under Results and Pairings.`; img.loading = 'lazy';
                const box = make('div', 'picture overflow-x-auto rounded-xl', img); box.tabIndex = 0; box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Picture of the draw');
                parts.push(box);
            }
            if (d.draw_time) parts.push(facts(d));
            const links = [];
            if (d.verify) { const a = make('a', 'px-4 py-2.5 rounded-xl text-sm font-semibold bg-pp-blue text-white shadow-sm hover:brightness-90 transition', 'Check this draw'); a.href = `pairings.html#t=${t.id}.${d.id}`; links.push(a); }
            if (t.mine) links.push(takeOff(d));
            if (links.length) parts.push(make('div', 'flex flex-wrap items-center gap-x-5 gap-y-2', ...links));
            const posts = d.posts || {};
            // Without a picture, the newest post is open
            const written = [['results', 'Results'], ['pairings', 'Pairings'], ['list', 'Player list post'], ['announcement', 'Format announcement']].filter(([key]) => posts[key]);
            parts.push(make('div', 'border-b border-pp-border dark:border-slate-700', d.names.length ? fold(`${d.teams ? 'Teams' : 'Players'} (${d.names.length})`, make('ul', d.teams ? 'names teams' : 'names', ...d.names.map(n => make('li', '', n)))) : '',
                ...written.map(([key, name], i) => fold(name, post(posts[key]), !i && !d.picture))));
            return make('section', 'stage py-6 space-y-4', ...parts);
        }

        // Anything that takes something away needs a second click
        function twice(text, act) {
            const b = make('button', 'text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white start-small', text);
            let armed = 0;
            b.type = 'button';
            b.addEventListener('click', async () => {
                if (Date.now() > armed) { armed = Date.now() + 5000; b.textContent = 'Click again to take it off'; setTimeout(() => { if (Date.now() >= armed) b.textContent = text; }, 5000); return; }
                try { await act(); } catch (e) { b.textContent = 'That did not work. Reload the page and try again.'; }
            });
            return b;
        }

        async function renderDetail(id) {
            const { status, tournament: t, error } = await ask(`tournament&id=${id}`);
            if (location.hash !== `#${id}`) return;   // another one was opened meanwhile
            const back = make('a', 'start-small inline-flex items-center', 'All public draws'); back.href = '#';
            if (status !== 200) { get('detail').replaceChildren(back, make('p', 'mt-4', status === 404 ? 'This tournament is not on the list any more.' : error)); show('detail'); return; }
            const title = make('h2', 'page-head', t.title || 'Tournament'), hosts = [...new Set(t.draws.map(d => d.host).filter(Boolean))];
            title.tabIndex = -1;
            const head = make('div', 'mt-4 space-y-2', title, make('p', 'text-slate-600 dark:text-slate-300 break-words', [t.community, hosts.length ? `hosted by ${hosts.join(' and ')}` : ''].filter(Boolean).join(', ')));
            if (t.mine && !t.draws.every(isPast)) {
                const b = make('button', 'start-small', t.archived ? 'Move back to current tournaments' : 'Move to the archive');
                b.type = 'button';
                b.addEventListener('click', async () => { try { const r = await ask('archive', { id, archived: !t.archived }); if (r.status !== 200) throw new Error(r.error); await load(); } catch (e) { b.textContent = 'That did not work. Reload the page and try again.'; } });
                head.append(b);
            }
            document.title = `${t.title || 'Tournament'} — Pokémon Perfect Pairings`;
            // The newest stage is what most people come for
            get('detail').replaceChildren(back, head, ...[...t.draws].reverse().map(d => stage(d, t)));
            show('detail'); title.focus({ preventScroll: true }); window.scrollTo(0, 0);
        }

        function show(which) { for (const id of ['message', 'list', 'detail', 'add', 'backups']) get(id).classList.toggle('hidden', id !== which); get('gone').classList.toggle('hidden', !['list', 'backups'].includes(which) || !get('gone').children.length); }

        async function load() {
            try {
                const id = location.hash.match(/^#([0-9a-f]{16})$/)?.[1];
                if (!token) { me = (await ask('me')).host || null; token = me?.token || ''; }
                get('btn-add').classList.toggle('hidden', !token);
                if (id) { await renderDetail(id); return; }
                const r = await ask('list');
                if (location.hash.match(/^#([0-9a-f]{16})$/)) return;   // a tournament was opened meanwhile
                if (r.status !== 200) throw new Error(r.error);
                all = r.tournaments;
                document.title = 'Public draws — Pokémon Perfect Pairings';
                await loadBackups();
                renderList();
                if (location.hash === '#add' && token) { startPast(); return; }
                if (location.hash === '#backups' && backups) { startBackups(); return; }
                show('list');
            } catch (e) {
                get('message').textContent = 'The public list could not be loaded. Reload the page to try again.';
                show('message');
            }
        }
        get('search').addEventListener('input', e => { view.search = e.target.value; renderList(); });
        window.addEventListener('hashchange', load);
        setupPast();
        setupBackups();
        load();
