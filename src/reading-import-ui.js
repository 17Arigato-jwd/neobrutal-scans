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
        dialog { box-sizing: border-box; width: min(700px, calc(100% - 2rem)); max-height: 88dvh;
            overflow: auto; background: var(--backup-paper); color: var(--backup-ink);
            border: 2px solid var(--backup-line); box-shadow: 6px 6px 0 var(--backup-line);
            font: 1rem/1.5 var(--f-body, "Instrument Sans", "Trebuchet MS", sans-serif); padding: 0; }
        dialog::backdrop { background: rgb(15 10 20 / .68); }
        header { display: flex; align-items: start; justify-content: space-between; gap: 1rem;
            padding: 1rem 1.25rem; background: var(--backup-accent); border-bottom: 2px solid var(--backup-line); }
        h2 { margin: 0; font: 800 clamp(1.35rem, 4vw, 1.9rem)/1.1 var(--backup-font); }
        .body { padding: 1rem 1.25rem; }
        .actions { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; }
        button { min-height: 44px; padding: .45rem .8rem; border: 2px solid var(--backup-line);
            background: var(--backup-paper); color: var(--backup-ink); box-shadow: 2px 2px 0 var(--backup-line);
            cursor: pointer; font: 700 .875rem/1.25 var(--backup-font); }
        button:hover:not(:disabled) { transform: translate(-1px, -1px); box-shadow: 3px 3px 0 var(--backup-line); }
        button:focus-visible, a:focus-visible, summary:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
        button:disabled { opacity: .55; cursor: default; }
        .primary { background: var(--backup-accent); }
        input[hidden], button[hidden] { display: none; }
        .status { margin: 1rem 0; }
        a { color: inherit; text-underline-offset: .2em; }
        summary { cursor: pointer; font: .875rem/1.5 var(--backup-font); }
        ul { margin: 0; padding-left: 1.25rem; }
        .entries { list-style: none; padding: 0; }
        .entries > li { border-top: 1px solid currentColor; padding: .75rem 0; }
        li { overflow-wrap: anywhere; }
        @media (prefers-reduced-motion: reduce) { button:hover:not(:disabled) { transform: none; } }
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
        if (!Array.isArray(entries)) throw new Error('Stored reading data is invalid.');
        return entries;
    }
    function link(parent, path, label) {
        const node = element(parent, 'a', label);
        if (typeof path === 'string' && /^\/(?![\/\\])/.test(path) && !/[\\\s]/.test(path)) node.href = location.origin + path;
        return node;
    }
    function render(parent, entries) {
        parent.replaceChildren();
        const list = element(parent, 'ul');
        list.className = 'entries';
        for (const entry of entries) {
            const item = element(list, 'li');
            link(item, entry.url, entry.title);
            if (entry.favorite) element(item, 'span', ' · Library' + (entry.categories.length ? ' · ' + entry.categories.join(', ') : ''));
            if (!entry.chapters.length) continue;
            const details = element(item, 'details');
            const history = entry.chapters.filter(chapter => chapter.lastRead).sort((a, b) => b.lastRead - a.lastRead);
            if (history.length) {
                element(item, 'span', ' · ');
                const chapter = history[0];
                const resume = !chapter.read && chapter.page > 0 ? '#neobrutal-page=' + chapter.page : '';
                link(item, chapter.url + resume, 'Continue reading');
            }
            element(details, 'summary', entry.chapters.length + ' chapters with reading data');
            const chapters = element(details, 'ul');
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
        }
    }

    const standalone = siteName === 'asurascans' || siteName === 'demonicscans';
    const dialog = element(shadow, 'dialog');
    const heading = element(dialog, 'header');
    element(heading, 'h2', standalone ? 'Library' : 'Reading backups').id = 'backup-heading';
    dialog.setAttribute('aria-labelledby', 'backup-heading');
    const close = element(heading, 'button', 'Close');
    const body = element(dialog, 'div');
    body.className = 'body';
    if (standalone) element(body, 'h3', 'Reading backups');
    const actions = element(body, 'div');
    actions.className = 'actions';
    const choose = element(actions, 'button', 'Import backup');
    choose.className = 'primary';
    const download = element(actions, 'button', 'Export backup');
    const input = element(actions, 'input');
    input.type = 'file';
    input.hidden = true;
    input.accept = '.tachibk,.gz,.json,application/json,application/gzip,application/octet-stream';
    choose.addEventListener('click', () => input.click());
    const status = element(body, 'p');
    status.className = 'status';
    status.setAttribute('role', 'status');
    const apply = element(actions, 'button', 'Import into this browser');
    apply.hidden = true;
    const results = element(body, 'div');
    let pending;
    let selection = 0;

    function showSaved() {
        pending = null;
        apply.hidden = true;
        try {
            const entries = load();
            status.textContent = entries.length ? 'Imported reading data on this site.' : 'Import a .tachibk or Neobrutal Scans backup to preview its contents.';
            download.disabled = !entries.length && !nativeReadingImport.collect(siteName, location.origin, name => localStorage.getItem(name)).length;
            render(results, entries);
        } catch {
            status.textContent = 'Could not read the saved reading data.';
        }
    }
    function open() {
        selection += 1;
        input.value = '';
        showSaved();
        if (!dialog.open) dialog.showModal();
    }
    document.addEventListener('click', event => {
        if (event.target.closest?.('[data-md-reading-backups]')) open();
    });
    download.addEventListener('click', () => {
        try {
            const file = readingBackup.create(siteName, load(), location.origin, name => localStorage.getItem(name));
            const url = URL.createObjectURL(file);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = `neobrutal-${siteName}-${new Date().toISOString().slice(0, 10)}.json`;
            anchor.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            status.textContent = 'Reading backup downloaded.';
        } catch {
            status.textContent = 'Could not export the saved reading data.';
        }
    });
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('keydown', event => {
        if (event.key === 'Escape') event.stopPropagation();
    });
    dialog.addEventListener('close', () => {
        if (dialog.open) return;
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
        status.textContent = 'Reading backup…';
        try {
            const pageLinks = siteName === 'asurascans'
                ? [...document.querySelectorAll('a[href]')].map(anchor => anchor.href) : [];
            const preview = await readingBackup.read(file, siteName, location.origin, pageLinks);
            if (current !== selection || !dialog.open) return;
            pending = preview;
            const { entries, other, unmatched, unmatchedChapters } = pending;
            status.textContent = `${entries.length} titles ready to merge. ${other} from other or unknown sources, ${unmatched} unmatched titles, ${unmatchedChapters} unmatched chapters. Only library and reading data can be imported.`;
            render(results, entries);
            apply.hidden = !entries.length;
        } catch (error) {
            if (current === selection && dialog.open) status.textContent = 'Could not open backup. ' + error.message;
        }
    });
    apply.addEventListener('click', () => {
        if (!pending) return;
        try {
            const entries = readingImport.merge(load(), pending.entries);
            const changes = nativeReadingImport.updates(siteName, pending.entries, location.origin,
                name => localStorage.getItem(name));
            changes.set(key, entries);
            nativeReadingImport.save(localStorage, changes);
            showSaved();
            status.textContent = `Import complete. ${entries.length} titles stored on this site.` +
                (changes.size > 1 ? ' Reload this page to see the updated library and Continue Reading.' : '');
        } catch {
            status.textContent = 'Could not save the import. The previous reading data is intact.';
        }
    });
    document.body.append(host);
    if (standalone) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.mdReadingBackups = '';
        button.textContent = 'Library';
        button.style.cssText = 'font: 700 .875rem var(--f-mono, monospace); min-height:44px; padding:0 .8rem; border:2px solid var(--bd,#222); color:var(--ink,#222); background:var(--card,#fffaf0); box-shadow:2px 2px 0 var(--bd,#222); cursor:pointer;';
        const slot = document.querySelector('#bookmarks-container, header, nav, main') || document.body;
        slot.prepend(button);
    }
}
