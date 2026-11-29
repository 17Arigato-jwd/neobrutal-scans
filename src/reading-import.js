'use strict';

const readingImport = (() => {
    const mangaReadSource = '2681651342533848540';
    const mangaDemonSource = '2900023289777642714';
    const sites = {
        asurascans: {
            ids: ['6247824327199706550'], names: /^asura scans$/i,
            hosts: ['asurascans.com', 'asuracomic.net'],
            series: /^\/comics\/([\w-]+)$/,
            chapter: /^\/comics\/([\w-]+)\/chapter\/[^/]+$/,
        },
        comix: {
            ids: ['7537715367149829912'], names: /^comix$/i,
            hosts: ['comix.to', 'comix.ws'],
            series: /^\/title\/([\w-]+)$/,
            chapter: /^\/title\/([\w-]+)\/\d+-chapter-[\w.-]+$/,
        },
        mangaread: {
            ids: [mangaReadSource], names: /^mangaread(?:\.org)?$/i, hosts: ['mangaread.org'],
            series: /^\/manga\/([\w-]+)$/,
            chapter: /^\/manga\/([\w-]+)\/[^/]+$/,
        },
        demonicscans: {
            ids: [mangaDemonSource], names: /^(?:demonic\s*scans|manga\s*demon|demon\s*reader)$/i,
            hosts: ['demonicscans.org', 'mangademon.org', 'mangademon.com', 'mangademon.cc', 'mangademon.me', 'mgdemon.org', 'demonreader.org'],
            series: /^\/(?:manga|title)\/([\w-]+)$/,
            chapter: /^\/title\/([\w-]+)\/chapter\/[^/]+(?:\/\d+)?$/,
        },
    };

    function hostMatches(site, hostname) {
        return site.hosts.some(host => hostname === host || hostname === 'www.' + host);
    }

    function sourceSite(id, name) {
        return Object.values(sites).find(site => site.ids.includes(id)) ??
            Object.values(sites).find(site => site.names.test(name || ''));
    }

    function route(value, site, origin, trusted, kind, memo, legacySeriesKey) {
        if (!value || /[\\\u0000-\u0020]/.test(value) || (!trusted && !/^https?:\/\//i.test(value))) return null;
        if (value.startsWith('//')) return null;
        let url;
        try { url = new URL(value, origin); } catch { return null; }
        if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port || !hostMatches(site, url.hostname)) return null;

        let path = url.pathname.replace(/\/$/, '');
        if (site === sites.asurascans && path.startsWith('/series/')) {
            const slug = kind === 'series' ? memo?.slug : memo?.mangaSlug;
            if (typeof slug !== 'string' || !/^[\w-]+$/.test(slug)) return null;
            path = path.replace(/^\/series\/[^/]+/, '/comics/' + slug);
        }
        if (site === sites.comix && trusted && kind === 'series' && /^\/[\w-]+$/.test(path)) path = '/title' + path;
        if (site === sites.demonicscans && kind === 'series') path = path.replace(/^\/title\//, '/manga/');
        if (legacySeriesKey && path === '/chaptered.php') {
            const params = [...url.searchParams];
            const mangaId = url.searchParams.get('manga');
            const chapterNumber = url.searchParams.get('chapter');
            if (params.length !== 2 || !/^\d+$/.test(mangaId || '') || !/^\d+(?:\.\d+)?$/.test(chapterNumber || '')) return null;
            return { path: path + '?manga=' + mangaId + '&chapter=' + chapterNumber, key: legacySeriesKey, canonical: path };
        }
        const match = path.match(site[kind]);
        if (!match) return null;
        // MangaRead reader flags and Demonic's chapter queries can affect the destination.
        return { path: path + url.search, key: match[1], canonical: path };
    }

    function asuraSlugIndex(links, origin) {
        const slugs = new Map();
        for (const href of links) {
            const site = sites.asurascans;
            const match = route(href, site, origin, false, 'series') ?? route(href, site, origin, false, 'chapter');
            const slug = match?.key;
            const legacy = slug?.replace(/-[a-f0-9]{8}$/i, '');
            if (!legacy || legacy === slug) continue;
            if (!slugs.has(legacy)) slugs.set(legacy, slug);
            else if (slugs.get(legacy) !== slug) slugs.set(legacy, null);
        }
        return slugs;
    }

    function preview(backup, siteName, origin, pageLinks = []) {
        const site = sites[siteName];
        const asuraSlugs = site === sites.asurascans ? asuraSlugIndex(pageLinks, origin) : null;
        const names = new Map((backup.sources || []).map(source => [source.id, source.name]));
        const categories = new Map((backup.categories || []).map(category => [category.order ?? '0', category.name]));
        const result = { entries: [], unmatched: 0, other: 0, unmatchedChapters: 0 };
        for (const manga of backup.manga) {
            const known = sourceSite(manga.source, names.get(manga.source));
            if (known && known !== site) {
                result.other += 1;
                continue;
            }
            let legacySlug;
            if (known === sites.asurascans && typeof manga.url === 'string') {
                try { legacySlug = new URL(manga.url, origin).pathname.match(/^\/series\/([\w-]+)\/?$/)?.[1]; } catch { /* unmatched route */ }
            }
            const seriesMemo = /^[\w-]+$/.test(manga.memo?.slug || '') ? manga.memo : { slug: asuraSlugs?.get(legacySlug) };
            const seriesUrl = site === sites.mangaread && manga.source === mangaReadSource &&
                /^\d+$/.test(manga.url) && typeof manga.memo?.path === 'string' && /^\/manga\//.test(manga.memo.path)
                ? manga.memo.path : manga.url;
            const series = route(seriesUrl, site, origin, known === site, 'series', seriesMemo);
            if (!series) {
                result[known === site ? 'unmatched' : 'other'] += 1;
                continue;
            }
            const byUrl = new Map();
            const history = new Map();
            for (const visit of manga.history || []) {
                if ((history.get(visit.url)?.lastRead || 0) <= (visit.lastRead || 0)) history.set(visit.url, visit);
            }
            const chapters = [...(manga.chapters || [])];
            const listed = new Set(chapters.map(chapter => chapter.url));
            for (const url of history.keys()) {
                if (!listed.has(url)) chapters.push({ url });
            }
            // This extension stores the numeric manga ID only in chapter URLs.
            // Require all usable legacy routes in the series to agree on that ID.
            const legacyLinks = manga.source === mangaDemonSource && site === sites.demonicscans
                ? new Set(chapters.map(chapter => route(chapter.url, site, origin, true, 'chapter', null, series.key))
                    .filter(link => link?.canonical === '/chaptered.php')
                    .map(link => new URL(link.path, origin).searchParams.get('manga')))
                : new Set();
            for (const chapter of chapters) {
                const visit = history.get(chapter.url);
                if (!chapter.read && !chapter.bookmark && !chapter.page && !(chapter.pct > 0) && !visit?.lastRead) continue;
                let legacyChapter = false;
                if (legacySlug && typeof chapter.url === 'string') {
                    try { legacyChapter = new URL(chapter.url, origin).pathname.startsWith('/series/' + legacySlug + '/chapter/'); } catch { /* unmatched route */ }
                }
                const memo = chapter.memo?.mangaSlug ? chapter.memo : (legacyChapter
                    ? { mangaSlug: seriesMemo.slug } : undefined);
                const chapterUrl = site === sites.mangaread && manga.source === mangaReadSource &&
                    /^[\w.-]+\/?(?:\?[^#]*)?$/.test(chapter.url) && !/^\.\.?(?:\/|\?|$)/.test(chapter.url)
                    ? series.canonical + '/' + chapter.url : chapter.url;
                const link = route(chapterUrl, site, origin, true, 'chapter', memo,
                    legacyLinks.size === 1 ? series.key : undefined);
                const comixIdMatches = site === sites.comix && manga.source === site.ids[0] &&
                    link?.key.split('-')[0] === series.key.split('-')[0];
                if (!link || (link.key !== series.key && !comixIdMatches)) {
                    result.unmatchedChapters += 1;
                    continue;
                }
                const record = {
                    url: link.path, name: chapter.name || link.canonical.split('/').at(-1),
                    scanlator: chapter.scanlator || '', read: !!chapter.read, bookmark: !!chapter.bookmark,
                    page: chapter.page || 0, lastRead: visit?.lastRead || 0, duration: visit?.duration || 0,
                };
                if (chapter.pct > 0) record.pct = chapter.pct;
                byUrl.set(record.url, mergeChapter(byUrl.get(record.url), record));
            }
            const favorite = manga.favorite !== false;
            if (favorite || byUrl.size) result.entries.push({
                key: series.key, url: series.canonical, title: manga.title || series.key,
                favorite, categories: favorite ? [...new Set((manga.categories || []).map(id => categories.get(id)).filter(Boolean))] : [],
                addedAt: manga.addedAt || 0, chapters: [...byUrl.values()],
            });
        }
        return result;
    }

    function mergeChapter(old, incoming) {
        if (!old) return incoming;
        const latest = incoming.lastRead > old.lastRead ? incoming : old;
        const merged = {
            ...latest, read: old.read || incoming.read, bookmark: old.bookmark || incoming.bookmark,
            page: Math.max(old.page, incoming.page),
        };
        if (old.pct || incoming.pct) merged.pct = Math.max(old.pct || 0, incoming.pct || 0);
        return merged;
    }

    function merge(existing, incoming) {
        const entries = new Map(existing.map(entry => [entry.key, entry]));
        for (const entry of incoming) {
            const old = entries.get(entry.key);
            if (!old) {
                entries.set(entry.key, entry);
                continue;
            }
            const ids = new Set([...old.chapters, ...entry.chapters]
                .filter(chapter => chapter.url.startsWith('/chaptered.php?'))
                .map(chapter => new URLSearchParams(chapter.url.split('?')[1]).get('manga')));
            if (ids.size > 1) throw new Error('Conflicting Manga Demon series IDs for ' + entry.key);
            const chapters = new Map(old.chapters.map(chapter => [chapter.url, chapter]));
            for (const chapter of entry.chapters) chapters.set(chapter.url, mergeChapter(chapters.get(chapter.url), chapter));
            entries.set(entry.key, {
                ...old, favorite: old.favorite || entry.favorite,
                categories: [...new Set([...old.categories, ...entry.categories])],
                addedAt: old.addedAt && entry.addedAt ? Math.min(old.addedAt, entry.addedAt) : old.addedAt || entry.addedAt,
                chapters: [...chapters.values()],
            });
        }
        return [...entries.values()];
    }

    return { preview, merge, hostMatches, sites };
})();

'use strict';
