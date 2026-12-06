'use strict';

const readingBackup = (() => {
    const format = 'neobrutal-scans-reading';
    const maxBytes = 16 * 1024 * 1024;

    function plan(data, site, origin, links) {
        if (data?.format !== format || data.version !== 1 || data.site !== site || !Array.isArray(data.entries)) {
            throw new Error('Choose a Neobrutal Scans backup for this site.');
        }
        const categories = new Map();
        const text = value => typeof value === 'string' ? value : '';
        const number = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
        const manga = data.entries.map(entry => {
            if (!entry || !Array.isArray(entry.categories) || !Array.isArray(entry.chapters)) {
                throw new Error('This reading backup contains an invalid entry.');
            }
            const chapters = entry.chapters.filter(chapter => chapter && typeof chapter.url === 'string');
            return {
                source: readingImport.sites[site].ids[0], url: text(entry.url), title: text(entry.title),
                favorite: entry.favorite === true, addedAt: number(entry.addedAt),
                categories: entry.categories.filter(name => typeof name === 'string' && name).map(name => {
                    if (!categories.has(name)) categories.set(name, String(categories.size));
                    return categories.get(name);
                }),
                chapters: chapters.map(chapter => ({
                    url: chapter.url, name: text(chapter.name), scanlator: text(chapter.scanlator),
                    pct: Number.isFinite(chapter.pct) ? Math.max(0, Math.min(100, chapter.pct)) : 0,
                    read: chapter.read === true, bookmark: chapter.bookmark === true, page: number(chapter.page),
                })),
                history: chapters.filter(chapter => number(chapter.lastRead)).map(chapter => ({
                    url: chapter.url, lastRead: number(chapter.lastRead), duration: number(chapter.duration),
                })),
            };
        });
        const res = readingImport.preview({ manga, categories: [...categories].map(([name, order]) => ({ name, order })) }, site, origin, links);
        if (data.chapterBookmarks && typeof data.chapterBookmarks === 'object') res.chapterBookmarks = data.chapterBookmarks;
        if (data.starredComments && typeof data.starredComments === 'object') res.starredComments = data.starredComments;
        return res;
    }

    async function read(file, site, origin, links) {
        if (file.size > maxBytes) throw new Error('Choose a backup up to 16 MiB.');
        const signature = new Uint8Array(await file.slice(0, 2).arrayBuffer());
        if (signature[0] === 31 && signature[1] === 139) {
            return readingImport.preview(await tachibk.read(file), site, origin, links);
        }
        return plan(JSON.parse(await file.text()), site, origin, links);
    }

    function create(site, entries, origin, get) {
        const current = nativeReadingImport.collect(site, origin, get);
        const native = site === 'comix' || site === 'mangaread' || site === 'demonicscans';
        const identity = url => site === 'comix' ? url.split('/').pop().split('-')[0] : url.toLowerCase();
        const membership = new Map(current.filter(item => item.favorite).map(item => [identity(item.url), item]));
        const nativePaths = new Map(current.map(item => [identity(item.url), item.url]));
        function currentPath(item) {
            const id = identity(item.url);
            return membership.get(id)?.url || nativePaths.get(id) || item.url;
        }
        const records = native ? [
            ...entries.filter(item => !item.favorite || nativePaths.has(identity(item.url)))
                .map(item => ({ ...item, url: currentPath(item), favorite: false, categories: [] })),
            ...current.map(item => ({ ...item, url: currentPath(item) })),
        ] : entries;
        const data = { format, version: 1, site, entries: records };
        const validated = plan(data, site, origin, []).entries;
        const out = { ...data, entries: readingImport.merge([], validated) };
        try {
            const bm = JSON.parse((get && get('md-chap-bookmarks')) ?? 'null');
            if (bm && typeof bm === 'object' && Object.keys(bm).length) out.chapterBookmarks = bm;
            const sc = JSON.parse((get && get('md-starred-comments')) ?? 'null');
            if (sc && typeof sc === 'object' && Object.keys(sc).length) out.starredComments = sc;
        } catch (_) {}
        const payload = JSON.stringify(out);
        const file = new Blob([payload], { type: 'application/json' });
        if (file.size > maxBytes) throw new Error('The reading backup exceeds 16 MiB.');
        return file;
    }

    async function createTachibk(site, entries, origin, get) {
        const jsonBlob = create(site, entries, origin, get);
        const data = JSON.parse(await jsonBlob.text());
        const siteCfg = readingImport.sites[site];
        const sourceId = siteCfg.ids[0];
        const sourceName = { asurascans: 'Asura Scans', comix: 'Comix', mangaread: 'MangaRead', demonicscans: 'Manga Demon' }[site] || site;
        const catMap = new Map();
        const manga = data.entries.map(entry => {
            const catOrders = (entry.categories || []).filter(Boolean).map(name => {
                if (!catMap.has(name)) catMap.set(name, String(catMap.size));
                return catMap.get(name);
            });
            const chapters = (entry.chapters || []).map(ch => ({
                url: ch.url,
                name: ch.name || 'Chapter',
                scanlator: ch.scanlator || '',
                read: !!ch.read,
                bookmark: !!ch.bookmark,
                page: Number.isSafeInteger(ch.page) && ch.page >= 0 ? ch.page : 0,
            }));
            const history = (entry.chapters || []).filter(ch => Number.isSafeInteger(ch.lastRead) && ch.lastRead > 0).map(ch => ({
                url: ch.url,
                lastRead: ch.lastRead,
                duration: Number.isSafeInteger(ch.duration) && ch.duration >= 0 ? ch.duration : 0,
            }));
            return {
                source: sourceId,
                url: entry.url,
                title: entry.title || entry.url,
                favorite: entry.favorite === true,
                addedAt: Number.isSafeInteger(entry.addedAt) && entry.addedAt > 0 ? entry.addedAt : 0,
                categories: catOrders,
                chapters,
                history,
            };
        });
        const categories = [...catMap].map(([name, order]) => ({ name, order }));
        const sources = [{ name: sourceName, id: sourceId }];
        const file = await tachibk.write({ manga, categories, sources });
        if (file.size > maxBytes) throw new Error('The .tachibk backup exceeds 16 MiB.');
        return file;
    }

    return { read, create, createTachibk };
})();
