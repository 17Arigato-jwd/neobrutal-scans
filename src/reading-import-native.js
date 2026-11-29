'use strict';

const nativeReadingImport = (() => {
    function latestChapter(entry) {
        return entry.chapters.reduce((latest, chapter) =>
            chapter.lastRead > (latest?.lastRead || 0) ? chapter : latest, null);
    }

    function mergeHistory(history, record, key, limit) {
        if (!record) return history;
        const previous = history.find(item => item[key] === record[key]);
        // Older versions did not record a visit time. Preserve those entries.
        if (previous && (!previous.updatedAt || previous.updatedAt >= record.updatedAt)) return history;
        return [record, ...history.filter(item => item[key] !== record[key])]
            .sort((a, b) => (b.updatedAt ?? Infinity) - (a.updatedAt ?? Infinity)).slice(0, limit);
    }

    function updates(site, entries, origin, get) {
        const changes = new Map();
        function read(key, fallback, legacyKey) {
            const value = get(key) ?? (legacyKey ? get(legacyKey) : null);
            return value === null ? fallback : JSON.parse(value);
        }
        if (site === 'comix') {
            const listsKey = 'md-comix-lists', historyKey = 'md-comix-history';
            const library = read(listsKey, { lists: [
                { id: 'reading', name: 'Currently Reading', items: [] },
                { id: 'plan', name: 'Plan to Read', items: [] },
                { id: 'completed', name: 'Completed', items: [] },
            ] }, 'nb-comix:lists');
            let history = read(historyKey, [], 'nb-comix:history');
            const oldHistory = history;
            let libraryChanged = false;
            for (const entry of entries) {
                for (const chapter of entry.chapters.filter(item => item.lastRead)) history = mergeHistory(history, {
                    seriesPath: chapter.url.split('/').slice(0, 3).join('/'), url: chapter.url.split('?')[0], title: entry.title, label: chapter.name,
                    page: chapter.page + 1, totalPages: 0, cover: '', updatedAt: chapter.lastRead,
                }, 'url', 16);
                if (!entry.favorite) continue;
                const names = entry.categories.length ? entry.categories : ['Plan to Read'];
                for (const name of names) {
                    let list = library.lists.find(item => item.name === name || (item.id === 'reading' && name === 'Currently Reading'));
                    if (!list) {
                        list = { id: 'backup-' + name, name, items: [] };
                        library.lists.push(list);
                    }
                    if (list.items.some(item => item.path === entry.url)) continue;
                    list.items.push({ path: entry.url, title: entry.title, cover: '', addedAt: entry.addedAt });
                    libraryChanged = true;
                }
            }
            if (libraryChanged) changes.set(listsKey, library);
            if (history !== oldHistory) changes.set(historyKey, history);
        } else if (site === 'mangaread' || site === 'demonicscans') {
            const libraryKey = 'md-library', historyKey = 'md-history';
            const library = read(libraryKey, { 'Currently Reading': [], 'Plan to Read': [], Completed: [] });
            let history = read(historyKey, []);
            const oldHistory = history;
            let libraryChanged = false;
            for (const entry of entries) {
                const slug = entry.key.toLowerCase();
                const url = new URL(site === 'mangaread' ? entry.url + '/' : entry.url, origin).href;
                const chapter = latestChapter(entry);
                const chapterUrl = chapter ? new URL(chapter.url, origin).href : '';
                if (chapter) history = mergeHistory(history, {
                    slug, series: entry.title, seriesUrl: url, chapterUrl, chapterLabel: chapter.name,
                    cover: '', page: chapter.read ? 0 : chapter.page, read: chapter.read, pct: chapter.pct || 0, updatedAt: chapter.lastRead,
                }, 'slug', 30);
                if (!entry.favorite) continue;
                const names = entry.categories.length ? entry.categories : ['Plan to Read'];
                for (const name of names) {
                    if (!Object.hasOwn(library, name)) Object.defineProperty(library, name, { value: [], enumerable: true });
                    if (!Array.isArray(library[name]) || library[name].some(item => item.slug === slug)) continue;
                    library[name].push({ slug, title: entry.title, url, cover: '', chapterUrl,
                        chapterLabel: chapter?.name || '', addedAt: entry.addedAt });
                    libraryChanged = true;
                }
            }
            if (libraryChanged) changes.set(libraryKey, library);
            if (history !== oldHistory) changes.set(historyKey, history);
        }
        return changes;
    }

    function collect(site, origin, get) {
        if (site !== 'comix' && site !== 'mangaread' && site !== 'demonicscans') return [];
        const comix = site === 'comix';
        const library = JSON.parse((comix ? get('md-comix-lists') ?? get('nb-comix:lists') : get('md-library')) ?? 'null');
        const history = JSON.parse((comix ? get('md-comix-history') ?? get('nb-comix:history') : get('md-history')) ?? '[]');
        function localPath(value) {
            if (typeof value !== 'string' || !value) return '';
            let url;
            try { url = new URL(value, origin); } catch { return ''; }
            return url.origin === origin ? url.pathname.replace(/\/$/, '') + url.search : '';
        }
        const entries = new Map();
        function series(url, title, addedAt) {
            if (!url) return null;
            if (!entries.has(url)) entries.set(url, { url, title, addedAt, favorite: false, categories: [], chapters: [] });
            return entries.get(url);
        }
        const lists = comix ? (library?.lists ?? []).map(list => [list.name, list.items]) : Object.entries(library ?? {});
        for (const [name, items] of lists) {
            for (const item of items) {
                const entry = series(localPath(comix ? item.path : item.url), item.title, item.addedAt);
                if (!entry) continue;
                entry.favorite = true;
                entry.categories.push(name);
            }
        }
        for (const item of history) {
            const entry = series(localPath(comix ? item.seriesPath : item.seriesUrl), comix ? item.title : item.series, 0);
            const url = localPath(comix ? item.url : item.chapterUrl);
            if (!entry || !url) continue;
            entry.chapters.push({ url, name: comix ? item.label : item.chapterLabel,
                page: comix ? Math.max(0, (item.page || 1) - 1) : item.page || 0, read: !!item.read,
                pct: comix ? 0 : item.pct, lastRead: item.updatedAt || 1 });
        }
        return [...entries.values()];
    }

    function save(storage, changes) {
        const writes = [...changes].map(([key, value]) => [key, JSON.stringify(value), storage.getItem(key)]);
        const applied = [];
        try {
            for (const [key, value, before] of writes) {
                if (value === before) continue;
                storage.setItem(key, value);
                applied.push([key, value, before]);
            }
        } catch (error) {
            for (const [key, value, before] of applied.reverse()) {
                if (storage.getItem(key) !== value) continue;
                if (before === null) storage.removeItem(key);
                else storage.setItem(key, before);
            }
            throw error;
        }
    }

    return { collect, updates, save };
})();

'use strict';
