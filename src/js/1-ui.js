        // ============================================================
        // DRAND QUICKNET CONSTANTS
        // ============================================================
        const DRAND_CHAIN = '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
        const DRAND_GENESIS = 1692803367; // Unix seconds for round 1
        const MAX_DRAW_TIMESTAMP = 4102444800; // 1 Jan 2100: anything later is almost certainly a typo
        const DRAND_PERIOD = 3;           // seconds per round
        // Several independent relays are asked for every round; they must agree.
        const DRAND_RELAYS = ['https://api.drand.sh', 'https://api2.drand.sh', 'https://drand.cloudflare.com'];

        // ============================================================
        // UTILITIES & UI HELPERS
        // ============================================================
        let toastTimer = null;
        function showToast(message, type = 'info') {
            const toast = document.getElementById('toast');
            if (!toast) return;
            const styles = {
                success: 'bg-emerald-700 text-white border-emerald-800',
                error: 'bg-red-600 text-white border-red-700',
                info: 'bg-slate-800 text-white border-slate-700'
            };
            toast.className = `fixed bottom-5 md:bottom-16 right-5 z-50 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-center gap-2 transition-all duration-300 ${styles[type] || styles.info}`;
            toast.textContent = message;
            toast.classList.remove('hidden');
            const sr = document.getElementById('sr-live');
            if (sr) { sr.textContent = ''; setTimeout(() => { sr.textContent = message; }, 50); }
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => toast.classList.add('hidden'), Math.max(3500, message.length * 60)); // longer messages stay longer
        }

        function fallbackCopyText(text, message) {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            let copied = false;
            try {
                copied = document.execCommand('copy');
                showToast(copied ? message : 'Failed to copy text.', copied ? 'success' : 'error');
            } catch (e) {
                showToast('Failed to copy text.', 'error');
            }
            document.body.removeChild(ta);
            return copied;
        }

        let lastCopied = '';   // the last post, for what is said after it is published as well
        async function copyText(text, message = 'Copied to clipboard!') {
            lastCopied = text;
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
                try {
                    await navigator.clipboard.writeText(text);
                    showToast(message, 'success');
                    return true;
                } catch (e) {
                    return fallbackCopyText(text, message);
                }
            }
            return fallbackCopyText(text, message);
        }

        const DISCORD_LIMIT = 2000, DISCORD_NITRO_LIMIT = 4000;
        // What to say after copying a post: Discord turns a message over its limit into a text file
        function copiedMessage(text, message = 'Copied to clipboard!') {
            if (copyFormat !== 'md' || text.length <= discordLimit()) return message;
            return `${message} It is ${text.length.toLocaleString('en-GB')} characters. Discord allows ${discordLimit().toLocaleString('en-GB')}, so use the part buttons under this one there.`;
        }

        function escapeHtml(str) {
            return String(str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        const scrollDown = by => { if (Math.abs(by) > 1) window.scrollBy({ top: by, behavior: 'instant' }); };
        // Remembers where something is on the screen. The function it gives puts the focus back on it and holds it at that place, also when
        // something above it has become taller. Safari does not do that by itself.
        function holdPlace(selector) {
            const top = document.querySelector(selector)?.getBoundingClientRect().top ?? 0;
            return () => {
                const now = document.querySelector(selector);
                if (!now) return;
                now.focus({ preventScroll: true });
                scrollDown(now.getBoundingClientRect().top - Math.max(0, Math.min(top, window.innerHeight - 80)));
            };
        }

        // The steps of a draw, in the order they are done, and the pages that have nothing to do with it. Players and Draw share a panel.
        const STEP_TABS = ['timestamp', 'generate', 'draw', 'play'], PAGES = ['verify', 'challenge', 'names', 'how'], STEP_NAMES = { timestamp: 'Announce', generate: 'Players', draw: 'Draw', play: 'Results' };

        // A step is empty or short for a moment before it is filled, and the browser then moves the page up. So the row of steps is put back where it was,
        // or to the top if it was out of view: then the new step starts there. Another page starts at its top.
        function switchTab(active) {
            const bar = document.getElementById('tabbar'), main = document.querySelector('main'), header = Math.max(0, document.querySelector('body > header').getBoundingClientRect().bottom), was = bar.getBoundingClientRect().top;
            const top = was >= header || active === activeTab ? was : header + 12, inside = main.dataset.view === 'work' && STEP_TABS.includes(activeTab) && STEP_TABS.includes(active), same = main.dataset.view === 'work' && active === activeTab;
            showTab(active);
            main.style.minHeight = '';
            if (!inside) { if (!same) window.scrollTo?.(0, 0); return; }
            const by = bar.getBoundingClientRect().top - top, missing = Math.ceil(window.scrollY + by + window.innerHeight - document.documentElement.scrollHeight);
            if (missing > 0 && window.scrollY + by > 0) main.style.minHeight = `${main.offsetHeight + missing}px`;   // room under a short step, so that it can stay there
            scrollDown(by);
        }

        let lastStepTab = 'timestamp';   // where the draw was left for another page
        function showTab(active) {
            const el = id => document.getElementById(id), panelOf = tab => el(`panel-${tab === 'draw' ? 'generate' : tab}`);
            activeTab = active;
            if (STEP_TABS.includes(active)) lastStepTab = active;
            document.querySelector('main').dataset.view = 'work';
            for (const tab of [...STEP_TABS, ...PAGES]) panelOf(tab).classList.toggle('hidden', panelOf(tab) !== panelOf(active));
            if (['generate', 'draw'].includes(active)) el('panel-generate').dataset.part = active;
            for (const tab of STEP_TABS) { const b = el(`tab-${tab}`); b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', panelOf(tab).id); b.setAttribute('aria-selected', String(tab === active)); }
            for (const tab of ['timestamp', active === 'draw' ? 'draw' : 'generate', 'play']) { panelOf(tab).setAttribute('role', 'tabpanel'); panelOf(tab).setAttribute('aria-labelledby', `tab-${tab}`); }
            for (const tab of PAGES) { panelOf(tab).setAttribute('role', 'region'); panelOf(tab).setAttribute('aria-labelledby', `tab-${tab}`); }
            if (['generate', 'draw'].includes(active)) useAnnouncedTime();
            renderProgress();
            renderPlay();
            renderChallenge();
        }

