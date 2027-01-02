        // The list post is the commitment. A pairings post or a verify link is written after the draw, so its fingerprints
        // prove nothing on their own: the form remembers where its values came from
        const verifyContext = { list: null, other: null, conflicts: [], format: null, source: '', waiting: '', read: '', unconfirmed: new Set() };   // read: what was in the box when it was read   // format: a pasted format announcement. waiting: the posts that were pasted without the format announcement that has their settings. source: what the tournament list says about the list post, as HTML
        let verifyEpoch = 0; // goes up whenever the form changes, so a check that is still running knows its result is out of date

        function invalidateVerifyResult() {
            verifyEpoch++;
            document.getElementById('verify-result-container').classList.add('hidden');
        }

        // The fields of a Swiss round. Spaces after the commas are only there to read them.
        const SWISS_FIELDS = { round: 'ver-swiss-round', rounds: 'ver-swiss-rounds', until: 'ver-swiss-until', points: 'ver-swiss-points', met: 'ver-swiss-met', byes: 'ver-swiss-byes' };
        function setSwissFields(s = {}) { if (!s.until) s = { ...s, until: '' }; for (const [k, id] of Object.entries(SWISS_FIELDS)) document.getElementById(id).value = String(s[k] ?? '').replace(/,/g, ', '); }
        function swissFields() {
            const v = Object.fromEntries(Object.entries(SWISS_FIELDS).map(([k, id]) => [k, document.getElementById(id).value.replace(/\s+/g, '')]));
            return { ...v, round: Number(v.round), rounds: Number(v.rounds), until: /^0?$/.test(v.until) ? 0 : Number(v.until) || -1 };   // what cannot be read is not the same as nothing
        }

        function resetVerifyContext() {
            Object.assign(verifyContext, { list: null, other: null, conflicts: [], format: null, source: '', waiting: '', read: '' });
            verifyContext.unconfirmed.clear();
        }

        // What a post or link states about the draw, ready to compare with another
        const commitmentOf = found => Object.fromEntries(Object.keys(COMMITTED)
            .filter(k => found[k] !== undefined && found[k] !== '').map(k => [k, String(found[k])]));
        const differing = (a, b) => b ? Object.keys(a).filter(k => k in b && a[k] !== b[k]) : [];

        // Why this page cannot check a post or link of that version, or nothing if it can
        const versionProblem = v => v > VERSION ? 'That post uses a newer version than this page. Get the latest page to verify it.' : '';

        // One button is enough: whatever is in the box and was not read yet, is read first
        function readPaste() { const text = document.getElementById('ver-paste').value; if (text.trim() && text !== verifyContext.read) fillVerifyFromPost(); }

        const needsFormatText = () => verifyContext.format ? 'The settings of this draw are in its format announcement, but this page cannot read them from the one you pasted. Paste the whole announcement, or set them by hand under "Format and settings".' : 'The settings of this draw are in its format announcement. Paste that post here too.';

        function fillVerifyFromPost() {
            const pasted = verifyContext.read = document.getElementById('ver-paste').value, known = verifyContext.format?.text || '';
            let found = parsePost(pasted, known), raw = pasted;
            // The announcement that earlier posts were waiting for: they are all read again with it, as how their lines are to be read can depend on the format
            const { waiting } = verifyContext;
            if (found.announcement && waiting && !pasted.includes(waiting)) { raw = `${pasted}\n\n${waiting}`; found = parsePost(raw, known); }
            const filled = [];
            const set = (id, v, label) => { document.getElementById(id).value = v; filled.push(label); };
            if (versionProblem(found.rules)) { showToast(versionProblem(found.rules), 'error'); return; }
            if (found.version && !(Number(found.version) >= 1)) { showToast(`That post says it is version ${found.version}, which does not exist. Ask the host for the original post.`, 'error'); return; }
            invalidateVerifyResult();
            if (found.announcement) { verifyContext.format = found.announcement; filled.push('format announcement'); }
            const from = found.swissFrom && found.swissFrom !== 'unread' ? found.swissFrom : null;
            const stated = commitmentOf({ ...found, swissFrom: from ? JSON.stringify([from.points, from.met, from.byes]) : '' });
            const list = found.listPost ? null : verifyContext.list; // a list post filled earlier
            // A list post that says everything itself waits for nothing, and one of another draw starts afresh
            const other = waiting && found.listPost && ![undefined, found.hash].includes(parsePost(waiting).hash);
            if ((found.announcement || found.listPost) && !found.needsFormat) verifyContext.waiting = '';
            else if (other) verifyContext.waiting = raw;
            else if (waiting ? found.ts || found.pairings : found.needsFormat && (found.listPost || !list)) verifyContext.waiting = !waiting || raw.includes(waiting) ? raw : waiting.includes(raw) ? waiting : `${waiting}\n\n${raw}`;
            // A whole list post (it has the draw time) settles every value; a fragment of one settles only what it states
            const settled = k => !!list && (list.ts !== undefined || list[k] !== undefined);
            if (found.listPost) {
                verifyContext.source = '';   // from now on it is the pasted post that counts
                if (found.ts) EVENT_KEYS.forEach(k => { stated[k] ??= ''; }); // no round given is part of the commitment too
                if (found.ts && found.format && !isSwiss(found) && !found.keepsApart) stated.apart ??= '';   // and so is keeping nobody apart
                if (found.ts && !found.needsFormat) { stated.three ??= ''; stated.left ??= ''; stated.tiers ??= ''; }
                if (found.ts && !found.formatUnread) stated.formatHash ??= '';
                if (found.ts && isSwiss(found)) stated.swissUntil ??= '';
                verifyContext.list = stated;
                // Compare with a pairings post or link filled before this, unless this paste brings its own pairings
                verifyContext.conflicts = found.pairings ? [] : differing(stated, verifyContext.other);
                if (found.pairings) verifyContext.other = null;
            } else if (Object.keys(stated).length || found.pairings) {
                verifyContext.other = { ...verifyContext.other, ...stated };
                verifyContext.conflicts = differing(stated, list);
            }
            if (found.ts && !settled('ts')) set('ver-timestamp', found.ts, 'timestamp');
            if (found.ts) {
                EVENT_KEYS.filter(k => !settled(k)).forEach(k => { document.getElementById(`ver-${k}`).value = found[k] || ''; });
            }
            if (found.seeded && !settled('ts')) {
                set('ver-seeded', found.seeded.join('\n'), 'seeded list');
                set('ver-players', found.unseeded.join('\n'), 'unseeded list');
            }
            for (const [key, id, label] of [['hash', 'ver-listhash', 'list fingerprint'], ['policyHash', 'ver-policyhash', 'policy fingerprint']]) {
                if (settled(key)) continue;
                if (found[key]) set(id, found[key], label);
                else if (found.listPost) document.getElementById(id).value = ''; // never keep one from somewhere else
                else continue;
                verifyContext.unconfirmed[found.listPost ? 'delete' : 'add'](id);
            }
            if (found.formatHash && !settled('formatHash')) document.getElementById('ver-rules').value = found.formatHash;
            else if (found.listPost && found.ts) document.getElementById('ver-rules').value = '';
            // A part of a split post may not say what the format is, so then the one on the form stays
            if ((found.format || found.ts) && !settled('format')) document.getElementById('ver-format').value = formatOf(found.format);
            if (found.swissRound && !settled('swissRound')) { const [round, rounds] = found.swissRound.split(' of '); setSwissFields({ ...swissFields(), round, rounds, until: found.swissUntil === 'unread' ? '' : found.swissUntil || '' }); }
            if (found.listPost && found.ts && isSwiss(found)) setSwissFields({ ...swissFields(), points: '', met: '', byes: '', ...from });
            if ((found.format || found.ts) && !settled('three')) document.getElementById('ver-three').checked = !!found.three;
            if ((found.format || found.ts) && !settled('left')) document.getElementById('ver-left').value = found.left || '';
            if ((found.format || found.ts) && !settled('tiers')) { const m = found.tiers?.match(/^(.*) \((.*)\)$/); document.getElementById('ver-tiers').value = m ? m[1] : ''; document.getElementById('ver-tier-draw').checked = !!m && m[2] === TIERS_DRAWN; }
            if (found.tierOrder || found.pairings) document.getElementById('ver-tier-order').value = found.tierOrder || '';
            if (found.decider && !settled('decider')) document.getElementById('ver-reset').checked = found.decider !== 'one set';
            if (found.version && !settled('version')) document.getElementById('ver-version').value = found.version;
            if ((found.apart || found.version) && !settled('apart')) document.getElementById('ver-apart').value = !found.apart ? '' : found.seeded ? apartText(found.apart, found.seeded.length) : found.apart;   // no spaces while the number of seeds is not known
            const rr = isRR({ format: document.getElementById('ver-format').value });
            const inMenu = (id, v) => [...document.getElementById(id).options].some(o => o.value === v);
            if (found.groups && !settled('groups') && inMenu('ver-groups', found.groups)) set('ver-groups', found.groups, 'number of groups');
            if (found.groupMax && !settled('groupMax') && inMenu('ver-group-max', found.groupMax)) set('ver-group-max', found.groupMax, 'maximum group size');
            if ((found.ts || found.pairings) && !settled('pad')) document.getElementById('ver-pad').checked = found.pad !== false;
            if (found.byeCap && !settled('byeCap')) set('ver-bye-cap', found.byeCap, 'bye limit');
            if (found.fcfs !== undefined && !settled('fcfs')) set('ver-fcfs', found.fcfs, 'First-Come-First-Serve percentage');
            if (found.pairings) set('ver-claimed', found.pairings.join('\n'), 'pairings');
            if (found.substitutes) set('ver-subs', found.substitutes.join('\n'), 'substitutes');
            else if (found.pairings) document.getElementById('ver-subs').value = '';
            document.getElementById('ver-pad').dispatchEvent(new Event('change'));
            // Forum software can strip or reformat the policy lines. Say so, rather than leaving the dropdown defaults to be mistaken for the host's settings.
            const unread = [];
            if (rr && (found.ts || found.hash || found.pairings)) {
                for (const [key, label] of [['groups', 'number of groups'], ['groupMax', 'maximum group size'], ['fcfs', 'First-Come-First-Serve percentage']])
                    if (found[key] === undefined && !settled(key)) unread.push(label);
            } else if (found.pad !== false && !['swiss', 'teamswiss', 'gauntlet', 'teamgauntlet', 'order'].includes(document.getElementById('ver-format').value) && (found.ts || found.hash || found.pairings)) {
                if (!found.byeCap && !settled('byeCap')) unread.push('bye limit');
                if (found.fcfs === undefined && !settled('fcfs')) unread.push('First-Come-First-Serve percentage');
            }
            const two = isDouble({ format: document.getElementById('ver-format').value }), swiss = isSwiss({ format: document.getElementById('ver-format').value });
            if (swiss && (found.ts || found.hash || found.pairings) && !found.swissRound && !settled('swissRound')) unread.push('round');
            if (found.swissUntil === 'unread' && !settled('swissUntil')) unread.push(COMMITTED.swissUntil);
            if (found.swissFrom === 'unread') unread.push('standings before this round');
            if (two && (found.ts || found.hash || found.pairings) && !found.decider && !settled('decider')) unread.push('length of the grand final');
            if (!rr && !two && !swiss && !['bo3', 'teambo3', 'teams', 'gauntlet', 'teamgauntlet', 'order'].includes(document.getElementById('ver-format').value) && found.ts && !found.version && !settled('version')) unread.push('version');
            if (found.keepsApart && !found.apart && !settled('apart')) unread.push('list of kept-apart groups');
            if (found.formatUnread && !settled('formatHash')) unread.push('format fingerprint');
            if (found.needsFormat) unread.length = 0;   // said below
            if (unread.length) document.getElementById('ver-more').open = true;
            if (unread.length || found.namesUnread) document.getElementById('ver-fields').open = true;
            const unreadNote = unread.length
                ? ` Could not read the ${unread.join(' or ')} from the post, so check ${unread.length > 1 ? 'them' : 'it'} by hand (the policy fingerprint will flag a wrong setting).`
                : '';
            const namesNote = found.namesUnread ? ' Could not read the player names from the post, so enter them in the player boxes by hand.' : '';
            const partsNote = found.missingParts ? ` Missing: ${listed(found.missingParts)}. Paste all the parts together.` : '';
            const conflicts = [...new Set([...(found.conflicts || []), ...verifyContext.conflicts])];
            const differ = listed(conflicts.map(k => COMMITTED[k]));
            const times = found.ambiguousTs ? ` Draw times found: ${found.timestamps.join(', ')}.` : '';
            if (list && verifyContext.conflicts.length) showToast(`This post gives a different ${differ} from the list post, so the list post's values were kept. For a different draw, press Clear Fields first.`, 'error');
            else if (found.listPost && verifyContext.conflicts.length) showToast(`The list post gives a different ${differ} from what was filled in before, so the list post's values are used. If this is a different draw, press Clear Fields first.`, 'error');
            else if (conflicts.length) showToast(`Warning: the host's posts give a different ${differ}. Ask the host which is right.${times}${namesNote}`, 'error');
            else if (!filled.length && list && Object.keys(stated).length) showToast('Nothing to change: the list post already gave those values.', 'info');
            else if (!filled.length) showToast((namesNote + partsNote).trim() || 'Could not find a timestamp, player list or pairings in that text.', 'error');
            else if (found.needsFormat && verifyContext.waiting) showToast(needsFormatText(), 'error');
            else showToast(`Filled in: ${filled.join(', ')}.${unreadNote}${namesNote}${partsNote}`, namesNote || partsNote ? 'error' : unreadNote ? 'info' : 'success');
        }

        // What can be said about the rules: whether the pasted format announcement is the one committed with this draw, and whether the draw follows it.
        // problem: something that has to be settled before the draw can be relied on
        async function checkFormat(committed, opts) {
            const format = verifyContext.format, note = (text, bad) => `<p class="text-xs mt-2${bad ? ' font-semibold' : ''}">${bad ? '⚠️' : '✅'} ${escapeHtml(text)}</p>`;
            if (!format) return { problem: '', note: committed ? '<p class="text-xs mt-2 break-all">The host also committed the rules of a format announcement. Paste that post too to check it.</p>' : '' };
            const hash = await sha256Hex(format.text), settings = readFormat(format.text);
            const problem = !format.stated ? 'The format announcement was not copied up to its fingerprint, so it could not be checked.'
                : hash !== format.stated ? 'The text of the format announcement does not match its own fingerprint, so it was changed after it was made, or not copied whole.'
                    : committed && committed !== hash ? 'This is not the format announcement that the host committed to before the draw.' : '';
            if (problem) return { problem, note: '' };   // the banner says it
            const changes = drawChanges(settings, opts), extra = format.extra || [], shown = extra.slice(0, 5).map(l => `“${l.length > 80 ? `${l.slice(0, 80)}…` : l}”`).join(', ');
            return { problem: '', note: (committed ? note('The format announcement is the one committed with this draw.') : note('The player list post does not mention this format announcement, so its rules are not committed with this draw.', true))
                + (changes.length ? note(`The draw is different from the format announcement. ${changes.join('. ')}.`, true) : settings ? '' : note('Its rules were not written by this version of the page, so whether the draw follows them has to be checked by hand.', true))
                + (extra.length ? note(`The post also has lines that its fingerprint does not cover, so they are not part of the rules: ${shown}${extra.length > 5 ? ` and ${extra.length - 5} more` : ''}. Names and times that Discord adds are fine.`, true) : '') };
        }

        function loadVerifyFromHash() {
            const own = location.hash.match(/^#v=([A-Za-z0-9_-]+)$/), listed = location.hash.match(/^#t=([0-9a-f]{16})\.([0-9a-f]{16})$/);
            if (own) loadVerifyLink(own[1]);
            else if (listed) loadPublishedDraw(listed[1], listed[2]);
        }

        // A draw on the tournament list: its values, the format announcement and the player list post, as they were published there.
        // The list knows when it first had this fingerprint. If that was before the draw time, the fingerprints do not come from after the draw.
        async function loadPublishedDraw(tournament, id) {
            const hash = location.hash;
            let d = null;
            try { d = (await askList(`tournament&id=${tournament}`)).tournament?.draws.find(x => x.id === id); } catch (e) { /* said below */ }
            if (location.hash !== hash) return;   // another link was opened meanwhile
            if (!d || !d.verify) { switchTab('verify'); showToast(d ? 'The pairings of this draw have not been published yet.' : 'This draw could not be read from the tournament list. Reload the page to try again, or paste the host\'s posts.', 'error'); return; }
            loadVerifyLink(d.verify, link => {
                const early = Number(link.t) - d.list_at, { announcement, list } = d.posts || {}, found = list ? parsePost(list, d.format_hash ? announcement : '') : null, lines = text => parsePlayers(String(text || '')).join('\n');
                // The post that is shown with the draw has to say the same as the draw that is checked
                const other = found ? [...new Set([...(found.conflicts || []), ...differing(commitmentOf(found), verifyContext.other)])].map(k => COMMITTED[k]) : [];
                if (found?.seeded && (lines(found.seeded.join('\n')) !== lines(link.s) || lines(found.unseeded.join('\n')) !== lines(link.u))) other.push('player list');
                const inTime = !!d.list_at && early > 0 && link.g === d.policy_hash && !other.length;
                if (announcement && d.format_hash) verifyContext.format = { text: announcement, stated: d.format_hash, extra: [] };
                document.getElementById('ver-paste').value = [announcement && d.format_hash ? /^## /.test(list || '') ? renderDoc(formatDoc(Number(link.t), announcement, d.format_hash), 'md') : `Format announcement\n\n${announcement}\n\nFormat fingerprint: ${d.format_hash}` : '', (inTime || other.length) && list ? list : ''].filter(Boolean).join('\n\n');
                verifyContext.read = document.getElementById('ver-paste').value;   // the link has filled the fields already
                if (inTime) verifyContext.unconfirmed.clear();
                verifyContext.source = `<p class="text-xs mt-2 font-semibold">${other.length ? `The player list post on the tournament list gives a different ${listed(other)} from this draw. Ask the host which is right, and look for the host's own post.` : inTime ? `The tournament list had this fingerprint ${formatDuration(early)} before the draw time. That is by the clock of this site, so compare it with the host's own post as well.`
                    : 'The tournament list did not have this fingerprint before the draw time, so it cannot show that the player list was posted in time. Look for the host\'s own post.'}</p>`;
            });
        }

        // before: called with the link's values when the form is filled in, before it is checked
        function loadVerifyLink(code, before) {
            try {
                const d = JSON.parse(b64urlDecode(code));
                if (versionProblem(d.v)) { showToast(versionProblem(d.v), 'error'); return; }
                const str = v => typeof v === 'string' ? v : '';
                document.getElementById('ver-paste').value = '';
                document.getElementById('ver-timestamp').value = str(d.t);
                document.getElementById('ver-seeded').value = str(d.s);
                document.getElementById('ver-players').value = str(d.u);
                document.getElementById('ver-claimed').value = str(d.c);
                document.getElementById('ver-subs').value = str(d.r);
                document.getElementById('ver-community').value = str(d.cm);
                document.getElementById('ver-tournament').value = str(d.tn);
                document.getElementById('ver-round').value = str(d.rd);
                document.getElementById('ver-listhash').value = str(d.h);
                document.getElementById('ver-policyhash').value = str(d.g);
                document.getElementById('ver-pad').checked = d.p !== 0;
                document.getElementById('ver-bye-cap').value = d.q || 'half-minus-one';
                document.getElementById('ver-fcfs').value = String(d.f ?? 0);
                document.getElementById('ver-format').value = formatOf(d.k);
                const w = isSwiss({ format: d.k }) && Array.isArray(d.w) ? { round: Number(d.w[0]), rounds: Number(d.w[1]), points: str(d.w[2]), met: str(d.w[3]), byes: str(d.w[4]), until: d.w[5] ? Number(d.w[5]) : '' } : {};
                setSwissFields(w);
                document.getElementById('ver-reset').checked = d.e !== 1;
                document.getElementById('ver-three').checked = d.l === 3;
                const y = Array.isArray(d.y) ? d.y : [];
                document.getElementById('ver-tiers').value = str(y[0]); document.getElementById('ver-tier-draw').checked = y[1] === 1; document.getElementById('ver-tier-order').value = str(y[2]);
                document.getElementById('ver-left').value = leftOf(d.j) ? String(leftOf(d.j)) : '';
                const version = OTHER_FORMATS.includes(d.k) || d.l === 3 || leftOf(d.j) ? '2' : d.v === 2 ? '2' : '1';   // links from version 1 do not say, and it had no round robins
                document.getElementById('ver-version').value = version;
                document.getElementById('ver-apart').value = !['swiss', 'teamswiss', 'bo3', 'teambo3', 'gauntlet', 'teamgauntlet', 'teamdiv', 'order'].includes(d.k) && version === '2' ? apartText(cleanApart(d.a), parsePlayers(str(d.s)).length) : '';
                document.getElementById('ver-rules').value = str(d.x);
                document.getElementById('ver-groups').value = String(d.n ?? 1);
                document.getElementById('ver-group-max').value = String(d.m ?? MAX_GROUP_SIZE);
                document.getElementById('ver-pad').dispatchEvent(new Event('change'));
                // A link is written after the draw, so its fingerprints wait to be checked against the list post
                resetVerifyContext();
                ['ver-listhash', 'ver-policyhash'].forEach(id => { if (document.getElementById(id).value) verifyContext.unconfirmed.add(id); });
                verifyContext.other = commitmentOf({ ts: str(d.t), hash: str(d.h), policyHash: str(d.g), version,
                    ...(isSwiss({ format: d.k }) ? { format: d.k, swissRound: `${w.round} of ${w.rounds}`, swissUntil: w.until ? String(w.until) : '', ...(w.points ? { swissFrom: JSON.stringify([w.points, w.met, w.byes]) } : {}) } : isRR({ format: d.k }) ? { format: d.k, groups: String(d.n), groupMax: String(d.m), apart: cleanApart(d.a) } : isBare({ format: d.k }) ? { format: d.k } : { format: formatOf(d.k), three: d.l === 3 ? 'yes' : '', left: leftOf(d.j) ? String(leftOf(d.j)) : '', ...(isDouble({ format: d.k }) ? { decider: d.e === 1 ? 'one set' : 'a second set' } : {}), pad: d.p !== 0, byeCap: str(d.q), ...(version === '2' ? { apart: cleanApart(d.a) } : {}) }),
                    tiers: y[0] ? tiersText({ tiers: str(y[0]), tierDraw: y[1] === 1 }) : '', tierOrder: cleanTiers(str(y[2])).join(', '), formatHash: str(d.x), fcfs: d.f === undefined || isBare({ format: d.k }) ? undefined : String(d.f), community: str(d.cm), tournament: str(d.tn), round: str(d.rd) });
                before?.(d);
                invalidateVerifyResult();
                switchTab('verify');
                document.getElementById('btn-verify').click();
            } catch (e) {
                showToast('That verify link is damaged.', 'error');
            }
        }

        function roundFor(ts) {
            if (!Number.isFinite(ts) || ts < DRAND_GENESIS) {
                throw new Error(`Timestamp is before drand quicknet genesis (${DRAND_GENESIS}).`);
            }
            return { round: Math.ceil((ts - DRAND_GENESIS) / DRAND_PERIOD) + 1 };
        }

        // A draw time only makes sense from the day drand quicknet started until 2100; anything else is a typo (an extra digit, seconds vs milliseconds...)
        function timestampRangeProblem(text) {
            const n = Number(text);
            if (Number.isSafeInteger(n) && n >= DRAND_GENESIS && n <= MAX_DRAW_TIMESTAMP) return '';
            return `The timestamp must be between ${DRAND_GENESIS} (when drand quicknet started, 23 Aug 2023) and ${MAX_DRAW_TIMESTAMP} (1 Jan 2100). Check it for typos, such as an extra digit or milliseconds instead of seconds.`;
        }

        function inputError(prefix, announcing = false) {
            const val = id => document.getElementById(`${prefix}-${id}`).value;
            if (prefix === 'ver' && verifyContext.waiting) return needsFormatText();
            if (prefix === 'ver' && !/^[1-9]\d*$/.test(val('timestamp').trim())) return 'Enter the announced Unix timestamp (digits only).';
            if (prefix === 'ver' && timestampRangeProblem(val('timestamp').trim())) return timestampRangeProblem(val('timestamp').trim());
            if (prefix === 'gen' && !/^[1-9]\d*$/.test(val('timestamp').trim())) return 'Enter the draw time as a Unix timestamp (digits only).';
            if (prefix === 'gen' && timestampRangeProblem(val('timestamp').trim())) return timestampRangeProblem(val('timestamp').trim());
            if (prefix === 'gen' && !announcing && !/^[0-9a-f]{64}$/.test(val('drand-seed').trim())) return 'The drand randomness must be 64 characters (0-9, a-f). Click Fetch drand.';
            const names = [...parsePlayers(val('seeded')), ...parsePlayers(val('players'))];
            const teams = document.getElementById(`${prefix === 'gen' ? 'opt' : 'ver'}-format`).value.startsWith('team');
            if ((teams ? [...names, ...teamNames(names)] : names).some(n => /^~bye( \d+)?$/i.test(n))) return 'Names like "~BYE" or "~BYE 1" are reserved for byes.';
            // Only when making a post: the Verify tab has to accept whatever was published
            const ping = prefix === 'gen' && names.map(n => n.match(/@(?:everyone|here)\b/i)?.[0]).find(Boolean);
            if (ping) return `A player name contains "${ping}", which could notify your whole Discord server. Remove the @ from it.`;
            if (names.length < 2 && prefix !== 'ver') return `Enter at least 2 ${teams ? 'teams' : 'players'}.`;
            const problem = teams && names.length ? teamsProblem(names, prefix === 'gen') : '';
            if (problem) return problem;
            if (prefix === 'gen' && teams && teamSizeProblem(names)) return `${teamSizeProblem(names)} Change the number, or the list.`;
            const tab = prefix === 'gen' ? 'opt' : 'ver', format = document.getElementById(`${tab}-format`).value, swiss = isSwiss({ format }), rr = isRanked({ format });
            if (swiss) {
                if (parsePlayers(val('seeded')).length) return 'Swiss has no seeds. Put everyone in the list of unseeded players.';
                const problem = swissProblem(prefix === 'ver' ? swissFields() : getOptions().swiss, names.length, teams ? teamSizeOf(names) : 1);
                if (problem) return problem;
            } else if (rr) {
                const count = id => parsePlayers(val(id)).length;
                try { groupPlan(count('seeded'), count('players'), { groups: document.getElementById(`${tab}-groups`).value, groupMax: document.getElementById(`${tab}-group-max`).value }); }
                catch (e) { return e.message; }
            }
            if (isOrder({ format }) && orderProblem(parsePlayers(val('seeded')).length, names.length)) return orderProblem(parsePlayers(val('seeded')).length, names.length);
            if (isGauntlet({ format }) && gauntletProblem(names, teams)) return gauntletProblem(names, teams);
            const single = format === 'bracket' && document.getElementById(`${tab}-pad`).checked || format === 'teams', who = teams ? 'teams' : 'players';
            if ((single || isBo3({ format })) && document.getElementById(`${tab}-three`).checked && (tab === 'ver' || alwaysThree()) && names.length < 4) return `A three-way final needs at least 4 ${who}.`;
            const left = single && !document.getElementById(`${tab}-three`).checked ? document.getElementById(`${tab}-left`) : null;
            if (left && (left.value.trim() || left.validity?.badInput) && !leftOf(left.value.trim() || 0)) return `A bracket can stop with 2 to ${MAX_LEFT} ${who} left. Leave the field empty to play to a winner.`;
            if (left && leftOf(left.value) && names.length <= leftOf(left.value)) return `To stop with ${leftOf(left.value)} ${who} left, a bracket needs more ${who} than that.`;
            if (isDouble({ format }) && names.length < 3) return `Double elimination needs at least 3 ${teams ? 'teams' : 'players'}.`;
            if (prefix !== 'ver') return apartProblem(getOptions(), parsePlayers(val('seeded')).length, parsePlayers(val('players')).length);
            let maxBracket = 2;
            while (maxBracket < names.length) maxBracket *= 2;
            const validNames = new Set([
                ...(teams ? teamNames(names) : names).map(n => canon(n.toLowerCase())),   // the lines are compared with "vs." written as "vs"
                ...Array.from({ length: maxBracket }, (_, i) => `~bye ${i + 1}`),
                ...(isGauntlet({ format }) ? names.map((_, i) => `winner of match ${i + 1}`) : [])
            ]);
            // The host may add an optional "@" and round brackets, but a real name can itself start with "@"
            const sideOk = side => {
                // Try the side as typed first: the brackets or "@" may be part of the name
                const known = t => validNames.has(t) || validNames.has(t.replace(/^@/, '').trim());
                const raw = side.trim().toLowerCase();
                return known(raw) || known(raw.replace(/^@/, '').trim().replace(/^\((.*)\)$/, '$1').trim());
            };
            const lines = val('claimed').split(/\r?\n/);
            for (let i = 0; i < lines.length; i++) {
                const [line] = normalizeClaimedPairings(lines[i], teams ? teamNames(names) : names);
                if (!line || (rr && RR_LABEL.test(line))) continue;
                if (isOrder({ format })) { if (![line, line.replace(/^\d+[.)] /, '')].some(sideOk)) return `Line ${i + 1} should be a name from the list.`; continue; }
                let ok = false;
                // "[1]" is normally a seed number, but it can be part of a name, so try the line as it is as well
                for (const text of [line.replace(/^\[\d+\] /, '').replace(/ \[\d+\]$/, ''), line].map(canon)) {
                    // A name may itself contain " vs ", so try every possible split point
                    for (let at = text.indexOf(' vs '); at >= 0 && !ok; at = text.indexOf(' vs ', at + 1)) {
                        ok = sideOk(text.slice(0, at)) && sideOk(text.slice(at + 4));
                    }
                }
                if (!ok) return `Pairings line ${i + 1} should be two names from the ${teams ? 'team' : 'player'} list with "vs" between them${rr ? swiss ? ', or the bye' : ', or a group or round heading' : ''}.`;
            }
            return '';
        }
    