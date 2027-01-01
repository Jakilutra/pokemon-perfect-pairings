
        // ============================================================
        // THE TOURNAMENT LIST: publishing a draw, where the page is kept next to the list's server.
        // Without that server none of this shows, and everything else works the same.
        // ============================================================
        const LIST_SERVER = 'tournaments-api.php', LIST_APP = 'pokemon-perfect-tournaments';
        let listServer = null;                     // {host: {name, token} or null} once the server has answered
        let publishBusy = false, publishNote = null;   // publishNote: {id, text, version} what went wrong with the draw of that id; version if the list has another copy of it
        const randomId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

        // What a saved draw remembers of its place on the list. id: its number there, t: its tournament, v: the version this browser knows, mark: what the draw was like then
        const cleanPub = p => p && /^[0-9a-f]{16}$/.test(p.id) && /^[0-9a-f]{16}$/.test(p.t) && Number.isSafeInteger(p.v) && p.v > 0 && Number.isSafeInteger(p.at) ? { id: p.id, t: p.t, v: p.v, at: p.at, mark: typeof p.mark === 'string' ? p.mark.slice(0, 20) : '' } : null;
        // A short number for everything in a draw that the list or another device would show
        function pubMark(d) {
            const { pub, updated, created, verified, unchecked, announced, listed, listedAt, postedAt, standing, ...rest } = d, text = JSON.stringify(rest);
            let a = 0xdeadbeef, b = 0x41c6ce57;
            for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
            return (a >>> 0).toString(16) + (b >>> 0).toString(16);
        }

        async function askList(what, body) {
            const res = await fetch(`${LIST_SERVER}?do=${what}`, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-PP-Token': listServer?.host?.token || '' }, body: JSON.stringify(body) });
            const data = await res.json();
            if (data?.app !== LIST_APP) throw new Error('Not the tournament list');
            return data;
        }

        // The tournament on the list that a draw belongs to: that of any stage before or after it
        function tournamentIn(draws, d) {
            const chain = new Set([d.id, d.from].filter(Boolean));
            for (let size = 0; size !== chain.size;) { size = chain.size; for (const x of draws) if (chain.has(x.id) || chain.has(x.from)) { chain.add(x.id); if (x.from) chain.add(x.from); } }
            return draws.find(x => x.pub && chain.has(x.id))?.pub.t || '';
        }

        const publishEntry = () => activeTab === 'challenge' ? openChallengeEntry() : loadHistory().find(d => d.id === openDrawId) || null;

        // A post as plain text, without any markup
        function plainDoc(blocks) {
            const box = document.createElement('template');
            box.innerHTML = renderDoc(blocks, 'html').replace(/<br>/g, '\n').replace(/<\/(h2|p|blockquote)>/g, '</$1>\n\n').replace(/<\/li>/g, '</li>\n').replace(/<\/(ul|ol)>/g, '</$1>\n');
            return box.content.textContent.trim();
        }

        // What the list shows of a draw, all of it public. problem: why it cannot be published yet
        function publication(d) {
            const base = { community: d.event.community, tournament: d.event.tournament, round: d.event.round, title: drawTitle(d).slice(0, 200), host: d.author || '', about: formatWords(d), status: '', winner: '', players: 0, teams: false, names: [], format_hash: d.rulesHash || '', policy_hash: '', verify: '', posts: {} };
            const svg = picture => picture ? new XMLSerializer().serializeToString(pictureWithFont(picture)) : '';
            if (isOpenChallenge(d)) {
                const state = challengeState(d), names = parsePlayers(d.players), over = !!state.champion && (state.over || d.type !== 'gym');
                return { state: over ? 'finished' : d.events.length ? 'playing' : 'listed', final: over, draw_time: 0, picture: svg(challengePicture(d, state)), summary: { ...base, status: state.about, winner: state.champion || '', players: names.length, names, posts: { results: plainDoc(challengeDoc(d, state)) } } };
            }
            const posts = d.rules ? { announcement: d.rules } : {}, time = Number(d.ts);
            if (isAnnounced(d)) return { state: 'announced', final: false, draw_time: time, picture: '', summary: { ...base, posts } };
            const names = [...parsePlayers(d.seeded), ...parsePlayers(d.players)], drawnHere = lastDraw?.policyHash === d.id;
            // The player list post of this very draw, never what the form still shows of another one
            const list = drawnHere ? listPostDoc(time, parsePlayers(d.seeded), parsePlayers(d.players), lastDraw.hash, d.id, lastDraw) : fpCache?.policyHash === d.id ? document.getElementById('list-preview')._blocks : null;
            const listed = { ...base, players: names.length, teams: hasTeams(d), names, policy_hash: d.id, posts: { ...posts, ...(list ? { list: plainDoc(list) } : {}) } };
            if (!d.seed) return { state: 'listed', final: false, draw_time: time, picture: '', summary: listed };
            if (!drawnHere) return { problem: 'Press Generate Pairings first, so that the pairings can go with it.' };
            const state = playState(), winner = state ? String(state.champion || state.winner || '') : '', final = !state || !!state.complete && !!winner;
            const through = state?.goOn && state.complete ? stillIn(state).map(p => p.name) : [];
            Object.assign(listed, { verify: drawLink().split('#v=')[1], winner, status: !state ? '' : through.length ? `Through: ${through.join(', ')}`.slice(0, 500) : `${state.played} of ${plural(state.total, 'match', 'matches')} played` });
            listed.posts.pairings = plainDoc(resultsDoc());
            if (state && (state.played || state.log.length)) listed.posts.results = plainDoc(playDoc(state));
            return { state: final || state.complete ? 'finished' : state.played ? 'playing' : 'drawn', final, draw_time: time, picture: svg(state ? playPicture() : null), summary: listed };
        }

        // An announcement holds no settings of its own yet, only the text of its format
        const formatWords = d => isOpenChallenge(d) ? CHALLENGES[d.type] : isAnnounced(d) ? (d.rules.match(/^Format: *(.+)$/m)?.[1] || '') : kindWords(d).replace(/^ · /, '').replace(/ · /g, ', ') || 'single elimination';

        const pubTime = at => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';

        function renderPublish() {
            const get = id => document.getElementById(id), show = (id, on) => get(id).classList.toggle('hidden', !on), host = listServer?.host;
            show('link-tournaments', !!listServer);
            show('history-list-server', !!listServer);
            if (!listServer) return;
            get('footer-publish').textContent = ' until you publish them';
            show('btn-list-connect', !host); show('btn-list-get', !!host); show('btn-list-leave', !!host);
            get('list-host').textContent = host ? `Tournament list: connected as ${host.name}.` : 'Hosts can publish draws on the tournament list after connecting their forum account.';
            const d = publishEntry(), pub = d?.pub, open = d || draftId, note = d && publishNote?.id === d.id ? publishNote : null;
            show('publish', open && (!!host || !!pub));
            const changed = pub && pub.mark !== pubMark(d);
            get('publish-status').textContent = note ? note.text : !d ? 'Not on the tournament list. You can publish it once you have copied its announcement.' : !pub ? 'This draw is not on the tournament list.'
                : `Published on the tournament list ${pubTime(pub.at)}. ${changed ? 'What changed since then is not on the list yet.' : 'The list is up to date.'}`;
            get('publish-status').classList.toggle('font-semibold', !!note);
            const btn = get('btn-publish');
            btn.textContent = publishBusy ? 'Publishing…' : !host ? 'Connect to publish' : note?.version ? 'Publish mine instead' : pub && !(note?.version === 0) ? 'Publish changes' : 'Publish';
            btn.disabled = publishBusy || !d;
            show('btn-publish', !!d && !(host && !note && pub && !changed && !publishBusy));
            show('btn-publish-load', !!host && !!note?.version && !publishBusy);
            show('btn-publish-remove', !!host && !!pub && !note && !publishBusy);
            show('publish-see', !!pub);
            if (pub) get('publish-see').href = `tournaments.html#${pub.t}`;
        }

        // quiet: whoever asked says how it went. Gives whether it is on the list now.
        async function publishDraw(quiet = false) {
            const d = publishEntry();
            if (!d || publishBusy) return false;
            const note = publishNote?.id === d.id ? publishNote : null, pub = note?.pub || d.pub || { id: randomId(), t: tournamentIn(loadHistory(), d) || randomId(), v: 0 }, mark = pubMark(d), { pub: _, ...own } = d;
            const { problem, ...what } = publication(d);
            if (problem) { publishNote = null; showToast(problem, 'error'); return false; }
            publishBusy = true; renderPublish();
            let r = null;
            try { r = await askList('publish', { ...what, id: pub.id, tournament: pub.t, version: note?.version ?? pub.v, draw: JSON.stringify(own) }); } catch (e) { /* said below */ }
            publishBusy = false; publishNote = null;
            if (r?.status === 200) {
                const saved = { id: r.id, t: r.tournament, v: r.version, at: r.at * 1000, mark };
                storeHistory(loadHistory().map(x => x.id === d.id || x.pub?.id === r.id ? { ...x, pub: saved } : x));
                if (!quiet) showToast('Published on the tournament list.', 'success');
            } else {
                if (r?.status === 401) listServer.host = null;
                // Another device published it since, or it was taken off the list
                publishNote = { id: d.id, ...(r?.status === 409 && r.id ? { pub: { id: r.id, t: r.tournament, v: r.version } } : {}), text: r?.status === 409 ? r.id ? 'This draw is on the list already, published from another device. Which one do you want to keep?' : r.version ? 'Another device published a newer version of this draw. Which one do you want to keep?' : 'This draw was taken off the list. Publish it again?' : r?.error || 'The tournament list could not be reached, so nothing was published. Try again.', ...(r?.status === 409 ? { version: r.version } : {}) };
            }
            renderProgress();
            return r?.status === 200;
        }

        async function unpublishDraw() {
            const d = publishEntry(), pub = d?.pub;
            if (!pub) return;
            let r = null;
            try { r = await askList('remove', { id: pub.id }); } catch (e) { /* said below */ }
            if (r?.status === 401) listServer.host = null;
            if (r?.status !== 200 && r?.status !== 404) { publishNote = { id: d.id, text: r?.error || 'The tournament list could not be reached. Try again.' }; renderPublish(); return; }
            storeHistory(loadHistory().map(x => { if (x.pub?.id !== pub.id) return x; const { pub: _, ...rest } = x; return rest; }));
            showToast('Taken off the tournament list. The draw is still in your History.', 'success');
        }

        // Brings the draws you published into this browser. What was changed here and not published yet is kept.
        // only: the number of one draw that is replaced in any case
        async function getPublished(only = '') {
            const r = await askList('mine');
            if (r.status !== 200) { if (r.status === 401) listServer.host = null; renderPublish(); return { error: r.error }; }
            let draws = loadHistory(), reopen = null;
            const count = { added: 0, updated: 0, clash: 0, bad: 0 };
            for (const row of r.draws) {
                if (only && row.id !== only) continue;
                let d = null;
                try { d = cleanDraw(JSON.parse(row.draw)); if (d && await drawId(d) !== d.id) d = null; } catch (e) { d = null; }
                const pub = d && cleanPub({ id: row.id, t: row.tournament, v: row.version, at: row.at * 1000 });
                if (!pub) { count.bad++; continue; }
                Object.assign(d, { verified: false, unchecked: !!d.seed });   // this browser has not checked it, or its random number, yet
                const mine = draws.find(x => x.pub?.id === pub.id), same = draws.find(x => x.id === d.id && x !== mine);
                if (mine && !only && mine.pub.v >= pub.v) continue;
                if (mine && !only && mine.pub.mark !== pubMark(mine)) { count.clash++; continue; }
                if (same && !isAnnounced(d) && !only) {   // this browser has the draw, but did not publish it
                    // With other results the host has to choose, when publishing. Until then this one does not count as published.
                    if (!same.pub && pubMark(same) !== pubMark(d)) count.clash++;
                    else if (!same.pub) { draws = draws.map(x => x === same ? { ...x, pub: { ...pub, mark: pubMark(d) } } : x); count.updated++; }
                    continue;
                }
                const gone = same && !isAnnounced(d) ? same : null;
                if (same && !gone) d.id = newAnnouncedId(draws, d.ts);
                d.pub = { ...pub, mark: pubMark(d) };
                if ([mine, gone].some(x => x && (x.id === openDrawId || x.id === challengeId))) reopen = d;
                draws = [d, ...draws.filter(x => x !== mine && x !== gone)];
                count[mine || gone ? 'updated' : 'added']++;
            }
            storeHistory(draws);
            if (reopen) await (isOpenChallenge(reopen) ? openChallenge(reopen.id) : openSavedDraw(reopen.id));
            renderPublish();
            return count;
        }

        const publishedText = r => [r.added || !r.updated ? `Added ${plural(r.added, 'draw')}.` : '', r.updated ? `Updated ${r.updated}.` : '', r.clash ? `${plural(r.clash, 'draw')} changed here and on another device: open ${r.clash === 1 ? 'it' : 'them'} and press Publish to choose.` : '', r.bad ? `${r.bad} could not be read.` : ''].filter(Boolean).join(' ');

        // The forum opens in a window of its own, so nothing on this page is lost. This page then asks the server until it knows who it is.
        let connecting = 0;
        function connectHost() {
            const win = window.open(`${LIST_SERVER}?do=login`, 'pp-connect', 'popup,width=560,height=760');
            if (!win) { showToast('Your browser stopped the window for connecting. Allow pop-ups for this page and try again.', 'error'); return; }
            const mine = ++connecting, end = Date.now() + 600000;
            const look = async () => {
                if (mine !== connecting || Date.now() > end) return;
                try { listServer = { host: (await askList('me')).host }; } catch (e) { /* asked again */ }
                if (listServer.host) { publishNote = null; renderProgress(); showToast(`Connected as ${listServer.host.name}.`, 'success'); return; }
                setTimeout(look, 1500);
            };
            setTimeout(look, 1500);
        }

        function setupPublish() {
            const get = id => document.getElementById(id), say = text => { get('history-status').textContent = text; };
            get('btn-publish').addEventListener('click', async () => { if (listServer?.host) await publishDraw(); else connectHost(); });
            askTwice('btn-publish-remove', 'Click again to take it off', () => publishEntry()?.id || '', unpublishDraw);
            get('btn-publish-load').addEventListener('click', async () => {
                const d = publishEntry(), id = publishNote?.pub?.id || d.pub.id;
                publishNote = null;
                try { const r = await getPublished(id); showToast(r.error || 'This is now the published version.', r.error ? 'error' : 'success'); } catch (e) { showToast('The tournament list could not be reached. Try again.', 'error'); }
            });
            get('btn-list-connect').addEventListener('click', connectHost);
            get('btn-list-leave').addEventListener('click', async () => { try { await askList('disconnect', {}); listServer.host = null; say('Disconnected.'); } catch (e) { say('The tournament list could not be reached. Try again.'); } renderPublish(); });
            get('btn-list-get').addEventListener('click', async () => {
                say('Getting your draws…');
                try {
                    const r = await getPublished();
                    say(r.error || publishedText(r));
                } catch (e) { say('The tournament list could not be reached. Try again.'); }
            });
            // A copy of the page opened from a disk, or kept anywhere else, has no list next to it
            if (/^https?:$/.test(location.protocol)) askList('me').then(r => { listServer = { host: r.host }; renderProgress(); }).catch(() => {});
        }
