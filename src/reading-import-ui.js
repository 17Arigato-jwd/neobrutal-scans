'use strict';

const readingResumePages = {
    asurascans: 'img[data-page-index]',
    comix: '.rpage-main .rpage-page[data-page]',
    mangaread: '.reading-content img.wp-manga-chapter-img',
    demonicscans: 'img.imgholder',
};

function resumeImportedPage(siteName) {
    const hash = location.hash.match(/^#neobrutal-page=(\d+)$/);
    if (!hash || !readingImport.hostMatches(readingImport.sites[siteName], location.hostname)) return;
    const index = Number(hash[1]);
    if (!Number.isSafeInteger(index)) return;
    function resume() {
        const pages = [...document.querySelectorAll(readingResumePages[siteName])];
        const page = siteName === 'comix'
            ? pages.find(element => Number(element.dataset.page) === index + 1)
            : pages[index];
        if (!page) return false;
        history.replaceState(history.state, '', location.pathname + location.search);
        page.scrollIntoView({ block: 'start', inline: 'center' });
        return true;
    }
    if (resume()) return;
    const observer = new MutationObserver(() => { if (resume()) observer.disconnect(); });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => observer.disconnect(), 10000);
}

function mountReadingImport(siteName) {
    if (window.top !== window.self || !document.body ||
        !readingImport.hostMatches(readingImport.sites[siteName], location.hostname)) return;

    const key = 'neobrutal-scans:imported-reading:v1';
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
        :host { --backup-paper: var(--card, #fffaf0); --backup-ink: var(--ink, #221b1e);
            --backup-line: var(--bd, #221b1e); --backup-accent: var(--yellow, #e9bc52);
            --backup-font: var(--f-mono, "Courier Prime", "Courier New", monospace); }
        dialog { box-sizing: border-box; border-radius: 12px; width: min(520px, calc(100% - 2rem)); max-height: 88dvh;
            overflow: auto; background: var(--backup-paper); color: var(--backup-ink);
            border: 2px solid var(--backup-line); box-shadow: 6px 6px 0 var(--backup-line);
            font: 1rem/1.5 var(--f-body, "Instrument Sans", "Trebuchet MS", sans-serif); padding: 0; }
        dialog::backdrop { background: rgb(15 10 20 / .68); }
        header { display: flex; align-items: center; justify-content: space-between; gap: 1rem;
            padding: 1rem 1.25rem; background: var(--backup-paper); border-bottom: 2px solid var(--backup-line); }
        h2 { margin: 0; font: 800 clamp(1.1rem, 4vw, 1.4rem)/1.1 var(--backup-font); }
        .body { padding: 1rem 1.25rem; }
        .actions { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; }
        button { border-radius: 7px; min-height: 44px; padding: .45rem .8rem; border: 2px solid var(--backup-line);
            background: var(--backup-paper); color: var(--backup-ink); box-shadow: 2px 2px 0 var(--backup-line);
            cursor: pointer; font: 700 .875rem/1.25 var(--backup-font); }
        button:hover:not(:disabled) { transform: translate(-1px, -1px); box-shadow: 3px 3px 0 var(--backup-line); }
        button:focus-visible, a:focus-visible, summary:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
        button:disabled { opacity: .55; cursor: default; }
        .primary { background: var(--backup-accent); }
        input[hidden], button[hidden] { display: none; }
        .status { margin: .8rem 0; font-size: .88rem; } .status:empty { display:none; }
        .actions > button { flex: 1; } .actions small { display:block; margin-top:.3rem; font:normal .76rem/1.35 sans-serif; }
        .catalog > summary { padding:.8rem 0; font-weight:bold; } .entries > li > a:first-child { display:block; font-weight:bold; text-decoration:none; }
        .entries > li > span { font-size:.82rem; } .entries details { margin:.25rem 0; }
        a { color: inherit; text-underline-offset: .2em; }
        summary { cursor: pointer; font: .875rem/1.5 var(--backup-font); }
        ul { margin: 0; padding-left: 1.25rem; }
        .entries { list-style: none; padding: 0; }
        .entries > li { border-top: 1px solid currentColor; padding: .75rem 0; }
        li { overflow-wrap: anywhere; }
        [hidden] { display:none !important; }
        .frame { color:var(--backup-ink); background:var(--backup-paper); font:1rem/1.45 var(--f-body,sans-serif); }
        .books .entries { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(13rem,100%),1fr)); gap:.75rem; }
        .books .entries > li { border:2px solid var(--backup-line); padding:.8rem; border-radius:8px; }
        .books img { width:100%; aspect-ratio:3/4; object-fit:cover; display:block; margin-bottom:.5rem; }
        .books li:has(details[open]) { grid-column:1/-1; }
        .frame header { gap:.6rem; } .frame h2 { flex:1; }
        .action-row, footer { display:flex; align-items:center; justify-content:space-between; gap:.75rem; padding:1rem 0; }
        .action-row + .action-row { border-top:1px solid color-mix(in srgb,currentColor 25%,transparent); }
        .action-row small { display:block; font-size:.8rem; margin-top:.2rem; }
        footer { justify-content:flex-end; gap:.6rem; position:sticky; bottom:0; background:var(--backup-paper); border-top:2px solid var(--backup-line); padding:.85rem 1.25rem; }
        .frame { display:flex; flex-direction:column; max-height:84dvh; overflow:hidden; }
        .frame header { flex-shrink:0; padding:.85rem 1.15rem; }
        .frame h2 { font-size:clamp(1rem, 2.2vw, 1.18rem); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .body { flex:1 1 auto; overflow-y:auto; padding:1rem 1.15rem; }
        .entries { display:flex; flex-direction:column; gap:.65rem; margin-top:.6rem; }
        .entries > li { border:2px solid var(--backup-line); border-radius:10px; padding:.6rem .75rem; background:color-mix(in srgb, var(--backup-ink) 4%, var(--backup-paper)); box-shadow:2px 2px 0 var(--backup-line); }
        .entries > li.pv-card { display:flex; align-items:flex-start; gap:.75rem; }
        .pv-thumb { position:relative; flex:0 0 64px; width:64px; height:96px; border-radius:7px; border:2px solid var(--backup-line); overflow:hidden; background:color-mix(in srgb, var(--backup-ink) 10%, var(--backup-paper)); box-shadow:2px 2px 0 var(--backup-line); display:block; }
        .pv-thumb img { position:relative; z-index:1; width:100%; height:100%; object-fit:cover; display:block; }
        .pv-ph { position:absolute; inset:0; z-index:0; display:flex; align-items:center; justify-content:center; font:800 1rem/1 var(--backup-font); opacity:.6; }
        .pv-thumb.is-loading::after { content:''; position:absolute; inset:0; z-index:2; background:linear-gradient(100deg, transparent 20%, rgba(255,255,255,.18) 50%, transparent 80%); background-size:220% 100%; animation:pvShim 1.1s ease-in-out infinite; pointer-events:none; }
        @keyframes pvShim { 0% { background-position:120% 0; } 100% { background-position:-120% 0; } }
        .pv-body { flex:1 1 auto; min-width:0; display:flex; flex-direction:column; gap:.35rem; }
        .pv-title { display:block; font:800 .95rem/1.25 var(--f-body, sans-serif); text-decoration:none; color:var(--backup-ink); }
        .pv-title:hover { text-decoration:underline; }
        .pv-cats { display:flex; flex-wrap:wrap; gap:.35rem; }
        .pv-cat { display:inline-block; padding:.15rem .45rem; border-radius:6px; border:1.5px solid var(--backup-line); background:var(--backup-paper); font:700 .72rem/1.2 var(--backup-font); }
        .pv-resume { display:inline-flex; align-items:center; align-self:flex-start; margin-top:.15rem; padding:.28rem .65rem; border-radius:6px; border:2px solid var(--backup-line); background:var(--backup-accent); color:#000; box-shadow:2px 2px 0 var(--backup-line); font:800 .75rem/1.1 var(--backup-font); text-decoration:none; }
        .pv-resume:hover { transform:translate(-1px, -1px); }
        .export-btns { display:flex; flex-wrap:wrap; gap:.5rem; justify-content:flex-end; }
        .status.is-loading { display:inline-flex; align-items:center; gap:.55rem; padding:.5rem .75rem; border:2px solid var(--backup-line); border-radius:8px; background:color-mix(in srgb, var(--backup-accent) 18%, var(--backup-paper)); font-weight:700; }
        .status.is-loading::before { content:''; width:14px; height:14px; border:2.5px solid var(--backup-line); border-top-color:var(--backup-accent); border-radius:50%; animation:nbSpin .65s linear infinite; flex-shrink:0; }
        @keyframes nbSpin { to { transform:rotate(360deg); } }
        select { margin:.75rem; max-width:90%; }
        :host([data-md-library-page]) { display:block; max-width:62rem; margin:3vw auto; }
        @media (prefers-reduced-motion: reduce) { button:hover:not(:disabled) { transform: none; } .status.is-loading::before { animation:none; } }
    `;
    shadow.append(style);
    function element(parent, tag, label) {
        const node = document.createElement(tag);
        if (label) node.textContent = label;
        parent.append(node);
        return node;
    }
    function load() {
        const entries = JSON.parse(localStorage.getItem(key) ?? '[]');
        if (!Array.isArray(entries) || entries.some(item => !item || typeof item.key !== 'string' ||
            typeof item.title !== 'string' || typeof item.url !== 'string' || !Array.isArray(item.categories) ||
            !item.categories.every(name => typeof name === 'string') || !Array.isArray(item.chapters) ||
            !item.chapters.every(chapter => chapter && typeof chapter.url === 'string'))) throw new Error('Stored reading data is invalid.');
        return entries;
    }
    function link(parent, path, label) {
        const node = element(parent, 'a', label);
        if (typeof path === 'string' && /^\/(?![\/\\])/.test(path) && !/[\\\s]/.test(path)) node.href = location.origin + path;
        return node;
    }
    const pvCoverTried = new Set();
    const pvCoverQueue = [];
    let pvCoverActive = 0;
    function readCoverCache() {
        try { const c = JSON.parse(localStorage.getItem('md-covers') || '{}'); return c && typeof c === 'object' ? c : {}; }
        catch { return {}; }
    }
    function writeCoverCache(slug, url) {
        if (!slug || !url) return;
        try {
            const c = readCoverCache();
            if (c[slug] === url) return;
            c[slug] = url;
            localStorage.setItem('md-covers', JSON.stringify(c));
        } catch {}
    }
    function drainPvCovers() {
        while (pvCoverActive < 3 && pvCoverQueue.length) {
            const job = pvCoverQueue.shift();
            if (!job.thumb.isConnected) continue;
            pvCoverActive++;
            fetch(job.url, { credentials: 'same-origin' })
                .then(r => r.ok ? r.text() : '')
                .then(html => {
                    if (!html || !job.thumb.isConnected) return;
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    const og = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
                    const im = doc.querySelector('#manga-info-container img, #manga-page img, .summary_image img');
                    const src = og || im?.getAttribute('data-src') || im?.getAttribute('src') || '';
                    if (src && !src.startsWith('data:')) {
                        const resolved = new URL(src, location.origin).href;
                        writeCoverCache(job.slug, resolved);
                        job.thumb.classList.remove('is-loading');
                        job.thumb.querySelectorAll('.pv-ph').forEach(p => p.remove());
                        const img = document.createElement('img');
                        img.src = resolved;
                        img.alt = '';
                        img.loading = 'lazy';
                        job.thumb.prepend(img);
                    } else {
                        job.thumb.classList.remove('is-loading');
                    }
                })
                .catch(() => { job.thumb.classList.remove('is-loading'); })
                .finally(() => { pvCoverActive--; drainPvCovers(); });
        }
    }

    function render(parent, entries) {
        parent.replaceChildren();
        const list = element(parent, 'ul');
        list.className = 'entries';
        const isPreview = parent === results;
        const coverCache = isPreview ? readCoverCache() : null;
        for (const entry of entries) {
            const item = element(list, 'li');
            let target = item;
            if (isPreview) {
                item.className = 'pv-card';
                const slug = (entry.key || entry.url.split('/').filter(Boolean).pop() || '').toLowerCase();
                const cached = (entry.cover && /^https?:/i.test(entry.cover) ? entry.cover : '') || (coverCache && coverCache[slug]) || '';
                const thumb = link(item, entry.url, '');
                thumb.className = 'pv-thumb' + (cached ? '' : ' is-loading');
                if (cached) {
                    const cover = document.createElement('img');
                    cover.src = cached;
                    cover.alt = '';
                    cover.loading = 'lazy';
                    thumb.append(cover);
                } else {
                    const ph = element(thumb, 'span', (entry.title || '?').slice(0, 2).toUpperCase());
                    ph.className = 'pv-ph';
                    if (entry.url && /^\/(?![\/\\])/.test(entry.url) && !pvCoverTried.has(slug)) {
                        pvCoverTried.add(slug);
                        pvCoverQueue.push({ slug, url: location.origin + entry.url, thumb });
                    }
                }
                target = element(item, 'div');
                target.className = 'pv-body';
            }
            const titleLink = link(target, entry.url, entry.title);
            if (isPreview) titleLink.className = 'pv-title';
            if (parent === books && entry.cover && /^https?:/i.test(entry.cover)) {
                const cover = document.createElement('img');
                cover.src = entry.cover;
                cover.alt = '';
                cover.loading = 'lazy';
                titleLink.prepend(cover);
            }
            if (entry.favorite) {
                if (isPreview) {
                    const cats = element(target, 'div');
                    cats.className = 'pv-cats';
                    for (const name of (entry.categories.length ? entry.categories : ['Library'])) {
                        const chip = element(cats, 'span', name);
                        chip.className = 'pv-cat';
                    }
                } else {
                    element(target, 'span', entry.categories.join(' / ') || 'Library');
                }
            }
            if (!entry.chapters.length) continue;
            const details = element(target, 'details');
            const history = entry.chapters.filter(chapter => chapter.lastRead).sort((a, b) => b.lastRead - a.lastRead);
            if (history.length) {
                const chapter = history[0];
                const resume = !chapter.read && chapter.page > 0 ? '#neobrutal-page=' + chapter.page : '';
                const resLink = link(target, chapter.url + resume, 'Continue reading');
                if (isPreview) resLink.className = 'pv-resume';
            }
            element(details, 'summary', entry.chapters.length + ' chapters with reading data');
            const chapters = element(details, 'ul');
            details.addEventListener('toggle', () => {
                if (!details.open || chapters.childElementCount) return;
                for (const chapter of entry.chapters) {
                const row = element(chapters, 'li');
                link(row, chapter.url, chapter.name);
                const metadata = [
                    chapter.scanlator, chapter.read && 'Read', chapter.bookmark && 'Bookmarked',
                    chapter.page > 0 && 'Backup page index ' + chapter.page,
                    chapter.lastRead > 0 && new Date(chapter.lastRead).toLocaleString(),
                ].filter(Boolean);
                    if (metadata.length) element(row, 'span', ' · ' + metadata.join(' · '));
                }
            });
        }
        if (isPreview) drainPvCovers();
    }

    const standalone = siteName === 'asurascans';
    const asuraPage = siteName === 'asurascans' && new URLSearchParams(location.search).has('neobrutal-library');
    const dialog = element(shadow, standalone && !asuraPage ? 'dialog' : 'section');
    dialog.className = 'frame';
    const heading = element(dialog, 'header');
    const back = element(heading, 'button', '← Library');
    const title = element(heading, 'h2', 'Library');
    title.id = 'backup-heading';
    dialog.setAttribute('aria-labelledby', title.id);
    const close = element(heading, 'button', '×');
    close.setAttribute('aria-label', 'Close library');
    const body = element(dialog, 'div');
    body.className = 'body';
    const shelf = element(body, 'div');
    const backups = element(shelf, 'button', 'Backups');
    const filter = element(shelf, 'select');
    filter.setAttribute('aria-label', 'Reading list');
    const books = element(shelf, 'div');
    books.className = 'books';
    const actions = element(body, 'div');
    function actionRow(label, hint, action) {
        const row = element(actions, 'div');
        row.className = 'action-row';
        const copy = element(row, 'div');
        element(copy, 'strong', label);
        element(copy, 'small', hint);
        return element(row, 'button', action);
    }
    const choose = actionRow('Import a backup', '.tachibk or Neobrutal Scans JSON', 'Choose file');
    const downloadRow = element(actions, 'div');
    downloadRow.className = 'action-row';
    const downloadCopy = element(downloadRow, 'div');
    element(downloadCopy, 'strong', 'Export this site’s data');
    element(downloadCopy, 'small', 'Library and reading progress · JSON or .tachibk');
    const exportBtns = element(downloadRow, 'div');
    exportBtns.className = 'export-btns';
    const download = element(exportBtns, 'button', 'Download JSON');
    const downloadTachibk = element(exportBtns, 'button', 'Download .tachibk');
    downloadTachibk.className = 'primary';
    const input = element(actions, 'input');
    input.type = 'file';
    input.hidden = true;
    input.accept = '.tachibk,.gz,.json,application/json,application/gzip,application/octet-stream';
    choose.addEventListener('click', () => input.click());
    const status = element(body, 'p');
    status.className = 'status';
    status.setAttribute('role', 'status');
    const footer = element(body, 'footer');
    const cancel = element(footer, 'button', 'Cancel');
    const apply = element(footer, 'button');
    apply.className = 'primary';
    apply.hidden = true;
    const catalog = element(body, 'details');
    catalog.className = 'catalog';
    const summary = element(catalog, 'summary');
    const results = element(catalog, 'div');
    let pending;
    let selection = 0;

    dialog.append(footer);
    let panel, trigger, contents, active = false;
    const names = { asurascans: 'Asura', demonicscans: 'Demonic', mangaread: 'MangaRead', comix: 'Comix' };
    function view(mode) {
        pending = null;
        shelf.hidden = mode !== 'library';
        actions.hidden = mode !== 'backup';
        footer.hidden = mode !== 'review';
        catalog.hidden = true;
        back.hidden = mode === 'library';
        close.hidden = asuraPage;
        title.textContent = {library:'Library', backup:'Reading backups', review:'Review import'}[mode];
        status.textContent = '';
    }
    function showSaved() {
        view('backup');
        try {
            const entries = load();
            const native = nativeReadingImport.collect(siteName, location.origin, name => localStorage.getItem(name));
            download.disabled = !entries.length && !native.length;
            if (siteName === 'comix' && entries.length) {
                catalog.hidden = false;
                catalog.open = false;
                summary.textContent = 'Saved reading data (' + entries.length + ')';
                render(results, entries);
            }
        } catch {
            download.disabled = true;
            status.textContent = 'Could not read the saved reading data.';
        }
        choose.focus();
    }
    function drawBooks() {
        const entries = load();
        const selected = filter.value;
        filter.replaceChildren();
        for (const name of new Set(['All titles', ...entries.flatMap(item => item.categories)])) element(filter, 'option', name);
        if ([...filter.options].some(option => option.value === selected)) filter.value = selected;
        const filtered = entries.filter(item => filter.selectedIndex === 0 || item.categories.includes(filter.value));
        render(books, filtered);
        if (!filtered.length) element(books, 'p', 'Save a series or import a backup to start your library.');
    }
    function showLibrary(message = '') {
        ++selection;
        if (standalone) {
            view('library');
            try { drawBooks(); status.textContent = message; }
            catch { books.replaceChildren(); status.textContent = 'Could not read the saved library. Check the stored data and reopen Library to retry.'; }
            backups.focus();
        } else if (panel) {
            const current = panel;
            current.replaceChildren(contents);
            if (message) current.dispatchEvent(new CustomEvent('reading-library-updated', { detail: message }));
            document.querySelector('#md-lib-modal [data-md-reading-backups]')?.focus();
            panel = null;
            active = false;
        }
    }
    function openShelf() {
        active = true;
        if (dialog instanceof HTMLDialogElement && !dialog.open) dialog.showModal();
        if (dialog.open) host.dataset.mdShelfOpen = '';
        showLibrary();
    }
    filter.addEventListener('change', drawBooks);
    backups.addEventListener('click', showSaved);
    back.addEventListener('click', () => showLibrary());
    cancel.addEventListener('click', showSaved);
    document.addEventListener('click', event => {
        const launch = event.target.closest?.('[data-md-reading-backups]');
        if (!launch) return;
        ++selection;
        trigger = launch;
        panel = trigger.closest('[role=dialog]');
        if (!panel) return;
        contents = document.createDocumentFragment();
        contents.append(...panel.childNodes);
        panel.append(host);
        active = true;
        showSaved();
    });
    function setStatus(msg, loading = false) {
        status.classList.toggle('is-loading', !!loading);
        status.textContent = msg;
    }
    download.addEventListener('click', () => {
        try {
            const file = readingBackup.create(siteName, load(), location.origin, name => localStorage.getItem(name));
            const url = URL.createObjectURL(file);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = `neobrutal-${siteName}-${new Date().toISOString().slice(0, 10)}.json`;
            anchor.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setStatus('JSON reading backup downloaded.');
        } catch {
            setStatus('Could not export the saved reading data.');
        }
    });
    downloadTachibk.addEventListener('click', async () => {
        downloadTachibk.disabled = true;
        setStatus('Generating .tachibk backup…', true);
        try {
            const file = await readingBackup.createTachibk(siteName, load(), location.origin, name => localStorage.getItem(name));
            const url = URL.createObjectURL(file);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = `neobrutal-${siteName}-${new Date().toISOString().slice(0, 10)}.tachibk`;
            anchor.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setStatus('.tachibk backup downloaded.');
        } catch (err) {
            setStatus('Could not export .tachibk backup. ' + (err?.message || ''));
        } finally {
            downloadTachibk.disabled = false;
        }
    });
    close.addEventListener('click', () => {
        if (standalone) dialog.close();
        else { const current = panel; showLibrary(); current.querySelector('.md-modal-close')?.click(); }
    });
    dialog.addEventListener('keydown', event => {
        if (event.key === 'Escape') event.stopPropagation();
    });
    dialog.addEventListener('close', () => {
        if (dialog.open) return;
        delete host.dataset.mdShelfOpen;
        active = false;
        selection += 1;
        input.value = '';
        pending = null;
    });
    input.addEventListener('change', async () => {
        const current = ++selection;
        showSaved();
        const file = input.files[0];
        input.value = '';
        if (!file) return;
        setStatus('Reading backup…', true);
        try {
            const pageLinks = siteName === 'asurascans'
                ? [...document.querySelectorAll('a[href]')].map(anchor => anchor.href) : [];
            const preview = await readingBackup.read(file, siteName, location.origin, pageLinks);
            if (current !== selection || !active || !host.isConnected) return;
            view('review');
            pending = preview;
            const { entries, other, unmatched, unmatchedChapters, chapterBookmarks, starredComments } = pending;
            const bmCount = chapterBookmarks ? Object.keys(chapterBookmarks).length : 0;
            const scCount = starredComments ? Object.values(starredComments).reduce((n, g) => n + (g && typeof g === 'object' ? Object.keys(g).length : 0), 0) : 0;
            const hasExtras = bmCount > 0 || scCount > 0;
            const count = entries.length + (entries.length === 1 ? ' title' : ' titles');
            title.textContent = (entries.length ? count : 'Backup data') + ' ready for ' + names[siteName];
            apply.textContent = entries.length ? ('Import ' + count) : 'Import backup';
            status.classList.remove('is-loading');
            status.textContent = [
                bmCount && (bmCount + ' bookmarked ' + (bmCount === 1 ? 'chapter' : 'chapters')),
                scCount && (scCount + ' starred ' + (scCount === 1 ? 'comment' : 'comments')),
                other && other + ' from other or unknown sources skipped',
                unmatched && unmatched + ' unmatched titles',
                unmatchedChapters && unmatchedChapters + ' unmatched chapters'
            ].filter(Boolean).join(' · ');
            render(results, entries);
            catalog.hidden = !entries.length;
            catalog.open = false;
            summary.textContent = 'Preview titles (' + entries.length + ')';
            apply.hidden = !entries.length && !hasExtras;
        } catch (error) {
            if (current === selection && active) setStatus('Could not open backup. ' + error.message);
        }
    });
    apply.addEventListener('click', () => {
        if (!pending) return;
        try {
            const entries = readingImport.merge(load(), pending.entries);
            const changes = nativeReadingImport.updates(siteName, pending.entries, location.origin,
                name => localStorage.getItem(name),
                { chapterBookmarks: pending.chapterBookmarks, starredComments: pending.starredComments });
            changes.set(key, entries);
            nativeReadingImport.save(localStorage, changes);
            refreshControls?.();
            showLibrary('Import complete.');
        } catch {
            status.textContent = 'Could not save the import. The previous reading data is intact.';
        }
    });
    let refreshControls;
    if (standalone) {
        document.body.append(host);
        function reportError() {
            openShelf();
            status.textContent = 'Could not update the saved library. Check browser storage and retry.';
        }
        refreshControls = mountLocalBookshelf(siteName, load, records => {
            try { localStorage.setItem(key, JSON.stringify(records)); return true; }
            catch { reportError(); return false; }
        }, openShelf, () => { openShelf(); showSaved(); }, reportError);
        if (asuraPage) {
            document.title = 'Library · Asura Scans';
            const pageStyle = document.createElement('style');
            host.dataset.mdLibraryPage = '';
            pageStyle.textContent = 'body > :not([data-md-library-page]) { display:none!important }';
            document.head.append(pageStyle);
            element(heading, 'a', 'Asura home').href = '/';
            openShelf();
        }
    }
}
