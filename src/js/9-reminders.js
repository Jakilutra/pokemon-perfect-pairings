
        // ============================================================
        // REMINDERS: warnings from 24 hours before a deadline, posts for the matches that are still open, and a calendar file. For draws and for the Challenges tab.
        // ============================================================
        // This page cannot send anything by itself. The host copies the reminder, and the calendar of the host has the alarms.
        const WARN = 24 * 3600, nowUnix = () => Math.floor(Date.now() / 1000);
        // "in 5 hours", "40 minutes ago". Rounded down, so that nobody is told they have longer than they do
        function fromNow(at, now = nowUnix()) {
            const left = Math.abs(at - now), text = left < 60 ? 'less than a minute' : left < 3600 ? plural(Math.floor(left / 60), 'minute') : left < 2 * 86400 ? plural(Math.floor(left / 3600), 'hour') : plural(Math.floor(left / 86400), 'day');
            return at > now ? `in ${text}` : `${text} ago`;
        }
        const localTime = at => new Date(at * 1000).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        const deadlineTexts = ({ contact, battle }) => [contact && `contact by ${localTime(contact)}`, battle && `play by ${localTime(battle)}`].filter(Boolean);
        // The matches of a round that could be played now. Those whose players are not known yet are left out.
        const openIn = (state, round) => state.matches.filter(m => m.round === round && m.known && !m.off && !m.result);
        const arrangedOf = (state, m) => arrangedFor(state.arranged[m.key], m.sides), arrangedText = (state, m) => { const a = !m.result && !m.off && arrangedOf(state, m); return !a ? '' : a.at ? `Scheduled: ${localTime(a.at)}` : 'In touch'; };
        // The matches that a kind of reminder is about: all that are open, or only those whose players have not been in touch
        const toRemind = (state, round, kind) => openIn(state, round).filter(m => kind === 'battle' || !arrangedOf(state, m));
        // What the host is warned about: a deadline within 24 hours, or a battle deadline that has passed. A contact deadline that has passed only counts if the host keeps track of who has been in touch.
        const isDue = (kind, at, now, tracked) => !!at && at - now <= WARN && (kind === 'battle' || at > now || tracked);
        function dueSoon(state, now = nowUnix()) {
            return roundNames(state).flatMap(([round, name]) => [['contact', state.contacts[round]], ['battle', state.deadlines[round]]].flatMap(([kind, at]) => {
                const open = toRemind(state, round, kind).length, tracked = state.matches.some(m => m.round === round && state.arranged[m.key]);
                return open && isDue(kind, at, now, tracked) ? [{ id: `${round} ${kind}`, name, kind, at, open }] : [];
            })).sort((a, b) => a.at - b.at);
        }
        // For the list in History, where only the deadlines are known
        function nextDeadline(d, now = nowUnix()) {
            const next = [...Object.values(d.contacts || {}).map(t => [t, 'contact deadline']), ...Object.values(d.deadlines || {}).map(t => [t, 'deadline'])].filter(([t]) => t > now && t - now <= WARN).sort((a, b) => a[0] - b[0])[0];
            return next ? ` · ${next[1]} ${fromNow(next[0], now)}` : '';
        }

        const labelled = (label, value) => [{ b: `${label}:` }, ' ', value];
        function reminderDoc(state, round, at, now = nowUnix(), kind = 'battle') {
            const open = toRemind(state, round, kind), name = withTier(roundNames(state).find(([r]) => r === round)?.[1], open.length ? tierOf(state, open[0]) : ''), touch = kind === 'contact';
            if (!open.length || !name) return null;
            const contact = state.contacts[round], battle = state.deadlines[round], late = !touch && battle && battle <= now, { community, tournament, round: stage } = lastDraw.event;
            const player = n => atSign(n, at && 'post') + n, versus = m => { const a = arrangedOf(state, m); return [`${positionOf(state, m) ? `${positionOf(state, m)}: ` : ''}${player(m.sides[0])} vs ${player(m.sides[1])}`, ...(a?.at ? [', scheduled for ', { time: a.at }] : [])]; };
            const blocks = [{ h: `${touch ? 'Contact reminder' : 'Reminder'}: ${name}` }], about = [...(community ? [labelled('Community', community)] : []), ...(tournament ? [labelled('Tournament', tournament)] : []), ...(stage && !state.swiss ? [labelled('Round', stage)] : []),
                ...(touch && contact ? [labelled('Contact deadline', { time: contact })] : []), ...(battle ? [labelled('Battle deadline', { time: battle })] : [])];
            if (about.length) blocks.push({ lines: about });
            if (touch) blocks.push({ lines: [[`Contact your opponent${contact > now ? ' before the contact deadline' : contact ? ' as soon as you can. The contact deadline has passed' : ''}${battle > now && contact > now ? ', and play before the battle deadline' : ''}.`]] });
            const title = touch ? 'Not in touch yet' : late ? 'Overdue' : 'Still to be played', several = state.groups?.length > 1;
            // With several groups or teams, every one of them has a list of its own
            const parts = new Map();
            for (const m of open) { const key = m.duel ? `${several ? `Group ${m.key.split('.')[0]}, ` : ''}${m.duel.names.join(' vs ')}` : several ? `Group ${m.key.split('.')[0]}` : ''; parts.set(key, [...(parts.get(key) || []), m]); }
            blocks.push({ lines: [[{ b: title }]] });
            for (const [key, list] of parts) { if (key) blocks.push({ lines: [[key]] }); blocks.push({ list: 'ul', items: list.map(versus) }); }
            return blocks;
        }

        // Deadlines as a calendar file (RFC 5545), each with an alarm 24 hours before. items: {id, text, at}, of which only those still to come are used.
        // SEQUENCE goes up with every download, so that a deadline that was moved replaces the one from an earlier file.
        function calendarFile(items, now) {
            const stamp = t => new Date(t * 1000).toISOString().replace(/[-:]|\.\d+/g, ''), safe = t => t.replace(/\\/g, '\\\\').replace(/[;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
            // A line has at most 75 bytes, and goes on in the next one after a space
            const fold = line => { const out = []; let part = '', size = 0; for (const c of line) { const n = new TextEncoder().encode(c).length; if (size + n > 74) { out.push(part); part = ''; size = 0; } part += c; size += n; } return [...out, part].join('\r\n '); };
            items = items.filter(x => x.at > now);
            if (!items.length) return '';
            return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pokemon Perfect//Pairings//EN', ...items.flatMap(x => ['BEGIN:VEVENT', `UID:${x.id}@pokemon-perfect-pairings`, `DTSTAMP:${stamp(now)}`, `SEQUENCE:${Math.max(0, now - 1.7e9)}`, `DTSTART:${stamp(x.at)}`, `SUMMARY:${safe(x.text)}`, 'TRANSP:TRANSPARENT',
                'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P1D', `DESCRIPTION:${safe(`24 hours left. ${x.text}`)}`, 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
        }
        function deadlineCalendar(state, now = nowUnix()) {
            const event = [lastDraw.event.community, lastDraw.event.tournament, state.swiss ? '' : lastDraw.event.round].filter(Boolean).join(', ') || 'Tournament';
            return calendarFile(roundNames(state).flatMap(([round, name]) => [['contact', state.contacts[round]], ['battle', state.deadlines[round]]].map(([kind, at]) => ({ id: `${lastDraw.policyHash.slice(0, 16)}-${round}-${kind}`, text: `${event}: ${kind} deadline for ${name.toLowerCase()}`, at }))), now);
        }

        // ---- the same for the Challenges tab, where every challenge has its own deadlines ----
        const openNow = (d, state) => d.pending.map((x, i) => ({ ...x, i, ...challengeDeadlines(d, i), arranged: arrangedFor(x.arranged, [x.a, x.b]) })).filter(x => x.locked && !state.problem(x.a, x.b) && startOfTime(d, x.i) !== null);
        function challengeDue(d, state, now = nowUnix()) {
            const open = openNow(d, state), tracked = open.some(x => x.arranged);
            return ['contact', 'battle'].flatMap(kind => open.filter(x => (kind === 'battle' || !x.arranged) && isDue(kind, x[kind], now, tracked)).map(x => ({ id: kind, name: `${x.a} vs ${x.b}`, kind, at: x[kind], open: 0 }))).sort((a, b) => a.at - b.at);
        }
        function challengeReminder(d, state, kind, at, now = nowUnix()) {
            const touch = kind === 'contact', open = openNow(d, state).filter(x => !touch || !x.arranged), player = n => atSign(n, at && 'post') + n;
            if (!open.length) return null;
            const item = x => [`${player(x.a)} vs ${player(x.b)}`, ...(x.arranged?.at ? [', scheduled for ', { time: x.arranged.at }] : []), ...(x[kind] ? [`, ${touch ? 'contact each other' : 'to be played'} by `, { time: x[kind] }] : [])];
            const late = open.filter(x => x[kind] && x[kind] <= now), rest = open.filter(x => !late.includes(x)), blocks = [{ h: `${touch ? 'Contact reminder' : 'Reminder'}: ${challengeName(d)}` }], about = [...(d.event.community ? [labelled('Community', d.event.community)] : []), ...(d.event.tournament ? [labelled('Tournament', d.event.tournament)] : [])];
            if (about.length) blocks.push({ lines: about });
            for (const [title, list] of [['Overdue', late], [touch ? 'Not in touch yet' : 'Still to be played', rest]]) if (list.length) blocks.push({ lines: [[{ b: title }]] }, { list: 'ul', items: list.map(item) });
            return blocks;
        }
        function challengeCalendar(d, state, now = nowUnix()) {
            const event = [d.event.community, d.event.tournament].filter(Boolean).join(', ') || challengeName(d);
            return calendarFile(openNow(d, state).flatMap(x => ['contact', 'battle'].map(kind => ({ id: `${d.id}-${startOfTime(d, x.i)}-${[x.a, x.b].map(n => encodeURIComponent(n).slice(0, 60)).join('-')}-${kind}`, text: `${event}: ${kind} deadline for ${x.a} vs ${x.b}`, at: x[kind] }))), now);
        }

        // ---- on the page ----
        // The two fields for what the players have arranged. who: the two of them, by which the change is saved
        function arrangeFields(label, arranged, who, wide = false) {
            const box = element('input', 'w-4 h-4 accent-pp-blue shrink-0'), time = element('input', 'px-2 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-800 dark:text-slate-100');
            box.type = 'checkbox'; box.checked = !!arranged; box.setAttribute('aria-label', `In touch: ${label}`);
            time.type = 'datetime-local'; time.setAttribute('aria-label', `Scheduled for: ${label}`); if (arranged?.at) time.value = toField(arranged.at);
            const row = element('span', `flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300${wide ? ' w-full' : ''}`, element('label', 'flex items-center gap-1.5 cursor-pointer', box, 'In touch'), element('label', 'flex items-center gap-1.5', 'Scheduled for', time));
            row.dataset.who = who;
            return row;
        }
        // What the fields say after one of them changed. A time means that they have been in touch, and without contact there is no time.
        function readArranged(row, changed) {
            const [box, time] = row.querySelectorAll('input'), at = fromField(time.value);
            return changed === box && !box.checked ? null : box.checked || at ? { who: row.dataset.who, at } : null;
        }
        function renderReminders(state) {
            const get = id => document.getElementById(id), select = get('remind-round'), kinds = get('remind-kind'), names = roundNames(state), first = names.find(([r]) => openIn(state, r).length)?.[0] ?? names.at(-1)?.[0];
            const same = select.dataset.draw === lastDraw.policyHash, was = same ? Number(select.value) : 0, now = nowUnix();
            select.replaceChildren(...names.map(([r, n]) => { const open = openIn(state, r).length; return new Option(open ? `${n} (${open} open)` : n, String(r)); }));
            // It stays on the round that was chosen for as long as that has open matches
            const round = names.some(([r]) => r === was) && openIn(state, was).length ? was : first;
            select.value = String(round);
            // The kind follows from the deadlines, until the host chooses one for this round
            if (kinds.dataset.chosen !== `${lastDraw.policyHash} ${round}`) kinds.value = state.contacts[round] > now && toRemind(state, round, 'contact').length ? 'contact' : 'battle';
            select.dataset.draw = lastDraw.policyHash;
            get('btn-calendar').disabled = !deadlineCalendar(state, now);
            const marks = get('remind-marks');
            if (!marks.contains(document.activeElement) || marks.dataset.round !== `${lastDraw.policyHash} ${round}` || document.activeElement.type === 'checkbox') {
                const at = [...marks.querySelectorAll('input')].indexOf(document.activeElement), top = marks.scrollTop;
                marks.replaceChildren(...openIn(state, round).map(m => { const label = `${positionOf(state, m) ? `${positionOf(state, m)}: ` : ''}${m.sides.join(' vs ')}`, li = element('li', 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 text-sm text-slate-800 dark:text-slate-100', element('span', 'min-w-0 break-words', label), arrangeFields(label, arrangedOf(state, m), m.sides.join('\n'))); li.dataset.key = m.key; return li; }));
                marks.dataset.round = `${lastDraw.policyHash} ${round}`; marks.scrollTop = top;
                if (at >= 0) marks.querySelectorAll('input')[at]?.focus();
            }
            setPreview('remind-preview', reminderDoc(state, round, get('remind-at').checked, now, kinds.value));
            renderDueSoon(state, now);
        }
        // Only drawn again when it says something else, so that a click on it is not lost and a screen reader does not repeat it
        function showDue(box, id, due, now) {
            const key = JSON.stringify([id, ...due.map(x => [x.id, x.name, x.open, fromNow(x.at, now)])]);
            if (box.dataset.key === key) return;
            box.dataset.key = key;
            box.replaceChildren(...due.map(x => {
                const late = x.at <= now, b = element('button', 'shrink-0 text-xs font-semibold underline underline-offset-2', 'Copy reminder');
                b.type = 'button'; b.dataset.remind = x.id; b.setAttribute('aria-label', `Copy reminder for ${x.name.toLowerCase()}, ${x.kind}`);
                return element('div', 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 rounded-lg border text-sm ' + (late ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200' : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'),
                    element('span', 'min-w-0 break-words', element('span', 'font-semibold', `${x.name}: `), `${x.kind} deadline ${late ? 'passed ' : ''}${fromNow(x.at, now)}${!x.open ? '' : x.kind === 'contact' ? `, ${plural(x.open, 'match', 'matches')} with nobody in touch yet` : `, ${plural(x.open, 'match', 'matches')} still to be played`}.`), b);
            }));
        }
        const renderDueSoon = (state, now = nowUnix()) => showDue(document.getElementById('due-soon'), lastDraw.policyHash, dueSoon(state, now), now);
        function renderChallengeReminders(d, state, onlyDue = false) {
            const get = id => document.getElementById(id), now = nowUnix(), kinds = get('ch-remind-kind');
            showDue(get('ch-due'), d.id, challengeDue(d, state, now), now);
            if (onlyDue) return;
            if (kinds.dataset.chosen !== d.id) kinds.value = d.contactDays && challengeReminder(d, state, 'contact', false, now) ? 'contact' : 'battle';
            get('ch-reminders').classList.toggle('hidden', !openNow(d, state).length);
            get('btn-ch-calendar').disabled = !challengeCalendar(d, state, now);
            setPreview('ch-remind-preview', challengeReminder(d, state, kinds.value, get('ch-remind-at').checked, now));
        }
        function setupReminders() {
            const get = id => document.getElementById(id), nobody = () => showToast('There is nobody to remind.', 'error');
            const copyPost = blocks => { if (!blocks) { nobody(); return; } const post = renderDoc(blocks, copyFormat); copyText(post, copiedMessage(post, 'Reminder copied.')); };
            const copy = (state, round) => copyPost(state && reminderDoc(state, round, get('remind-at').checked, nowUnix(), get('remind-kind').value));
            const again = () => { const state = playState(); if (state) renderReminders(state); };
            const chosen = () => { if (lastDraw) get('remind-kind').dataset.chosen = `${lastDraw.policyHash} ${get('remind-round').value}`; };
            get('remind-kind').addEventListener('change', chosen);
            ['remind-round', 'remind-kind', 'remind-at'].forEach(id => get(id).addEventListener('change', again));
            get('btn-copy-remind').addEventListener('click', () => copy(playState(), Number(get('remind-round').value)));
            // From a warning: the same post, and it is shown below too, in case it is too long for one message
            get('due-soon').addEventListener('click', e => {
                const b = e.target.closest('[data-remind]');
                if (!b) return;
                const [round, kind] = b.dataset.remind.split(' ');
                get('remind-round').value = round; get('remind-kind').value = kind; chosen(); again();
                if (!get('remind-parts').classList.contains('hidden')) get('reminders').open = true;
                copy(playState(), Number(round));
            });
            // Who has been in touch, and when they play
            get('remind-marks').addEventListener('change', e => {
                const li = e.target.closest('li'), row = e.target.closest('[data-who]');
                if (!row || halfTyped(e.target)) return;
                const next = readArranged(row, e.target);
                saveResults(d => { const arranged = { ...d.arranged }; if (next) arranged[li.dataset.key] = next; else delete arranged[li.dataset.key]; return { arranged }; });
            });
            const save = text => {
                if (!text) { showToast('No deadline is still to come.', 'error'); return; }
                const link = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
                link.href = url; link.download = 'tournament-deadlines.ics';
                document.body.append(link); link.click(); link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            };
            get('btn-calendar').addEventListener('click', () => { const state = playState(); save(state && deadlineCalendar(state)); });
            for (const id of ['remind', 'ch-remind']) get(`${id}-parts`).addEventListener('click', async e => {
                const b = e.target.closest('[data-part]'), i = Number(b?.dataset.part);
                if (b && await copyText(postParts(`${id}-preview`)[i], `Part ${i + 1} copied.`)) partCopied(`${id}-preview`, i);
            });
            // The Challenges tab
            const open = () => { const d = openChallengeEntry(); return d ? [d, challengeState(d)] : []; }, copyOpen = () => { const [d, state] = open(); copyPost(d && challengeReminder(d, state, get('ch-remind-kind').value, get('ch-remind-at').checked)); };
            get('ch-remind-kind').addEventListener('change', () => { get('ch-remind-kind').dataset.chosen = challengeId || ''; });
            ['ch-remind-kind', 'ch-remind-at'].forEach(id => get(id).addEventListener('change', () => { const [d, state] = open(); if (d) renderChallengeReminders(d, state); }));
            get('btn-copy-ch-remind').addEventListener('click', copyOpen);
            get('ch-due').addEventListener('click', e => { const b = e.target.closest('[data-remind]'); if (!b) return; get('ch-remind-kind').value = b.dataset.remind; get('ch-remind-kind').dispatchEvent(new Event('change')); if (!get('ch-remind-parts').classList.contains('hidden')) get('ch-reminders').open = true; copyOpen(); });
            get('btn-ch-calendar').addEventListener('click', () => { const [d, state] = open(); save(d && challengeCalendar(d, state)); });
            // Time goes on while the page is open
            const tick = () => {
                if (document.hidden) return;
                if (activeTab === 'play') { const state = playState(); if (state) renderDueSoon(state); }
                if (activeTab === 'challenge') { const [d, state] = open(); if (d) renderChallengeReminders(d, state, true); }
            };
            setInterval(tick, 30e3);
            document.addEventListener('visibilitychange', tick);   // back on this page: at once
        }
