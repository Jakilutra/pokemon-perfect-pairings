        // ============================================================
        // THE FORMAT ANNOUNCEMENT: the rules of a tournament, published with the draw time while signups are open
        // ============================================================
        // The rules are plain lines of text, exactly as they are in the post. Their SHA-256 is the format fingerprint. A draw that belongs to an announced format
        // gives that fingerprint in its posts, and has one more line in its draw policy. Nothing about how players are drawn depends on it.
        // The settings are read back from the text, so the text that was posted is all that has to be kept.
        const NO_FORMAT = { text: '', hash: '', keep: false };
        let announced = NO_FORMAT;     // the format that the draw on the Generate tab belongs to. keep: it does not depend on finding its announcement again
        let droppedFormat = null;      // the one that the host chose to leave out
        const FIRST = { bracket: 'single elimination', double: 'double elimination', bo3: 'Bo3 bracket', teams: 'team bracket', teamdouble: 'team double elimination', teambo3: 'team Bo3 bracket', rr: 'round robin', teamrr: 'team round robin', teamdiv: 'team round robin by division', swiss: 'Swiss', teamswiss: 'team Swiss', gauntlet: 'gauntlet', teamgauntlet: 'team gauntlet' };
        // What comes after the groups. double1: double elimination with one set in the grand final
        const NEXT = { '': '', bracket: ', then single elimination', double: ', then double elimination', double1: ', then double elimination', bo3: ', then Bo3 bracket', teams: ', then team bracket', teamdouble: ', then team double elimination', teamdouble1: ', then team double elimination', teambo3: ', then team Bo3 bracket', teamthree: ', then team bracket with a three-way final if it means fewer byes', teamtrio: ', then team bracket with a three-way final', bo3three: ', then Bo3 bracket with a three-way final if it means fewer byes', bo3trio: ', then Bo3 bracket with a three-way final', teambo3three: ', then team Bo3 bracket with a three-way final if it means fewer byes', teambo3trio: ', then team Bo3 bracket with a three-way final', three: ', then single elimination with a three-way final if it means fewer byes', trio: ', then single elimination with a three-way final', gauntlet: ', then gauntlet', teamgauntlet: ', then team gauntlet',
            rr: ', then round robin', teamrr: ', then team round robin', swiss: ', then Swiss', teamswiss: ', then team Swiss' };
        // The kinds that end in a three-way final are called like the bracket, and then 'three' if it depends on the byes, or 'trio' if they always do
        const threeKind = (format, always) => ({ bracket: '', teams: 'team' }[format] ?? format) + (always ? 'trio' : 'three');
        const plainKind = kind => { const bare = /(three|trio)$/.test(kind) ? kind.replace(/(three|trio)$/, '') : null; return bare === null ? kind : { '': 'bracket', team: 'teams' }[bare] ?? bare; };
        const thirdAfter = kind => ['bracket', 'bo3', 'teams', 'teambo3'].includes(plainKind(kind)) && !/trio$/.test(kind);   // whether the bracket of a next stage can have a match for third place
        // Whether a bracket has the final that goes with its number of players, if that was left open. counts: [seeded, unseeded], if they are known
        const settledThree = draw => !isLeft(draw) && draw.pad !== false && (!draw.counts || isThree(draw) === threeFits(...draw.counts, draw));
        const isRankedKind = kind => isRanked({ format: kind }), hasNext = f => isRanked(f) || isLeft(f);   // a stage that another one can follow
        // three: a three-way final if it means fewer byes, which is all that can be chosen now. trio: always, as in the first announcements. said: the kind that was announced
        const nextKind = (draw, said) => isRanked(draw) ? draw.format : isTeams(draw) || isBo3(draw) ? said === threeKind(draw.format) && settledThree(draw) ? said : isThree(draw) ? threeKind(draw.format, true) : draw.format : isGauntlet(draw) ? draw.format : said === 'three' && !isDouble(draw) && settledThree(draw) ? 'three' : isThree(draw) ? 'trio' : !isDouble(draw) ? 'bracket' : `${draw.format}${draw.reset === false ? '1' : ''}`;
        const PLACES = { full: 'fully drawn, nobody is seeded', part: 'part-drawn, only the group winners are seeded', fixed: 'fixed by the groups, nothing is drawn' };
        const APART = { true: ', players from the same group are kept apart in round one', false: ', players from the same group can meet in round one' };
        // After a bracket that stops with a number of players left, and for the groups of a second stage
        const PLACES_LEFT = { full: PLACES.full, part: 'part-drawn, only the players who were seeded before are seeded', fixed: 'fixed by the bracket, nothing is drawn' };
        const PLACES_GROUPS = { full: 'fully drawn, nobody is seeded', part: 'part-drawn, only the best of the stage before are seeded', fixed: 'everyone is seeded by their place in the stage before, and then drawn' };
        const APART_GROUPS = { true: ', players from the same group go to different groups', false: ', players from the same group can meet again' };
        const UNDECIDED = 'decided when signups close', BY_HOST = 'decided by the host', OTHER_RULES = 'Other rules';
        // With a three-way final it is the match that is left once somebody has won it
        const THIRD_RULE = 'played by the losers of the semifinals', THIRD_RULE_MAYBE = `${THIRD_RULE}, or in a three-way final by the two players who did not win it`;
        const UNTIL_START = 'until everyone has ';
        const BYE_CAPS = ['half-minus-one', '0.25', '0.10', '0'], byeText = cap => cap === 'half-minus-one' ? '50% [-1]' : `${Number(cap) * 100}%`;
        const POINTS = { true: `${DIAGONAL} of the points for whatever was not played`, false: 'full points' };

        // The second stage of three, if there is one. A format has: next, through, mode and apart for what follows the first stage. If that is groups or Swiss again, second has
        // {groups, rounds, bestOf, playAll} for it and {next, through, mode, apart} for what follows. nextBestOf and third are for the bracket that ends it all.
        const NO_SECOND = { groups: 0, rounds: 0, until: 0, bestOf: 3, playAll: 0, next: '', through: 2, extra: 0, mode: 'part', apart: true };
        const secondOf = f => hasNext(f) && isRankedKind(f.next) ? { ...NO_SECOND, ...f.second } : null;
        const lastKind = f => { const second = secondOf(f); return second ? second.next : hasNext(f) ? f.next : ''; };
        // The best of the next place who go through as well, such as the four best thirds
        const extraRule = (groups, { extra, through }, where = '') => groups && extra ? [[`Best of the next place${where}`, `the best ${extra} of place ${Number(through) + 1} also go through, compared per match played`]] : [];
        // Whether a format ends with one team of 2, whose players can play each other for a single champion
        function endsWithPair(f) {
            return hasTeams(f) && Number(f.teamSize) === 2 && endsWithOne(f);
        }
        // Whether it ends with one winner, who can play the reigning champion
        function endsWithOne(f) {
            const second = secondOf(f), several = (format, groups) => isRR({ format }) && !isTeamDiv({ format }) && groups > 1;
            return !!lastKind(f) || (second ? !several(f.next, second.groups) : !isLeft(f) && !several(f.format, f.groups) && !(isSwiss(f) && f.until));
        }
        const TIERS_AGAIN = '. Every stage starts with the first one again, or with a draw of its own';
        // Every rule as [label, value]. groups: 0 means that signups decide it
        function formatRules(f) {
            const swiss = isSwiss(f), rr = isRanked(f), two = isDouble(f), line = isGauntlet(f), three = isBo3(f) || isTeams(f), left = isLeft(f), next = hasNext(f) ? f.next : '', second = secondOf(f), last = lastKind(f), ranked = rr || !!second, opponents = swiss || second && isSwiss({ format: next });
            const names = activeRules(f.ranking).filter(id => opponents || !RANKINGS[id].swiss).map(id => rankingRule(id, isTeamLeague(f)).name.toLowerCase()), places = [...(f.labels?.length ? [[isTeamDiv(f) ? 'Divisions' : 'Positions', f.labels.join(', ')]] : []), ...(f.swaps ? [['Line-ups', SWAPS[f.swaps]]] : [])], third = f.third ? [[THIRD_PLACE, /three$/.test(last) || canThree(f) && !left && f.three === 'maybe' ? ofTeams(THIRD_RULE_MAYBE, f) : THIRD_RULE]] : [], trio = [['Final', ofTeams(THREE_RULE, f)]], maybe = canThree(f) && f.three === 'maybe', perhaps = [['Final', ofTeams(THREE_MAYBE, f)]];
            const enough = n => n ? String(n) : UNDECIDED, noneApart = kind => isBo3({ format: plainKind(kind) }) || isGauntlet({ format: kind });
            // What comes before the last bracket: the groups or the bracket of the first stage, or the second stage
            const from = second ? { ...second, groups: isRR({ format: next }), left: false } : { mode: f.mode, through: f.through, apart: f.apart, groups: isRR(f) && !oneTable(f), left };
            return [['Format', FIRST[f.format] + NEXT[next] + (second ? NEXT[second.next] : '')], ...(isTeamBracket(f) ? [['Players per team', String(f.teamSize)], ...places, ['Each match', teamsText(f.teamSize, isTeams(f))]] : []), ...(two ? [['Grand final', deciderText(f.reset)]] : line ? [...(isTeamGauntlet(f) ? [['Players per team', String(f.teamSize)], ...places, ['Each match', teamsText(f.teamSize)]] : []), ['Order', GAUNTLET_ORDER]] : isBo3(f) ? [['Each round', BO3_ROUNDS], ...(maybe || isThree(f) ? [] : third)] : isTeams(f) ? maybe || isThree(f) || left ? [] : third : isTeamLeague(f) ? [['Players per team', String(f.teamSize)], ...places, ['Each match', teamPoints(f.playoff)]] : isTeamDiv(f) ? [['Players per team', String(f.teamSize)], ...places, ['Each division', DIVISION_RULE]] : []),
                ...(swiss ? [['Rounds', f.until ? `${UNTIL_START}${untilText(f.until)}, at most ${f.rounds}` : enough(f.rounds)]] : rr ? [['Groups', enough(f.groups)], ['Maximum group size', String(f.groupMax)]]
                    : line ? [] : two || three ? [['Maximum bye percentage', byeText(f.byeCap)], ...(!isTeams(f) && !(isBo3(f) && (maybe || isThree(f))) ? [] : maybe ? [...perhaps, ...third] : isThree(f) ? trio : left ? [['Ends with', leftText(f)]] : [])] : [['Bracket', f.pad ? slotsText(f) : 'not padded to a power of 2 (first plays last)'], ...(f.pad ? [['Maximum bye percentage', byeText(f.byeCap)], ...(maybe ? [...perhaps, ...third] : isThree(f) ? trio : left ? [['Ends with', leftText(f)]] : third)] : [])]),
                ...(!swiss && !line && (rr || two || three || f.pad) ? [['First-Come-First-Serve percentage', `${f.fcfs * 100}%`]] : []),
                ['Sets', rr ? setLength(f) : firstTo(f.bestOf)], ...(rr || left ? [] : lengthRules(f.three === true ? 'trio' : f.format, f.format === 'bracket' && !f.pad ? {} : f.lengths)), ...(hasTiers(f) ? [[tierLabel(f), `${tiersText(f)}${next && !oneTier(f) ? TIERS_AGAIN : ''}`]] : []),
                ...(ranked ? [['Ranking', names.length ? names.join(', then ') : BY_HOST], ['Walkovers and adjudged wins', POINTS[!!f.diagonal]]] : []),
                ...(next && !left ? [[oneTable(f) ? 'Going through' : 'Going through from each group', swiss && f.until ? `everyone with ${f.until} wins` : String(f.through)], ...extraRule(isRR(f) && !oneTable(f), f)] : []),
                ...(second ? [...(isRR({ format: next }) ? [['Places in the second stage', PLACES_GROUPS[f.mode] + (isRR(f) && !oneTable(f) && f.through > 1 ? APART_GROUPS[!!f.apart] : '')], ['Groups in the second stage', enough(second.groups)]] : [['Rounds in the second stage', enough(second.rounds)]]), ['Sets in the second stage', setLength(second)],
                    ...(last ? [[isRR({ format: next }) ? 'Going through from each group of the second stage' : 'Going through from the second stage', String(second.through)], ...extraRule(isRR({ format: next }), second, ' in the second stage')] : [])] : []),
                ...(last ? [['Places in the bracket', (from.left ? ofTeams(PLACES_LEFT[from.mode], f) : PLACES[from.mode]) + (from.groups && from.mode !== 'fixed' && from.through > 1 ? APART[!!from.apart && !noneApart(last)] : '')],
                    ...(/^team(double1?|bo3(three|trio)?)$/.test(last) ? [['Each match in the bracket', teamsText(f.teamSize, false)]] : []), ...(isBo3({ format: plainKind(last) }) ? [['Each round', BO3_ROUNDS], ...(/three$/.test(last) ? [...perhaps, ...third] : /trio$/.test(last) ? trio : third)] : last === 'bracket' ? third : last === 'three' ? [...perhaps, ...third] : last === 'trio' ? trio : last === 'teamthree' ? [['Each match in the bracket', teamsText(f.teamSize)], ...perhaps, ...third] : last === 'teamtrio' ? [['Each match in the bracket', teamsText(f.teamSize)], ...trio] : last === 'gauntlet' ? [['Order', GAUNTLET_ORDER]] : last === 'teams' ? [['Each match in the bracket', teamsText(f.teamSize)], ...third] : last === 'teamgauntlet' ? [['Each match in the bracket', teamsText(f.teamSize)], ['Order', GAUNTLET_ORDER]] : [['Grand final', deciderText(!/1$/.test(last))]]), ['Sets in the bracket', firstTo(f.nextBestOf)], ...lengthRules(last, f.lengths)] : []), ...(f.solo && endsWithPair(f) ? [[SOLO_MATCH, SOLO_RULE]] : []),
                ...(f.defence && endsWithOne(f) ? [[TITLE_MATCH, TITLE_RULE], ...(f.reigning ? [[REIGNING, f.reigning]] : []), ...(f.titleSets ? [[TITLE_SETS, firstTo(f.titleSets)]] : [])] : [])];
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
            const [lines, other] = splitFormat(String(text ?? '')), head = lines.map(l => l.replace(/^(Format: (?:.*, then )?)(?:a )?bracket$/, '$1single elimination')).map(l => l === `Champion match: ${SOLO_RULE}` ? `${SOLO_MATCH}: ${SOLO_RULE}` : l === `Final: ${THREE_RULE_FIRST}` ? `Final: ${THREE_RULE}` : l === `${THIRD_PLACE}: ${THIRD_RULE}` && lines.includes(`Final: ${THREE_MAYBE}`) ? `${THIRD_PLACE}: ${THIRD_RULE_MAYBE}` : l)
                .map(l => { const one = l.replace(TIERS_AGAIN, '').match(/^Tiers: ([^,]+) \((.*)\)$/); return one && one[2] === TIERS_SET ? `Tier: ${one[1]} (${ONE_TIER})` : l; });   // as they were written at first
            text = [...head, ...(other.length ? [OTHER_RULES, ...other] : [])].join('\n');
            const said = new Map(head.map(l => l.match(/^([^:]+): (.*)$/)).filter(Boolean).map(m => [m[1], m[2]]));
            const which = (options, value, write) => options.find(o => write(o) === value);
            const kinds = (said.get('Format') ?? '').split(', then '), first = Object.keys(FIRST).find(k => kinds[0] === FIRST[k]), reset = said.get('Grand final') !== deciderText(false);
            const kindOf = text => text === undefined ? '' : Object.keys(NEXT).find(k => k && !(/double1?$/.test(k) && /1$/.test(k) === reset) && NEXT[k] === `, then ${text}`) ?? '', next = kindOf(kinds[1]), enough = v => v === UNDECIDED ? 0 : Number(v);
            const until = isSwiss({ format: first }) ? UNTIL.find(n => said.get('Rounds')?.startsWith(UNTIL_START + untilText(n))) ?? 0 : 0, left = leftOf(said.get('Ends with')?.match(/^\d+/)?.[0]);
            const placesOf = (value, texts) => Object.keys(texts).find(k => (value ?? '').startsWith(texts[k])) ?? 'part', setsOf = label => ({ bestOf: which(BEST_OF, said.get(label), firstTo) ?? 3, playAll: which(PLAY_ALL, said.get(label), n => setLength({ playAll: n })) ?? 0 });
            const extraOf = where => Number(said.get(`Best of the next place${where}`)?.match(/^the best (\d+) /)?.[1] ?? 0);
            const tiers = (said.get('Tiers') ?? said.get('Tier'))?.replace(TIERS_AGAIN, '').match(/^(.*) \((.*)\)$/);
            const names = said.get('Ranking') ?? BY_HOST, places = said.get('Places in the bracket'), to = { mode: placesOf(places, left && !isRankedKind(next) ? Object.fromEntries(Object.entries(PLACES_LEFT).map(([k, t]) => [k, ofTeams(t, { format: first })])) : PLACES), apart: !(places ?? '').endsWith(APART.false) };
            const second = !isRankedKind(next) ? null : { ...NO_SECOND, groups: enough(said.get('Groups in the second stage') ?? 0), rounds: enough(said.get('Rounds in the second stage') ?? 0), ...setsOf('Sets in the second stage'), next: kindOf(kinds[2]), through: Number(said.get('Going through from each group of the second stage') ?? said.get('Going through from the second stage') ?? 2), extra: extraOf(' in the second stage'), ...to };
            const before = second ? { mode: placesOf(said.get('Places in the second stage'), PLACES_GROUPS), apart: !(said.get('Places in the second stage') ?? '').endsWith(APART_GROUPS.false) } : to;
            const f = { format: first, next, ...(second ? { second } : {}), left, reset, teamSize: Number(said.get('Players per team') ?? 2), labels: (said.get('Positions') ?? said.get('Divisions'))?.split(', ') ?? [], swaps: Object.keys(SWAPS).find(k => SWAPS[k] === said.get('Line-ups')) ?? '', third: said.has(THIRD_PLACE), solo: said.has(SOLO_MATCH), defence: said.has(TITLE_MATCH), reigning: said.get(REIGNING) ?? '', titleSets: which(BEST_OF, said.get(TITLE_SETS), firstTo) ?? 0, three: canThree({ format: first }) && !left && said.has('Final') && !next && (said.get('Final') === ofTeams(THREE_MAYBE, { format: first }) ? 'maybe' : true), playoff: isTeamLeague({ format: first }) && said.get('Each match') === TEAM_PLAYOFF, until, rounds: until ? mostRounds(until) : enough(said.get('Rounds') ?? 5), pad: !/^not /.test(said.get('Bracket') ?? ''), byeCap: which(BYE_CAPS, said.get('Maximum bye percentage'), byeText) ?? BYE_CAPS[0],
                groups: enough(said.get('Groups') ?? 1), groupMax: Number(said.get('Maximum group size') ?? MAX_GROUP_SIZE), fcfs: parseFloat(said.get('First-Come-First-Serve percentage') ?? '100') / 100, ...setsOf('Sets'),
                ranking: cleanRanking(names.split(', then ').map(n => ({ id: Object.keys(RANKINGS).find(id => rankingRule(id, isTeamLeague({ format: first })).name.toLowerCase() === n), on: true }))) ?? DEFAULT_RANKING.map(r => ({ ...r, on: false })),
                diagonal: said.get('Walkovers and adjudged wins') === POINTS.true, through: until ? 2 : Number(said.get('Going through from each group') ?? said.get('Going through') ?? 2), ...before, nextBestOf: which(BEST_OF, said.get('Sets in the bracket'), firstTo) ?? 3, lengths: cleanLengths(Object.fromEntries(Object.entries(LENGTH_LABELS).filter(([l]) => said.has(l)).map(([l, k]) => [k, which(BEST_OF, said.get(l), firstTo)]))), extra: extraOf(''), tiers: tiers?.[1] ?? '', tierDraw: tiers?.[2] === TIERS_DRAWN, other };
            if (kinds.length > 3 || kinds[1] !== undefined && !next || kinds[2] !== undefined && !second?.next) return null;
            if (second && (!Number.isInteger(second.groups) || second.groups < 0 || second.groups > MAX_GROUPS || !Number.isInteger(second.rounds) || second.rounds < 0 || second.rounds > MAX_SWISS_ROUNDS || !Number.isInteger(second.through) || second.through < 1 || second.through > MAX_SWISS_PLAYERS)) return null;
            if (!Number.isInteger(f.teamSize) || f.teamSize < MIN_TEAM || f.teamSize > MAX_TEAM) return null;
            if (!f.format || !Number.isInteger(f.groups) || f.groups < 0 || f.groups > MAX_GROUPS || !Number.isInteger(f.groupMax) || f.groupMax < 3 || f.groupMax > MAX_GROUP_SIZE || !Number.isInteger(f.through) || f.through < 1 || f.through > MAX_SWISS_PLAYERS || !Number.isInteger(f.rounds) || f.rounds < 0 || f.rounds > MAX_SWISS_ROUNDS) return null;
            return formatText(f, { community: said.get('Community'), tournament: said.get('Tournament') }) === text ? f : null;
        }

        // ---- what a draw does differently ----
        // Every stage is a draw of its own, under the format announced for the first
        function changedRules(f, now, labels) {
            const [was, is] = [f, now].map(x => new Map(formatRules(x)));
            const kind = ['Format', 'Bracket'].find(k => was.get(k) !== is.get(k));
            if (kind) labels = labels.filter(k => k === kind);   // the rest follows from it
            return labels.filter(k => was.get(k) !== is.get(k) && was.get(k) !== UNDECIDED).map(k => `${k}: ${is.get(k) ?? 'none'} (announced: ${was.get(k) ?? 'none'})`);
        }
        // Whether the tiers of a later round are still the announced ones. In a set order they stay as they are in Swiss, and rounds that are drawn one by one start with the tier they have come to.
        // If the order was to be drawn, only the first round knows it, so then it can be any order of the same tiers.
        function laterTiers(f, draw) {
            const was = cleanTiers(f.tiers), is = cleanTiers(draw.tiers), same = (a, b) => a.length === b.length && a.every((t, i) => t === b[i]);
            if (f.tierDraw) return same([...was].sort(), [...is].sort());
            return !draw.tierDraw && (draw.swiss ? same(was, is) : same(was, is) || was.some((_, i) => same([...was.slice(i), ...was.slice(0, i)], is)));
        }
        // Which stage of the format a draw is, and what it does differently: {part: 'first', 'second' or 'last', changes}. Its number says so if it is known (draw.stage).
        // Otherwise, as on the Verify tab, it is the one that it differs from the least.
        function stageIn(f, draw) {
            const more = hasNext(f) && !!f.next, second = secondOf(f), list = [{ part: 'first', number: 1, changes: changedRules(f, { ...f, format: draw.format || 'bracket', next: isRanked(draw) || isLeft(draw) ? f.next : '', teamSize: draw.teamSize || f.teamSize, rounds: draw.swiss?.rounds ?? f.rounds, until: draw.swiss ? draw.swiss.until || 0 : f.until, reset: draw.reset !== false, three: f.three === 'maybe' && settledThree(draw) ? 'maybe' : isThree(draw), left: isLeft(draw) ? leftOf(draw.left) : 0, pad: draw.pad !== false, byeCap: draw.byeCap, groups: Number(draw.groups), groupMax: Number(draw.groupMax), fcfs: Number(draw.fcfs) },
                ['Format', 'Players per team', 'Grand final', 'Rounds', 'Groups', 'Maximum group size', 'Bracket', 'Maximum bye percentage', 'First-Come-First-Serve percentage', 'Final', 'Ends with']) }];
            if (second) list.push({ part: 'second', number: 2, changes: changedRules(f, { ...f, next: nextKind(draw), second: { ...second, next: isRanked(draw) ? second.next : '', groups: Number(draw.groups), rounds: draw.swiss?.rounds ?? second.rounds } }, ['Format', 'Groups in the second stage', 'Rounds in the second stage']) });
            if (more && lastKind(f)) list.push({ part: 'last', number: second ? 3 : 2, changes: changedRules(f, second ? { ...f, second: { ...second, next: nextKind(draw, second.next) } } : { ...f, next: nextKind(draw, f.next) }, ['Format', 'Grand final']) });
            // Every stage has the tiers. A later round of a Swiss tournament, or of single rounds, has them in the order that is known by then
            if (canHaveTiers(f) && draw.tiers !== undefined) { const later = draw.swiss?.round > 1 || draw.pad === false, no = 'none', text = d => cleanTiers(d.tiers).length ? tiersText(d) : no; if (!(later ? laterTiers(f, draw) : tiersText(f) === tiersText(draw))) list.forEach(x => x.changes.push(`Tiers: ${text(draw)} (announced: ${text(f)})`)); }
            const alike = x => isRanked(draw) === (x.part === 'first' ? isRanked(f) : x.part === 'second');
            return list.find(x => x.number === draw.stage && alike(x)) || list.sort((a, b) => a.changes.length - b.changes.length || alike(b) - alike(a) || a.number - b.number)[0];
        }
        const drawChanges = (f, draw) => f ? stageIn(f, draw).changes : [];
        const isLastStage = (f, draw) => { const { part } = stageIn(f, draw), second = secondOf(f); return part === 'last' || (part === 'second' ? !second?.next : !hasNext(f) || !f.next); };
        // How the matches of a draw are to be played and ranked under a format. Nothing if it is another kind of draw than announced.
        function playRules(f, draw) {
            if (!f) return {};
            const extras = { ...(canHaveThird(draw) ? { third: !!f.third } : {}), ...(hasTeams(draw) ? { labels: f.labels || [], swaps: f.swaps || '' } : {}), ...(isTeamLeague(draw) ? { playoff: !!f.playoff } : {}), ...(hasTeams(draw) ? { solo: !!f.solo && isLastStage(f, draw) } : {}), defence: !!f.defence && isLastStage(f, draw), ...(f.reigning ? { reigning: f.reigning } : {}), titleSets: f.titleSets || 0 }, { part } = stageIn(f, draw), ranked = { ranking: f.ranking, diagonal: f.diagonal };
            if (part === 'last') return isRanked(draw) ? {} : { bestOf: f.nextBestOf, playAll: 0, lengths: { ...f.lengths }, ...extras };
            if (part === 'second') { const { bestOf, playAll } = secondOf(f); return draw.format === f.next ? { bestOf, playAll, ...ranked, ...extras } : {}; }
            if (isRanked(draw) ? draw.format !== f.format : isRanked(f)) return {};
            return isRanked(draw) ? { bestOf: f.bestOf, playAll: f.playAll, ...ranked, ...extras } : { bestOf: f.bestOf, playAll: 0, ...(isLeft(draw) ? {} : { lengths: { ...f.lengths } }), ...extras };
        }
        function playChanges(f, draw, state) {
            if (!f || !Object.keys(playRules(f, draw)).length) return [];
            // Only what this draw can have: double elimination has no match for third place
            const now = { ...f, ...(state.groups ? {} : { lengths: state.lengths }), ...('third' in playRules(f, draw) ? { third: hasThird(state.knockout) } : {}), ...(hasTeams(draw) ? { labels: state.labels, swaps: state.swaps } : {}), ...(isTeamLeague(draw) ? { playoff: state.playoff } : {}), ...(canSolo(draw) && isLastStage(f, draw) ? { solo: state.solo } : {}), ...(canTitle(draw) && isLastStage(f, draw) ? { defence: !!state.title, reigning: f.reigning ? state.reigning : '', titleSets: state.titleSets } : {}), ...(isRanked(draw) ? { ranking: state.ranking, diagonal: state.diagonal } : {}) }, more = ['Each match', 'Positions', 'Divisions', 'Line-ups', THIRD_PLACE, SOLO_MATCH, TITLE_MATCH, REIGNING, TITLE_SETS, ...Object.keys(LENGTH_LABELS)], { part } = stageIn(f, draw), sets = { bestOf: state.bestOf, playAll: state.playAll };
            if (part === 'last') return changedRules(f, { ...now, nextBestOf: state.bestOf }, ['Sets in the bracket', ...more]);
            if (part === 'second') return changedRules(f, { ...now, second: { ...secondOf(f), ...sets } }, ['Sets in the second stage', 'Ranking', 'Walkovers and adjudged wins', ...more]);
            return changedRules(f, { ...now, ...sets }, ['Sets', 'Ranking', 'Walkovers and adjudged wins', ...more]);
        }
        // What was announced to follow a draw: {kind, through, mode, apart, groups, rounds}, or null
        function announcedNext(f, draw) {
            if (!f) return null;
            const second = secondOf(f), { part } = stageIn(f, draw);
            if (part === 'second') return second.next ? { kind: second.next, through: second.through, extra: second.extra || 0, mode: second.mode, apart: second.apart, part } : null;
            return part === 'first' && hasNext(f) && f.next ? { kind: f.next, through: f.through, extra: isRR(f) && !oneTable(f) && f.extra || 0, mode: f.mode, apart: f.apart, groups: second?.groups, rounds: second?.rounds, part } : null;
        }
        // now: the same as it is about to be set up
        function stageChanges(f, draw, now) {
            const was = announcedNext(f, draw); if (!was) return [];
            const { kind, groups, rounds, ...rest } = now, second = secondOf(f), labels = ['Format', 'Going through', 'Going through from each group', 'Going through from the second stage', 'Going through from each group of the second stage', 'Places in the second stage', 'Groups in the second stage', 'Rounds in the second stage', 'Places in the bracket', 'Grand final', 'Best of the next place', 'Best of the next place in the second stage'];
            if (was.part === 'second') return changedRules(f, { ...f, second: { ...second, next: isRankedKind(kind) ? '' : kind, ...rest } }, labels);
            return changedRules(f, { ...f, next: kind, ...rest, ...(isRankedKind(kind) ? { second: { ...NO_SECOND, ...second, ...(groups ? { groups } : {}), ...(rounds ? { rounds } : {}) } } : {}) }, labels);
        }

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
        const FORMAT_LABELS = /^(?:community|tournament|format|final|order|partner match|champion match|title match|reigning champion|sets in the title match|grand final|each round|each match|each match in the bracket|players per team|positions|divisions|tiers?|each division|line-ups|third-place match|rounds|groups|maximum group size|bracket|best of the next place(?: in the second stage)?|sets in the (?:quarterfinals|semifinals|final|grand final|three-way final|winners final and losers final|last round before the three-way final)|maximum bye percentage|first-come-first-serve percentage|sets|ranking|walkovers and adjudged wins|going through|going through from each group|places in the bracket|sets in the bracket|ends with|(?:places|groups|rounds|sets) in the second stage|going through from (?:each group of )?the second stage): /i;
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
            const after = from => lines.findIndex((l, i) => i > from && !l.quote && /^(?:final player list|pairings|drawn order|pairings announcement|results so far|final results|format announcement|version: ?\d+)$/i.test(l.text));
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
            forgetTeamSize('opt'); el('opt-format').value = f.format; if (hasTeams(f)) el('opt-team-size').value = String(f.teamSize);
            if (isBo3(f)) { el('opt-bye-cap').value = f.byeCap; setThree(!!f.three, f.three === true); }
            else if (isDouble(f)) { el('opt-reset').checked = f.reset; el('opt-bye-cap').value = f.byeCap; }
            else if (isSwiss(f)) { if (f.rounds) el('opt-rounds').value = lengthValue(f); el('opt-playoff').checked = !!f.playoff; }
            else if (isSingle(f)) { if (!isTeams(f)) el('opt-pad').checked = f.pad; setThree(!!f.three, f.three === true); el('opt-left').value = f.left ? String(f.left) : ''; el('opt-bye-cap').value = f.byeCap; }
            else if (!isGauntlet(f)) { if (f.groups) el('opt-groups').value = String(f.groups); el('opt-group-max').value = String(f.groupMax); el('opt-playoff').checked = !!f.playoff; }
            el('opt-fcfs').value = String(f.fcfs);
            el('opt-tiers').value = f.tiers || ''; el('opt-tier-draw').checked = !!f.tierDraw;
            showFormat('opt');
        }
        // The stages that can follow: teams go on with teams, and players to any of the others. ranked: also those that are ranked again, and can lead to a bracket after that. The rarest is last.
        const nextKinds = (teams, ranked = true) => (teams ? [['teams', 'Single elimination'], ['teamthree', 'Single elimination, three-way final if it means fewer byes'], ['teamdouble', 'Double elimination'], ['teamdouble1', 'Double elimination, one grand final set'], ['teambo3', 'Bo3 bracket'], ['teambo3three', 'Bo3 bracket, three-way final if it means fewer byes'], ...(ranked ? [['teamrr', 'Round robin'], ['teamswiss', 'Swiss']] : []), ['teamgauntlet', 'Gauntlet']]
            : [['bracket', 'Single elimination'], ['three', 'Single elimination, three-way final if it means fewer byes'], ['double', 'Double elimination'], ['double1', 'Double elimination, one grand final set'], ['bo3', 'Bo3 bracket'], ['bo3three', 'Bo3 bracket, three-way final if it means fewer byes'], ...(ranked ? [['rr', 'Round robin'], ['swiss', 'Swiss']] : []), ['gauntlet', 'Gauntlet']]);
        // A three-way final whatever the number of players can no longer be chosen, but an older format with one is still shown as it is
        function oldChoice(select, value, now, text) {
            const own = [...select.options].find(o => o.value === value);
            if (now === value && !own) select.add(new Option(text, value)); else if (now !== value && own) own.remove();
        }
        const oldTrio = (select, now) => oldChoice(select, 'trio', now, 'Single elimination, three-way final');
        function showKinds(select, teams, first = [], ranked = true) {
            if (select.dataset.teams === String(teams)) return;
            const was = select.value;
            select.dataset.teams = String(teams);
            select.replaceChildren(...first.concat(nextKinds(teams, ranked)).map(([value, text]) => new Option(text, value)));
            select.value = [...select.options].some(o => o.value === was) ? was : was && teams ? 'teams' : select.options[0].value;
        }
        // What the choices for the places are called: in the groups of a next stage everyone is drawn, also those who are seeded
        const MODES = { bracket: ['Fully drawn: nobody is seeded', 'Part-drawn: only group winners seeded', 'Fixed: no draw, everyone seeded'], left: ['Fully drawn: nobody is seeded', 'Part-drawn: only those who were seeded before', 'Fixed: no draw, everyone seeded'], groups: ['Fully drawn: nobody is seeded', 'Part-drawn: only the best are seeded', 'Everyone seeded by their place, then drawn'] };
        function modeTexts(select, kind, left) { const texts = MODES[isRankedKind(kind) ? 'groups' : left ? 'left' : 'bracket']; [...select.options].forEach((o, i) => { if (o.textContent !== texts[i]) o.textContent = texts[i]; }); }
        // Which stage of its tournament the draw on the Generate tab is, counted back through History: 1 for the first, undefined if that is not known
        function stageNumber(from, draw, draws = loadHistory()) {
            const one = d => d.format === 'bracket' && d.pad === false, same = (d, up) => isSwiss(d) && isSwiss(up) && (d.swiss?.round ?? 1) > 1 || one(d) && one(up);   // another round of the same stage
            let n = 1;
            for (let d = draw, up; (up = draws.find(x => x.id === from)) && !isOpenChallenge(up) && n < 9; d = up, from = up.from) if (!same(d, up)) n++;
            return n;
        }
        const stageNow = () => { const own = openDrawId && loadHistory().find(d => d.id === openDrawId); return stageFrom || own?.from ? stageNumber(stageFrom || own.from, getOptions()) : undefined; };
        function renderFormatNote() {
            const f = announced.hash ? readFormat(announced.text) : null, opts = getOptions(), changes = drawChanges(f, { ...opts, stage: stageNow(), counts: ['gen-seeded', 'gen-players'].map(id => parsePlayers(document.getElementById(id).value).length) }), locked = generateLocked();
            formatBox('format-note', !announced.hash || changes.length > 0, !announced.hash ? droppedFormat?.here ? 'The format you announced is left out of this draw.' : ''
                : changes.length ? `Different from the format you announced. ${changes.join('. ')}. The player list post will say so.`
                    : `${!f || stageIn(f, { ...opts, stage: stageNow() }).part === 'first' ? 'This is the format you announced.' : isRanked(f) && !secondOf(f) ? 'This bracket belongs to the format you announced for the groups.' : 'This stage belongs to the format you announced for the first one.'} Its fingerprint is committed with this draw.`);
            // Everything that was announced is in the announcement already, so the same settings are not shown again
            const more = document.getElementById('btn-settings'), box = document.getElementById('pad-policy-controls'), same = !!f && !changes.length && stageIn(f, { ...opts, stage: stageNow() }).part === 'first';
            box.classList.toggle('as-announced', same && !settingsOpen);
            box.dataset.needs = same && isRR(f) && !f.groups ? 'groups' : same && isSwiss(f) && !f.rounds ? 'rounds' : '';
            more.classList.toggle('hidden', !same); more.setAttribute('aria-expanded', String(settingsOpen)); more.textContent = settingsOpen ? 'Hide the settings' : locked ? 'Show the settings' : 'Change for this draw';
            const drop = document.getElementById('btn-format-drop');
            drop.textContent = announced.hash ? 'Leave it out' : 'Use it again';
            drop.classList.toggle('hidden', locked);
        }

        // ---- the form on the Announcement tab ----
        let formSwiss = false;   // whether formRanking is one for Swiss
        let formRanking = DEFAULT_RANKING, shownFormat = { text: '', hash: '' };
        const formOn = () => document.getElementById('ann-on').checked;
        const labelsText = d => isTeamDiv(d) ? 'What each division is called, in order (optional)' : 'What each position in a team plays, in order (optional)';
        const formNames = () => ({ community: cleanLabel(document.getElementById('ann-community').value), tournament: cleanLabel(document.getElementById('ann-tournament').value) });
        function readForm() {
            const v = id => document.getElementById(`ann-${id}`).value, on = id => document.getElementById(`ann-${id}`).checked, setsIn = value => ({ bestOf: value.startsWith('all ') ? 3 : Number(value), playAll: value.startsWith('all ') ? Number(value.slice(4)) : 0 }), sets = v('sets');
            const single = v('format') === 'bracket' && on('pad') || v('format') === 'teams', canEnd = single || isBo3({ format: v('format') }), three = canEnd ? { yes: true, maybe: 'maybe' }[v('three')] || false : false, left = single && !three ? leftOf(v('left')) : 0, next = isRankedKind(v('format')) || left ? v('next-kind') : '';
            const second = isRankedKind(next) ? { ...NO_SECOND, groups: Number(v('second-groups')), rounds: Number(v('second-rounds')), ...setsIn(v('second-sets')), next: v('then-kind'), through: Number(v('then-through')), extra: Number(v('then-extra')), mode: v('then-mode'), apart: on('then-apart') } : null, last = second ? second.next : next;
            return { format: v('format'), left, next, ...(second ? { second } : {}), ...swissLength(v('rounds')), teamSize: hasTeams({ format: v('format') }) ? Number(v('team-size')) : MIN_TEAM, reset: on('reset'), pad: on('pad'), byeCap: v('bye-cap'), groups: Number(v('groups')), groupMax: Number(v('group-max')), fcfs: Number(v('fcfs')),
                tiers: hasTeams({ format: v('format') }) ? '' : cleanTiers(v('tiers')).join(', '), tierDraw: on('tier-draw') && !hasTeams({ format: v('format') }) && cleanTiers(v('tiers')).length > 1, bestOf: sets.startsWith('all ') ? 3 : Number(sets), playAll: isRanked({ format: v('format') }) && sets.startsWith('all ') ? Number(sets.slice(4)) : 0, ranking: formRanking, diagonal: on('diagonal'),
                through: Number(v('through')), extra: Number(v('extra')), lengths: last ? readLengths('ann-next', last) : isRankedKind(v('format')) || left ? {} : readLengths('ann', v('format')), mode: v('mode'), apart: on('apart'), nextBestOf: Number(v('next-sets')), labels: hasTeams({ format: v('format') }) ? cleanLabels(v('labels'), Number(v('team-size'))) : [], swaps: hasTeams({ format: v('format') }) && !isTeamDiv({ format: v('format') }) ? cleanSwaps(v('swaps')) : '', third: ['bracket', 'bo3', 'teams', 'teambo3'].includes(v('format')) && !left ? canEnd && three !== true && on('third') : thirdAfter(last) && on('next-third'), playoff: isTeamLeague({ format: v('format') }) && on('playoff'), solo: on('solo'), defence: on('defence'), reigning: cleanReigning(v('reigning')), titleSets: Number(v('defence-sets')) || 0, three, other: ownRules(v('other')) };
        }
        function fillFormatForm(f, on) {
            const el = id => document.getElementById(`ann-${id}`);
            const choose = (id, value) => { if ([...el(id).options].some(o => o.value === String(value))) el(id).value = String(value); };
            if (f) {
                if (f.format === 'rr+') f = { ...f, format: 'rr', next: 'bracket' };   // how the first version kept it
                choose('format', f.format); showFormFields(); oldTrio(el('next-kind'), f.next); oldTrio(el('then-kind'), f.second?.next); oldChoice(el('three'), 'yes', f.three === true ? 'yes' : '', 'Three-way final'); choose('next-kind', f.next); showFormFields();
                for (const [id, value] of [['bye-cap', f.byeCap], ['groups', f.groups], ['swaps', cleanSwaps(f.swaps)], ['rounds', lengthValue({ ...f, rounds: f.rounds ?? 0 })], ['team-size', f.teamSize], ['group-max', f.groupMax], ['fcfs', f.fcfs], ['sets', f.playAll ? `all ${f.playAll}` : f.bestOf], ['through', f.through], ['mode', f.mode], ['next-sets', f.nextBestOf], ['second-groups', f.second?.groups ?? 0], ['second-rounds', f.second?.rounds ?? 0], ['second-sets', f.second?.playAll ? `all ${f.second.playAll}` : f.second?.bestOf ?? 3], ['then-kind', f.second?.next ?? ''], ['then-through', f.second?.through ?? 2], ['extra', f.extra ?? 0], ['then-extra', f.second?.extra ?? 0], ['then-mode', f.second?.mode ?? 'part']]) choose(id, value);
                el('tiers').value = typeof f.tiers === 'string' ? f.tiers : ''; el('tier-draw').checked = f.tierDraw === true; fillLengths('ann', f.lengths); fillLengths('ann-next', f.lengths);
                el('three').value = f.three === 'maybe' ? 'maybe' : f.three ? 'yes' : '';
                el('left').value = leftOf(f.left) ? String(f.left) : ''; el('then-apart').checked = f.second?.apart !== false; showFormFields(); choose('next-kind', f.next); showFormFields(); choose('then-kind', f.second?.next ?? '');
                for (const id of ['pad', 'reset', 'diagonal', 'apart', 'playoff', 'solo', 'defence']) if (typeof f[id] === 'boolean') el(id).checked = f[id];
                if (typeof f.reigning === 'string') el('reigning').value = cleanReigning(f.reigning);
                if (f.titleSets !== undefined) el('defence-sets').value = BEST_OF.includes(f.titleSets) ? String(f.titleSets) : '';
                if (Array.isArray(f.labels)) el('labels').value = cleanLabels(f.labels).join(', ');
                if (typeof f.third === 'boolean') el('third').checked = el('next-third').checked = f.third;
                formRanking = cleanRanking(f.ranking) || usualRanking(isSwiss(f));
                if (Array.isArray(f.other)) el('other').value = f.other.filter(l => typeof l === 'string').join('\n');
            }
            el('on').checked = on;
            formSwiss = isSwiss({ format: el('format').value });
            el('ranking').replaceChildren(...rankingRows(formRanking, formSwiss, isTeamLeague({ format: el('format').value })));
            showFormFields();
        }
        function showFormFields() {
            const el = id => document.getElementById(`ann-${id}`), show = (id, on) => el(id).classList.toggle('hidden', !on), format = el('format').value, swiss = isSwiss({ format }), rr = isRanked({ format }), two = isDouble({ format }), line = isGauntlet({ format }), three = isBo3({ format }), single = format === 'bracket' && el('pad').checked || format === 'teams', left = single && !el('three').value && !!leftOf(el('left').value), teams = hasTeams({ format }), next = (rr || left) && el('next-kind').value, sets = el('sets');
            syncTeamMenus('ann');
            show('fields', formOn());
            showKinds(el('next-kind'), teams, [['', 'Nothing, the table decides']]); showKinds(el('then-kind'), teams, [['', 'Nothing, the table decides']], false);
            el('next-kind').options[0].textContent = left ? 'Decided later' : 'Nothing, the table decides';
            const second = !!next && isRankedKind(next), groups = second && isRR({ format: next }), last = second ? el('then-kind').value : next;
            show('labels-field', hasTeams({ format })); show('playoff-field', isTeamLeague({ format })); show('tiers-field', !hasTeams({ format })); show('swaps-field', hasTeams({ format }) && !isTeamDiv({ format })); el('groups-text').textContent = isTeamDiv({ format }) ? 'Groups per division' : 'Groups'; el('labels-text').textContent = labelsText({ format }); show('three-field', single || three); show('left-field', single && !el('three').value); show('third-field', (single || three) && el('three').value !== 'yes' && !left); show('next-third-field', !!last && thirdAfter(last)); show('rounds-field', swiss); show('groups-field', rr && !swiss); show('group-max-field', rr && !swiss); show('ranking-field', rr || second);
            show('next-kind-field', rr || left); show('reset-field', two);
            showLengths('ann', !rr && !left && (format !== 'bracket' || el('pad').checked) && format); showLengths('ann-next', last);
            const extraText = through => `Also the best of place ${Number(el(through).value) + 1}`; el('extra-label').textContent = extraText('through'); el('then-extra-label').textContent = extraText('then-through'); show('extra-field', isRR({ format }) && !oneTable({ format })); show('then-extra-field', groups);
            show('pad-field', format === 'bracket'); show('bye-cap-field', two || three || single); show('fcfs-field', rr && !swiss || two || three || single);
            el('through-label').textContent = oneTable({ format }) ? 'Going through' : 'Going through from each group'; el('next-title').textContent = `${second ? 'The second stage' : 'The bracket'} after the ${swiss ? 'Swiss rounds' : left ? 'first bracket' : 'groups'}`;
            const many = id => Number(el(id).value) > 1, apart = kind => !isBo3({ format: plainKind(kind) }) && !isGauntlet({ format: kind });
            show('next', !!next); show('through-field', !left && !(swiss && el('rounds').value.startsWith('w'))); show('mode-field', !second || groups); show('apart-field', isRR({ format }) && !oneTable({ format }) && many('through') && (groups || !second && apart(next) && el('mode').value !== 'fixed'));
            const thirdText = maybe => `A match for third place between the losers of the semifinals${maybe ? `, or in a three-way final between the two ${teams ? 'teams' : 'players'} who did not win it` : ''}`; el('third-text').textContent = thirdText((single || three) && el('three').value === 'maybe'); el('next-third-text').textContent = thirdText(/three$/.test(last));
            el('apart-text').textContent = groups ? 'Put players from the same group into different groups' : 'Keep players from the same group apart in round one';
            modeTexts(el('mode'), next, left);
            show('second', second); show('second-groups-field', groups); show('second-rounds-field', second && !groups); show('then', second && !!last); show('next-sets-field', !!last);
            el('then-through-label').textContent = groups ? 'Going through from each group of the second stage' : 'Going through from the second stage'; show('then-apart-field', groups && apart(last) && el('then-mode').value !== 'fixed' && many('then-through'));
            if (sets.dataset.kind !== String(rr)) {
                const was = sets.value;
                sets.replaceChildren(...setOptions(rr));
                sets.dataset.kind = String(rr);
                sets.value = [...sets.options].some(o => o.value === was) ? was : '3';
            }
            const form = readForm(); show('solo-field', endsWithPair(form)); show('defence-field', endsWithOne(form)); show('defence-more', form.defence); el('reigning').placeholder = teams && !(form.solo && endsWithPair(form)) ? 'Champions: Red, Blue' : 'Red';
            el('ranking-text').textContent = rankingText(formRanking, el('diagonal').checked, isTeamLeague({ format }), swiss || second && !groups);
            renderFolds();
        }
        // The names are the ones of the draw on the Generate tab, unless that draw is already committed and another one is being announced
        function syncNames() {
            for (const k of ['community', 'tournament']) { const from = document.getElementById(`gen-${k}`), to = document.getElementById(`ann-${k}`); if (to.value !== from.value && document.activeElement !== to) to.value = from.value; }
        }
        // The text of the form. An announcement that is open keeps the words it was posted with, as long as they stand for the same rules: its fingerprint depends on them.
        function formNow() {
            const text = formatText(readForm(), formNames()), posted = !generateLocked() && announced.hash && !stageFrom ? announced.text : '';
            if (!posted || posted === text) return text;
            const said = k => splitFormat(posted)[0].find(l => l.startsWith(`${k}: `))?.slice(k.length + 2), f = readFormat(posted);
            return f && formatText(f, { community: said('Community'), tournament: said('Tournament') }) === text ? posted : text;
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
            const text = formNow();
            if (text !== shownFormat.text || !shownFormat.hash) {
                const hash = await sha256Hex(text);
                if (!formOn() || text !== formNow()) return renderAnnouncement();   // changed while hashing. Copying waits for what is on the form now.
                shownFormat = { text, hash };
            }
            const posted = !generateLocked() && announced.hash && !stageFrom ? announced.hash : '', long = document.getElementById('ann-other').value.split('\n').some(l => cleanLabel(l).length > RULE_LENGTH);
            note.textContent = long ? `A rule can have up to ${RULE_LENGTH} characters, and the rest is cut off. Split the long one into two lines.` : posted && posted !== shownFormat.hash ? 'You already copied a format for this tournament, and this one is different. If you copy it again, post it as a correction before signups close.' : '';
            const now = document.getElementById('tp-output').textContent;
            setPreview('tp-preview', /^\d+$/.test(now) ? formatDoc(Number(now), shownFormat.text, shownFormat.hash, cleanLabel(document.getElementById('gen-author').value)) : null);
        }
        // A whole format in the box for other rules, such as one copied from an earlier tournament, would stand in the post twice, and could say something else than
        // the fields. So the lines that this page writes itself are taken out. Single lines are left alone: a host can have a rule called "Final".
        function withoutFormat(lines) {
            // Without the markup, in case a post was copied as it is written
            const bare = lines.map(l => ownRules(l.replace(/\*\*|`|^\s*(?:>|#+ )\s*|\[\/?[A-Z]+(?:=[^\]]*)?\]|\[\*\]/g, ''))[0] ?? ''), kind = l => /^Format: /.test(l) && Object.values(FIRST).includes(l.slice(8).split(', then ')[0].replace(/^(?:a )?bracket$/, 'single elimination'));
            if (!bare.some(kind) || bare.filter(l => FORMAT_LABELS.test(l)).length < 3) return lines;
            return bare.filter(l => l && !FORMAT_LABELS.test(l) && !FORMAT_LINE.test(l) && !belowFormat().has(l) && !/^(?:format announcement$|other rules$|(?:author|draw time|randomness): )/i.test(l));
        }
        // What the form is the next time. An announced title match is for that tournament only, so it is not kept.
        function keepForm(title = true) {
            const form = { ...readForm(), other: document.getElementById('ann-other').value.split('\n') };
            try { localStorage.setItem('pp-format', JSON.stringify({ on: formOn(), settings: title ? form : { ...form, defence: false, reigning: '', titleSets: 0 } })); } catch (e) { /* storage blocked */ }
        }
        // For a new draw
        function forgetTitle() {
            fillFormatForm({ ...readForm(), defence: false, reigning: '', titleSets: 0 }, formOn());
            keepForm(); renderAnnouncement();
        }
        function setupFormat() {
            const el = id => document.getElementById(id), add = (id, options) => el(id).replaceChildren(...options);
            add('ann-groups', [new Option('Decided when signups close', '0'), ...Array.from({ length: MAX_GROUPS }, (_, i) => new Option(String(i + 1), String(i + 1)))]);
            add('ann-group-max', Array.from({ length: MAX_GROUP_SIZE - 2 }, (_, i) => new Option(String(i + 3), String(i + 3))));
            add('ann-rounds', lengthOptions([new Option('Decided when signups close', '0')]));
            add('ann-through', Array.from({ length: 64 }, (_, i) => new Option(String(i + 1), String(i + 1))));
            add('ann-second-groups', [...el('ann-groups').options].map(o => new Option(o.textContent, o.value))); add('ann-second-rounds', [new Option('Decided when signups close', '0'), ...Array.from({ length: MAX_SWISS_ROUNDS }, (_, i) => new Option(plural(i + 1, 'round'), String(i + 1)))]);
            add('ann-then-through', [...el('ann-through').options].map(o => new Option(o.textContent, o.value))); add('ann-second-sets', setOptions(true)); add('ann-then-mode', [...el('stage-mode').options].map(o => new Option(o.textContent, o.value, o.defaultSelected)));
            el('ann-then-through').value = '2'; el('ann-second-sets').value = '3'; el('ann-then-mode').value = 'part';
            for (const id of ['ann-extra', 'ann-then-extra']) add(id, [new Option('Nobody', '0'), ...Array.from({ length: MAX_GROUPS - 1 }, (_, i) => new Option(`The best ${i + 1}`, String(i + 1)))]);
            ['ann', 'ann-next'].forEach(lengthMenus); titleSetsMenu('ann');
            add('ann-next-sets', BEST_OF.map(n => new Option(firstTo(n), String(n))));
            for (const [to, from] of [['ann-bye-cap', 'opt-bye-cap'], ['ann-fcfs', 'opt-fcfs'], ['ann-mode', 'stage-mode']]) add(to, [...el(from).options].map(o => new Option(o.textContent, o.value, o.defaultSelected)));
            let saved = {};
            try { saved = JSON.parse(localStorage.getItem('pp-format') || '{}') || {}; if (Array.isArray(saved.settings?.other)) saved.settings.other = withoutFormat(saved.settings.other.filter(l => typeof l === 'string')); } catch (e) { /* storage blocked */ }
            const opts = getOptions();
            el('ann-through').value = '2'; el('ann-next-sets').value = '3'; el('ann-mode').value = 'part';
            fillFormatForm({ ...opts, groups: 0, rounds: 0, bestOf: 3, ranking: usualRanking(isSwiss(opts)), diagonal: usualDiagonal(), ...(saved.settings && typeof saved.settings === 'object' ? saved.settings : {}) }, saved.on === true);
            const changed = () => {
                showFormFields();
                keepForm();
                renderAnnouncement();
            };
            bindRankingList(el('ann-ranking'), rows => { formRanking = cleanRanking(rows); el('ann-ranking').replaceChildren(...rankingRows(formRanking, isSwiss({ format: el('ann-format').value }), isTeamLeague({ format: el('ann-format').value }))); changed(); });
            el('ann-form').addEventListener('change', e => {
                if (e.target.closest('#ann-ranking')) return;
                // Swiss is ranked in its own way
                if (e.target.id === 'ann-format' && isSwiss({ format: e.target.value }) !== formSwiss) { formSwiss = !formSwiss; formRanking = usualRanking(formSwiss); el('ann-ranking').replaceChildren(...rankingRows(formRanking, formSwiss, isTeamLeague({ format: e.target.value }))); }
                else if (e.target.id === 'ann-format') el('ann-ranking').replaceChildren(...rankingRows(formRanking, formSwiss, isTeamLeague({ format: e.target.value })));   // the rules have other names for teams
                if (e.target.id === 'ann-mode') el('ann-apart').checked = e.target.value !== 'full';
                if (e.target.id === 'ann-then-mode') el('ann-then-apart').checked = e.target.value !== 'full';
                changed();
            });
            const tidy = () => {
                const lines = el('ann-other').value.split('\n'), own = withoutFormat(lines);
                if (own === lines) return;
                el('ann-other').value = own.join('\n').trim();
                showToast('That was the format itself, which this page already writes from the fields above. So only your own rules were kept. Check that the fields are right.', 'info');
            };
            el('ann-other').addEventListener('input', e => { if (e.inputType === 'insertFromPaste') tidy(); changed(); });
            el('ann-other').addEventListener('change', tidy);   // before the form's own listener, which then reads what is left
            el('ann-labels').addEventListener('input', changed); el('ann-left').addEventListener('input', changed);
            // Typing a name here is typing it on the Generate tab, unless that holds a committed draw
            for (const k of ['community', 'tournament']) el(`ann-${k}`).addEventListener('input', e => {
                const to = el(`gen-${k}`);
                if (!to.disabled) { to.value = e.target.value; to.dispatchEvent(new Event('input', { bubbles: true })); }
                else renderAnnouncement();
            });
            el('btn-settings').addEventListener('click', () => { settingsOpen = !settingsOpen; renderFormatNote(); });
            el('btn-format-drop').addEventListener('click', () => {
                [announced, droppedFormat] = announced.hash ? [NO_FORMAT, { ...announced, here: true }] : [droppedFormat, null];
                updateFingerprint();
            });
        }
