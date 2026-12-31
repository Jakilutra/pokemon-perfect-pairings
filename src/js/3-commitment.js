        // The groups that the players of a bracket come from, by name, when rivals are to be kept apart. Set when a group stage leads to a bracket.
        let groupOf = null;
        function apartLetters() {
            const names = ['gen-seeded', 'gen-players'].flatMap(id => parsePlayers(document.getElementById(id).value)), letters = names.map(n => groupOf?.get(n) || '-');
            return letters.some((l, i) => l !== '-' && letters.indexOf(l) !== i) ? letters.join('') : '';   // nobody to keep apart, so an ordinary draw
        }
        const groupsFrom = (names, letters) => letters ? new Map(names.map((n, i) => [n, letters[i]])) : null;

        function updatePlayerCounts() {
            const sCount = parsePlayers(document.getElementById('gen-seeded').value).length;
            const uCount = parsePlayers(document.getElementById('gen-players').value).length;
            document.getElementById('seeded-count-badge').textContent = `${sCount} seeded`;
            document.getElementById('player-count-badge').textContent = `${uCount} unseeded`;
            syncTeamMenus('opt');
            updateFingerprint();
            renderFolds();
        }

        // Fingerprint of the committed list: timestamp, seeded order, and unseeded signup order all matter
        const cleanLabel = v => String(v ?? '').replace(/\s+/g, ' ').trim();
        // The event details on a tab ('gen' or 'ver'). Part of both fingerprints.
        const eventFrom = prefix => ({ community: cleanLabel(document.getElementById(`${prefix}-community`).value),
            tournament: cleanLabel(document.getElementById(`${prefix}-tournament`).value), round: cleanLabel(document.getElementById(`${prefix}-round`).value) });
        // Version 2 has round robins, and brackets that are placed by a hash of their own. Version 1 brackets are only made for draws that were committed
        // before that (reopened from History) and checked for old posts. A page from before version 2 asks for an update instead of failing the check.
        // A version 2 bracket after a group stage can also keep players from the same group apart in round one (see apartOf).
        const VERSION = 2;
        let drawVersion = VERSION;   // of the draw on the Generate tab
        const versionOf = opts => isRanked(opts) || isDouble(opts) || isBo3(opts) || isTeams(opts) || isBare(opts) || isThree(opts) || isLeft(opts) || hasTiers(opts) ? 2 : opts?.version ?? 1;
        function canonicalList(seeded, unseeded, ts = '', event = {}, version = 1) {
            const header = [`version ${version}`, `community ${event.community ?? ''}`, `tournament ${event.tournament ?? ''}`, `round ${event.round ?? ''}`];
            return [...header, `ts ${String(ts).trim()}`, `seeded ${seeded.length}`, ...seeded, `unseeded ${unseeded.length}`, ...unseeded].join('\n');
        }
        const listHash = (seeded, unseeded, ts = '', event = {}, version = 1) => sha256Hex(canonicalList(seeded, unseeded, ts, event, version));
        function canonicalPolicy(seeded, unseeded, opts, ts = '') {
            const rules = [...tierLines(opts), ...(opts.rulesHash ? [`rules=${opts.rulesHash}`] : [])];   // the fingerprint of the announced format, if there is one
            if (isSwiss(opts)) { const s = opts.swiss; return [canonicalList(seeded, unseeded, ts, opts.event, versionOf(opts)), 'format=swiss', ...(isTeamSwiss(opts) ? ['entrants=teams'] : []), `rounds=${s.rounds}`, ...(s.until ? [`until=${s.until}`] : []), `round=${s.round}`, `points=${s.points}`, `met=${s.met}`, `byes=${s.byes}`, ...rules].join('\n'); }
            if (isRR(opts)) return [canonicalList(seeded, unseeded, ts, opts.event, versionOf(opts)), 'format=round-robin', ...(isTeamRR(opts) ? ['entrants=teams'] : isTeamDiv(opts) ? ['entrants=divisions'] : []), `groups=${opts.groups}`, `groupMax=${opts.groupMax}`, `fcfs=${Number(opts.fcfs ?? 0)}`, ...(apartOf(opts) ? [`apart=${apartOf(opts)}`] : []), ...rules].join('\n');
            if (isOrder(opts)) return [canonicalList(seeded, unseeded, ts, opts.event, versionOf(opts)), 'format=order', ...rules].join('\n');
            if (isGauntlet(opts)) return [canonicalList(seeded, unseeded, ts, opts.event, versionOf(opts)), 'format=gauntlet', ...(isTeamGauntlet(opts) ? ['entrants=teams'] : []), ...rules].join('\n');
            return [canonicalList(seeded, unseeded, ts, opts.event, versionOf(opts)), `pad=${opts.pad === false ? 0 : 1}`, `byeCap=${opts.pad === false ? 'n/a' : (opts.byeCap ?? 'half-minus-one')}`, `fcfs=${opts.pad === false ? 'n/a' : Number(opts.fcfs ?? 0)}`, ...(apartOf(opts) ? [`apart=${apartOf(opts)}`] : []), ...(isDouble(opts) ? ['elimination=double', `secondSet=${opts.reset === false ? 0 : 1}`] : isBo3(opts) ? ['elimination=bo3'] : isTeams(opts) ? ['elimination=teams', ...(isThree(opts) ? ['final=3'] : isLeft(opts) ? [`left=${leftOf(opts.left)}`] : [])] : isThree(opts) ? ['final=3'] : isLeft(opts) ? [`left=${leftOf(opts.left)}`] : []), ...(isTeamDouble(opts) || isTeamBo3(opts) ? ['entrants=teams'] : []), ...(isBo3(opts) && isThree(opts) ? ['final=3'] : []), ...rules].join('\n');
        }
        const drawPolicyHash = (seeded, unseeded, opts, ts = '') => sha256Hex(canonicalPolicy(seeded, unseeded, opts, ts));

        // Shows the settings that belong to the chosen format, on a tab ('opt' for Generate, 'ver' for Verify)
        function showFormat(tab) {
            syncTeamMenus(tab);
            const format = document.getElementById(`${tab}-format`).value, rr = isRR({ format }), two = isDouble({ format }), three = isBo3({ format }) || format === 'teams', swiss = isSwiss({ format }), line = isBare({ format }), pad = two || three || line || document.getElementById(`${tab}-pad`).checked;
            const show = (id, on) => document.getElementById(id).classList.toggle('hidden', !on);
            show(`${tab}-groups-fields`, rr);
            document.getElementById(`${tab}-groups-text`).textContent = isTeamDiv({ format }) ? 'Groups per division' : 'Groups';
            show(`${tab}-swiss-fields`, swiss); show(`${tab}-tiers-field`, canHaveTiers({ format }));
            show(`${tab}-pad-field`, format === 'bracket'); show(`${tab}-three-field`, canThree({ format }) && pad); show(`${tab}-left-field`, isSingle({ format }) && pad && !document.getElementById(`${tab}-three`).checked);
            show(`${tab}-reset-field`, two);
            show(`${tab}-bye-cap-field`, !rr && !swiss && !line);
            show(`${tab}-fcfs-field`, !swiss && !line);
            if (tab === 'ver') { show('ver-version-field', format === 'bracket'); show('ver-apart-field', rr && !isTeamDiv({ format }) || two || format === 'teams' || format === 'bracket' && document.getElementById('ver-version').value === '2'); }
            show(tab === 'opt' ? 'pad-policy-selects' : 'ver-pad-policy', rr || pad && !(line && tab === 'ver') || swiss);
            if (tab === 'opt') { show('opt-tags-field', !rr && !swiss && !isOrder({ format })); show('opt-bracket-note', !rr && !swiss && !line); show('opt-gauntlet-note', isGauntlet({ format })); show('opt-order-note', isOrder({ format })); show('btn-to-play', !isOrder({ format })); show('opt-three-note', canThree({ format }) && pad && document.getElementById('opt-three').checked); show('opt-swiss-note', swiss); show('opt-double-note', two); show('opt-bo3-note', isBo3({ format })); show('opt-teams-note', hasTeams({ format })); show('opt-teams-bracket-note', isTeamBracket({ format })); show('opt-teamrr-note', isTeamLeague({ format })); show('opt-groups-note', rr && !isTeamDiv({ format })); show('opt-teamdiv-note', isTeamDiv({ format })); show('opt-teams-order', !isTeamDiv({ format })); show('opt-playoff-field', isTeamLeague({ format })); }
            renderFolds();
        }

        // What the chosen settings mean for the players on the form: group sizes, rounds, matches, and how many draws are possible
        function showPlan(seeded, unseeded) {
            const opts = getOptions(), el = document.getElementById('group-plan');
            let text = '', bad = false;
            if (isOrder(opts) && seeded + unseeded) { text = orderProblem(seeded, unseeded); bad = !!text; }
            if (isSwiss(opts) && seeded + unseeded) {
                const n = seeded + unseeded, s = opts.swiss, problem = seeded ? 'Swiss has no seeds. Put everyone in the list of unseeded players.' : swissProblem(s, n, opts.teamSize || 1), wanted = swissRounds(n);
                text = problem || [`Round ${roundOf(s)}`, plural(Math.floor(n / 2), 'match', 'matches'), n % 2 ? 'one bye' : 'everyone plays'].join(' · ') + (s.round === 1 && !s.until && s.rounds !== wanted ? `. For ${n} players ${plural(wanted, 'round')} ${wanted === 1 ? 'is' : 'are'} usual: at most one of them can win every match then.` : '');
                bad = !!problem;
            }
            if (isRR(opts) && seeded + unseeded) {
                try {
                    const byDivision = isTeamDiv(opts), p = byDivision ? divisionPlan(seeded, unseeded, opts, opts.teamSize || 1) : groupPlan(seeded, unseeded, opts);
                    text = [groupSizesText(p.sizes) + (byDivision && opts.teamSize ? ` in each of ${opts.teamSize} divisions` : ''), plural(p.rounds, 'round'), plural(p.matches, 'match', 'matches'), p.substitutes ? plural(p.substitutes, 'substitute') : 'everyone plays'].join(' · ');
                    if (byDivision && opts.teamSize > 1 && opts.teamSize <= MAX_TEAM && p.places <= 32) text += `. ${evenText(evenTable(p.places, p.groups, opts.teamSize, seeded), p.groups, seeded)}`;
                } catch (e) { text = e.message; bad = true; }
            }
            // Whether the players fit a bracket that ends with three or more of them, next to an ordinary one
            const who = hasTeams(opts) ? 'team' : 'player', wish = canThree(opts) && opts.pad && document.getElementById('opt-three').checked;
            if ((wish || isLeft(opts)) && seeded + unseeded > endOf(opts)) {
                const about = o => { try { const p = planOf(seeded, unseeded, o), subs = unseeded - p.admitted; return `${p.bracketSize} slots, ${plural(p.bracketSize - seeded - p.admitted, 'bye')}${subs ? `, ${plural(subs, 'substitute')}` : ''}`; } catch (e) { return ''; } };
                const own = about(opts), other = about({ ...opts, three: wish && !opts.three, left: 0 }), name = three => three ? 'three-way final' : 'one final match';
                if (own) text = `${plural(seeded + unseeded, who)}: ${wish ? `${name(opts.three)}, ` : ''}${own}.${other ? ` With ${wish && !opts.three ? 'a ' : ''}${name(wish && !opts.three)}: ${other}.` : ''}`;
            }
            if (canThree(opts) && opts.pad && !wish && !opts.left && threeFits(seeded, unseeded, opts)) {
                const p = planOf(seeded, unseeded, { ...opts, three: true }), q = planOf(seeded, unseeded, opts);
                text = `A three-way final would fit ${plural(seeded + unseeded, who)} better: ${plural(p.bracketSize - seeded - p.admitted, 'bye')} instead of ${q.bracketSize - seeded - q.admitted}${q.admitted < p.admitted ? `, and ${plural(unseeded - p.admitted, 'substitute')} instead of ${unseeded - q.admitted}` : ''}.`;
            }
            const listed = listOf('opt'), differs = hasTeams(opts) ? teamSizeProblem(listed) : '';
            if (differs) { text = differs; bad = true; } else if (!bad && looksLikeTeams(listed)) text = looksLikeTeams(listed);
            el.textContent = text;
            el.className = 'text-xs font-semibold empty:hidden ' + (bad ? 'text-red-700 dark:text-red-300' : 'text-slate-700 dark:text-slate-200');
            updateDrawCount(seeded, unseeded, opts);
            document.getElementById('opt-swiss-points').textContent = isSwiss(opts) && opts.swiss.round > 1 && !bad ? pointsText(parsePlayers(document.getElementById('gen-players').value).map(n => isTeamSwiss(opts) ? teamName(n) : n), opts.swiss) : '';
            document.getElementById('opt-swiss-changes').textContent = isSwiss(opts) && opts.swiss.round > 1 && !bad && !generateLocked() ? swissChanges(parsePlayers(document.getElementById('gen-players').value), opts.swiss) : '';
            const groups = {}, names = ['gen-seeded', 'gen-players'].flatMap(id => parsePlayers(document.getElementById(id).value));
            [...(opts.apart || '')].forEach((l, i) => { if (l !== '-') (groups[l] ||= []).push(names[i]); });
            document.getElementById('opt-apart-note').textContent = opts.apart ? `${isRR(opts) ? 'Players who come from the same group go to different groups, as far as there are enough of them.' : 'Players from the same group are kept apart in round one, and every bracket that does so is equally likely.'} ${Object.keys(groups).sort().map(l => `Group ${l}: ${groups[l].join(', ')}.`).join(' ')}` : '';
        }

        let fpToken = 0, fpCache = null;
        async function updateFingerprint() {
            const el = document.getElementById('list-fingerprint');
            const policyEl = document.getElementById('policy-fingerprint');
            matchFormat();
            const seeded = parsePlayers(document.getElementById('gen-seeded').value);
            const unseeded = parsePlayers(document.getElementById('gen-players').value);
            showPlan(seeded.length, unseeded.length);
            renderProgress();
            if (seeded.length + unseeded.length < 1) { el.textContent = '—'; policyEl.textContent = '—'; fpCache = null; setPreview('list-preview', null); return; }
            const ts = document.getElementById('gen-timestamp').value.trim();
            const opts = { ...getOptions(), event: eventFrom('gen') };
            const canon = canonicalList(seeded, unseeded, ts, opts.event, versionOf(opts));
            const token = ++fpToken;
            const [hash, policyHash] = await Promise.all([sha256Hex(canon), drawPolicyHash(seeded, unseeded, opts, ts)]);
            if (token !== fpToken) return;
            fpCache = { canon, hash, policyHash };
            el.textContent = hash;
            policyEl.textContent = policyHash;
            // The preview is exactly the post the copy button would copy, shown only when that post could really be copied
            const usable = !inputError('gen', true) && !findDuplicateNames(seeded, unseeded, true).length;
            setPreview('list-preview', usable ? listPostDoc(Number(ts), seeded, unseeded, hash, policyHash, opts) : null);
        }

        function formatDuration(sec) {
            sec = Math.max(0, Math.floor(sec));
            const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), r = sec % 60;
            const parts = [];
            if (d) parts.push(d + 'd');
            if (d || h) parts.push(h + 'h');
            parts.push(m + 'm');
            if (!d) parts.push(r + 's');
            return parts.join(' ');
        }

        function countdownText(ts) {
            const diff = ts - Date.now() / 1000;
            return diff > 0 ? `Draw time is in ${formatDuration(diff)}` : `Draw time passed ${formatDuration(-diff)} ago`;
        }

        function updateCountdowns() {
            const g = document.getElementById('gen-timestamp').value.trim();
            document.getElementById('timestamp-countdown').textContent = /^\d+$/.test(g) ? countdownText(Number(g)) : '';
            const t = document.getElementById('tp-output').textContent;
            updateProgressClock();
            document.getElementById('tp-countdown').textContent = /^\d+$/.test(t) ? countdownText(Number(t)) : '';
        }

        async function fetchDrand(round) {
            const results = await Promise.allSettled(DRAND_RELAYS.map(async base => {
                const res = await fetch(`${base}/${DRAND_CHAIN}/public/${round}`,
                    { signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                if (data.round !== round || !/^[0-9a-f]{64}$/.test(data.randomness)) throw new Error('Bad response');
                return data.randomness;
            }));
            const ok = results.filter(r => r.status === 'fulfilled').map(r => r.value);
            if (!ok.length) throw new Error('No drand relay returned this round.');
            if (new Set(ok).size > 1) throw new Error('The drand relays disagree about this round. Do not use this result.');
            return { randomness: ok[0], relays: ok.length };
        }
        const relayNote = n => n === 1 ? 'only 1 relay answered' : `${n} relays agree`;

        // Anything derived from the old timestamp is no longer valid once it changes
        function clearDrand() {
            document.getElementById('gen-drand-seed').value = '';
            document.getElementById('drand-round-info').textContent = '';
            document.getElementById('gen-results-container').classList.add('hidden');
            lastDraw = null;
            setPreview('res-preview', null);
        }

        function setGenTimestamp(value, testing = false) {
            const input = document.getElementById('gen-timestamp');
            if (input.disabled) {
                if (input.value.trim() !== String(value)) showToast('The draw time is locked. Press Start a new commitment to change it.', 'error');
                return;
            }
            if (input.value.trim() !== String(value)) clearDrand();
            input.value = value;
            updateTimestampPreview();
            document.getElementById('testing-note').classList.toggle('hidden', !testing);
        }

        function updateTimestampPreview() {
            const raw = document.getElementById('gen-timestamp').value.trim();
            const el = document.getElementById('timestamp-human');
            updateFingerprint();
            if (!raw || !/^\d+$/.test(raw)) {
                el.textContent = '';
                updateCountdowns();
                return;
            }
            updateCountdowns();
            const ms = Number(raw) * 1000;
            const d = new Date(ms);
            el.textContent = isNaN(d.getTime()) ? '' : `UTC: ${d.toUTCString()}`;
        }

        // Once a draw is generated or its commitment is copied, lock every input that can change the committed draw.
        // Presentation-only options (such as @ prefixes and seed-number labels) remain editable.
        function setPolicyLock(locked) {
            ['gen-timestamp', 'gen-seeded', 'gen-players', 'opt-pad', 'opt-reset', 'opt-playoff', 'opt-three', 'opt-left', 'opt-tiers', 'opt-tier-draw', 'opt-bye-cap', 'opt-fcfs', 'opt-format', 'opt-kind', 'opt-team-size', 'opt-meet', 'opt-groups', 'opt-group-max', 'opt-rounds',
             'btn-current-time', 'btn-load-sample', 'gen-community', 'gen-tournament', 'gen-round'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.disabled = locked;
            });
            const btn = document.getElementById('btn-new-commitment');
            const status = document.getElementById('policy-lock-status');
            btn.classList.toggle('hidden', !locked);
            status.textContent = locked
                ? 'Locked: the draw time, the player lists and the settings cannot change now. Start a new commitment only if you need to change them.'
                : 'The draw inputs lock automatically when you generate pairings or copy the final player-list commitment.';
            status.className = 'text-xs ' + (locked ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400');
        }

        // Unlocks the form and clears the draw. The lists, draw time and settings stay as they are.
        function resetCommitment() {
            setPolicyLock(false);
            setThree(document.getElementById('opt-three').checked);
            document.getElementById('gen-drand-seed').value = '';
            document.getElementById('drand-round-info').textContent = '';
            document.getElementById('plain-text-output').value = '';
            document.getElementById('gen-results-container').classList.add('hidden');
            lastDraw = null;
            openDrawId = null;
            stageFrom = redrawOf = '';
            drawVersion = VERSION;
            announced = NO_FORMAT;
            droppedFormat = null;
            renderProgress();
        }

        let newCommitmentArmed = false;
        let newCommitmentTimer = null;
        function startNewCommitment() {
            const btn = document.getElementById('btn-new-commitment');
            if (!newCommitmentArmed) {
                newCommitmentArmed = true;
                if (btn) {
                    btn.dataset.origText = btn.dataset.origText || btn.textContent;
                    btn.textContent = 'Click again to confirm reset';
                    btn.classList.add('ring-2', 'ring-amber-500');
                }
                showToast('Click "Start a new commitment" again within 5s to clear drand & pairings.', 'info');
                clearTimeout(newCommitmentTimer);
                newCommitmentTimer = setTimeout(() => {
                    newCommitmentArmed = false;
                    if (btn && btn.dataset.origText) {
                        btn.textContent = btn.dataset.origText;
                        btn.classList.remove('ring-2', 'ring-amber-500');
                    }
                }, 5000);
                return;
            }
            newCommitmentArmed = false;
            clearTimeout(newCommitmentTimer);
            if (btn && btn.dataset.origText) {
                btn.textContent = btn.dataset.origText;
                btn.classList.remove('ring-2', 'ring-amber-500');
            }
            const format = announced, was = loadHistory().find(d => d.id === openDrawId && !isAnnounced(d));
            resetCommitment();
            if (was) redrawOf = was.id;
            announced = { ...format, keep: !!format.hash };   // the same tournament, so the same rules
            updateTimestampPreview();
            showToast('New commitment started. Fetch fresh drand randomness before generating pairings.', 'info');
            updateFingerprint();
        }

        // ============================================================
        // INITIALIZATION & EVENT LISTENERS
        // ============================================================
