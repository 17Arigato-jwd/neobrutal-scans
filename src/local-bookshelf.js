'use strict';

function mountLocalBookshelf(site, load, save, openShelf) {
    const asura = site === 'asurascans';
    const routes = readingImport.sites[site];
    const path = location.pathname.replace(/\/$/, '');
    const series = path.match(routes.series);
    const reader = path.match(routes.chapter);
    const seriesPath = slug => (asura ? '/comics/' : '/manga/') + slug;
    function entry(slug, title) {
        return { key: slug, url: seriesPath(slug), title: title || slug.replaceAll('-', ' '),
            favorite: false, categories: [], addedAt: 0, chapters: [] };
    }
    function chapter(url, name, lastRead, page = 0) {
        return { url, name, page, lastRead, read: false, bookmark: false, duration: 0, scanlator: '' };
    }
    function merge(records) {
        save(readingImport.merge(load(), records));
    }
    if (!asura) {
        const cookie = document.cookie.match(/(?:^|;\s*)md_cr=([^;]+)/);
        if (cookie) {
            try {
                const records = [];
                for (const item of JSON.parse(decodeURIComponent(cookie[1]))) {
                    const url = new URL(item.lastReadUrl, location.origin);
                    const match = url.pathname.match(routes.chapter);
                    if (url.origin !== location.origin || !match || !Number.isSafeInteger(item.ts)) continue;
                    const record = entry(match[1], item.title);
                    record.chapters.push(chapter(url.pathname + url.search, item.lastReadLbl, item.ts));
                    records.push(record);
                }
                if (records.length) merge(records);
            } catch { /* A malformed legacy cookie must not prevent opening the shelf. */ }
        }
    }
    if (reader) {
        let lastPage = -1;
        function progress() {
            const pages = [...document.querySelectorAll(readingResumePages[site])];
            const index = pages.findIndex(page => {
                const rect = page.getBoundingClientRect();
                return rect.bottom > 0 && rect.top < innerHeight;
            });
            if (index < 0 || index === lastPage) return;
            const record = entry(reader[1]);
            record.chapters.push(chapter(path + location.search, 'Chapter ' + path.split('/chapter/')[1].split('/')[0], Date.now(), index));
            merge([record]);
            lastPage = index;
        }
        let queued = false;
        function schedule() {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => { queued = false; progress(); });
        }
        addEventListener('scroll', schedule, { passive: true });
        addEventListener('load', schedule, true);
        schedule();
    }
    const slot = document.querySelector('header nav, header, #menu, nav, main') || document.body;
    const launch = document.createElement(asura ? 'a' : 'button');
    launch.textContent = 'Library';
    launch.dataset.mdLibrary = '';
    if (asura) launch.href = '/?neobrutal-library';
    else launch.addEventListener('click', openShelf);
    slot.append(launch);
    if (series) {
        const title = document.querySelector('h1');
        const button = document.createElement('button');
        const existing = () => load().find(item => item.key === series[1]);
        const lists = document.createElement('select');
        lists.setAttribute('aria-label', 'Save to reading list');
        for (const name of new Set(['Currently Reading', 'Plan to Read', 'Completed', ...load().flatMap(item => item.categories)])) lists.add(new Option(name, name));
        lists.value = existing()?.categories[0] || 'Currently Reading';
        const update = () => { button.textContent = existing()?.favorite ? 'Saved to library' : 'Save to library'; };
        update();
        button.addEventListener('click', () => {
            const records = load();
            const item = records.find(row => row.key === series[1]) || entry(series[1]);
            item.title = title?.textContent.trim() || item.title;
            item.favorite = !item.favorite;
            item.categories = item.favorite ? [lists.value] : [];
            const cover = document.querySelector('meta[property="og:image"]')?.content;
            if (cover && /^https?:/i.test(cover)) item.cover = cover;
            if (item.favorite) item.addedAt ||= Date.now();
            save([...records.filter(row => row.key !== item.key), item].filter(row => row.favorite || row.chapters.length));
            update();
        });
        lists.addEventListener('change', () => {
            const records = load();
            const item = records.find(record => record.key === series[1] && record.favorite);
            if (item) { item.categories = [lists.value]; save(records); }
        });
        (title?.parentElement || slot).append(lists, button);
    }
}
