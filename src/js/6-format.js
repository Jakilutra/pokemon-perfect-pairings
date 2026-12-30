        // ============================================================
        // THE FORMAT ANNOUNCEMENT: the rules of a tournament, published with the draw time while signups are open
        // ============================================================
        // The rules are plain lines of text, exactly as they are in the post. Their SHA-256 is the format fingerprint. A draw that belongs to an announced format
        // gives that fingerprint in its posts, and has one more line in its draw policy. Nothing about how players are drawn depends on it.
        // The settings are read back from the text, so the text that was posted is all that has to be kept.
        const NO_FORMAT = { text: '', hash: '', keep: false };
        let announced = NO_FORMAT;     // the format that the draw on the Generate tab belongs to. keep: it does not depend on finding its announcement again
        let droppedFormat = null;      // the one that the host chose to leave out
        const FIRST = { bracket: 'single elimination', double: 'double elimination', bo3: 'Bo3 bracket', teams: 'team bracket', rr: 'round robin', teamrr: 'team round robin', swiss: 'Swiss', gauntlet: 'gauntlet' };
        // What comes after the groups. double1: double elimination with one set in the grand final
        const NEXT = { '': '', bracket: ', then single elimination', double: ', then double elimination', double1: ', then double elimination', bo3: ', then Bo3 bracket', teams: ', then team bracket', three: ', then single elimination with a three-way final', gauntlet: ', then gauntlet' };
        const nextKind = draw => isBo3(draw) || isTeams(draw) || isGauntlet(draw) ? draw.format : isThree(draw) ? 'three' : !isDouble(draw) ? 'bracket' : draw.reset === false ? 'double1' : 'double';
        const PLACES = { full: 'fully drawn, nobody is seeded', part: 'part-drawn, only the group winners are seeded', fixed: 'fixed by the groups, nothing is drawn' };
        const APART = { true: ', players from the same group are kept apart in round one', false: ', players from the same group can meet in round one' };
        const UNDECIDED = 'decided when signups close', BY_HOST = 'decided by the host', OTHER_RULES = 'Other rules';
        const THIRD_RULE = 'played by the losers of the semifinals';
        const UNTIL_START = 'until everyone has ';
        const BYE_CAPS = ['half-minus-one', '0.25', '0.10', '0'], byeText = cap => cap === 'half-minus-one' ? '50% [-1]' : `${Number(cap) * 100}%`;
        const POINTS = { true: `${DIAGONAL} of the points for whatever was not played`, false: 'full points' };

        // Every rule as [label, value]. groups: 0 means that signups decide it
        function formatRules(f) {
            const swiss = f.format === 'swiss', rr = isRanked(f), two = f.format === 'double', line = f.format === 'gauntlet', three = ['bo3', 'teams'].includes(f.format), next = rr ? f.next : '', names = activeRules(f.ranking).filter(id => swiss || !RANKINGS[id].swiss).map(id => rankingRule(id, isTeamRR(f)).name.toLowerCase()), places = [...(f.labels?.length ? [['Positions', f.labels.join(', ')]] : []), ...(f.swaps ? [['Line-ups', SWAPS[f.swaps]]] : [])], third = f.third ? [[THIRD_PLACE, THIRD_RULE]] : [], trio = [['Final', THREE_RULE]];
            return [['Format', FIRST[f.format] + NEXT[next]], ...(two ? [['Grand final', deciderText(f.reset)]] : line ? [['Order', GAUNTLET_ORDER]] : f.format === 'bo3' ? [['Each round', BO3_ROUNDS], ...third] : f.format === 'teams' ? [['Players per team', String(f.teamSize)], ...places, ['Each match', teamsText(f.teamSize)], ...third] : isTeamRR(f) ? [['Players per team', String(f.teamSize)], ...places, ['Each match', teamPoints(f.playoff)]] : []),
                ...(swiss ? [['Rounds', f.until ? `${UNTIL_START}${untilText(f.until)}, at most ${f.rounds}` : f.rounds ? String(f.rounds) : UNDECIDED]] : rr ? [['Groups', f.groups ? String(f.groups) : UNDECIDED], ['Maximum group size', String(f.groupMax)]]
                    : line ? [] : two || three ? [['Maximum bye percentage', byeText(f.byeCap)]] : [['Bracket', f.pad ? slotsText(f) : 'not padded to a power of 2 (first plays last)'], ...(f.pad ? [['Maximum bye percentage', byeText(f.byeCap)], ...(isThree(f) ? trio : third)] : [])]),
                ...(!swiss && !line && (rr || two || three || f.pad) ? [['First-Come-First-Serve percentage', `${f.fcfs * 100}%`]] : []),
                ['Sets', rr ? setLength(f) : firstTo(f.bestOf)],
                ...(rr ? [['Ranking', names.length ? names.join(', then ') : BY_HOST], ['Walkovers and adjudged wins', POINTS[!!f.diagonal]]] : []),
                ...(next ? [[swiss ? 'Going through' : 'Going through from each group', swiss && f.until ? `everyone with ${f.until} wins` : String(f.through)], ['Places in the bracket', PLACES[f.mode] + (!swiss && f.mode !== 'fixed' && f.through > 1 ? APART[!!f.apart && next !== 'bo3' && next !== 'gauntlet'] : '')],
                    ...(next === 'bo3' ? [['Each round', BO3_ROUNDS], ...third] : next === 'bracket' ? third : next === 'three' ? trio : next === 'gauntlet' ? [['Order', GAUNTLET_ORDER]] : next === 'teams' ? [['Each match in the bracket', teamsText(f.teamSize)], ...third] : [['Grand final', deciderText(next === 'double')]]), ['Sets in the bracket', firstTo(f.nextBestOf)]] : [])];
        }
        // Rules in the host's own words, one per line. Bullets are left out, because the post adds its own, and web addresses are written the way they can be posted.
        const WEB = /https?:\/\/[^\s<>]*[^\s<>.,;:!?'")\]]/g;
        const RULE_LENGTH = 500, webText = url => bbUrl(mdUrl(url)).replace(/\\/g, '%5C');
        const ownRules = text => String(text ?? '').split('\n').map(l => {
            let t = cleanLabel(l.replace(/\u200B/g, ''));
            for (let m; (m = t.match(LIST_ITEM));) t = m[1];
            return t.replace(WEB, webText).slice(0, RULE_LENGTH).trim();
        }).filter(t => t && !/^[-*+•◦‣]$/.test(t));
        // The text that is hashed
        const formatText = (f, event) => [...[['Community', event.community], ['Tournament', event.tournament]].filter(([, v]) => v), ...formatRules(f)].map(([k, v]) => `${k}: ${v}`)
            .concat(f.other.length ? [OTHER_RULES, ...f.other] : []).join('\n');
        const splitFormat = text => { const lines = text.split('\n'), at = lines.indexOf(OTHER_RULES); return at < 0 ? [lines, []] : [lines.slice(0, at), lines.slice(at + 1)]; };

        // The settings that a text stands for, or null if this page would not have written it like that
        function readFormat(text) {
            const [lines, other] = splitFormat(String(text ?? '')), head = lines.map(l => l.replace(/^(Format: (?:.*, then )?)(?:a )?bracket$/, '$1single elimination')).map(l => l === `Final: ${THREE_RULE_FIRST}` ? `Final: ${THREE_RULE}` : l);   // as they were written at first
            text = [...head, ...(other.length ? [OTHER_RULES, ...other] : [])].join('\n');
            const said = new Map(head.map(l => l.match(/^([^:]+): (.*)$/)).filter(Boolean).map(m => [m[1], m[2]]));
            const which = (options, value, write) => options.find(o => write(o) === value);
            const kind = said.get('Format') ?? '', first = Object.keys(FIRST).find(k => kind === FIRST[k] || kind.startsWith(`${FIRST[k]},`)), reset = said.get('Grand final') !== deciderText(false);
            const next = which(['', 'bracket', 'bo3', 'teams', 'three', 'gauntlet', reset ? 'double' : 'double1'], kind.slice(FIRST[first]?.length), n => NEXT[n]) ?? '';
            const until = first === 'swiss' ? UNTIL.find(n => said.get('Rounds')?.startsWith(UNTIL_START + untilText(n))) ?? 0 : 0;
            const names = said.get('Ranking') ?? BY_HOST, places = said.get('Places in the bracket') ?? PLACES.part;
            const f = { format: first, next, reset, teamSize: Number(said.get('Players per team') ?? 2), labels: said.has('Positions') ? said.get('Positions').split(', ') : [], swaps: Object.keys(SWAPS).find(k => SWAPS[k] === said.get('Line-ups')) ?? '', third: said.has(THIRD_PLACE), three: first === 'bracket' && said.has('Final'), playoff: first === 'teamrr' && said.get('Each match') === TEAM_PLAYOFF, until, rounds: until ? mostRounds(until) : said.get('Rounds') === UNDECIDED ? 0 : Number(said.get('Rounds') ?? 5), pad: !/^not /.test(said.get('Bracket') ?? ''), byeCap: which(BYE_CAPS, said.get('Maximum bye percentage'), byeText) ?? BYE_CAPS[0],
                groups: said.get('Groups') === UNDECIDED ? 0 : Number(said.get('Groups') ?? 1), groupMax: Number(said.get('Maximum group size') ?? MAX_GROUP_SIZE), fcfs: parseFloat(said.get('First-Come-First-Serve percentage') ?? '100') / 100,
                bestOf: which(BEST_OF, said.get('Sets'), firstTo) ?? 3, playAll: which(PLAY_ALL, said.get('Sets'), n => setLength({ playAll: n })) ?? 0,
                ranking: cleanRanking(names.split(', then ').map(n => ({ id: Object.keys(RANKINGS).find(id => rankingRule(id, first === 'teamrr').name.toLowerCase() === n), on: true }))) ?? DEFAULT_RANKING.map(r => ({ ...r, on: false })),
                diagonal: said.get('Walkovers and adjudged wins') === POINTS.true, through: until ? 2 : Number(said.get('Going through from each group') ?? said.get('Going through') ?? 2), mode: Object.keys(PLACES).find(k => places.startsWith(PLACES[k])) ?? 'part',
                apart: !places.endsWith(APART.false), nextBestOf: which(BEST_OF, said.get('Sets in the bracket'), firstTo) ?? 3, other };
            if (!Number.isInteger(f.teamSize) || f.teamSize < MIN_TEAM || f.teamSize > MAX_TEAM) return null;
            if (!f.format || !Number.isInteger(f.groups) || f.groups < 0 || f.groups > MAX_GROUPS || !Number.isInteger(f.groupMax) || f.groupMax < 3 || f.groupMax > MAX_GROUP_SIZE || !Number.isInteger(f.through) || f.through < 1 || f.through > MAX_SWISS_PLAYERS || !Number.isInteger(f.rounds) || f.rounds < 0 || f.rounds > MAX_SWISS_ROUNDS) return null;
            return formatText(f, { community: said.get('Community'), tournament: said.get('Tournament') }) === text ? f : null;
        }

        // ---- what a draw does differently ----
        // The bracket after the groups is a draw of its own, under the format announced for the groups
        const isNextStage = (f, draw) => isRanked(f) && !!f.next && !isRanked(draw);
        function changedRules(f, now, labels) {
            const [was, is] = [f, now].map(x => new Map(formatRules(x)));
            const kind = ['Format', 'Bracket'].find(k => was.get(k) !== is.get(k));
            if (kind) labels = labels.filter(k => k === kind);   // the rest follows from it
            return labels.filter(k => was.get(k) !== is.get(k) && !(k === 'Groups' && !f.groups) && !(k === 'Rounds' && !f.rounds)).map(k => `${k}: ${is.get(k) ?? 'none'} (announced: ${was.get(k) ?? 'none'})`);
        }
        function drawChanges(f, draw) {
            if (!f) return [];
            if (isNextStage(f, draw)) return changedRules(f, { ...f, next: nextKind(draw) }, ['Format', 'Grand final']);
            return changedRules(f, { ...f, format: draw.format || 'bracket', next: isRanked(draw) ? f.next : '', teamSize: draw.teamSize || f.teamSize, rounds: draw.swiss?.rounds ?? f.rounds, until: draw.swiss ? draw.swiss.until || 0 : f.until, reset: draw.reset !== false, three: isThree(draw), pad: draw.pad !== false, byeCap: draw.byeCap, groups: Number(draw.groups), groupMax: Number(draw.groupMax), fcfs: Number(draw.fcfs) },
                ['Format', 'Players per team', 'Grand final', 'Rounds', 'Groups', 'Maximum group size', 'Bracket', 'Maximum bye percentage', 'First-Come-First-Serve percentage', 'Final']);
        }
        // How the matches of a draw are to be played and ranked under a format. Nothing if it is another kind of draw than announced.
        function playRules(f, draw) {
            if (!f) return {};
            const extras = { ...(canHaveThird(draw) ? { third: !!f.third } : {}), ...(hasTeams(draw) ? { labels: f.labels || [], swaps: f.swaps || '' } : {}), ...(isTeamRR(draw) ? { playoff: !!f.playoff } : {}) };
            if (isNextStage(f, draw)) return { bestOf: f.nextBestOf, playAll: 0, ...extras };
            if (isRanked(draw) ? draw.format !== f.format : isRanked(f)) return {};
            return isRanked(draw) ? { bestOf: f.bestOf, playAll: f.playAll, ranking: f.ranking, diagonal: f.diagonal, ...extras } : { bestOf: f.bestOf, playAll: 0, ...extras };
        }
        function playChanges(f, draw, state) {
            if (!f || !Object.keys(playRules(f, draw)).length) return [];
            // Only what this draw can have: double elimination has no match for third place
            const now = { ...f, ...('third' in playRules(f, draw) ? { third: hasThird(state.knockout) } : {}), ...(hasTeams(draw) ? { labels: state.labels, swaps: state.swaps } : {}), ...(isTeamRR(draw) ? { playoff: state.playoff } : {}) }, more = ['Each match', 'Positions', 'Line-ups', THIRD_PLACE];
            if (isNextStage(f, draw)) return changedRules(f, { ...now, nextBestOf: state.bestOf }, ['Sets in the bracket', ...more]);
            return changedRules(f, { ...now, bestOf: state.bestOf, playAll: state.playAll, ...(isRanked(draw) ? { ranking: state.ranking, diagonal: state.diagonal } : {}) }, ['Sets', 'Ranking', 'Walkovers and adjudged wins', ...more]);
        }
        const stageChanges = (f, now) => f?.next ? changedRules(f, { ...f, ...now }, ['Format', 'Going through', 'Going through from each group', 'Places in the bracket', 'Grand final']) : [];

        // ---- the post ----
        const withLinks = text => { const out = []; let at = 0; for (const m of text.matchAll(WEB)) { out.push(text.slice(at, m.index), { a: m[0], t: m[0] }); at = m.index + m[0].length; } return [...out, text.slice(at)].filter(Boolean); };
        const changedLine = changes => changes.length ? [[{ b: 'Changed from the announced format:' }, ` ${changes.join('; ')}`]] : [];
        function formatDoc(ts, text, hash, author) {
            const [head, other] = splitFormat(text), [about, , ...rest] = announcementDoc(ts).slice(1);
            return [
                { h: 'Format announcement' },
                { lines: [...(author ? [[{ b: 'Author:' }, ` ${author}`]] : []), ...about.lines] },
                { lines: head.map(l => { const at = l.indexOf(':'); return [{ b: l.slice(0, at + 1) }, l.slice(at + 1)]; }) },
                ...(other.length ? [{ lines: [[{ b: OTHER_RULES }]] }, { list: 'ul', items: other.map(withLinks) }] : []),
                { quote: true, lines: [['Format fingerprint: ', { code: hash }], ['These rules are committed with this fingerprint. The final player list post will give it again before the draw, together with the player list (including unseeded signup order) and its own fingerprints. If a rule changes, the fingerprint changes too.']] },
                ...rest
            ];
        }

        // Takes a format announcement out of pasted lines. Its own fingerprint is only what the post says; whoever checks it has to hash the text.
        const FORMAT_LINE = /^format fingerprint:[\s`]*([0-9a-f]{64})\b/i, FORMAT_PART = /^format announcement, part \d+ of \d+$/i;
        const FORMAT_LABELS = /^(?:community|tournament|format|final|order|grand final|each round|each match|each match in the bracket|players per team|positions|line-ups|third-place match|rounds|groups|maximum group size|bracket|maximum bye percentage|first-come-first-serve percentage|sets|ranking|walkovers and adjudged wins|going through|going through from each group|places in the bracket|sets in the bracket): /i;
        // The lines that the page itself writes under the fingerprint, as they are read back
        let belowLines = null;
        function belowFormat() {
            return belowLines ||= new Set(['md', 'bb'].flatMap(fmt => {
                const read = postLines(renderDoc(formatDoc(DRAND_GENESIS + 60, 'Format: x', '0'.repeat(64)), fmt), fmt === 'bb').map(l => l.text);
                return read.slice(read.findIndex(l => FORMAT_LINE.test(l)) + 1);
            }));
        }
        // extra: lines in the post that its fingerprint does not cover
        function takeFormat(lines) {
            const start = lines.findIndex(l => !l.quote && /^format announcement$/i.test(l.text));
            if (start < 0) return { lines };
            const after = from => lines.findIndex((l, i) => i > from && !l.quote && /^(?:final player list|pairings|pairings announcement|results so far|final results|format announcement|version: ?\d+)$/i.test(l.text));
            // Its own fingerprint comes before the next post. The version line under a heading is where that starts; a rule can be called "Pairings" too.
            const texts = lines.map(l => l.text), title = i => /^(?:final player list|pairings)$/i.test(texts.slice(0, i).filter(Boolean).pop() ?? '');
            const printed = texts.findIndex((t, i) => i > start && (FORMAT_LINE.test(t) || (/^version: ?\d+$/i.test(t) && title(i)))), own = printed > 0 && FORMAT_LINE.test(texts[printed]);
            const stop = after(own ? printed : start), end = stop < 0 ? lines.length : stop;
            const above = lines.slice(start + 1, own ? printed : end).filter(l => l.text), body = above.map(l => l.text.replace(/^\*\*(community|tournament):\*\*\s*/i, '$1: '));
            const quoted = new Set(body.filter((_, i) => above[i].quote)), about = /^(?:author|draw time|randomness): /i;   // this page never writes a quote box above the fingerprint, so such a line counts as a change
            // Discord puts names and times between the parts of a split post. Then only lines that this page writes are read, and the others are pointed out.
            const split = body.some(l => FORMAT_PART.test(l)), at = body.findIndex(l => new RegExp(`^${OTHER_RULES}$`, 'i').test(l)), head = at < 0 ? body : body.slice(0, at), tail = at < 0 ? [] : body.slice(at + 1);
            const first = head.findIndex(l => /^(?:community|tournament|format): /i.test(l)), bullets = tail.some(l => LIST_ITEM.test(l));
            const rules = head.filter((l, i) => quoted.has(l) || (split ? FORMAT_LABELS.test(l) : i >= first || !about.test(l)));
            const mark = l => FORMAT_PART.test(l) || /^other rules \(continued\)$/i.test(l), read = l => !split || quoted.has(l) || !mark(l) && (!bullets || LIST_ITEM.test(l));
            const below = own ? lines.slice(printed + 1, end).map(l => l.text).filter(l => l && !mark(l) && !belowFormat().has(l)) : [];
            const extra = [...(split ? [...head.filter((l, i) => !rules.includes(l) && !mark(l) && !(i < first && about.test(l))), ...tail.filter(l => !read(l) && !mark(l))] : []), ...below];
            const more = tail.filter(read).map(l => l.match(LIST_ITEM)?.[1].trim() ?? l);
            return { lines: [...lines.slice(0, start), ...lines.slice(end)], announcement: { extra, text: [...rules, ...(more.length ? [OTHER_RULES, ...more] : [])].join('\n'), stated: own ? lines[printed].text.match(FORMAT_LINE)[1].toLowerCase() : '' } };
        }

        // The boxes that say whether what is on a tab follows the announced format
        function formatBox(id, changed, text) {
            const box = document.getElementById(id);
            box.className = 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 rounded-lg border text-sm ' + (changed ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200') + (text ? '' : ' hidden');
            box.firstElementChild.textContent = text;
        }

        // ---- the format of the draw on the Generate tab ----
        const generateLocked = () => document.getElementById('gen-timestamp').disabled;
        const hasFormat = d => !!d?.rulesHash;
        // The announced format for this draw time, or else for the same tournament (a draw time can be moved)
        function findFormat(draws, ts, event) {
            const found = findAnnouncement(draws, ts, event);
            if (found) return hasFormat(found) ? found : null;
            return cleanLabel(event.tournament) ? draws.find(d => isAnnounced(d) && hasFormat(d) && covers(d.event, event)) || null : null;
        }
        // Finds it again whenever something on the form changes, and fills in its settings when it is new
        function matchFormat() {
            if (!generateLocked()) {
                syncNames();
                const found = findFormat(loadHistory(), document.getElementById('gen-timestamp').value.trim(), eventFrom('gen'));
                // Leaving a format out is only about that one. Another tournament still gets its own.
                if (droppedFormat && found && found.rulesHash !== droppedFormat.hash) droppedFormat = null;
                if (droppedFormat) droppedFormat.here = !!found || droppedFormat.keep;
                if (droppedFormat) announced = NO_FORMAT;
                else if (found && found.rulesHash !== announced.hash) { announced = { text: found.rules, hash: found.rulesHash, keep: false }; if (!stageFrom) fillFormatSettings(readFormat(found.rules)); }
                else if (!found && !announced.keep) announced = NO_FORMAT;
            }
            renderFormatNote();
            renderAnnouncement();
        }
        function fillFormatSettings(f) {
            if (!f) return;
            const el = id => document.getElementById(id);
            el('opt-format').value = f.format;
            if (f.format === 'bo3' || f.format === 'teams') el('opt-bye-cap').value = f.byeCap;
            else if (f.format === 'double') { el('opt-reset').checked = f.reset; el('opt-bye-cap').value = f.byeCap; }
            else if (f.format === 'swiss') { if (f.rounds) el('opt-rounds').value = lengthValue(f); }
            else if (f.format === 'bracket') { el('opt-pad').checked = f.pad; el('opt-three').checked = !!f.three; el('opt-bye-cap').value = f.byeCap; }
            else if (f.format !== 'gauntlet') { if (f.groups) el('opt-groups').value = String(f.groups); el('opt-group-max').value = String(f.groupMax); el('opt-playoff').checked = !!f.playoff; }
            el('opt-fcfs').value = String(f.fcfs);
            showFormat('opt');
        }
        // The brackets that can follow: teams go on to a team bracket, and players to any of the others
        const nextKinds = teams => (teams ? [['teams', 'Team bracket']] : [['bracket', 'Single elimination'], ['three', 'Single elimination, three-way final'], ['double', 'Double elimination'], ['double1', 'Double elimination, one grand final set'], ['bo3', 'Bo3 bracket'], ['gauntlet', 'Gauntlet']]);
        function showKinds(select, teams, first = []) {
            if (select.dataset.teams === String(teams)) return;
            const was = select.value;
            select.dataset.teams = String(teams);
            select.replaceChildren(...first.concat(nextKinds(teams)).map(([value, text]) => new Option(text, value)));
            select.value = [...select.options].some(o => o.value === was) ? was : was && teams ? 'teams' : select.options[0].value;
        }
        function renderFormatNote() {
            const f = announced.hash ? readFormat(announced.text) : null, opts = getOptions(), changes = drawChanges(f, opts), locked = generateLocked();
            formatBox('format-note', !announced.hash || changes.length > 0, !announced.hash ? droppedFormat?.here ? 'The format you announced is left out of this draw.' : ''
                : changes.length ? `Different from the format you announced. ${changes.join('. ')}. The player list post will say so.`
                    : `${f && isNextStage(f, opts) ? 'This bracket belongs to the format you announced for the groups.' : 'This is the format you announced.'} Its fingerprint is committed with this draw.`);
            const drop = document.getElementById('btn-format-drop');
            drop.textContent = announced.hash ? 'Leave it out' : 'Use it again';
            drop.classList.toggle('hidden', locked);
        }

        // ---- the form on the Announcement tab ----
        let formSwiss = false;   // whether formRanking is one for Swiss
        let formRanking = DEFAULT_RANKING, shownFormat = { text: '', hash: '' };
        const formOn = () => document.getElementById('ann-on').checked;
        const formNames = () => ({ community: cleanLabel(document.getElementById('ann-community').value), tournament: cleanLabel(document.getElementById('ann-tournament').value) });
        function readForm() {
            const v = id => document.getElementById(`ann-${id}`).value, on = id => document.getElementById(`ann-${id}`).checked, sets = v('sets');
            return { format: v('format'), next: isRanked({ format: v('format') }) ? v('next-kind') : '', ...swissLength(v('rounds')), teamSize: Number(v('team-size')), reset: on('reset'), pad: on('pad'), byeCap: v('bye-cap'), groups: Number(v('groups')), groupMax: Number(v('group-max')), fcfs: Number(v('fcfs')),
                bestOf: sets.startsWith('all ') ? 3 : Number(sets), playAll: isRanked({ format: v('format') }) && sets.startsWith('all ') ? Number(sets.slice(4)) : 0, ranking: formRanking, diagonal: on('diagonal'),
                through: Number(v('through')), mode: v('mode'), apart: on('apart'), nextBestOf: Number(v('next-sets')), labels: hasTeams({ format: v('format') }) ? cleanLabels(v('labels'), Number(v('team-size'))) : [], swaps: hasTeams({ format: v('format') }) ? cleanSwaps(v('swaps')) : '', third: ['bracket', 'bo3', 'teams'].includes(v('format')) ? (v('format') !== 'bracket' || on('pad') && !on('three')) && on('third') : isRanked({ format: v('format') }) && ['bracket', 'bo3', 'teams'].includes(v('next-kind')) && on('next-third'), playoff: v('format') === 'teamrr' && on('playoff'), three: isThree({ format: v('format'), pad: on('pad'), three: on('three') }), other: ownRules(v('other')) };
        }
        function fillFormatForm(f, on) {
            const el = id => document.getElementById(`ann-${id}`);
            const choose = (id, value) => { if ([...el(id).options].some(o => o.value === String(value))) el(id).value = String(value); };
            if (f) {
                if (f.format === 'rr+') f = { ...f, format: 'rr', next: 'bracket' };   // how the first version kept it
                choose('format', f.format); showFormFields(); choose('next-kind', f.next); showFormFields();
                for (const [id, value] of [['bye-cap', f.byeCap], ['groups', f.groups], ['swaps', cleanSwaps(f.swaps)], ['rounds', lengthValue({ ...f, rounds: f.rounds ?? 0 })], ['team-size', f.teamSize], ['group-max', f.groupMax], ['fcfs', f.fcfs], ['sets', f.playAll ? `all ${f.playAll}` : f.bestOf], ['through', f.through], ['mode', f.mode], ['next-sets', f.nextBestOf]]) choose(id, value);
                for (const id of ['pad', 'reset', 'diagonal', 'apart', 'playoff', 'three']) if (typeof f[id] === 'boolean') el(id).checked = f[id];
                if (Array.isArray(f.labels)) el('labels').value = cleanLabels(f.labels).join(', ');
                if (typeof f.third === 'boolean') el('third').checked = el('next-third').checked = f.third;
                formRanking = cleanRanking(f.ranking) || usualRanking(f.format === 'swiss');
                if (Array.isArray(f.other)) el('other').value = f.other.filter(l => typeof l === 'string').join('\n');
            }
            el('on').checked = on;
            formSwiss = el('format').value === 'swiss';
            el('ranking').replaceChildren(...rankingRows(formRanking, el('format').value === 'swiss', el('format').value === 'teamrr'));
            showFormFields();
        }
        function showFormFields() {
            const el = id => document.getElementById(`ann-${id}`), show = (id, on) => el(id).classList.toggle('hidden', !on), format = el('format').value, swiss = format === 'swiss', rr = isRanked({ format }), two = format === 'double', line = format === 'gauntlet', three = format === 'bo3' || format === 'teams', next = rr && el('next-kind').value, sets = el('sets');
            show('fields', formOn());
            showKinds(el('next-kind'), format === 'teamrr', [['', 'Nothing, the table decides']]);
            show('team-size-field', hasTeams({ format })); show('labels-field', hasTeams({ format })); show('playoff-field', format === 'teamrr'); show('swaps-field', hasTeams({ format })); show('three-field', format === 'bracket' && el('pad').checked); show('third-field', format === 'bracket' && el('pad').checked && !el('three').checked || three); show('next-third-field', ['bracket', 'bo3', 'teams'].includes(next)); show('rounds-field', swiss); show('groups-field', rr && !swiss); show('group-max-field', rr && !swiss); show('ranking-field', rr);
            show('next-kind-field', rr); show('reset-field', two);
            show('pad-field', format === 'bracket'); show('bye-cap-field', two || three || !rr && !line && el('pad').checked); show('fcfs-field', !swiss && !line && (rr || two || three || el('pad').checked));
            el('through-label').textContent = swiss ? 'Going through' : 'Going through from each group'; el('next-title').textContent = swiss ? 'The bracket after the Swiss rounds' : 'The bracket after the groups';
            show('next', !!next); show('through-field', !(swiss && el('rounds').value.startsWith('w'))); show('apart-field', !swiss && next !== 'bo3' && next !== 'gauntlet' && el('mode').value !== 'fixed' && Number(el('through').value) > 1);
            if (sets.dataset.kind !== String(rr)) {
                const was = sets.value;
                sets.replaceChildren(...setOptions(rr));
                sets.dataset.kind = String(rr);
                sets.value = [...sets.options].some(o => o.value === was) ? was : '3';
            }
            el('ranking-text').textContent = rankingText(formRanking, el('diagonal').checked, format === 'teamrr');
        }
        // The names are the ones of the draw on the Generate tab, unless that draw is already committed and another one is being announced
        function syncNames() {
            for (const k of ['community', 'tournament']) { const from = document.getElementById(`gen-${k}`), to = document.getElementById(`ann-${k}`); if (to.value !== from.value && document.activeElement !== to) to.value = from.value; }
        }
        // The post on the Announcement tab: only the draw time, or the format with it
        async function renderAnnouncement() {
            const out = document.getElementById('tp-output').textContent, ts = /^\d+$/.test(out) ? Number(out) : null, note = document.getElementById('ann-note');
            document.getElementById('btn-copy-announcement').textContent = formOn() ? 'Copy format announcement' : 'Copy announcement';
            if (ts === null) { setPreview('tp-preview', null); return; }
            if (!formOn()) {
                const blocks = announcementDoc(ts);
                if (announced.hash && stageFrom && !generateLocked()) blocks.splice(2, 0, { lines: [[{ b: 'Format fingerprint:' }, ' ', { code: announced.hash }]] });   // the rules announced for the groups go on
                note.textContent = ''; setPreview('tp-preview', blocks); return;
            }
            const text = formatText(readForm(), formNames());
            if (text !== shownFormat.text || !shownFormat.hash) {
                const hash = await sha256Hex(text);
                if (!formOn() || text !== formatText(readForm(), formNames())) return renderAnnouncement();   // changed while hashing. Copying waits for what is on the form now.
                shownFormat = { text, hash };
            }
            const posted = !generateLocked() && announced.hash && !stageFrom ? announced.hash : '', long = document.getElementById('ann-other').value.split('\n').some(l => cleanLabel(l).length > RULE_LENGTH);
            note.textContent = long ? `A rule can have up to ${RULE_LENGTH} characters, and the rest is cut off. Split the long one into two lines.` : posted && posted !== shownFormat.hash ? 'You already copied a format for this tournament, and this one is different. If you copy it again, post it as a correction before signups close.' : '';
            const now = document.getElementById('tp-output').textContent;
            setPreview('tp-preview', /^\d+$/.test(now) ? formatDoc(Number(now), shownFormat.text, shownFormat.hash, cleanLabel(document.getElementById('gen-author').value)) : null);
        }
        function setupFormat() {
            const el = id => document.getElementById(id), add = (id, options) => el(id).replaceChildren(...options);
            add('ann-groups', [new Option('Decided when signups close', '0'), ...Array.from({ length: MAX_GROUPS }, (_, i) => new Option(String(i + 1), String(i + 1)))]);
            add('ann-group-max', Array.from({ length: MAX_GROUP_SIZE - 2 }, (_, i) => new Option(String(i + 3), String(i + 3))));
            add('ann-rounds', lengthOptions([new Option('Decided when signups close', '0')]));
            add('ann-team-size', Array.from({ length: MAX_TEAM - MIN_TEAM + 1 }, (_, i) => new Option(String(i + MIN_TEAM), String(i + MIN_TEAM))));
            add('ann-through', Array.from({ length: 64 }, (_, i) => new Option(String(i + 1), String(i + 1))));
            add('ann-next-sets', BEST_OF.map(n => new Option(firstTo(n), String(n))));
            for (const [to, from] of [['ann-bye-cap', 'opt-bye-cap'], ['ann-fcfs', 'opt-fcfs'], ['ann-mode', 'stage-mode']]) add(to, [...el(from).options].map(o => new Option(o.textContent, o.value, o.defaultSelected)));
            let saved = {};
            try { saved = JSON.parse(localStorage.getItem('pp-format') || '{}') || {}; } catch (e) { /* storage blocked */ }
            const opts = getOptions();
            el('ann-through').value = '2'; el('ann-next-sets').value = '3'; el('ann-mode').value = 'part';
            fillFormatForm({ ...opts, groups: 0, rounds: 0, bestOf: 3, ranking: usualRanking(isSwiss(opts)), diagonal: usualDiagonal(), ...(saved.settings && typeof saved.settings === 'object' ? saved.settings : {}) }, saved.on === true);
            const changed = () => {
                showFormFields();
                try { localStorage.setItem('pp-format', JSON.stringify({ on: formOn(), settings: { ...readForm(), other: el('ann-other').value.split('\n') } })); } catch (e) { /* storage blocked */ }
                renderAnnouncement();
            };
            bindRankingList(el('ann-ranking'), rows => { formRanking = cleanRanking(rows); el('ann-ranking').replaceChildren(...rankingRows(formRanking, el('ann-format').value === 'swiss', el('ann-format').value === 'teamrr')); changed(); });
            el('ann-form').addEventListener('change', e => {
                if (e.target.closest('#ann-ranking')) return;
                // Swiss is ranked in its own way
                if (e.target.id === 'ann-format' && (e.target.value === 'swiss') !== formSwiss) { formSwiss = !formSwiss; formRanking = usualRanking(formSwiss); el('ann-ranking').replaceChildren(...rankingRows(formRanking, formSwiss, e.target.value === 'teamrr')); }
                else if (e.target.id === 'ann-format') el('ann-ranking').replaceChildren(...rankingRows(formRanking, formSwiss, e.target.value === 'teamrr'));   // the rules have other names for teams
                if (e.target.id === 'ann-mode') el('ann-apart').checked = e.target.value !== 'full';
                changed();
            });
            el('ann-other').addEventListener('input', changed);
            el('ann-labels').addEventListener('input', changed);
            // Typing a name here is typing it on the Generate tab, unless that holds a committed draw
            for (const k of ['community', 'tournament']) el(`ann-${k}`).addEventListener('input', e => {
                const to = el(`gen-${k}`);
                if (!to.disabled) { to.value = e.target.value; to.dispatchEvent(new Event('input', { bubbles: true })); }
                else renderAnnouncement();
            });
            el('btn-format-drop').addEventListener('click', () => {
                [announced, droppedFormat] = announced.hash ? [NO_FORMAT, { ...announced, here: true }] : [droppedFormat, null];
                updateFingerprint();
            });
        }
