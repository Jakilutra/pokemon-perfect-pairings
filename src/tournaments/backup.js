        // ---------- backups: for hosts who are connected ----------
        // The server saves the whole list every night, and says what an earlier backup had that the next one did not. Hosts can also save and read a file themselves.
        let backups = null, incoming = null;   // backups: null where the server makes none. incoming: what a chosen file has that the list does not
        const dayOf = t => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
        const press = (text, act, cls = 'start-small') => { const b = make('button', cls, text); b.type = 'button'; b.addEventListener('click', act); return b; };

        async function loadBackups() {
            try { const r = token ? await ask('backups') : null; backups = r?.status === 200 ? r.backups : null; } catch (e) { backups = null; }
            get('btn-backups').classList.toggle('hidden', !backups);
            renderGone();
        }

        // What is gone, with the way back beside it
        function renderGone() {
            const box = get('gone'), open = (backups || []).filter(b => b.gone.length && !b.seen), last = backups?.[0], parts = [];
            if (last && now() - last.made > 50 * 3600) parts.push(make('p', 'font-semibold', `The last automatic backup was ${span(now() - last.made)} ago. Look at the scheduled task "Pokemon Perfect backup" on the server.`));
            for (const b of open) {
                const groups = new Map();
                for (const g of b.gone) { const key = g.less.length ? g.draw : g.tournament; groups.set(key, [...(groups.get(key) || []), g]); }
                const problem = make('p', 'text-sm font-semibold text-red-700 dark:text-red-300 empty:hidden'); problem.setAttribute('role', 'alert');
                const act = async (button, what, body) => { button.disabled = true; problem.textContent = ''; try { const r = await ask(what, { backup: b.id, ...body }); if (r.status !== 200) throw new Error(r.error); await load(); } catch (e) { problem.textContent = e.message || 'That did not work. Try again.'; button.disabled = false; } };
                parts.push(make('div', 'space-y-3', make('h3', 'font-bold', `${b.gone.some(g => !g.less.length) ? 'Deleted' : 'Changed'} since the backup of ${dayOf(b.made)}`),
                    make('ul', 'space-y-2', ...[...groups.values()].map(all => {
                        const g = all[0], name = `${g.title || 'Tournament'}${g.round && (all.length === 1 && g.of > 1 || g.less.length) ? `, ${/^\d+$/.test(g.round) ? `round ${g.round}` : g.round}` : ''}`;
                        const back = press(g.less.length ? 'Put the old one back' : 'Put it back', () => act(back, 'putback', { draws: all.map(x => x.draw) }));
                        back.setAttribute('aria-label', `${back.textContent}: ${name}`);
                        return make('li', 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2', make('span', 'min-w-0 break-words', make('strong', '', name), g.less.length ? `: ${g.less.join('. ')}.` : all.length > 1 ? ` (${all.length} draws)` : '', !g.less.length && g.community ? ` in ${g.community}` : ''), back);
                    })), make('div', 'flex flex-wrap items-center gap-x-4 gap-y-2', (() => { const fine = press('This was on purpose', () => act(fine, 'seen', {})); return fine; })(), make('span', 'text-sm', 'Then this notice goes, and that backup is deleted after 30 days.')), problem));
            }
            box.replaceChildren(...parts);
        }

        // ---------- the page with the backups ----------
        function renderBackups() {
            const mine = all.filter(t => t.mine).length, last = backups[0];
            get('backup-last').replaceChildren(...(last ? [`The server saves the whole list every night. Last time: ${when(last.made)}, ${many(last.tournaments, 'tournament')}.`] : ['The server makes no backups yet. On the server, in the web folder, run ', make('code', 'break-all', 'php tournaments-api.php setup'), ' and then the command it prints at the end.']));
            get('btn-export').textContent = `Export ${many(mine, 'tournament')}`; get('btn-export').disabled = !mine;
            get('backup-kept').classList.toggle('hidden', !backups.length);
            get('backup-files').replaceChildren(...backups.map((b, i) => make('li', 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2', make('span', 'min-w-0', make('strong', '', dayOf(b.made)), `, ${many(b.tournaments, 'tournament')}. ${i ? 'Kept because it has something that is gone now.' : 'The newest.'}`),
                (() => { const d = press('Download', () => saveFile(d, `backup&id=${b.id}`, b.made)); d.setAttribute('aria-label', `Download the backup of ${dayOf(b.made)}`); return d; })())));
        }
        function startBackups() {
            incoming = null; get('import-file').value = ''; get('import-text').textContent = ''; get('btn-import').classList.add('hidden'); get('backup-problem').textContent = '';
            renderBackups(); show('backups'); get('backups-title').focus({ preventScroll: true }); window.scrollTo(0, 0);
        }
        async function saveFile(button, what, made) {
            button.disabled = true; get('backup-problem').textContent = '';
            try {
                const r = await ask(what); if (r.status !== 200) throw new Error(r.error);
                const a = make('a'), url = URL.createObjectURL(new Blob([JSON.stringify(r.backup)], { type: 'application/json' }));
                a.href = url; a.download = `public-draws-${new Date(made * 1000).toISOString().slice(0, 10)}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
            } catch (e) { get('backup-problem').textContent = e.message || 'That did not work. Try again.'; }
            button.disabled = false;
        }
        // Which draws of a file the list does not have, or only an older copy of
        function compareFile(text) {
            let data; try { data = JSON.parse(text); } catch (e) { /* said below */ }
            if (data?.app !== 'pokemon-perfect-public-draws' || data.format !== 1 || !Array.isArray(data.tournaments)) return null;
            const listed = new Map(all.flatMap(t => t.draws.map(d => [d.id, d.updated]))), found = [];
            for (const { draws = [], ...t } of data.tournaments) { const some = draws.filter(d => !listed.has(d.id) || d.updated > listed.get(d.id)); if (some.length) found.push({ t, draws: some, fresh: !draws.some(d => listed.has(d.id)) }); }
            return { total: data.tournaments.length, found };
        }
        async function readFile() {
            const file = get('import-file').files[0], say = (...x) => get('import-text').replaceChildren(...x), button = get('btn-import');
            incoming = null; button.classList.add('hidden'); if (!file) { say(''); return; }
            let r = null; try { r = compareFile(await file.text()); } catch (e) { /* said below */ }
            if (!r) { say('This is not a file with public draws from this page.'); return; }
            const fresh = r.found.filter(f => f.fresh), more = r.found.length - fresh.length;
            say(`${many(r.total, 'tournament')} in this file. `, !r.found.length ? 'All of them are on the list already.' : `${[fresh.length && `${many(fresh.length, 'tournament')} not on the list: ${fresh.slice(0, 5).map(f => f.t.title).join(', ')}${fresh.length > 5 ? ` and ${fresh.length - 5} more` : ''}`, more && `${many(more, 'tournament')} with something newer or missing`].filter(Boolean).join('. ')}.`);
            if (r.found.length) { incoming = r.found; button.textContent = `Import ${many(r.found.length, 'tournament')}`; button.disabled = false; button.classList.remove('hidden'); }
        }
        async function importFile() {
            const button = get('btn-import'), text = get('import-text'), draws = incoming.flatMap(f => f.draws.map(draw => ({ tournament: f.t, draw }))), count = incoming.length; let done = 0, late = 0;
            button.disabled = true; get('backup-problem').textContent = '';
            try {
                // One by one, so that no answer takes long. What is done stays done, and the same file can be chosen again for the rest.
                for (const d of draws) { text.textContent = `Importing ${done + 1} of ${draws.length}…`; const r = await ask('import', d); if (r.status !== 200) throw new Error(`${d.tournament.title}: ${r.error}`); done++; if (!r.trusted && r.result !== 'there') late++; }
                await load(); get('import-text').textContent = `Done. ${many(count, 'tournament')} imported.${late ? ' This server could not confirm the times in the file, so the draws in it count as published now.' : ''}`;
                
            } catch (e) { get('backup-problem').textContent = `${e.message || 'That did not work.'} ${done} of ${draws.length} draws were imported.`; button.disabled = false; }
        }
        function setupBackups() {
            get('btn-export').addEventListener('click', () => saveFile(get('btn-export'), 'export', now()));
            get('import-file').addEventListener('change', readFile);
            get('btn-import').addEventListener('click', importFile);
        }
