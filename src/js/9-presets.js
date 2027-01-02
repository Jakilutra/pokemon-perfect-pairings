        // ============================================================
        // PRESETS: choosing one for a new draw, and the builder in which hosts make, copy and change them
        // ============================================================
        const PRESETS_KEY = 'pp-presets';
        let presetMemory = {};
        // What the host saved on this device, by its key. null: one that came from elsewhere, and was removed here.
        function savedPresets() {
            let raw; try { raw = JSON.parse(localStorage.getItem(PRESETS_KEY) || '{}'); } catch (e) { raw = presetMemory; }
            return Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(([k]) => isPresetKey(k)).map(([k, p]) => [k, cleanPreset(p)]));
        }
        function storePresets(all) { presetMemory = all; try { localStorage.setItem(PRESETS_KEY, JSON.stringify(all)); } catch (e) { /* only until the page is closed */ } }
        // All of them: those of the page, and the host's own. Draws have theirs with them, so presets also come along to another device. The one that was saved last counts.
        function allPresets() {
            const out = new Map(Object.entries(SERIES).map(([k, p]) => [k, { ...fullPreset(p), at: 0 }])), saved = savedPresets();
            for (const { series } of loadHistory()) if (series?.own && series.own.at > (out.get(series.preset)?.at ?? -1)) out.set(series.preset, series.own);
            for (const [k, p] of Object.entries(saved)) if (p && p.at >= (out.get(k)?.at ?? -1)) out.set(k, p); else if (!p && !Object.hasOwn(SERIES, k)) out.delete(k);
            return out;
        }
        const presetFor = key => allPresets().get(key) || null;
        function savePreset(key, p) { const clean = cleanPreset({ ...p, at: Math.max(Date.now(), (presetFor(key)?.at || 0) + 1) }); if (clean) storePresets({ ...savedPresets(), [key]: clean }); return clean; }
        // The season and its links are changed beside the posts as well. The next tournament starts with them.
        function keepParts() { const p = presetFor(openSeries.preset); if (p?.at) savePreset(openSeries.preset, { ...p, parts: openSeries.parts }); }

        // ---- choosing one ----
        const chosenPreset = () => document.querySelector('#new-presets input:checked')?.value || '';
        function renderPresetChoices(chosen = '') {
            document.getElementById('new-series').dataset.preset = '';
            document.getElementById('new-draw').querySelector('fieldset').append(document.getElementById('new-series'));
            document.getElementById('new-presets').replaceChildren(...[...allPresets()].map(([key, p]) => {
                const input = element('input', ''); Object.assign(input, { type: 'radio', name: 'new-from', value: key, id: `new-from-${key}`, checked: key === chosen });
                const button = (text, what) => { const b = element('button', 'start-small', text); b.type = 'button'; b.dataset[what] = key; b.setAttribute('aria-label', `${text} ${p.name}`); return b; };
                return element('div', 'new-preset', element('label', 'new-choice', input, element('span', 'min-w-0 break-words', element('b', '', p.name), element('span', '', `${[p.tier, firstTo(p.bestOf)].filter(Boolean).join(', ')}, with its posts for Discord and the forum.`))), element('div', 'new-preset-acts', button('Edit', 'edit'), button('Copy', 'copy')));
            }));
        }
        // Its number, right under the preset it belongs to
        function renderPresetNumber(key) {
            const get = id => document.getElementById(id), row = get('new-series'), p = key && presetFor(key); row.classList.toggle('hidden', !p);
            if (!p) return;
            if (row.dataset.preset !== key) { row.dataset.preset = key; get('new-number-name').textContent = p.short; get('new-number').value = String(nextSeries(key)?.number || ''); document.getElementById(`new-from-${key}`).closest('.new-preset').after(row); }
            const number = Number(get('new-number').value); get('new-number-note').textContent = number > 1 ? `The one before it was #${number - 1}.` : number === 1 ? 'This is the first one.' : 'Which one is it?';
        }

        // ---- the builder ----
        const copyOf = v => v && JSON.parse(JSON.stringify(v));
        let presetKey = '', presetFrom = 'new', presetView = 'Signups', presetBase = null;   // presetKey: the one that is changed, or '' for a new one. presetBase: what the form does not show
        const PAIR = (key, label, hint) => [[`${key}.0`, label, 'text', hint], [`${key}.1`, 'Its address', 'text', 'https://']];
        // Groups of rows of fields: [where it is kept, label, kind, hint]
        const PRESET_FORM = [
            ['The tournament', [[['name', 'Name', 'text', 'RBY OU Master Tournament']], [['short', 'Short name, for links', 'text', 'Master Tournament'], ['next', 'Number of the next one', 'number']], [['community', 'Community', 'text'], ['tier', 'Tier', 'text', 'RBY OU']]]],
            ['Format', [[['bestOf', 'Sets', 'sets'], ['third', 'Match for third place', 'tick']], [['battleFormat', 'Battle format on Pokémon Showdown', 'text', '[Gen 1] OU'], ['ranking', 'Seeds come from the rankings of', 'text', 'RBY OU']], [['rules', 'Your other rules, one per line', 'area']]]],
            ['Points and deadlines', [[['win', 'Season points for a win or a bye (0: no points)', 'number'], ['loser', 'The loser gets 1 for every battle won', 'tick']], [['day', 'Rounds end on', 'day'], ['time', 'At, in UTC', 'time'], ['weeks', 'Weeks for a round', 'number']]]],
            ['Forum post', [[['partOf', 'Part of', 'text', 'RBY OU']], PAIR('parts.season', 'Season', 'Season #1'), PAIR('parts.rankings', 'Player rankings', 'Player Rankings #1'), PAIR('parts.year', 'Year', 'Year #1'), PAIR('parts.seeding', 'Rankings for the seeds', 'Player Rankings #21'), [['banner', 'Banner, as BBCode', 'text', '[ATTACH type="full" alt="Banner.png"]1092[/ATTACH]']],
                [['badges.0', 'Address of the gold badge', 'text', 'https://'], ['badges.1', 'Silver badge', 'text', 'https://'], ['badges.2', 'Bronze badge', 'text', 'https://']]]],
            ['Discord', [[['channel', 'Channel', 'text', '#rby-seasons'], ['invite', 'Invitation', 'text', 'https://discord.gg/…']], [['medals.0', 'Gold emoji', 'text', ':GoldLevel:'], ['medals.1', 'Silver emoji', 'text', ':SilverLevel:'], ['medals.2', 'Bronze emoji', 'text', ':BronzeLevel:']], [['signupText', 'Text above the signups', 'area']]]]
        ];
        const presetInput = path => document.querySelector(`#preset-form [data-path="${path}"]`), atPath = (p, path) => path.split('.').reduce((o, k) => o?.[k], p);
        function buildPresetForm() {
            const field = ([path, label, kind, hint = '']) => {
                const el = element(kind === 'area' ? 'textarea' : ['sets', 'day'].includes(kind) ? 'select' : 'input', ''); el.dataset.path = path; el.dataset.kind = kind; el.autocomplete = 'off';
                if (kind === 'area') el.rows = 3; else if (kind === 'sets') el.append(...Array.from({ length: 11 }, (_, i) => new Option(firstTo(2 * i + 1), 2 * i + 1))); else if (kind === 'day') el.append(...[1, 2, 3, 4, 5, 6, 0].map(d => new Option(PRESET_DAYS[d], d)));
                else el.type = { number: 'number', tick: 'checkbox', time: 'time' }[kind] || 'text';
                if (kind === 'number') { el.min = path === 'weeks' ? 1 : 0; el.max = { weeks: 8, win: 99 }[path] || 9999; el.inputMode = 'numeric'; }
                if (hint) el.placeholder = hint;
                return kind === 'tick' ? element('label', 'tick', el, label) : element('label', '', label, el);
            };
            document.getElementById('preset-form').replaceChildren(...PRESET_FORM.map(([title, rows]) => element('fieldset', '', element('legend', '', title), ...rows.map(r => element('div', r.length > 1 ? `preset-row${r.length > 2 ? ' three' : ''}` : '', ...r.map(field))))));
        }
        function fillPreset(p) {
            for (const el of document.querySelectorAll('#preset-form [data-path]')) { const v = atPath(p, el.dataset.path); if (el.type === 'checkbox') el.checked = !!v; else el.value = el.dataset.path === 'next' && !v ? '' : String(v ?? ''); }
        }
        // What is in the form, before it is made tidy
        function readPreset() {
            const p = copyOf(presetBase);
            for (const el of document.querySelectorAll('#preset-form [data-path]')) {
                const keys = el.dataset.path.split('.'), last = keys.pop(), kind = el.dataset.kind;
                keys.reduce((o, k) => o[k], p)[last] = kind === 'tick' ? el.checked : ['number', 'sets', 'day'].includes(kind) ? el.value.trim() === '' ? 0 : Number(el.value) : el.value;
            }
            return p;
        }
        // Whatever would be left out without a word is said instead
        function presetProblem(p) {
            const address = path => { const v = presetInput(path).value.trim(); return v && !webAddress(v); }, bad = [...document.querySelectorAll('#preset-form [data-path]')].map(el => el.dataset.path).find(path => (/^(?:badges\.\d|parts\.\w+\.1|invite)$/.test(path)) && address(path)), whole = (k, low, high) => Number.isInteger(p[k]) && p[k] >= low && p[k] <= high;
            const low = t => cleanLabel(t).toLowerCase(), twin = [...allPresets()].find(([k, x]) => k !== presetKey && low(x.name) === low(p.name));
            return !p.name.trim() ? ['name', 'Give the preset a name.'] : twin ? ['name', `There is a preset called "${twin[1].name}" already. Give this one another name.`] : bad ? [bad, 'An address has to start with https://.'] : !whole('next', 0, 9999) ? ['next', 'The next number has to be a whole number up to 9999.'] : !whole('win', 0, 99) ? ['win', 'Season points have to be a whole number up to 99.'] : !whole('weeks', 1, 8) ? ['weeks', 'A round can have 1 to 8 weeks.'] : p.rules.split('\n').filter(l => l.trim()).length > 20 ? ['rules', 'There is room for 20 rules.'] : null;
        }
        function renderPreset() {
            const get = id => document.getElementById(id), p = presetKey && presetFor(presetKey), page = Object.hasOwn(SERIES, presetKey);
            get('preset-title').textContent = p ? `Edit ${p.name}` : 'Make a preset'; get('preset-copy-row').classList.toggle('hidden', !!p);
            get('btn-preset-remove').classList.toggle('hidden', !p || page && !savedPresets()[presetKey]); get('btn-preset-remove').textContent = page ? 'Back to how it came with the page' : 'Remove this preset'; delete get('btn-preset-remove').dataset.armed;
            get('preset-problem').textContent = ''; showPresetPosts();
        }
        function showPresetPosts() {
            const box = document.getElementById('preset-preview'), raw = readPreset(), p = { ...fullPreset(cleanPreset({ ...raw, name: raw.name.trim() || 'Name' })), before: {} }, number = p.next || 1, series = cleanSeries({ preset: presetKey || 'preset-00000000', number, own: p, parts: p.parts });
            const x = { preset: p, series, title: `${p.name} ${number}`, state: null, entry: null, signups: ['Ann', 'Bob'], people: {}, bestOf: p.bestOf, draw: { ts: 0 }, check: '', page: '', stages: seriesStages(null, 8), before: () => null, docs: () => [] };
            box.className = PREVIEW_BASE; box.replaceChildren(...(presetView === 'Signups' ? discordPreview(discordPost(x, 'Signups'), x) : forumPreview(forumPost(x))));
            document.querySelectorAll('#preset-show [data-preview]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.preview === presetView)));
        }
        // from: where the host goes back to, 'new' or 'work'
        function editPreset(key, from = 'new') {
            presetKey = key; presetFrom = from; presetBase = copyOf(key ? presetFor(key) : fullPreset({ community: presetCommunity() }));
            if (!presetBase) return;
            if (key && from === 'work') presetBase.parts = copyOf(openSeries.parts);
            document.getElementById('preset-copy').replaceChildren(new Option('nothing', ''), ...[...allPresets()].map(([k, p]) => new Option(p.name, k)));
            fillPreset(presetBase); showView('preset');
        }
        const presetCommunity = () => { try { return localStorage.getItem('pp-community') || ''; } catch (e) { return ''; } };
        // A copy has another name and starts at 1. Everything else stays until the host changes it.
        function copyPreset(key) {
            const p = key ? presetFor(key) : fullPreset({ community: presetCommunity() });
            presetBase = copyOf({ ...p, name: key ? `${p.name} (copy)` : '', next: 1 }); fillPreset(presetBase); showPresetPosts();
            if (key) { presetInput('name').focus(); presetInput('name').select(); }
        }
        // What an open draw takes from a changed preset: only how its posts look. Its format and points are in its rules already.
        const PRESET_LOOKS = ['short', 'partOf', 'invite', 'channel', 'banner', 'badges', 'medals', 'signupText'];
        function leavePreset(key) {
            if (presetFrom === 'work' && openSeries) { showView('work'); renderSeries(); document.getElementById('btn-series-preset').focus(); return; }
            renderPresetChoices(key); if (!chosenPreset()) document.getElementById('new-from-blank').checked = true; showView('new');
        }
        function savePresetForm() {
            const raw = readPreset(), problem = presetProblem(raw);
            if (problem) { document.getElementById('preset-problem').textContent = problem[1]; presetInput(problem[0]).focus(); return; }
            const key = presetKey || `preset-${[...crypto.getRandomValues(new Uint8Array(4))].map(b => b.toString(16).padStart(2, '0')).join('')}`, p = savePreset(key, raw);
            if (presetFrom === 'work' && openSeries?.preset === key) { const was = presetOf(openSeries); changeSeries({ own: { ...was, at: p.at, ...Object.fromEntries(PRESET_LOOKS.map(k => [k, p[k]])) }, parts: p.parts }); }
            leavePreset(key); showToast(presetFrom === 'work' ? 'Preset saved. The posts of this draw look like it now. Its format and points stay as they are.' : `"${p.name}" saved.`, 'success');
        }
        function removePreset(button) {
            if (!button.dataset.armed) { button.dataset.armed = '1'; button.textContent = 'Click again to confirm'; return; }
            const all = savedPresets(); if (Object.hasOwn(SERIES, presetKey)) delete all[presetKey]; else all[presetKey] = null;
            storePresets(all); leavePreset(''); showToast(Object.hasOwn(SERIES, presetKey) ? 'The preset is as it came with the page.' : 'Preset removed. Draws that were made with it keep it.', 'success');
        }
        function setupPresets() {
            const get = id => document.getElementById(id); buildPresetForm();
            get('btn-preset-new').addEventListener('click', () => editPreset(''));
            get('new-presets').addEventListener('click', e => { const b = e.target.closest('[data-edit], [data-copy]'); if (!b) return; if (b.dataset.edit) { editPreset(b.dataset.edit); return; } editPreset(''); get('preset-copy').value = b.dataset.copy; copyPreset(b.dataset.copy); });
            get('preset-copy').addEventListener('change', () => copyPreset(get('preset-copy').value));
            get('preset-form').addEventListener('input', () => { get('preset-problem').textContent = ''; showPresetPosts(); });
            get('preset-form').addEventListener('submit', e => { e.preventDefault(); savePresetForm(); });
            get('preset-show').addEventListener('click', e => { const b = e.target.closest('[data-preview]'); if (b) { presetView = b.dataset.preview; showPresetPosts(); } });
            get('btn-preset-save').addEventListener('click', savePresetForm); get('btn-preset-cancel').addEventListener('click', () => leavePreset(presetFrom === 'new' ? presetKey : ''));
            get('btn-preset-remove').addEventListener('click', e => removePreset(e.currentTarget));
        }
