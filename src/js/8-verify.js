        function fillVerifyFromPost() {
            const found = parsePost(document.getElementById('ver-paste').value);
            const filled = [];
            const set = (id, v, label) => { document.getElementById(id).value = v; filled.push(label); };
            if (found.rules > 1) { showToast('That post uses a newer version than this page. Get the latest page to verify it.', 'error'); return; }
            if (found.ts) set('ver-timestamp', found.ts, 'timestamp');
            if (found.ts || found.hash) {
                ['community', 'tournament', 'round'].forEach(k => { document.getElementById(`ver-${k}`).value = found[k] || ''; });
            }
            if (found.seeded || found.unseeded) {
                set('ver-seeded', found.seeded.join('\n'), 'seeded list');
                set('ver-players', found.unseeded.join('\n'), 'unseeded list');
            }
            if (found.hash) set('ver-listhash', found.hash, 'list fingerprint');
            if (found.policyHash) set('ver-policyhash', found.policyHash, 'policy fingerprint');
            if (found.ts || found.pairings) document.getElementById('ver-pad').checked = found.pad !== false;
            if (found.byeCap) set('ver-bye-cap', found.byeCap, 'bye limit');
            if (found.fcfs !== undefined) set('ver-fcfs', found.fcfs, 'First-Come-First-Serve percentage');
            if (found.pairings) set('ver-claimed', found.pairings.join('\n'), 'pairings');
            if (found.substitutes) set('ver-subs', found.substitutes.join('\n'), 'substitutes');
            else if (found.pairings) document.getElementById('ver-subs').value = '';
            document.getElementById('ver-pad').dispatchEvent(new Event('change'));
            // Forum software can strip or reformat the policy lines. Say so, rather than leaving the dropdown defaults to be mistaken for the host's settings.
            const unread = [];
            if (found.pad !== false && (found.ts || found.hash || found.pairings)) {
                if (!found.byeCap) unread.push('bye limit');
                if (found.fcfs === undefined) unread.push('First-Come-First-Serve percentage');
            }
            const unreadNote = unread.length
                ? ` Could not read the ${unread.join(' or ')} from the post, so check ${unread.length > 1 ? 'them' : 'it'} by hand (the policy fingerprint will flag a wrong setting).`
                : '';
            if (!filled.length) showToast('Could not find a timestamp, player list or pairings in that text.', 'error');
            else if (found.conflicts) showToast(`Warning: the pasted posts give different ${found.conflicts.join(' and ')}. Ask the host which is right.`, 'error');
            else if (found.ambiguousTs) showToast(`Filled in: ${filled.join(', ')}. Note: multiple timestamps found (${found.timestamps.join(', ')}); verify the announced one.${unreadNote}`, 'info');
            else showToast(`Filled in: ${filled.join(', ')}.${unreadNote}`, unreadNote ? 'info' : 'success');
        }

        function loadVerifyFromHash() {
            const m = location.hash.match(/^#v=([A-Za-z0-9_-]+)$/);
            if (!m) return;
            try {
                const d = JSON.parse(b64urlDecode(m[1]));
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
                document.getElementById('ver-pad').dispatchEvent(new Event('change'));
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
            if (prefix === 'ver' && !/^[1-9]\d*$/.test(val('timestamp').trim())) return 'Enter the announced Unix timestamp (digits only).';
            if (prefix === 'ver' && timestampRangeProblem(val('timestamp').trim())) return timestampRangeProblem(val('timestamp').trim());
            if (prefix === 'gen' && !/^[1-9]\d*$/.test(val('timestamp').trim())) return 'Enter the draw time as a Unix timestamp (digits only).';
            if (prefix === 'gen' && timestampRangeProblem(val('timestamp').trim())) return timestampRangeProblem(val('timestamp').trim());
            if (prefix === 'gen' && !announcing && !/^[0-9a-f]{64}$/.test(val('drand-seed').trim())) return 'The drand randomness must be 64 characters (0-9, a-f). Click Fetch drand.';
            const names = [...parsePlayers(val('seeded')), ...parsePlayers(val('players'))];
            if (names.some(n => /^~bye( \d+)?$/i.test(n))) return 'Names like "~BYE" or "~BYE 1" are reserved for byes.';
            if (prefix !== 'ver') return names.length < 2 ? 'Enter at least 2 players.' : '';
            let maxBracket = 2;
            while (maxBracket < names.length) maxBracket *= 2;
            const validNames = new Set([
                ...names.map(n => n.toLowerCase()),
                ...Array.from({ length: maxBracket }, (_, i) => `~bye ${i + 1}`)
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
                const [line] = normalizeClaimedPairings(lines[i]);
                if (!line) continue;
                const bare = line.replace(/^\[\d+\] /, '').replace(/ \[\d+\]$/, '');
                const text = canon(bare);
                let ok = false;
                // A name may itself contain " vs ", so try every possible split point
                for (let at = text.indexOf(' vs '); at >= 0 && !ok; at = text.indexOf(' vs ', at + 1)) {
                    ok = sideOk(text.slice(0, at)) && sideOk(text.slice(at + 4));
                }
                if (!ok) return `Pairings line ${i + 1} should be two names from the player list with "vs" between them.`;
            }
            return '';
        }
    