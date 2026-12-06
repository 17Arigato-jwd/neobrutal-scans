// ==UserScript==
// @name         DemonicScans Neobrutalism + De-bloat
// @namespace    https://github.com/17Arigato-jwd/neobrutal-scans
// @version      2026-12-06.22
// @description  Neobrutalist skin for DemonicScans (comic + novel sides): removes ads/popups/account UI/community links, comic<->novel switch, novel reader formatting, adds reader tools (zoom, background, .cbz download) and multi-chapter select + zip download.
// @author       17Arigato-jwd
// @homepageURL  https://github.com/17Arigato-jwd/neobrutal-scans
// @supportURL   https://github.com/17Arigato-jwd/neobrutal-scans/issues
// @updateURL    https://raw.githubusercontent.com/17Arigato-jwd/neobrutal-scans/main/demonicscans.user.js
// @downloadURL  https://raw.githubusercontent.com/17Arigato-jwd/neobrutal-scans/main/demonicscans.user.js
// @match        *://*.demonicscans.org/*
// @match        *://*.mangademon.org/*
// @match        *://*.mangademon.com/*
// @match        *://*.mangademon.cc/*
// @match        *://*.mangademon.me/*
// @match        *://*.mgdemon.org/*
// @match        *://*.demonreader.org/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=demonicscans.org
// @run-at       document-start
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @connect      demoniclibs.com
// @connect      librarydm.com
// @connect      readermc.org
// @connect      mangafirst.org
// @connect      mangademon.org
// @connect      mangademon.com
// @connect      mangademon.cc
// @connect      mangademon.me
// @connect      mgdemon.org
// @connect      demonreader.org
// @connect      *
// ==/UserScript==
// BEGIN GENERATED READING IMPORT
(() => {
    'use strict';
    if (typeof document.addEventListener !== 'function' || !location.hostname) return;

    'use strict';

    // Wire fields used by the Mihon 0.21 backup models and compatible exporters.
    const tachibk = (() => {
        const MiB = 1024 * 1024;
        const utf8 = new TextDecoder('utf-8', { fatal: true });
        const invalid = () => new Error('Invalid or unsupported .tachibk backup.');
        const schemas = {
            backup: { 1: ['manga', 'manga', true], 2: ['categories', 'category', true], 101: ['sources', 'source', true] },
            manga: {
                1: ['source', 'id'], 2: ['url', 'text'], 3: ['title', 'text'], 13: ['addedAt', 'int'],
                16: ['chapters', 'chapter', true], 17: ['categories', 'id', true],
                100: ['favorite', 'bool'], 104: ['history', 'history', true], 112: ['memo', 'memo'],
            },
            category: { 1: ['name', 'text'], 2: ['order', 'id'] },
            source: { 1: ['name', 'text'], 2: ['id', 'id'] },
            chapter: {
                1: ['url', 'text'], 2: ['name', 'text'], 3: ['scanlator', 'text'], 4: ['read', 'bool'],
                5: ['bookmark', 'bool'], 6: ['page', 'int'], 13: ['memo', 'memo'],
            },
            history: { 1: ['url', 'text'], 2: ['lastRead', 'int'], 3: ['duration', 'int'] },
        };

        function decode(bytes, schema = 'backup') {
            let offset = 0;
            const result = {};
            function varint() {
                let value = 0n;
                for (let i = 0; i < 10; i += 1) {
                    const byte = bytes[offset++];
                    if (byte === undefined || (i === 9 && byte > 1)) throw invalid();
                    value |= BigInt(byte & 127) << BigInt(7 * i);
                    if (byte < 128) return value;
                }
                throw invalid();
            }
            while (offset < bytes.length) {
                const tag = varint();
                if (tag < 8n || tag > 0xffffffffn) throw invalid();
                const wire = Number(tag & 7n);
                const field = schemas[schema][Number(tag >> 3n)];
                let raw;
                if (wire === 0) raw = varint();
                else if (wire === 2) {
                    const length = Number(varint());
                    if (length > bytes.length - offset) throw invalid();
                    raw = bytes.subarray(offset, offset + length);
                    offset += length;
                } else if (wire === 1 || wire === 5) offset += wire === 1 ? 8 : 4;
                else throw invalid();
                if (offset > bytes.length) throw invalid();
                if (!field) continue;

                const [name, type, repeated] = field;
                const numeric = type === 'id' || type === 'int' || type === 'bool';
                if (numeric && wire === 2 && repeated) {
                    // Protobuf readers must accept packed and unpacked repeated scalars.
                    const values = result[name] ??= [];
                    const end = offset;
                    offset -= raw.length;
                    while (offset < end && values.length < 10000) values.push(varint().toString());
                    if (offset > end || (raw.length && (raw[raw.length - 1] & 128))) throw invalid();
                    offset = end;
                    continue;
                }
                if (wire !== (numeric ? 0 : 2)) throw invalid();
                if (repeated && numeric && result[name]?.length >= 10000) continue;
                let value;
                if (type === 'id') value = BigInt.asIntN(64, raw).toString();
                else if (type === 'int') {
                    const signed = BigInt.asIntN(64, raw);
                    value = signed >= 0n && signed <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(signed) : 0;
                } else if (type === 'bool') value = raw !== 0n;
                else if (type === 'text') value = utf8.decode(raw);
                else if (type === 'memo') {
                    try { value = JSON.parse(utf8.decode(raw)); } catch { continue; }
                } else value = decode(raw, type);

                if (repeated) (result[name] ??= []).push(value);
                else result[name] = value;
            }
            return result;
        }

        async function read(file) {
            if (!file.size || file.size > 16 * MiB) throw new Error('Choose a backup under 16 MiB.');
            if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot decompress backups.');
            const signature = new Uint8Array(await file.slice(0, 2).arrayBuffer());
            if (signature[0] !== 31 || signature[1] !== 139) throw invalid();
            const stream = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
            const chunks = [];
            let size = 0;
            try {
                while (true) {
                    const { done, value } = await stream.read();
                    if (done) break;
                    size += value.length;
                    if (size > 64 * MiB) {
                        await stream.cancel();
                        throw new Error('The unpacked backup exceeds 64 MiB.');
                    }
                    chunks.push(value);
                }
            } finally {
                stream.releaseLock();
            }
            const bytes = new Uint8Array(size);
            let offset = 0;
            for (const chunk of chunks) {
                bytes.set(chunk, offset);
                offset += chunk.length;
            }
            const backup = decode(bytes);
            if (!backup.manga?.length || backup.manga.some(manga => manga.source === undefined || !manga.url)) {
                throw invalid();
            }
            return backup;
        }

        const utf8Bytes = s => {
            if (typeof TextEncoder === 'function') return new TextEncoder().encode(String(s));
            const str = unescape(encodeURIComponent(String(s)));
            const out = new Uint8Array(str.length);
            for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i);
            return out;
        };

        function encodeVarint(value) {
            let v = BigInt.asUintN(64, BigInt(value));
            const out = [];
            while (v >= 128n) {
                out.push(Number((v & 127n) | 128n));
                v >>= 7n;
            }
            out.push(Number(v));
            return out;
        }

        function encodeMessage(obj, schema = 'backup') {
            const chunks = [];
            const fields = schemas[schema];
            for (const [numStr, [name, type, repeated]] of Object.entries(fields)) {
                const val = obj?.[name];
                if (val === undefined || val === null) continue;
                const list = repeated ? (Array.isArray(val) ? val : []) : [val];
                const num = Number(numStr);
                const numeric = type === 'id' || type === 'int' || type === 'bool';
                const tag = encodeVarint((num << 3) | (numeric ? 0 : 2));
                for (const item of list) {
                    if (item === undefined || item === null) continue;
                    if (type === 'bool') {
                        if (!item) continue;
                        chunks.push(new Uint8Array(tag), new Uint8Array([1]));
                    } else if (type === 'id' || type === 'int') {
                        const n = BigInt(item);
                        if (!repeated && n === 0n && name !== 'source' && name !== 'order') continue;
                        chunks.push(new Uint8Array(tag), new Uint8Array(encodeVarint(n)));
                    } else if (type === 'text') {
                        if (!item) continue;
                        const bytes = utf8Bytes(String(item));
                        chunks.push(new Uint8Array(tag), new Uint8Array(encodeVarint(bytes.length)), bytes);
                    } else if (type === 'memo') {
                        const bytes = utf8Bytes(JSON.stringify(item));
                        chunks.push(new Uint8Array(tag), new Uint8Array(encodeVarint(bytes.length)), bytes);
                    } else {
                        const bytes = encodeMessage(item, type);
                        chunks.push(new Uint8Array(tag), new Uint8Array(encodeVarint(bytes.length)), bytes);
                    }
                }
            }
            let total = 0;
            for (const c of chunks) total += c.length;
            const out = new Uint8Array(total);
            let offset = 0;
            for (const c of chunks) { out.set(c, offset); offset += c.length; }
            return out;
        }

        async function write(backup) {
            if (typeof CompressionStream !== 'function') throw new Error('This browser cannot compress .tachibk backups.');
            const raw = encodeMessage(backup, 'backup');
            const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
            const gz = await new Response(stream).arrayBuffer();
            return new Blob([gz], { type: 'application/octet-stream' });
        }

        return { read, write };
    })();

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

        function updates(site, entries, origin, get, extras) {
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
                // Merge chapter bookmarks (from extras.chapterBookmarks and entry chapters with bookmark: true)
                const bmKey = 'md-chap-bookmarks';
                const bmMap = read(bmKey, {});
                let bmChanged = false;
                const addBm = rec => {
                    if (!rec || !rec.key || !rec.url) return;
                    const k = String(rec.key).replace(/\/+$/, '').toLowerCase();
                    if (!k) return;
                    const prev = bmMap[k];
                    if (prev && (prev.savedAt || 0) >= (rec.savedAt || 0)) return;
                    bmMap[k] = {
                        key: k,
                        url: rec.url,
                        seriesSlug: rec.seriesSlug || '',
                        seriesTitle: rec.seriesTitle || '',
                        seriesUrl: rec.seriesUrl || '',
                        chapLabel: rec.chapLabel || 'Chapter',
                        cover: rec.cover || (prev && prev.cover) || '',
                        savedAt: rec.savedAt || Date.now(),
                    };
                    bmChanged = true;
                };
                if (extras && extras.chapterBookmarks && typeof extras.chapterBookmarks === 'object') {
                    for (const rec of Object.values(extras.chapterBookmarks)) addBm(rec);
                }
                for (const entry of entries) {
                    const slug = entry.key.toLowerCase();
                    const sUrl = new URL(site === 'mangaread' ? entry.url + '/' : entry.url, origin).href;
                    for (const ch of (entry.chapters || [])) {
                        if (!ch.bookmark || !ch.url) continue;
                        const cUrl = new URL(ch.url, origin).href;
                        const k = new URL(cUrl).pathname.replace(/\/+$/, '').toLowerCase();
                        addBm({ key: k, url: cUrl, seriesSlug: slug, seriesTitle: entry.title, seriesUrl: sUrl, chapLabel: ch.name || 'Chapter', savedAt: ch.lastRead || Date.now() });
                    }
                }
                if (bmChanged) changes.set(bmKey, bmMap);
                // Merge starred comments (keyed individually per pageKey and comment id)
                if (extras && extras.starredComments && typeof extras.starredComments === 'object') {
                    const scKey = 'md-starred-comments';
                    const scMap = read(scKey, {});
                    let scChanged = false;
                    for (const [pageKey, group] of Object.entries(extras.starredComments)) {
                        if (!pageKey || !group || typeof group !== 'object') continue;
                        const pk = String(pageKey).replace(/\/+$/, '').toLowerCase();
                        if (!scMap[pk] || typeof scMap[pk] !== 'object') scMap[pk] = {};
                        for (const [cid, item] of Object.entries(group)) {
                            if (!cid || !item || typeof item !== 'object') continue;
                            const prev = scMap[pk][cid];
                            if (prev && (prev.starredAt || 0) >= (item.starredAt || 0)) continue;
                            scMap[pk][cid] = { ...item, id: cid, pageKey: pk };
                            scChanged = true;
                        }
                    }
                    if (scChanged) changes.set(scKey, scMap);
                }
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
            if (!comix) {
                const bmMap = JSON.parse(get('md-chap-bookmarks') ?? 'null');
                if (bmMap && typeof bmMap === 'object') {
                    for (const bm of Object.values(bmMap)) {
                        if (!bm || !bm.url) continue;
                        const sPath = localPath(bm.seriesUrl || (bm.seriesSlug ? '/manga/' + bm.seriesSlug : ''));
                        const cPath = localPath(bm.url);
                        if (!sPath || !cPath) continue;
                        const entry = series(sPath, bm.seriesTitle || bm.seriesSlug || sPath, 0);
                        if (!entry) continue;
                        const existing = entry.chapters.find(ch => ch.url.toLowerCase() === cPath.toLowerCase());
                        if (existing) existing.bookmark = true;
                        else entry.chapters.push({ url: cPath, name: bm.chapLabel || 'Chapter', page: 0, read: false, bookmark: true, lastRead: bm.savedAt || 0 });
                    }
                }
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

    'use strict';

    function mountLocalBookshelf(site, load, save, openShelf, openBackup, reportError) {
        const asura = site === 'asurascans';
        const routes = readingImport.sites[site];
        const path = location.pathname.replace(/\/$/, '');
        const series = path.match(routes.series);
        function readerRoute(url, seriesUrl) {
            if (url.origin !== location.origin) return null;
            const pretty = url.pathname.replace(/\/$/, '').match(routes.chapter);
            if (pretty) return { slug: pretty[1], number: url.pathname.split('/chapter/')[1].split('/')[0] };
            if (asura || url.pathname !== '/chaptered.php' || !seriesUrl ||
                [...url.searchParams].length !== 2 || !/^\d+$/.test(url.searchParams.get('manga') || '') ||
                !/^\d+(?:\.\d+)?$/.test(url.searchParams.get('chapter') || '')) return null;
            let series;
            try { series = new URL(seriesUrl, location.origin); } catch { return null; }
            const slug = series.pathname.replace(/\/$/, '').match(routes.series)?.[1];
            return slug && series.origin === location.origin ? { slug, number: url.searchParams.get('chapter') } : null;
        }
        const reader = readerRoute(new URL(location.href), document.querySelector('.chapter-info h1 a')?.href);
        const seriesPath = slug => (asura ? '/comics/' : '/manga/') + slug;
        function entry(slug, title) {
            return { key: slug, url: seriesPath(slug), title: title || slug.replaceAll('-', ' '),
                favorite: false, categories: [], addedAt: 0, chapters: [] };
        }
        function chapter(url, name, lastRead, page = 0) {
            return { url, name, page, lastRead, read: false, bookmark: false, duration: 0, scanlator: '' };
        }
        function merge(records) {
            try { return save(readingImport.merge(load(), records)); }
            catch { reportError(); return false; }
        }
        if (!asura) {
            const cookie = document.cookie.match(/(?:^|;\s*)md_cr=([^;]+)/);
            if (cookie) {
                try {
                    const records = [];
                    for (const item of JSON.parse(decodeURIComponent(cookie[1]))) {
                        const url = new URL(item.lastReadUrl, location.origin);
                        const match = readerRoute(url, item.seriesUrl);
                        if (url.origin !== location.origin || !match || !Number.isSafeInteger(item.ts)) continue;
                        const record = entry(match.slug, item.title);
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
                const record = entry(reader.slug);
                record.chapters.push(chapter(path + location.search, 'Chapter ' + reader.number, Date.now(), index));
                if (merge([record])) lastPage = index;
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
        if (asura && !location.search.includes('neobrutal-library') && /^(?:|\/(?:comics|browse(?:\/comics)?))$/.test(path)) {
            const backup = document.createElement('button');
            backup.textContent = 'Import backup';
            backup.addEventListener('click', openBackup);
            slot.append(backup);
        }
        if (series) {
            const title = document.querySelector('h1');
            const button = document.createElement('button');
            const existing = () => load().find(item => item.key === series[1]);
            const lists = document.createElement('select');
            lists.setAttribute('aria-label', 'Save to reading list');
            function update() {
                const item = existing();
                lists.replaceChildren();
                for (const name of new Set(['Currently Reading', 'Plan to Read', 'Completed', ...load().flatMap(row => row.categories)])) lists.add(new Option(name, name));
                lists.value = item?.categories[0] || 'Currently Reading';
                button.textContent = item?.favorite ? 'Saved to library' : 'Save to library';
            }
            try { update(); } catch { reportError(); }
            button.addEventListener('click', () => {
                let records;
                try { records = load(); } catch { reportError(); return; }
                const item = records.find(row => row.key === series[1]) || entry(series[1]);
                item.title = title?.textContent.trim() || item.title;
                item.favorite = !item.favorite;
                item.categories = item.favorite ? [lists.value] : [];
                const cover = document.querySelector('meta[property="og:image"]')?.content;
                if (cover && /^https?:/i.test(cover)) item.cover = cover;
                if (item.favorite) item.addedAt ||= Date.now();
                if (save([...records.filter(row => row.key !== item.key), item].filter(row => row.favorite || row.chapters.length))) update();
            });
            lists.addEventListener('change', () => {
                let records;
                try { records = load(); } catch { reportError(); return; }
                const item = records.find(record => record.key === series[1] && record.favorite);
                if (item) { item.categories = [lists.value]; if (!save(records)) update(); }
            });
            (title?.parentElement || slot).append(lists, button);
            return update;
        }
    }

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

    const mount = () => {
        if (window.top !== window.self || !document.body) return;
        mountReadingImport('demonicscans');
        if (location.hash?.startsWith('#neobrutal-page=')) resumeImportedPage('demonicscans');
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
    else mount();
})();
// END GENERATED READING IMPORT

(function boot() {
    'use strict';
    // never run inside frames, except our own background reader frame
    if (window.top !== window.self && window.name !== 'md-bg-frame') return;

    // Pre-emptively satisfy demonicscans:reader-membership checks to abort popup logic
    try {
        if (typeof document !== 'undefined') {
            document.cookie = 'reader_membership_seen=1; path=/; max-age=31536000; SameSite=Lax' + (typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '');
        }
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('demonicscans:reader-membership:last-shown', String(Date.now()));
        }
    } catch (_) {}

    function neutralizeReaderMembership() {
        const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
        try { win.__pubadxTagInit = true; } catch (_) {}
        try { window.__pubadxTagInit = true; } catch (_) {}

        try {
            if (win.localStorage) {
                win.localStorage.setItem('demonicscans:reader-membership:last-shown', String(Date.now()));
            }
        } catch (_) {}

        const patchDialog = (targetWin) => {
            if (!targetWin || typeof targetWin.HTMLDialogElement === 'undefined') return;
            const proto = targetWin.HTMLDialogElement.prototype;
            if (!proto || !proto.showModal || proto.showModal.__mdPatched) return;
            const origShowModal = proto.showModal;
            const patchedShowModal = function() {
                const isPromo = this.id === 'subpanel' ||
                    this.classList.contains('reader-membership-promo') ||
                    (this.matches && this.matches('#subpanel, .reader-membership-promo, dialog.reader-membership-promo, [class*="membership" i]'));
                if (isPromo) {
                    if (this.open && typeof this.close === 'function') {
                        try { this.close(); } catch (_) {}
                    }
                    try { this.remove(); } catch (_) {}
                    if (typeof document !== 'undefined' && document.documentElement) {
                        document.documentElement.classList.remove('reader-membership-open');
                        document.documentElement.style.overflow = 'auto';
                    }
                    return;
                }
                return origShowModal.apply(this, arguments);
            };
            patchedShowModal.__mdPatched = true;
            try {
                proto.showModal = patchedShowModal;
            } catch (_) {}
        };

        patchDialog(win);
        if (win !== window) patchDialog(window);
    }
    neutralizeReaderMembership();

    // Neutralize jQuery owlCarousel so it doesn't wrap cards in .owl-stage-outer
    function neutralizeOwl() {
        const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
        const stub = function() { return this; };
        stub.Constructor = function() {};
        const lockJq = (jq) => {
            if (!jq || !jq.fn) return;
            try {
                Object.defineProperty(jq.fn, 'owlCarousel', {
                    configurable: true,
                    enumerable: true,
                    get: () => stub,
                    set: () => {}
                });
            } catch (_) {
                try { jq.fn.owlCarousel = stub; } catch (__) {}
            }
        };
        if (win.jQuery) lockJq(win.jQuery);
        if (win.$) lockJq(win.$);
        if (window.jQuery && window.jQuery !== win.jQuery) lockJq(window.jQuery);
        if (window.$ && window.$ !== win.$) lockJq(window.$);
        let _jq = win.jQuery;
        try {
            Object.defineProperty(win, 'jQuery', {
                configurable: true,
                enumerable: true,
                get: () => _jq,
                set: (v) => { _jq = v; lockJq(v); }
            });
        } catch (_) {}
        let _dollar = win.$;
        try {
            Object.defineProperty(win, '$', {
                configurable: true,
                enumerable: true,
                get: () => _dollar,
                set: (v) => { _dollar = v; lockJq(v); }
            });
        } catch (_) {}
    }
    neutralizeOwl();

    // At document-start <html> may not exist yet: wait for it, then run again.
    if (!document.documentElement) {
        const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); boot(); } });
        mo.observe(document, { childList: true });
        return;
    }

    /* ====================================================================
     *  CONFIG
     * ==================================================================== */
    const CONFIG = {
        maxWidth: 1280,        // content column width (px)
        collapseGaps: true,    // hide big empty blocks (dead ad slots etc.)
        arrows: true,          // ‹ › buttons on carousels
        backToTop: true,       // floating ↑ button (the reader has its own in the dock)
        fullTitles: true,      // "Some Long Titl..." -> full title (from the link's title attribute)
        compactViews: true,    // 10392424 -> 10.4M
        heroAutoplay: true, heroSpeed: 22, heroStepMs: 4500,
        hideAccountUi: true,   // series page: hide Bookmark + Rate (both need an account)
        hideSeoBlurb: true,    // series page: hide the "X is a Manga/Manhwa in english language..." boilerplate
        reader: {
            baseWidth: 800,    // px width of a page at 100% zoom
            zoomSteps: [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2],
            concurrency: 4,    // parallel image downloads for the .cbz
        },
        debug: false,          // log what the layout organiser detects
        topComments: true,         // DemonicScans comments: switch to "Top" automatically
        maxCommentWords: 3,        // hide comments with this many words or fewer
        keepImageComments: true,   // true = keep GIF/image-only comments
        readerDockOnTap: true,     // reader dock stays hidden until you tap the page (comic + novel readers, both sites)
        dockHideOnScroll: true,    // tuck it away again after scrolling down this far
        dockScrollPx: 150,
        readerHeaderAutoHide: true, // header slides away while reading down, returns on scroll up
        themeDefault: 'light'      // 'light' | 'dark' | 'system' : used until you press the switch (then your choice is remembered)
    };

    const FONT_URL =
        'https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,500..900' +
        '&family=JetBrains+Mono:wght@500;700;800&display=swap';

    /* ====================================================================
     *  POPUNDER KILLER (DemonicScans only)
     *  The site's inline ExoClick code hooks every click: it opens the page you clicked in a
     *  new tab and sends the current tab to the ad. Pin its global to an inert stub, in the PAGE's
     *  JS world (this script is sandboxed because it uses GM_ grants).
     * ==================================================================== */
    try {
        const s = document.createElement('script');
        s.textContent = '(' + function () {
            const noop = function () {};
            const dummy = {
                version: 12, config: {}, methods: {}, open_count: 0,
                init: noop, preparePop: noop, addEvent: noop, loadHosted: noop, buildUrl: noop, setAsOpened: noop,
                shouldShow: function () { return false; }, venorShouldShow: function () { return false; },
            };
            try { Object.defineProperty(window, 'popMagic', { configurable: false, get: function () { return dummy; }, set: noop }); } catch (e) {}
            try { Object.defineProperty(window, 'msgJsPop101', { configurable: false, get: function () { return undefined; }, set: noop }); } catch (e) {}
            // Reader membership & PubAdX pre-emption in page context
            try { window.__pubadxTagInit = true; } catch (e) {}
            try {
                document.cookie = 'reader_membership_seen=1; path=/; max-age=31536000; SameSite=Lax' + (typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '');
                if (window.localStorage) window.localStorage.setItem('demonicscans:reader-membership:last-shown', String(Date.now()));
            } catch (e) {}
            if (typeof HTMLDialogElement !== 'undefined' && HTMLDialogElement.prototype && HTMLDialogElement.prototype.showModal) {
                const origShow = HTMLDialogElement.prototype.showModal;
                HTMLDialogElement.prototype.showModal = function () {
                    if (this.id === 'subpanel' || this.classList.contains('reader-membership-promo') || (this.matches && this.matches('#subpanel, .reader-membership-promo, dialog.reader-membership-promo, [class*="membership" i]'))) {
                        if (this.open && typeof this.close === 'function') { try { this.close(); } catch (_) {} }
                        try { this.remove(); } catch (_) {}
                        if (document.documentElement) {
                            document.documentElement.classList.remove('reader-membership-open');
                            document.documentElement.style.overflow = 'auto';
                        }
                        return;
                    }
                    return origShow.apply(this, arguments);
                };
            }
            // backstop: refuse click-type listeners whose code mentions the ad network
            const BAD = /popMagic|msgJsPop|pemsrv|magsrv|exoclick|exosrv|exdynsrv/i;
            const EV = /^(click|auxclick|mousedown|mouseup|pointerdown|pointerup|touchstart|touchend)$/;
            const ael = EventTarget.prototype.addEventListener;
            EventTarget.prototype.addEventListener = function (type, fn, opts) {
                try { if (EV.test(type) && typeof fn === 'function' && BAD.test(Function.prototype.toString.call(fn))) return; } catch (e) {}
                return ael.call(this, type, fn, opts);
            };
        } + ')();';
        document.documentElement.appendChild(s);
        s.remove();
    } catch (e) { /* ignore */ }

    const root = document.documentElement;
    const $ = (s, r = document) => r.querySelector(s);
    const $$ = (s, r = document) => [...r.querySelectorAll(s)];
    const store = {
        get(k, d) { try { const v = localStorage.getItem('md.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
        set(k, v) { try { localStorage.setItem('md.' + k, JSON.stringify(v)); } catch (e) { /* private mode etc. */ } },
    };

    /* ====================================================================
     *  PAGE TYPE   (set immediately so the CSS can key off it before the DOM exists)
     * ==================================================================== */
    // theme (dark / light): set before first paint so there is no flash
    root.dataset.mdTheme = (() => {
        const saved = store.get('theme', null);
        if (saved === 'dark' || saved === 'light') return saved;
        if (CONFIG.themeDefault === 'dark') return 'dark';
        if (CONFIG.themeDefault === 'system') { try { return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch (e) { /* fall through */ } }
        return 'light';
    })();

    function detectMode() {
        const p = location.pathname.toLowerCase();
        if (/^\/novel\//.test(p) || /^\/reader\/novel\//.test(p) || /nvupdates/.test(p) || (/chaptered\.php$/.test(p) && /[?&]novel=/.test(location.search))) return 'novels';
        return 'comics';
    }
    const isNovelChapter = () =>
        (/^\/reader\/novel\//i.test(location.pathname) && /\/chapter\//i.test(location.pathname)) ||
        (/chaptered\.php$/i.test(location.pathname) && /[?&]novel=/.test(location.search));

    function detectPage() {
        const p = location.pathname.toLowerCase();
        if (/chaptered\.php$|reader\.php$|\/chapter\//i.test(p)) return 'chapter';
        if (/^\/(manga|title|novel)\//.test(p)) return 'overview';
        if (/translationlist\.php$/.test(p)) return 'translations';
        return 'list';
    }
    const PAGE = () => root.dataset.mdPage || 'list';
    root.dataset.mdPage = detectPage();
    root.dataset.mdMode = detectMode();

    function refinePage() {
        let p = PAGE();
        if ($('#manga-info-container')) p = 'overview';
        else if ($('img.imgholder') || $('.chapter-info .chapters-nav')) p = 'chapter';
        if (p !== PAGE()) root.dataset.mdPage = p;
    }

    /* ====================================================================
     *  STYLES
     * ==================================================================== */
    const OV = 'html[data-md-page="overview"]';
    const CP = 'html[data-md-page="chapter"]';

    /* =====================================================================
       NOVEL MODE + MODE TOGGLE + NOVEL READER   (shared by both sites)
       ===================================================================== */
    const sharedCss = `
        /* ----- novel mode: elevated Literary Editorial Neobrutalism (parchment light / midnight library dark) ----- */
        html[data-md-mode="novels"] {
            --bg: #f4efe6; --page-bg: #f4efe6; --card: #fffdf8; --card-a: rgba(255,253,248,.97);
            --cream: #ece5d8; --soft: #e4dac9; --grid: rgba(58,44,24,.055);
            --ink: #1e1915; --muted: #6b5e52; --yellow: #d4a84f; --lime: #2e8b7d; --pink: #c95d78; --blue: #4a6fa5;
            --r: 10px; --bw: 2.5px; --sh: 4px 4px 0 var(--bd); --sh-sm: 2px 2px 0 var(--bd); --sh-hover: 6px 6px 0 var(--bd);
        }
        html[data-md-mode="novels"]:not([data-md-nr]) body {
            background:
                repeating-linear-gradient(to bottom, transparent 0 31px, var(--grid) 31px 32px),
                var(--page-bg) !important;
        }
        html[data-md-mode="novels"] :is(h1, h2, h3, .big-fat-titles, .section-title):not(#md-np *):not(.md-modal *) {
            font-family: 'Lora', Georgia, serif !important;
        }
        html[data-md-mode="novels"] body > nav {
            border-bottom: 3px solid var(--lime) !important;
        }
        html[data-md-mode="novels"] .updates-element {
            border-left: 5px solid var(--lime) !important;
            border-radius: 10px !important;
        }
        html[data-md-mode="novels"] .updates-element .thumb img {
            border-radius: 8px !important;
            outline: 1px solid oklch(0 0 0 / 0.1); outline-offset: -1px;
        }
        html[data-md-theme="dark"][data-md-mode="novels"] .updates-element .thumb img {
            outline-color: oklch(1 0 0 / 0.1);
        }

        /* Synthesized Literary Novel Overview Page (#md-novel-ov) */
        #md-nov-nav {
            position: sticky; top: 0; z-index: 90;
            display: flex; align-items: center; justify-content: space-between; gap: 12px;
            padding: 10px 20px; background: var(--card); color: var(--ink);
            border-bottom: 3px solid var(--lime); box-shadow: 0 3px 0 var(--bd);
            font-family: 'DM Sans', sans-serif;
        }
        #md-nov-nav .md-nn-left, #md-nov-nav .md-nn-right { display: flex; align-items: center; gap: 8px; }
        #md-nov-nav .md-nn-brand {
            font: 800 15px/1 'Lora', Georgia, serif; letter-spacing: .01em; color: var(--ink);
            display: inline-flex; align-items: center; gap: 8px;
        }
        #md-nov-nav .md-nn-pill {
            padding: 2px 8px; border-radius: 6px; border: 1.5px solid var(--bd);
            background: var(--lime); color: #fff; font: 800 10px/1.4 'JetBrains Mono', monospace;
            text-transform: uppercase; letter-spacing: .08em;
        }
        #md-nov-nav a.md-nn-btn, #md-nov-nav button.md-nn-btn {
            display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 12px;
            border-radius: 8px; border: 2px solid var(--bd); background: var(--cream); color: var(--ink) !important;
            box-shadow: var(--sh-sm); text-decoration: none !important; cursor: pointer;
            font: 800 12px/1 'DM Sans', sans-serif; text-transform: uppercase; letter-spacing: .04em;
            transition: transform .12s ease, background-color .14s ease;
        }
        #md-nov-nav a.md-nn-btn:hover, #md-nov-nav button.md-nn-btn:hover { background: var(--yellow); color: #000 !important; }
        #md-nov-nav a.md-nn-btn:active, #md-nov-nav button.md-nn-btn:active { transform: scale(0.96); }
        #md-novel-ov {
            width: min(1160px, 94vw); margin: 28px auto 64px;
            display: grid; grid-template-columns: minmax(210px, 270px) minmax(0, 1fr); gap: 24px; align-items: start;
            font-family: 'DM Sans', sans-serif; color: var(--ink);
        }
        #md-novel-ov .md-nov-left {
            position: sticky; top: 76px; display: flex; flex-direction: column; gap: 10px;
        }
        #md-novel-ov .md-nov-cover {
            width: 100%; aspect-ratio: 2 / 3; border-radius: 12px; overflow: hidden;
            border: var(--bw) solid var(--bd); border-left: 6px solid var(--lime);
            box-shadow: var(--sh); background: var(--soft); position: relative;
            display: grid; place-items: center;
        }
        #md-novel-ov .md-nov-cover img {
            width: 100%; height: 100%; object-fit: cover; display: block;
            outline: 1px solid oklch(0 0 0 / 0.1); outline-offset: -1px;
        }
        html[data-md-theme="dark"] #md-novel-ov .md-nov-cover img { outline-color: oklch(1 0 0 / 0.1); }
        #md-novel-ov .md-nov-monogram {
            font: 900 44px/1 'Lora', Georgia, serif; color: var(--muted); opacity: .6;
        }
        #md-novel-ov .md-nov-cta {
            display: flex; align-items: center; justify-content: center; gap: 8px;
            width: 100%; min-height: 44px; padding: 10px 14px; box-sizing: border-box;
            border: var(--bw) solid var(--bd); border-radius: 10px; box-shadow: var(--sh-sm);
            font: 800 13px/1.2 'DM Sans', sans-serif; text-transform: uppercase; letter-spacing: .05em;
            text-decoration: none !important; cursor: pointer;
            background: var(--card) !important; color: var(--ink) !important;
            transition: transform .12s ease, box-shadow .12s ease, background-color .14s ease;
        }
        #md-novel-ov .md-nov-cta.primary { background: var(--lime); color: #fff !important; }
        #md-novel-ov .md-nov-cta.secondary { background: var(--yellow); color: #fff !important; }
        #md-novel-ov .md-nov-cta.is-saved { background: var(--pink); color: #fff !important; }
        #md-novel-ov .md-nov-cta[aria-disabled="true"] { opacity: .45; pointer-events: none; }
        #md-novel-ov .md-nov-cta:hover { transform: translate(-1px, -1px); box-shadow: 3px 3px 0 var(--bd); }
        #md-novel-ov .md-nov-cta:active { transform: scale(0.96); }
        #md-novel-ov .md-nov-stats { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
        #md-novel-ov .md-nov-stat {
            padding: 10px 10px; border-radius: 10px; border: 2px solid var(--bd);
            background: var(--card); box-shadow: var(--sh-sm); text-align: center;
        }
        #md-novel-ov .md-nov-stat small {
            display: block; font: 700 10px/1.2 'JetBrains Mono', monospace;
            text-transform: uppercase; letter-spacing: .08em; color: var(--muted); margin-bottom: 4px;
        }
        #md-novel-ov .md-nov-stat b {
            font: 800 13.5px/1.2 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums; color: var(--ink);
        }
        #md-novel-ov .md-nov-right { display: flex; flex-direction: column; gap: 20px; min-width: 0; }
        #md-novel-ov .md-nov-card {
            background: var(--card); border: var(--bw) solid var(--bd); border-radius: 14px;
            box-shadow: var(--sh); padding: 24px 26px;
        }
        #md-novel-ov .md-nov-kicker {
            display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; margin-bottom: 10px;
            border-radius: 6px; border: 1.5px solid var(--bd); background: var(--cream);
            font: 800 10.5px/1.3 'JetBrains Mono', monospace; text-transform: uppercase; letter-spacing: .08em; color: var(--muted);
        }
        #md-novel-ov h1 {
            margin: 0 0 14px; font: 900 clamp(24px, 3vw, 36px)/1.15 'Lora', Georgia, serif;
            letter-spacing: -.015em; color: var(--ink);
        }
        #md-novel-ov .md-nov-excerpt {
            font: 400 15.5px/1.75 'Lora', Georgia, serif; color: var(--ink); opacity: .92;
            max-width: 72ch; margin: 0;
        }
        #md-novel-ov .md-nov-excerpt p { margin: 0 0 10px; }
        #md-novel-ov .md-nov-excerpt p:last-child { margin-bottom: 0; }
        #md-novel-ov .md-nov-ch-head {
            display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
            margin-bottom: 14px;
        }
        #md-novel-ov .md-nov-ch-head h2 {
            margin: 0; font: 900 20px/1.2 'Lora', Georgia, serif; color: var(--ink);
        }
        #md-novel-ov .md-nov-ch-tools { display: flex; align-items: center; gap: 8px; flex: 1 1 240px; justify-content: flex-end; }
        #md-novel-ov .md-nov-ch-tools input {
            flex: 1 1 180px; max-width: 280px; height: 36px; padding: 0 12px;
            border-radius: 8px; border: 2px solid var(--bd); background: var(--cream); color: var(--ink);
            font: 700 13px/1 'DM Sans', sans-serif;
        }
        #md-novel-ov .md-nov-ch-tools button {
            height: 36px; padding: 0 12px; border-radius: 8px; border: 2px solid var(--bd);
            background: var(--cream); color: var(--ink); box-shadow: var(--sh-sm); cursor: pointer;
            font: 800 12px/1 'JetBrains Mono', monospace; text-transform: uppercase;
        }
        #md-novel-ov .md-nov-ch-grid {
            display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
            gap: 8px 10px; max-height: 580px; overflow-y: auto; padding: 2px 4px 4px 2px;
        }
        #md-novel-ov .md-nov-ch-item {
            display: flex; align-items: center; justify-content: space-between; gap: 8px;
            padding: 9px 12px; border-radius: 8px; border: 2px solid var(--bd);
            background: var(--cream); color: var(--ink) !important; box-shadow: var(--sh-sm);
            text-decoration: none !important; font: 700 13px/1.3 'DM Sans', sans-serif;
            transition: transform .12s ease, background-color .14s ease;
        }
        #md-novel-ov .md-nov-ch-item:hover { background: var(--yellow); color: #000 !important; transform: translate(-1px, -1px); }
        #md-novel-ov .md-nov-ch-item span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        #md-novel-ov .md-nov-loader {
            display: inline-flex; align-items: center; gap: 10px; padding: 14px 4px;
            font: 700 13px/1.3 'JetBrains Mono', monospace; color: var(--muted);
        }
        #md-novel-ov .md-nov-spin {
            width: 16px; height: 16px; border-radius: 50%;
            border: 2.5px solid var(--muted); border-top-color: var(--lime);
            animation: mdSpin .75s linear infinite;
        }
        @keyframes mdSpin { to { transform: rotate(360deg); } }
        @media (max-width: 760px) {
            #md-nov-nav { padding: 8px 12px; gap: 8px; }
            #md-nov-nav .md-nn-brand { font-size: 13.5px; }
            #md-nov-nav a.md-nn-btn span { display: none; }
            #md-nov-nav a.md-nn-btn { width: 38px; height: 38px; padding: 0; justify-content: center; }
            #md-novel-ov { grid-template-columns: 1fr; width: calc(100% - 24px); margin: 16px auto 40px; gap: 16px; }
            #md-novel-ov .md-nov-left {
                position: static; display: grid;
                grid-template-columns: 136px minmax(0, 1fr);
                grid-template-rows: auto auto auto;
                gap: 8px 12px; align-items: start;
            }
            #md-novel-ov .md-nov-cover { grid-column: 1; grid-row: 1 / span 3; width: 100%; max-width: none; margin: 0; }
            #md-novel-ov #md-nov-first { grid-column: 2; grid-row: 1; min-height: 40px; font-size: 12px; padding: 8px 10px; }
            #md-novel-ov #md-nov-latest { grid-column: 2; grid-row: 2; min-height: 40px; font-size: 12px; padding: 8px 10px; }
            #md-novel-ov #md-nov-lib-btn { grid-column: 2; grid-row: 3; min-height: 40px; font-size: 12px; padding: 8px 10px; }
            #md-novel-ov .md-nov-stats { grid-column: 1 / -1; margin-top: 2px; }
            #md-novel-ov .md-nov-card { padding: 16px 15px; border-radius: 12px; }
            #md-novel-ov .md-nov-ch-tools { width: 100%; }
            #md-novel-ov .md-nov-ch-tools input { max-width: none; }
            #md-novel-ov .md-nov-ch-grid { grid-template-columns: 1fr; max-height: 480px; }
            #md-novel-ov .md-nov-ch-item { min-height: 42px; }
        }

        /* ----- locked-chapter countdown + prompt ----- */
        a[data-md-locked] { background: repeating-linear-gradient(135deg, var(--card) 0 10px, var(--soft) 10px 20px) !important; cursor: not-allowed !important; }
        a[data-md-locked] > :is(div.text-right, div[class*="flex-shrink-0"]:not(.md-cd)):last-of-type { display: none !important; }
        a[data-md-locked] .md-cd {
            display: inline-flex; align-items: center; gap: 6px; flex: none; margin-left: 10px; padding: 3px 9px;
            background: var(--yellow, var(--yellow)); color: var(--ink); border: 2px solid var(--bd); border-radius: 999px; box-shadow: 2px 2px 0 var(--bd);
            font: 800 12.5px/1.4 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums; white-space: nowrap;
        }
        a[data-md-locked] .md-cd svg { width: 13px; height: 13px; }
        #md-lock { position: fixed; inset: 0; z-index: 300; display: grid; place-items: center; padding: 16px; background: rgba(17,17,17,.55); }
        .md-lock-card {
            width: min(380px, 100%); padding: 22px 22px 20px; text-align: center; background: var(--card); color: var(--ink);
            border: 3px solid var(--bd); border-radius: 14px; box-shadow: 7px 7px 0 var(--bd); font: 600 14px/1.4 'DM Sans', sans-serif;
        }
        .md-lock-ic { display: inline-grid; place-items: center; width: 54px; height: 54px; margin-bottom: 8px; background: var(--yellow); border: 3px solid var(--bd); border-radius: 12px; }
        .md-lock-ic svg { width: 28px; height: 28px; }
        .md-lock-card h3 { margin: 0 0 6px; font: 900 20px 'DM Sans', sans-serif; text-transform: uppercase; color: var(--ink) !important; }
        .md-lock-card p { margin: 4px 0; color: var(--muted) !important; }
        .md-lock-t { margin: 8px 0; font: 800 44px/1.1 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums; color: var(--ink); }
        .md-lock-card :is(button, a.md-lock-go) {
            display: inline-flex; align-items: center; justify-content: center; min-height: 42px; margin-top: 12px; padding: 0 20px;
            background: var(--lime) !important; color: var(--ink) !important; border: 3px solid var(--bd) !important; border-radius: 10px !important; box-shadow: 3px 3px 0 var(--bd) !important;
            font: 900 14px 'DM Sans', sans-serif !important; text-transform: uppercase; cursor: pointer; text-decoration: none !important;
        }
        .md-lock-card .md-lock-go { margin-right: 8px; background: var(--yellow) !important; }
        /* ----- novel .epub bar ----- */
        #md-epub-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 0 0 12px; }
        #md-epub {
            --p: 0%; min-height: 44px; padding: 0 18px !important; background: var(--lime) !important; color: var(--ink) !important;
            border: 3px solid var(--bd) !important; border-radius: 3px !important; box-shadow: -4px 4px 0 var(--bd) !important;
            font: 900 14px 'DM Sans', sans-serif !important; text-transform: uppercase; letter-spacing: .04em; cursor: pointer;
        }
        #md-epub[data-state="busy"] { background: linear-gradient(90deg, var(--lime) var(--p), var(--card) var(--p)) !important; }
        #md-epub:disabled { opacity: .5; cursor: not-allowed; }
        .md-epub-note { font: 700 12px 'JetBrains Mono', monospace; color: var(--muted); }
        @media (max-width: 760px) { #md-epub { width: 100%; } }

        /* ----- the big comic <-> novel switch (FAB on phones) ----- */
        #md-mode {
            position: fixed; z-index: 115; left: 18px; bottom: 18px; display: flex; align-items: center; gap: 12px;
            padding: 12px 22px 12px 14px; color: var(--ink) !important; background: var(--yellow); border: 3px solid var(--bd); border-radius: 14px;
            box-shadow: 6px 6px 0 var(--bd); font-family: 'DM Sans', sans-serif; text-transform: uppercase; text-decoration: none !important;
            transition: transform .12s, box-shadow .12s; -webkit-tap-highlight-color: transparent;
        }
        #md-mode[data-to="novels"] { background: var(--novel-ac); }
        #md-mode:hover { transform: translate(3px, 3px); box-shadow: 3px 3px 0 var(--bd); }
        #md-mode:active { transform: translate(6px, 6px); box-shadow: 0 0 0 var(--bd); }
        #md-mode.hide { transform: translateY(calc(100% + 40px)); }
        #md-mode svg { width: 30px; height: 30px; stroke-width: 2.2; flex: none; }
        #md-mode .md-mode-t { display: block; line-height: 1; }
        #md-mode small { display: block; margin-bottom: 4px; font: 700 10.5px 'JetBrains Mono', monospace; letter-spacing: .16em; opacity: .75; }
        #md-mode b { display: block; font-weight: 900; font-size: 26px; letter-spacing: .02em; }
        html:is([data-md-page="chapter"], [data-md-page="nchapter"]) #md-mode { display: none !important; }

        /* ----- novel reader: formatting is driven by CSS variables set from the panel ----- */
        html[data-md-nr][data-md-nr], html[data-md-nr][data-md-nr] body {
            background: var(--nr-bg) !important; background-image: none !important; color: var(--nr-fg) !important;
            overflow-x: hidden !important; max-width: 100vw !important;
        }
        html[data-md-nr] [data-md-nanc][data-md-nanc] {
            background: transparent !important; background-image: none !important; box-shadow: none !important;
            border: 0 !important; width: 100% !important; max-width: 100% !important;
            margin-inline: 0 !important; padding-inline: 0 !important; box-sizing: border-box !important;
        }
        html[data-md-nr] [data-md-ntext][data-md-ntext][data-md-ntext] {
            box-sizing: border-box !important;
            max-width: min(var(--nr-w), 100vw) !important; width: 100% !important; margin-inline: auto !important;
            padding: 68px 20px 88px !important;
            font-family: var(--nr-ff) !important; font-size: var(--nr-fs) !important; line-height: var(--nr-lh) !important;
            letter-spacing: var(--nr-ls) !important; text-align: var(--nr-ta) !important; color: var(--nr-fg) !important;
            -webkit-user-select: text !important; user-select: text !important; -webkit-touch-callout: default !important;
            background: transparent !important; border: 0 !important; box-shadow: none !important;
            hyphens: auto; -webkit-hyphens: auto; overflow-wrap: break-word; overflow-x: hidden !important;
        }
        html[data-md-nr] [data-md-ntext][data-md-ntext][data-md-ntext] * {
            color: inherit !important; font-family: inherit !important; line-height: inherit !important; letter-spacing: inherit !important;
            -webkit-user-select: text !important; user-select: text !important; text-shadow: none !important;
        }
        html[data-md-nr] [data-md-ntext][data-md-ntext][data-md-ntext] :is(p, .md-npara) {
            font-size: inherit !important; margin: 0 0 var(--nr-ps) !important; text-indent: var(--nr-ti); text-align: inherit !important;
        }
        html[data-md-nr] [data-md-ntext][data-md-ntext][data-md-ntext] :is(h1, h2, h3) { font-size: 1.15em !important; font-weight: 800 !important; margin: 0 0 .5em !important; text-indent: 0; text-align: left !important; }
        html[data-md-nr] [data-md-ntext][data-md-ntext][data-md-ntext] [class*="bg-"], html[data-md-nr] [data-md-ntext][data-md-ntext][data-md-ntext] button {
            background: transparent !important; border: 2px solid currentColor !important; border-radius: var(--r) !important; box-shadow: none !important;
        }
        html[data-md-nr] [data-md-ntext][data-md-ntext][data-md-ntext] :is(.h-px, [class*="h-px"]) { background: currentColor !important; opacity: .35; }
        html[data-md-nr][data-md-nsep="off"] [data-md-ntext] [role="separator"] { display: none !important; }
        html[data-md-nr] #comments-section, html[data-md-nr] #cw-comments { text-align: left; }

        /* reading panel */
        #md-np {
            position: fixed; z-index: 125; left: 50%; bottom: 76px; transform: translateX(-50%); display: none;
            width: min(470px, calc(100vw - 20px)); max-height: min(72vh, 600px); overflow: auto; overscroll-behavior: contain;
            padding: 14px 16px 16px; background: var(--card); color: var(--ink); border: 3px solid var(--bd); border-radius: 14px; box-shadow: 6px 6px 0 var(--bd);
            font: 700 13px/1.3 'DM Sans', sans-serif; text-align: left;
        }
        #md-np.open { display: block; }
        #md-np .np-h { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; font: 900 15px 'DM Sans', sans-serif; text-transform: uppercase; letter-spacing: .05em; }
        #md-np .np-r { display: grid; grid-template-columns: 76px 1fr auto; align-items: center; gap: 10px; margin: 12px 0 0; }
        #md-np .np-r > span:first-child { font: 800 11px 'JetBrains Mono', monospace; text-transform: uppercase; letter-spacing: .08em; }
        #md-np .np-r > :nth-child(2):not(input) { grid-column: 2 / 4; }
        #md-np output { min-width: 46px; text-align: right; font: 800 12px 'JetBrains Mono', monospace; }
        #md-np .np-ch, #md-np .np-sw { display: flex; flex-wrap: wrap; gap: 6px; }
        #md-np button {
            display: inline-flex; align-items: center; justify-content: center; min-height: 34px; padding: 4px 11px !important; margin: 0;
            background: var(--card) !important; color: var(--ink) !important; border: 2px solid var(--bd) !important; border-radius: 8px !important; box-shadow: 2px 2px 0 var(--bd) !important;
            font: 800 12.5px 'DM Sans', sans-serif !important; text-transform: none !important; letter-spacing: 0 !important; cursor: pointer;
        }
        #md-np button[aria-pressed="true"] { background: var(--lime) !important; transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--bd) !important; }
        #md-np button:active { transform: translate(2px, 2px); box-shadow: 0 0 0 var(--bd) !important; }
        #md-np .np-sw button { width: 46px; height: 38px; padding: 0 !important; background: var(--sb) !important; color: var(--sf) !important; font: 800 15px 'Lora', serif !important; }
        #md-np .np-sw button[aria-pressed="true"] { outline: 3px solid var(--ink); outline-offset: 2px; background: var(--sb) !important; }
        #md-np input[type="range"] {
            -webkit-appearance: none; appearance: none; width: 100%; height: 22px; margin: 0; padding: 0 !important; background: transparent !important; border: 0 !important; box-shadow: none !important; accent-color: var(--ink);
        }
        #md-np input[type="range"]::-webkit-slider-runnable-track { height: 8px; background: var(--ink); border-radius: 4px; }
        #md-np input[type="range"]::-moz-range-track { height: 8px; background: var(--ink); border-radius: 4px; }
        #md-np input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 22px; height: 22px; margin-top: -7px; background: var(--yellow); border: 3px solid var(--bd); border-radius: 6px; }
        #md-np input[type="range"]::-moz-range-thumb { width: 16px; height: 16px; background: var(--yellow); border: 3px solid var(--bd); border-radius: 6px; }
        #md-dock [data-act="auto"][data-on="1"] { background: var(--lime) !important; }

        @media (max-width: 760px) {
            #md-mode {
                left: auto; right: 14px; bottom: calc(16px + env(safe-area-inset-bottom)); width: 66px; height: 66px; padding: 0;
                flex-direction: column; justify-content: center; gap: 2px; border-radius: 50%; box-shadow: 4px 4px 0 var(--bd);
            }
            #md-mode svg { width: 26px; height: 26px; }
            #md-mode small { display: none; }
            #md-mode b { font-size: 9.5px; letter-spacing: .06em; }
            #md-top, #scroll-top-btn { bottom: calc(96px + env(safe-area-inset-bottom)) !important; right: 20px !important; }
            #md-np { left: 0; right: 0; bottom: 0; width: 100%; transform: none; max-height: 62vh; border-radius: 16px 16px 0 0; border-inline-width: 0; border-bottom-width: 0; box-shadow: 0 -6px 0 var(--bd); padding-bottom: calc(16px + env(safe-area-inset-bottom)); }
            #md-np .np-r { grid-template-columns: 62px 1fr auto; }
            #md-dock { display: grid !important; grid-template-columns: repeat(7, 1fr) !important; gap: 5px !important; padding: 6px !important; left: 8px !important; right: 8px !important; transform: none !important; max-width: none !important; bottom: calc(8px + env(safe-area-inset-bottom)) !important; }
            #md-dock.hide { transform: translateY(calc(100% + 28px)) !important; }
            #md-dock button { height: 42px !important; min-width: 0 !important; width: 100% !important; padding: 0 2px !important; border-radius: 9px !important; }
            #md-dock .md-sep { display: none !important; }
            #md-dock .md-lbl { display: none !important; }
            #md-dock .md-dl { min-width: 0 !important; grid-column: span 2; }
            #md-dock .md-zoom { font-size: 11px !important; }
            #md-np { bottom: 0; }
            #md-toast { bottom: calc(72px + env(safe-area-inset-bottom)) !important; }
        }

        /* DemonicScans reader: nav is hidden while reading, comes back with the dock (tap the page) */
        html[data-md-page="chapter"] nav.navigation { transition: transform .22s ease, opacity .22s ease; }
        html[data-md-page="chapter"]:not(.md-chrome-on) nav.navigation { transform: translateY(-110%) !important; opacity: 0; pointer-events: none; }
        #md-dock .md-chap { max-width: 150px; min-width: 0; height: 36px; padding: 0 8px; font: 700 12px/1 inherit; color: var(--ink); background: var(--card); border: var(--bw) solid var(--bd); border-radius: var(--r); box-shadow: var(--sh-sm); cursor: pointer; }

        /* Netflix-style hero (layout only, tokens untouched) */
        #md-hero {
            position: relative;
            width: var(--col, min(1200px, 94vw));
            margin: 18px auto 20px;
            min-height: clamp(380px, 38vw, 500px);
            display: flex;
            align-items: center;
            justify-content: space-between;
            overflow: hidden;
            border: var(--bw) solid var(--bd);
            border-radius: var(--r);
            box-shadow: var(--sh);
            background: #ffffff;
            box-sizing: border-box;
            padding: clamp(24px, 4vw, 44px);
            gap: 24px;
        }
        #md-hero .md-hero-bg {
            position: absolute;
            inset: -20px;
            background-size: cover;
            background-position: center 25%;
            filter: blur(22px) saturate(1.7) brightness(0.78);
            opacity: 0.88;
            transform: scale(1.08);
            pointer-events: none;
            transition: opacity .35s ease;
        }
        #md-hero::after {
            content: "";
            position: absolute;
            inset: 0;
            background: linear-gradient(to top, rgba(255,255,255,.65) 0%, rgba(255,255,255,.1) 50%, transparent 100%),
                        linear-gradient(to right, rgba(255,255,255,.78) 0%, rgba(255,255,255,.18) 55%, transparent 100%);
            pointer-events: none;
        }
        #md-hero .md-hero-body {
            position: relative !important;
            z-index: 2 !important;
            max-width: min(580px, calc(100% - 470px)) !important;
            color: var(--ink, #111) !important;
            flex: 1 1 auto !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: flex-end !important;
            min-height: 320px !important;
        }
        #md-hero .md-hero-tag {
            display: inline-block !important;
            align-self: flex-start !important;
            padding: 4px 12px !important;
            margin-bottom: 12px !important;
            background: var(--yellow) !important;
            color: #000 !important;
            border: 2px solid #000 !important;
            border-radius: 7px !important;
            font: 800 11px/1 'JetBrains Mono', monospace !important;
            text-transform: uppercase !important;
            letter-spacing: .08em !important;
            box-shadow: 3px 3px 0 #000 !important;
        }
        #md-hero .md-hero-title {
            margin: 0 0 10px !important;
            padding: 0 !important;
            background: none !important;
            border: 0 !important;
            box-shadow: none !important;
            color: var(--ink, #111) !important;
            font: 900 clamp(20px, 3.2vw, 36px)/1.2 'DM Sans', sans-serif !important;
            text-transform: none !important;
            display: -webkit-box !important;
            -webkit-line-clamp: 2 !important;
            -webkit-box-orient: vertical !important;
            overflow: hidden !important;
            min-height: 2.4em !important;
            max-height: 2.4em !important;
            transition: opacity .25s ease, transform .25s ease !important;
        }
        #md-hero .md-hero-meta {
            display: flex !important;
            align-items: center !important;
            gap: 8px !important;
            margin: 0 0 16px !important;
            min-height: 26px !important;
            font: 700 12px/1 'JetBrains Mono', monospace !important;
            color: var(--ink, #111) !important;
        }
        #md-hero .md-hero-views {
            display: inline-flex !important;
            align-items: center !important;
            gap: 5px !important;
            padding: 4px 10px !important;
            background: rgba(255, 255, 255, 0.85) !important;
            border: 1.5px solid rgba(0, 0, 0, 0.25) !important;
            border-radius: 999px !important;
            color: #000 !important;
            font-size: 11.5px !important;
            box-shadow: 1.5px 1.5px 0 rgba(0,0,0,0.12) !important;
            backdrop-filter: blur(6px) !important;
        }
        #md-hero .md-hero-views svg {
            flex-shrink: 0 !important;
            display: inline-block !important;
        }
        #md-hero .md-hero-chapter {
            display: inline-flex !important;
            align-items: center !important;
            padding: 4px 10px !important;
            background: var(--yellow) !important;
            color: #000 !important;
            border: 1.5px solid #000 !important;
            border-radius: 999px !important;
            font-size: 11.5px !important;
            font-weight: 800 !important;
            box-shadow: 1.5px 1.5px 0 #000 !important;
        }
        #md-hero .md-hero-cta {
            display: flex !important;
            align-items: center !important;
            gap: 12px !important;
            flex-wrap: wrap !important;
            margin-bottom: 22px !important;
            position: relative !important;
            z-index: 5 !important;
        }
        #md-hero .md-hero-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 8px !important;
            padding: 10px 22px !important;
            min-height: 42px !important;
            box-sizing: border-box !important;
            border: var(--bw) solid #000 !important;
            border-radius: var(--r) !important;
            box-shadow: 3px 3px 0 #000 !important;
            font: 900 14px/1 'DM Sans', sans-serif !important;
            text-transform: uppercase !important;
            text-decoration: none !important;
            cursor: pointer !important;
            position: relative !important;
            z-index: 5 !important;
            transition: transform .15s ease, box-shadow .15s ease !important;
        }
        #md-hero .md-hero-play {
            background: var(--yellow) !important;
            color: #000 !important;
        }
        #md-hero .md-hero-more {
            background: #fff !important;
            color: #000 !important;
        }
        #md-hero .md-hero-btn:hover {
            transform: translate(-2px, -2px) !important;
            box-shadow: 5px 5px 0 #000 !important;
        }

        /* Series thumbnail carousel below buttons with falling progress bar */
        #md-hero .md-hero-thumbs {
            display: flex !important;
            flex-direction: row !important;
            flex-wrap: nowrap !important;
            align-items: center !important;
            gap: 10px !important;
            margin: 0 0 0 -18px !important;
            padding: 4px 28px 8px 24px !important; /* left padding holds the 20px edge fade, so the first thumb is never masked */
            overflow-x: auto !important;
            overflow-y: hidden !important;
            scrollbar-width: none !important;
            -webkit-overflow-scrolling: touch !important;
            max-width: calc(100% + 18px) !important;
            position: relative !important;
            z-index: 4 !important;
            mask-image: linear-gradient(to right, transparent 0%, black 20px, black calc(100% - 24px), transparent 100%);
            -webkit-mask-image: linear-gradient(to right, transparent 0%, black 20px, black calc(100% - 24px), transparent 100%);
        }
        #md-hero .md-hero-thumbs::-webkit-scrollbar { display: none !important; }
        #md-hero .md-hero-thumb {
            position: relative !important;
            flex: 0 0 46px !important;
            width: 46px !important;
            min-width: 46px !important;
            max-width: 46px !important;
            height: 68px !important;
            min-height: 68px !important;
            max-height: 68px !important;
            aspect-ratio: 2 / 3 !important;
            padding: 0 !important;
            margin: 0 !important;
            box-sizing: border-box !important;
            outline: none !important;
            border: 2px solid #000 !important;
            border-radius: 6px !important;
            overflow: hidden !important;
            cursor: pointer !important;
            background: #111 !important;
            box-shadow: 2px 2px 0 #000 !important;
            opacity: 0.65 !important;
            transition: transform .2s ease, opacity .2s ease, border-color .2s ease, box-shadow .2s ease !important;
        }
        #md-hero .md-hero-thumb:hover {
            opacity: 0.95 !important;
            transform: translateY(-2px) !important;
            box-shadow: 3px 3px 0 #000 !important;
        }
        #md-hero .md-hero-thumb.is-active {
            opacity: 1 !important;
            border-color: var(--yellow) !important;
            transform: translateY(-3px) scale(1.05) !important;
            box-shadow: 0 0 0 2px var(--yellow), 3px 3px 0 #000 !important;
        }
        #md-hero .md-hero-thumb img {
            display: block !important;
            position: absolute !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            object-fit: cover !important;
            pointer-events: none !important;
            border: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            margin: 0 !important;
            padding: 0 !important;
        }
        #md-hero .md-thumb-fill {
            position: absolute !important;
            top: 0 !important;
            left: 0 !important;
            right: 0 !important;
            height: 0%;
            background: linear-gradient(to bottom, rgba(254, 228, 64, 0.5) 0%, rgba(254, 228, 64, 0.22) 100%) !important;
            border-bottom: 2.5px solid var(--yellow) !important;
            box-shadow: 0 2px 5px rgba(0,0,0,0.5) !important;
            pointer-events: none !important;
            z-index: 2 !important;
            opacity: 0;
            transition: opacity .15s ease;
        }
        #md-hero .md-hero-thumb.is-active .md-thumb-fill {
            opacity: 1 !important;
            animation: mdProgressFall 5.5s linear forwards;
        }
        @keyframes mdProgressFall {
            0% { height: 0%; }
            100% { height: 100%; }
        }

        /* Tilted book card on the right, scaled up and clipped under the hero bottom edge.
           .md-hero-card is a STATIC hit box that is never transformed. The tilt and the hover lift live on
           the inner .md-hero-card-art, so moving the art on hover can't move the thing the pointer is
           testing (that feedback loop made the hover flicker at the card's edge). The art also clips its
           image (overflow hidden + radius), so the cover is rounded like its border. */
        #md-hero .md-hero-card {
            --mdc-w: 320px;
            position: absolute;
            z-index: 3;
            right: 150px;
            bottom: -75px;
            width: var(--mdc-w);
            height: calc(var(--mdc-w) * 1.5);
            display: block;
            text-decoration: none !important;
            -webkit-tap-highlight-color: transparent;
        }
        #md-hero .md-hero-card-art {
            position: absolute;
            inset: 0;
            display: block;
            box-sizing: border-box;
            border: var(--bw) solid #000;
            border-radius: 14px;
            overflow: hidden;
            background: #111;
            box-shadow: 10px 10px 0 #000;
            transform: rotate(6.5deg);
            transform-origin: bottom center;
            transition: transform .22s ease-out, box-shadow .22s ease;
            pointer-events: none;
        }
        #md-hero .md-hero-card:hover .md-hero-card-art {
            transform: rotate(5deg) translateY(-6px) scale(1.01);
            box-shadow: 14px 14px 0 #000;
        }
        /* static bridge: keeps the tilted art that pokes out past the right/top of the hit box clickable */
        #md-hero .md-hero-card::after {
            content: "";
            position: absolute;
            inset: -16px -64px -16px -16px;
            z-index: 10;
        }
        #md-hero .md-hero-card img {
            display: block;
            width: 100%;
            height: 100%;
            object-fit: cover;
            object-position: center;
            border-radius: 0;
            transition: opacity .25s ease;
        }

        @media (max-width: 1240px) {
            #md-hero .md-hero-card {
                right: clamp(24px, 5vw, 100px);
                --mdc-w: clamp(240px, 24vw, 300px);
                bottom: -65px;
            }
            #md-hero .md-hero-body { max-width: min(560px, 56%); }
        }
        @media (max-width: 768px) {
            #md-hero {
                width: calc(100% - 20px) !important;
                margin: 12px auto 16px !important;
                padding: 16px 14px 14px !important;
                min-height: clamp(340px, 88vw, 400px) !important;
                display: flex !important;
                flex-direction: column !important;
                align-items: stretch !important;
                justify-content: flex-start !important;
                gap: 10px !important;
            }
            #md-hero .md-hero-body {
                flex: 1 1 auto !important;
                display: flex !important;
                flex-direction: column !important;
                width: 100% !important;
                max-width: 100% !important;
                min-height: 0 !important;
                height: 100% !important;
                justify-content: flex-start !important;
            }
            #md-hero .md-hero-card {
                --mdc-w: clamp(120px, 38vw, 175px);
                display: block !important;
                visibility: visible !important;
                opacity: 1 !important;
                position: absolute !important;
                top: auto !important;
                bottom: -40px !important;
                right: clamp(22px, 6vw, 32px) !important;
                width: var(--mdc-w) !important;
                height: calc(var(--mdc-w) * 1.5) !important;
                z-index: 3 !important;
                pointer-events: auto !important;
            }
            #md-hero .md-hero-card-art {
                border-radius: 12px !important;
                box-shadow: 6px 6px 0 #000 !important;
                transform: rotate(3.5deg) !important;
            }
            #md-hero .md-hero-card:hover .md-hero-card-art {
                transform: rotate(2.5deg) translateY(-4px) scale(1.01) !important;
                box-shadow: 8px 8px 0 #000 !important;
            }
            #md-hero .md-hero-tag {
                display: inline-block !important;
                align-self: flex-start !important;
                padding: 4px 12px !important;
                font-size: 10.5px !important;
                margin-bottom: clamp(10px, 2.5vw, 15px) !important;
            }
            #md-hero .md-hero-title {
                font-size: clamp(20px, 6vw, 26px) !important;
                font-weight: 900 !important;
                line-height: 1.2 !important;
                letter-spacing: -0.01em !important;
                width: 100% !important;
                max-width: calc(100% - 10px) !important;
                min-height: 2.4em !important;
                max-height: 2.4em !important;
                margin-bottom: clamp(10px, 2.5vw, 16px) !important;
                position: relative !important;
                z-index: 4 !important;
                text-shadow: 0 1px 3px rgba(255,255,255,0.85);
            }
            #md-hero .md-hero-meta {
                display: flex !important;
                flex-wrap: nowrap !important;
                gap: 7px !important;
                margin-bottom: clamp(12px, 3vw, 18px) !important;
                max-width: calc(100% - clamp(155px, 44vw, 200px)) !important;
            }
            #md-hero .md-hero-views, #md-hero .md-hero-chapter {
                white-space: nowrap !important;
                font-size: 10.5px !important;
                font-weight: 800 !important;
                padding: 4px 9px !important;
            }
            #md-hero .md-hero-cta {
                display: flex !important;
                flex-direction: column !important;
                align-items: flex-start !important;
                gap: 8px !important;
                max-width: calc(100% - clamp(155px, 44vw, 200px)) !important;
                margin-bottom: clamp(16px, 4vw, 24px) !important;
            }
            #md-hero .md-hero-btn {
                white-space: nowrap !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                width: 100% !important;
                min-width: 130px !important;
                max-width: 175px !important;
                min-height: 40px !important;
                padding: 10px 18px !important;
                font-size: 12.5px !important;
                font-weight: 900 !important;
                box-shadow: 2.5px 2.5px 0 #000 !important;
            }
            #md-hero .md-hero-thumbs {
                margin-top: auto !important;
                margin-bottom: 0 !important;
                margin-left: -20px !important;
                width: calc(100% + 20px) !important;
                max-width: calc(100% - clamp(155px, 44vw, 200px) + 20px) !important;
                gap: 7px !important;
                padding: 4px 24px 2px 20px !important;
                mask-image: linear-gradient(to right, transparent 0%, black 16px, black calc(100% - 20px), transparent 100%) !important;
                -webkit-mask-image: linear-gradient(to right, transparent 0%, black 16px, black calc(100% - 20px), transparent 100%) !important;
            }
            #md-hero .md-hero-thumb {
                flex: 0 0 38px !important;
                width: 38px !important;
                min-width: 38px !important;
                max-width: 38px !important;
                height: 56px !important;
                min-height: 56px !important;
                max-height: 56px !important;
                border-radius: 4px !important;
            }
        }
        html[data-md-page="list"] body > :not(nav) .main-width > h1.section-title a, html[data-md-page="list"] .main-width > .section-title { font-weight: 900; letter-spacing: .02em; }
        /* home carousels: Netflix-style rows */
        html[data-md-page="list"] [data-md="rail"] { cursor: grab; scroll-behavior: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
        html[data-md-page="list"] [data-md="rail"]::-webkit-scrollbar { display: none; }
        html[data-md-page="list"] [data-md="rail"][data-md-dragging] { cursor: grabbing; }
        html[data-md-page="list"] [data-md="rail"][data-md-dragging] a { pointer-events: none; }
    `;

    const css = `
        :root {
            --ink: #111; --bg: #f5f2ea; --card: #fff; --grid: rgba(0,0,0,.045);
            --yellow: #ffdc58; --pink: #ff6b6b; --blue: #88aaee; --lime: #a3e635; --mint: #e3f6ec; --cream: #fffbeb; --soft: #efe9d8;
            --muted: #555; --rail: #111; --bd: var(--ink); --card-a: rgba(255,255,255,.97); --ink-bg: var(--ink); --on-ink: #fff; --novel-ac: #b8a4ff; --amber: #92400e; --green: #047857; --hair: rgba(17,17,17,.18); --page-bg: var(--bg);
            --bw: 2px; --r: 10px; --gap: 16px;
            --sh: 4px 4px 0 var(--bd);
            --sh-hover: 6px 6px 0 var(--bd);
            --sh-sm: 2px 2px 0 var(--bd);
            --maxw: ${CONFIG.maxWidth}px;
            --col: min(var(--maxw), calc(100% - 48px));
            --col-r: min(900px, calc(100% - 32px));
            --md-zoom: 1;
            --md-base: ${CONFIG.reader.baseWidth}px;
            color-scheme: light;
        }
        ${CP}[data-md-bg="dark"]  { --page-bg: #262626; --grid: rgba(255,255,255,.05); --rail: #000; }
        ${CP}[data-md-bg="black"] { --page-bg: #000;    --grid: rgba(255,255,255,.03); --rail: #2c2c2c; }

        /* ---------- Base ---------- */
        html {
            background: var(--page-bg) !important;
            scroll-behavior: smooth;
            overflow-x: clip !important;
            overflow-y: auto !important;
        }
        body {
            background:
                linear-gradient(to right, var(--grid) 1px, transparent 1px) 0 0 / 32px 32px,
                linear-gradient(to bottom, var(--grid) 1px, transparent 1px) 0 0 / 32px 32px,
                var(--page-bg) !important;
            color: var(--ink) !important;
            font-family: 'DM Sans', system-ui, sans-serif !important;
            font-size: 15px !important;
            line-height: 1.45 !important;
            overflow: visible !important;
            -webkit-font-smoothing: antialiased;
        }
        ::selection { background: var(--yellow); color: var(--ink); }
        a { text-decoration: none !important; }
        :focus-visible { outline: 3px solid var(--ink) !important; outline-offset: 2px !important; }

        /* ---------- Kill popups / banners / ad slots / junk ---------- */
        html.reader-membership-open,
        html.reader-membership-open body {
            overflow: auto !important;
        }
        .modal, .modal-backdrop, .popup, .overlay,
        [id*="modal"], [class*="modal"], [id*="popup"], [class*="popup"],
        [href*="veyra" i], [src*="veyra" i],
        div:has(> a[href*="veyra" i]), div:has(> img[src*="veyra" i]),
        ins.adsbygoogle, iframe[src*="ads" i], iframe[src*="doubleclick" i],
        [id^="ad-" i], [id$="-ad" i], [class~="ad"], [class~="ads"], [class*="advert" i], [class*="banner-ad" i],
        .ds-ad-space, .ad-container, [data-zoneid], ins.eas6a, [class*="ad-box" i],
        div:has(> a[href*="contact" i]:has(img)),
        [id^="bg-ssp"], #teaser3, #popcont, #subpanel, dialog.reader-membership-promo,
        dialog.reader-membership-promo::backdrop, #subpanel::backdrop,
        dialog[id="subpanel"], dialog[id="subpanel"]::backdrop,
        dialog:not(.cw-dialog):not(#md-comments-dialog):has(.reader-membership-close),
        dialog:not(.cw-dialog):not(#md-comments-dialog):has(.reader-membership-subscribe),
        dialog:not(.cw-dialog):not(#md-comments-dialog):has(a[href*="game_noads_paypal"]),
        dialog:not(.cw-dialog):not(#md-comments-dialog):has(img[src*="membership"]),
        dialog:not(.cw-dialog):not(#md-comments-dialog):has(img[src*="noads"]),
        .payment-widget, .payment-icons, .payment-text, .payment-options, .payment-button,
        a[href*="game_noads_paypal" i],
        :is(h3, h4, p):has(> a[href*="proton.me" i]), :is(h3, h4, p)[style*="#2da01e" i], :is(h3, h4, p)[style*="2da01e" i],
        html[data-md-mode="comics"] .main-width:has(> h3.see-more a[href*="nvupdates" i]),
        a[href*="reddit" i], a[href*="toraka" i], a[href*="discord" i], a[href*="announce" i], a[href*="ebook" i],
        a[href*="subscri" i], a[href*="premium" i], a[href*="membership" i], .toraka-badge,
        iframe[src*="discord" i], div:has(> iframe[src*="discord" i]),
        [id*="discord" i], [class*="discord" i],
        ${CP} iframe[src*="discord" i],
        [data-md="void"] {
            display: none !important;
        }

        /* ---------- Header ---------- */
        body > nav, body > header, #header, .navbar, #navbar {
            position: sticky !important; top: 0 !important; z-index: 100 !important;
            background: var(--yellow) !important;
            border-bottom: var(--bw) solid var(--bd) !important;
            box-shadow: 0 3px 0 var(--bd) !important;
            color: var(--ink) !important;
            overflow: visible !important;
            padding-block: 8px !important;
        }
        :is(body > nav, body > header, #header, .navbar, #navbar) * { color: var(--ink) !important; }
        body > nav .innav { align-items: center; gap: 12px; }
        body > nav a:has(> img) { display: flex; align-items: center; }
        body > nav img { border: 0 !important; box-shadow: none !important; border-radius: 6px; }

        /* No account UI in the titlebar */
        body > nav a[href*="signin" i],
        body > nav .cursor-pointer:has(> a[href*="signin" i]) { display: none !important; }

        /* The wordmark PNGs are white; turn them black on the light surfaces */
        nav img[src*="title"], #menu img[src*="title"], #footer-container img[src*="title"] {
            filter: brightness(0) !important;
        }

        /* Icons hard-coded white in the markup -> ink, on every light surface */
        :is(nav, #menu, #forced-Search) :is(svg, svg *):is([stroke="#ffffff" i], [stroke="white" i]) {
            stroke: var(--ink) !important;
        }
        :is(nav, #menu, #forced-Search) :is(svg, svg *):is([fill="#ffffff" i], [fill="white" i]) {
            fill: var(--ink) !important;
        }

        /* ---------- Inputs & buttons ---------- */
        input:not([type]), input[type="text"], input[type="search"], input[name*="search" i], .search-input, select {
            background: var(--card) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important;
            font: 600 14px 'DM Sans', sans-serif !important;
            padding: 7px 12px !important;
        }
        input::placeholder { color: var(--muted) !important; opacity: 1; }

        button, .btn, input[type="submit"], a.btn {
            background: var(--lime) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important;
            font-weight: 800 !important; cursor: pointer;
            transition: transform .1s, box-shadow .1s !important;
        }
        button:hover, .btn:hover, input[type="submit"]:hover {
            transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--bd) !important;
        }
        button:disabled { opacity: .35; cursor: default; transform: none !important; box-shadow: none !important; }

        /* ---------- Search: titlebar bar + button as one joined control ---------- */
        :is(body > nav, #forced-Search) .right-nav-cont {
            display: flex !important; align-items: stretch !important; gap: 0 !important;
            height: 40px !important; top: 0 !important; margin: 0 !important; padding: 0 !important; position: relative;
            background: var(--card) !important; border: var(--bw) solid var(--bd) !important;
            border-radius: 8px !important; box-shadow: var(--sh-sm) !important;
        }
        :is(body > nav, #forced-Search) .right-nav-cont input {
            flex: 1 1 auto; min-width: 0 !important; width: clamp(200px, 30vw, 420px) !important;
            height: 100% !important; box-sizing: border-box; margin: 0 !important; padding: 0 12px !important;
            background: transparent !important; border: 0 !important; border-radius: 6px 0 0 6px !important; box-shadow: none !important;
        }
        :is(body > nav, #forced-Search) .right-nav-cont button {
            flex: 0 0 auto; width: 42px; height: 100% !important; min-width: 42px !important; min-height: 0 !important;
            padding: 0 !important; top: 0 !important; margin: 0 !important;
            border: 0 !important; border-left: var(--bw) solid var(--bd) !important;
            border-radius: 0 6px 6px 0 !important; box-shadow: none !important;
        }
        :is(body > nav, #forced-Search) .right-nav-cont button {
            display: flex !important; align-items: center !important; justify-content: center !important; line-height: 0 !important;
        }
        :is(body > nav, #forced-Search) .right-nav-cont button :is(svg, img, i) {
            position: static !important; inset: auto !important; transform: none !important; margin: 0 !important; float: none !important;
            width: 20px !important; height: 20px !important; display: block !important;
        }
        :is(body > nav, #forced-Search) .right-nav-cont button:hover { transform: none; background: var(--yellow) !important; }

        /* live results (titlebar dropdown + full-screen overlay share one row style) */
        body > nav #resultbox {
            position: absolute !important; top: calc(100% + 12px) !important; right: 0 !important; left: auto !important;
            width: max(100%, min(400px, calc(100vw - 24px))) !important;
            max-height: min(70vh, 560px); overflow-y: auto;
            height: auto !important; padding: 8px !important; margin: 0 !important; gap: 8px; z-index: 300;
            background: var(--bg) !important; border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important; box-shadow: var(--sh) !important;
        }
        #result-box-bg { gap: 8px; }
        :is(#resultbox, #result-box-bg) > * {
            display: flex !important; align-items: center; gap: 10px; flex: none;
            margin: 0 !important; padding: 8px 10px !important;
            background: var(--card) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important; font-weight: 700; line-height: 1.25;
            transition: transform .1s, background .1s;
        }
        :is(#resultbox, #result-box-bg) > :hover { background: var(--yellow) !important; transform: translate(-1px, -1px); }
        :is(#resultbox, #result-box-bg) :is(a, div, p, span, small, li) { background: transparent !important; color: var(--ink) !important; margin: 0; }
        :is(#resultbox, #result-box-bg) :is(small, span:not(:first-child)) { font: 600 11.5px/1.2 'JetBrains Mono', monospace; color: var(--muted) !important; }
        :is(#resultbox, #result-box-bg) img {
            flex: 0 0 44px !important; width: 44px !important; height: 62px !important; object-fit: cover;
            border: var(--bw) solid var(--bd) !important; border-radius: 6px !important; margin: 0 !important;
        }
        #resultbox:empty { display: none !important; }

        /* full-screen overlay (mobile search / magnifier button) */
        #forced-Search {
            position: fixed !important; inset: 0; z-index: 400 !important; overflow-y: auto;
            background: var(--bg) !important; padding: 0 !important;
        }
        #forced-Search .main-bg { background: transparent !important; color: var(--ink) !important; }
        #forced-Search .search-pop {
            position: sticky; top: 0; z-index: 2;
            display: flex !important; align-items: center; justify-content: center; gap: 10px;
            padding: 12px 16px !important;
            background: var(--yellow) !important; border-bottom: var(--bw) solid var(--bd) !important; box-shadow: 0 3px 0 var(--bd);
        }
        #forced-Search .search-bar-cont { flex: 1 1 auto; max-width: 640px; margin: 0 !important; }
        #forced-Search .search-bar-cont input { width: 100%; }
        #forced-Search .search-pop > .md-btn {
            top: 0 !important; width: 40px; height: 40px; padding: 0; flex: none;
            display: flex; align-items: center; justify-content: center; cursor: pointer;
            background: var(--card) !important; border: var(--bw) solid var(--bd) !important; border-radius: 8px !important; box-shadow: var(--sh-sm) !important;
        }
        #forced-Search #result-box-bg {
            display: flex; flex-direction: column;
            width: min(720px, calc(100% - 32px)); margin: 20px auto 40px !important; padding: 0 !important;
        }
        #forced-Search #result-box-bg > p { background: transparent !important; border: 0 !important; box-shadow: none !important; font-weight: 600; color: var(--muted) !important; }

        /* ---------- Side menu ---------- */
        #menu {
            background: var(--bg) !important; color: var(--ink) !important;
            border-right: var(--bw) solid var(--bd) !important;
            box-shadow: 4px 0 0 var(--bd) !important;
            z-index: 300 !important; overflow-y: auto;
        }
        #menu > div:first-child { align-items: center; border-bottom: var(--bw) solid var(--bd); padding-bottom: 8px; margin-bottom: 6px; }
        #menu li { list-style: none; }
        #menu a {
            color: var(--ink) !important; font-weight: 700;
            margin: 6px 12px 0 !important;
            border: var(--bw) solid transparent; border-radius: 8px;
            transition: transform .1s, box-shadow .1s, background .1s;
        }
        #menu a:hover, #menu a.selected-menu {
            background: var(--yellow) !important; border-color: var(--bd); box-shadow: var(--sh-sm);
        }
        #menu a:hover { transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--bd); }
        /* trimmed: Game, Bookmarks, Comments, Sign in, Register, Discord, Remove Ads */
        #menu a:is([href*="game_dash"], [href*="bookmarks"], [href*="mycomments"], [href*="signin"],
                   [href*="signup"], [href*="discord"], [href*="premium"]) { display: none !important; }
        /* click anywhere outside to collapse */
        #md-scrim {
            position: fixed; inset: 0; z-index: 250; background: rgba(17,17,17,.4);
            opacity: 0; pointer-events: none; transition: opacity .2s;
        }
        html[data-md-menu="open"] #md-scrim { opacity: 1; pointer-events: auto; cursor: pointer; }

        /* ---------- Page structure: normalise wrappers around sections ---------- */
        [data-mdw] {
            max-width: none !important; width: 100% !important;
            height: auto !important; min-height: 0 !important;
            margin-left: 0 !important; margin-right: 0 !important;
            padding-left: 0 !important; padding-right: 0 !important;
            float: none !important; overflow: visible !important;
            box-sizing: border-box !important;
        }

        /* ---------- Section header ---------- */
        [data-md="head"] {
            display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px;
            width: var(--col); margin: 40px auto 12px !important; box-sizing: border-box;
        }
        [data-md="headtext"] {
            margin: 0 auto 0 0 !important; padding: 0 6px !important;
            background: linear-gradient(transparent 62%, var(--yellow) 62%) !important;
            border: 0 !important; box-shadow: none !important; border-radius: 0 !important;
            width: auto !important; display: inline-block !important;
            font: 900 clamp(20px, 2.1vw, 28px)/1.15 'DM Sans', sans-serif !important;
            letter-spacing: .02em !important; text-transform: uppercase !important; color: var(--ink) !important;
        }
        [data-md="headtext"] * {
            background: none !important; border: 0 !important; box-shadow: none !important;
            padding: 0 !important; margin: 0 !important; color: var(--ink) !important;
            font: inherit !important; text-transform: inherit !important; letter-spacing: inherit !important;
        }
        [data-md="more"] {
            background: var(--card) !important; border: var(--bw) solid var(--bd) !important; border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important; padding: 6px 14px !important; margin: 0 !important;
            width: auto !important; position: static !important; float: none !important;
            font: 800 12.5px 'DM Sans', sans-serif !important; letter-spacing: .04em; text-transform: uppercase !important;
            white-space: nowrap; transition: transform .1s, box-shadow .1s;
        }
        [data-md="more"]::after { content: " →"; }
        [data-md="more"]:hover { background: var(--yellow) !important; transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--bd) !important; }
        [data-md="more"], [data-md="more"] * { color: var(--ink) !important; }
        [data-md="more"] * {
            background: none !important; border: 0 !important; box-shadow: none !important;
            padding: 0 !important; margin: 0 !important; font: inherit !important; text-transform: inherit !important;
        }
        /* plain "Latest Updates" block (a .main-width with its own heading, not a carousel) */
        body > :not(nav) .main-width > h1.section-title {
            width: var(--col); margin: 40px auto 12px !important; padding: 0 !important; box-sizing: border-box;
            background: none !important; border: 0 !important; box-shadow: none !important; text-align: left !important;
        }
        body > :not(nav) .main-width > h1.section-title a {
            display: inline-block; padding: 0 6px !important;
            background: linear-gradient(transparent 62%, var(--yellow) 62%) !important; color: var(--ink) !important;
            font: 900 clamp(20px, 2.1vw, 28px)/1.15 'DM Sans', sans-serif !important; text-transform: uppercase !important; text-decoration: none !important;
        }
        [data-md="see-more-bottom"], .main-width > h3.see-more {
            display: flex !important;
            justify-content: center !important;
            align-items: center !important;
            width: var(--col) !important;
            max-width: none !important;
            margin: 28px auto 44px !important;
            padding: 0 !important;
            text-align: center !important;
            float: none !important;
            position: static !important;
            background: none !important;
            border: none !important;
            box-shadow: none !important;
        }
        [data-md="see-more-bottom"] a, .main-width > h3.see-more a {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 8px !important;
            min-width: 240px !important;
            padding: 13px 36px !important;
            background: var(--card) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh) !important;
            font: 900 14px/1 'DM Sans', sans-serif !important;
            letter-spacing: .06em !important;
            text-transform: uppercase !important;
            text-decoration: none !important;
            cursor: pointer !important;
            transition: transform .15s ease, box-shadow .15s ease, background .15s ease !important;
        }
        [data-md="see-more-bottom"] a:hover, .main-width > h3.see-more a:hover {
            transform: translate(-2px, -2px) !important;
            box-shadow: var(--sh-hover) !important;
            background: var(--yellow) !important;
            color: var(--ink) !important;
        }
        [data-md="arrows"] { display: flex; gap: 6px; }
        [data-md="arrows"] button {
            width: 36px; height: 36px; padding: 0 !important; font-size: 20px !important; line-height: 1 !important;
            background: var(--card) !important; text-transform: none !important;
        }
        [data-md="arrows"] button:hover:not(:disabled) { background: var(--yellow) !important; }

        /* ---------- Carousels (Owl is flattened into a native scroller) ---------- */
        /* Permanently hide hero-extracted source carousel and heading */
        [data-md-hero-source],
        #carousel[data-md-hero-source],
        :is([data-md="rail"], .owl-carousel, [data-md="head"])[data-md-hero-source] {
            display: none !important;
        }

        .owl-carousel .owl-nav, .owl-carousel .owl-dots, [data-mdc="rail"].cloned { display: none !important; }
        .owl-carousel .owl-stage-outer, .owl-carousel .owl-stage, .owl-carousel .owl-item {
            display: contents !important;
            border: none !important;
            box-shadow: none !important;
            overflow: visible !important;
            width: auto !important;
            height: auto !important;
        }

        [data-md="rail"] {
            display: flex !important; flex-flow: row nowrap !important; gap: var(--gap) !important;
            width: var(--col) !important; max-width: none !important; margin: 0 auto !important;
            padding: 6px 6px 20px !important; box-sizing: border-box !important;
            height: auto !important; min-height: 0 !important;
            overflow-x: auto !important; overflow-y: hidden !important;
            scroll-snap-type: x proximity; scroll-padding: 6px;
            scrollbar-width: thin; scrollbar-color: var(--ink) transparent;
            transform: none !important; animation: none !important; transition: none !important;
            position: relative !important; left: auto !important; right: auto !important;
        }
        [data-mdc="rail"] {
            flex: 0 0 clamp(150px, 14vw, 196px) !important; width: clamp(150px, 14vw, 196px) !important;
            aspect-ratio: 2 / 3; height: auto !important; margin: 0 !important; padding: 0 !important;
            position: relative !important; overflow: hidden !important; scroll-snap-align: start;
            background: #222 !important; border: var(--bw) solid var(--bd) !important; border-radius: var(--r) !important;
            box-shadow: var(--sh) !important; transform: none !important;
            transition: transform .15s, box-shadow .15s !important;
        }
        [data-mdc="rail"]:hover { transform: translate(-2px, -2px) !important; box-shadow: var(--sh-hover) !important; }
        [data-mdc="rail"] img {
            position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important;
            object-fit: cover !important; object-position: top center;
            border: 0 !important; border-radius: 0 !important; margin: 0 !important;
        }
        [data-mdc="rail"] .shadowimg { display: none !important; }

        /* Label bar: title (2 lines) + a row of badges, all in normal flow so nothing overlaps */
        [data-md="lblbox"] {
            position: absolute !important; left: 0 !important; right: 0 !important; bottom: 0 !important; top: auto !important;
            width: auto !important; height: auto !important; margin: 0 !important; padding: 8px 10px 9px !important; z-index: 2;
            display: flex !important; flex-flow: row wrap; align-items: center; gap: 6px;
            background: var(--card-a) !important;
            border: 0 !important; border-top: var(--bw) solid var(--bd) !important;
            border-radius: 0 !important; box-shadow: none !important; transform: none !important;
            font: 800 13px/1.25 'DM Sans', sans-serif !important; color: var(--ink) !important;
            text-transform: none !important; text-align: left !important; overflow: hidden !important;
        }
        [data-md="lblbox"] br { display: none; }
        [data-md="lbl"] {
            flex: 1 0 100%; min-width: 0;
            display: -webkit-box !important; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
            overflow-wrap: anywhere;
            color: var(--ink) !important; font: inherit; text-transform: none !important;
        }
        [data-mdc="rail"] [data-md="sub"],
        [data-mdc="rail"] [data-mdd] {
            display: inline-flex !important; align-items: center; gap: 4px;
            width: auto !important; margin: 0 !important; padding: 1px 7px !important;
            background: var(--yellow) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 6px !important;
            box-shadow: var(--sh-sm) !important;
            font: 700 11px/1.5 'JetBrains Mono', monospace !important;
            text-transform: none !important; white-space: nowrap;
        }
        [data-mdc="rail"] [data-mdd] { background: var(--card) !important; }
        [data-mdc="rail"] [data-mdd][data-new] { background: var(--lime) !important; }

        /* =================================================================
           LATEST TRANSLATIONS: Portrait Card Layout
           Image on top, Title underneath image, newest chapters + dates underneath
           ================================================================= */
        [data-md-section="translations"] [data-mdc],
        [data-mdc="rail"][data-md-trans="1"],
        .owl-element[data-md-trans="1"] {
            display: flex !important;
            flex-direction: column !important;
            flex: 0 0 clamp(165px, 16vw, 210px) !important;
            width: clamp(165px, 16vw, 210px) !important;
            height: auto !important;
            aspect-ratio: auto !important;
            padding: 10px !important;
            margin: 0 !important;
            box-sizing: border-box !important;
            background: var(--card) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh) !important;
            position: relative !important;
            overflow: visible !important;
            transition: transform .15s, box-shadow .15s, background .15s !important;
        }
        [data-md-section="translations"] [data-mdc]:hover,
        [data-mdc="rail"][data-md-trans="1"]:hover,
        [data-md-page="translations"] [data-mdc="grid"]:hover,
        .owl-element[data-md-trans="1"]:hover {
            transform: translate(-2px, -2px) !important;
            box-shadow: var(--sh-hover) !important;
            background: var(--cream) !important;
        }

        /* Portrait link wrapper */
        [data-md-trans="1"] a,
        [data-md-trans="1"] .md-trans-link {
            display: flex !important;
            flex-direction: column !important;
            width: 100% !important;
            height: 100% !important;
            text-decoration: none !important;
            color: inherit !important;
        }

        /* 1. Image on top */
        [data-md-trans="1"] img,
        [data-md-trans="1"] .md-trans-img,
        [data-md-page="translations"] [data-mdc="grid"] img {
            position: static !important;
            inset: auto !important;
            display: block !important;
            width: 100% !important;
            aspect-ratio: 2 / 3 !important;
            height: auto !important;
            object-fit: cover !important;
            object-position: top center !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important;
            margin: 0 0 10px 0 !important;
            flex: 0 0 auto !important;
        }

        /* 2. Title underneath image */
        [data-md-trans="1"] .md-trans-info,
        [data-md-trans="1"] h1,
        [data-md-trans="1"] :is(.md-trans-info, h1),
        [data-md-page="translations"] [data-mdc="grid"] .updates-element-info {
            position: static !important;
            inset: auto !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 6px !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: transparent !important;
            border: 0 !important;
            box-shadow: none !important;
        }
        [data-md-trans="1"] .md-trans-title,
        [data-md-trans="1"] [data-md="title"],
        [data-md-page="translations"] [data-mdc="grid"] [data-md="title"] {
            display: -webkit-box !important;
            -webkit-line-clamp: 2 !important;
            -webkit-box-orient: vertical !important;
            overflow: hidden !important;
            overflow-wrap: anywhere !important;
            margin: 0 !important;
            padding: 0 !important;
            font: 900 14px/1.25 'DM Sans', sans-serif !important;
            color: var(--ink) !important;
            text-transform: none !important;
        }

        /* 3. Newest chapters and dates section underneath the title */
        [data-md-trans="1"] .md-trans-meta,
        [data-md-trans="1"] [data-md="row"],
        [data-md-page="translations"] [data-mdc="grid"] [data-md="row"] {
            display: flex !important;
            flex-direction: row !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 4px !important;
            width: 100% !important;
            margin: 2px 0 0 0 !important;
            padding: 3px 6px !important;
            box-sizing: border-box !important;
            background: var(--soft) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 6px !important;
            box-shadow: 1px 1px 0 var(--bd) !important;
        }
        [data-md-trans="1"] .md-trans-chap {
            flex: 0 0 auto !important;
            font: 800 11px/1.2 'JetBrains Mono', monospace !important;
            font-variant-numeric: tabular-nums !important;
            color: var(--ink) !important;
            white-space: nowrap !important;
            overflow: visible !important;
            letter-spacing: -0.02em !important;
        }
        [data-md-trans="1"] .md-trans-date,
        [data-md-trans="1"] [data-mdd] {
            display: inline-flex !important;
            align-items: center !important;
            flex: 0 1 auto !important;
            min-width: 0 !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            padding: 1px 5px !important;
            background: var(--card) !important;
            color: var(--muted) !important;
            border: 1px solid var(--bd) !important;
            border-radius: 5px !important;
            font: 700 10px/1.2 'JetBrains Mono', monospace !important;
            font-variant-numeric: tabular-nums !important;
            white-space: nowrap !important;
        }
        [data-md-trans="1"] [data-mdd][data-new] {
            background: var(--lime) !important;
            color: var(--ink) !important;
            font-weight: 800 !important;
            border: var(--bw) solid var(--bd) !important;
        }

        /* ---------- Translationlist page grid styling ---------- */
        html[data-md-page="translations"] [data-md="grid"] {
            display: grid !important;
            grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)) !important;
            gap: 16px !important;
        }
        [data-md-page="translations"] [data-mdc="grid"] {
            display: flex !important;
            flex-direction: column !important;
            flex: 1 1 auto !important;
            width: 100% !important;
            max-width: 100% !important;
            box-sizing: border-box !important;
            background: var(--card) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh) !important;
            padding: 10px !important;
            overflow: visible !important;
            transition: transform .15s, box-shadow .15s, background .15s !important;
        }
        [data-md-page="translations"] [data-mdc="grid"]:hover {
            transform: translate(-2px, -2px) !important;
            box-shadow: var(--sh-hover) !important;
        }
        html[data-md-page="translations"] [data-mdc="grid"] [data-mdf] {
            flex-direction: column !important;
            gap: 10px !important;
            width: 100% !important;
        }
        html[data-md-page="translations"] [data-mdc="grid"] .thumb,
        html[data-md-page="translations"] [data-mdc="grid"] .thumb a {
            width: 100% !important;
            height: auto !important;
            display: block !important;
        }
        html[data-md-page="translations"] .big-fat-titles::after { display: none !important; content: none !important; }
        html[data-md-page="translations"] .main-width > .pagination:first-of-type {
            margin: 12px auto 20px !important;
        }

        /* =================================================================
           STANDARDIZED SERIES CARD DIMENSIONS ACROSS GRIDS/LISTS
           ================================================================= */
        .updates-element,
        .owl-element {
            display: flex !important;
            flex-direction: column !important;
            vertical-align: top !important;
            box-sizing: border-box !important;
            min-height: 201px !important;
            height: 100% !important;
            background: var(--card) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh-sm) !important;
            padding: 10px !important;
            margin-bottom: 16px !important;
            transition: transform .15s ease, box-shadow .15s ease !important;
            overflow: hidden !important;
        }
        .updates-element:hover,
        .owl-element:hover {
            transform: translate(-2px, -2px) !important;
            box-shadow: var(--sh-hover) !important;
        }
        .updates-element > .flex.flex-row {
            display: flex !important;
            flex-direction: row !important;
            width: 100% !important;
            height: 100% !important;
            gap: 10px !important;
        }
        .thumb,
        .thumb img,
        .updates-element .thumb,
        .updates-element .thumb img,
        .owl-element .thumb img {
            aspect-ratio: 2 / 3 !important;
            object-fit: cover !important;
        }
        .updates-element .thumb {
            width: 100px !important;
            height: 150px !important;
            flex: 0 0 100px !important;
            border-radius: 8px !important;
            overflow: hidden !important;
        }
        .updates-element .thumb img {
            width: 100% !important;
            height: 100% !important;
            border-radius: 8px !important;
        }
        .updates-element .thumb,
        .updates-element .thumb img,
        [data-mdc="grid"]:not([data-md-trans="1"]) .thumb,
        [data-mdc="grid"]:not([data-md-trans="1"]) .thumb img {
            width: 100px !important;
            height: 150px !important;
            aspect-ratio: 2 / 3 !important;
            object-fit: cover !important;
            flex: 0 0 100px !important;
        }
        html[data-md-page="translations"] .updates-element .thumb,
        html[data-md-page="translations"] .updates-element .thumb img,
        html[data-md-page="translations"] [data-mdc="grid"] .thumb,
        html[data-md-page="translations"] [data-mdc="grid"] .thumb img {
            width: 100% !important;
            height: auto !important;
            aspect-ratio: 2 / 3 !important;
            object-fit: cover !important;
            flex: 0 0 auto !important;
            border-radius: 8px !important;
        }
        html[data-md-page="translations"] [data-mdc="grid"] [data-md="row"] {
            padding: 3px 6px !important;
            gap: 4px !important;
        }
        html[data-md-page="translations"] [data-mdc="grid"] [data-md="row"] > :first-child {
            flex: 0 0 auto !important;
            overflow: visible !important;
            font: 800 11px/1.2 'JetBrains Mono', monospace !important;
            font-variant-numeric: tabular-nums !important;
            letter-spacing: -0.02em !important;
        }
        html[data-md-page="translations"] [data-mdc="grid"] [data-md="row"] [data-mdd],
        html[data-md-page="translations"] [data-mdc="grid"] [data-md="row"] > :last-child {
            flex: 0 1 auto !important;
            min-width: 0 !important;
            font-size: 10px !important;
            padding: 1px 5px !important;
            font-variant-numeric: tabular-nums !important;
        }
        .updates-element-info {
            display: flex !important;
            flex-direction: column !important;
            flex: 1 1 auto !important;
            min-width: 0 !important;
            height: 100% !important;
            margin-left: 0 !important;
        }
        .updates-element h2,
        .updates-element-info h2 a,
        .md-trans-title {
            min-height: 2.8em !important;
            max-height: 2.8em !important;
            line-height: 1.4 !important;
            display: -webkit-box !important;
            -webkit-box-orient: vertical !important;
            -webkit-line-clamp: 2 !important;
            overflow: hidden !important;
            margin: 0 0 4px 0 !important;
            font-family: 'DM Sans', sans-serif !important;
            font-weight: 800 !important;
            color: var(--ink) !important;
        }
        .updates-element-info > div:last-child {
            margin-top: auto !important;
            min-height: 124px !important;
            max-height: 124px !important;
            overflow: hidden !important;
            justify-content: flex-end !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 4px !important;
        }
        .chap-date {
            display: flex !important;
            flex-direction: row !important;
            align-items: center !important;
            justify-content: space-between !important;
            font-size: 11px !important;
            line-height: 1.3 !important;
        }

        /* =================================================================
           CONTINUE READING: Section Under Hero Carousel
           ================================================================= */
        #md-continue-reading {
            display: block !important;
            width: var(--col) !important;
            max-width: none !important;
            margin: 28px auto 20px auto !important;
            padding: 0 !important;
            position: relative !important;
            box-sizing: border-box !important;
        }
        #md-continue-reading .md-cr-head {
            margin-bottom: 12px !important;
        }
        #md-continue-reading .section-title {
            margin: 0 !important;
            font: 900 clamp(20px, 2.5vw, 26px)/1.2 'DM Sans', sans-serif !important;
            text-transform: uppercase !important;
            letter-spacing: .02em !important;
            color: var(--ink) !important;
        }
        #md-continue-reading .md-cr-track {
            display: flex !important;
            flex-direction: row !important;
            gap: 16px !important;
            overflow-x: auto !important;
            padding: 4px 4px 14px 4px !important;
            scroll-behavior: smooth !important;
            scrollbar-width: thin !important;
        }
        #md-continue-reading .md-cr-card {
            flex: 0 0 clamp(165px, 16vw, 200px) !important;
            width: clamp(165px, 16vw, 200px) !important;
            display: flex !important;
            flex-direction: column !important;
            aspect-ratio: auto !important;
            height: auto !important;
            background: var(--card) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh) !important;
            overflow: hidden !important;
            transition: transform .15s ease, box-shadow .15s ease, background .15s ease !important;
        }
        #md-continue-reading .md-cr-card:hover {
            transform: translate(-2px, -2px) !important;
            box-shadow: var(--sh-hover) !important;
            background: var(--cream) !important;
        }
        #md-continue-reading .md-cr-thumb-wrap {
            position: relative !important;
            width: 100% !important;
            aspect-ratio: 2 / 3 !important;
            overflow: hidden !important;
            background: var(--soft) !important;
            border-bottom: var(--bw) solid var(--bd) !important;
        }
        #md-continue-reading .md-cr-thumb-link {
            display: block !important;
            width: 100% !important;
            height: 100% !important;
        }
        #md-continue-reading .md-cr-img {
            width: 100% !important;
            height: 100% !important;
            object-fit: cover !important;
            display: block !important;
        }
        #md-continue-reading .md-cr-progress {
            position: absolute !important;
            bottom: 0 !important;
            left: 0 !important;
            right: 0 !important;
            height: 7px !important;
            background: rgba(0, 0, 0, 0.5) !important;
            z-index: 2 !important;
        }
        #md-continue-reading .md-cr-bar {
            height: 100% !important;
            background: var(--lime) !important;
            transition: width .3s ease !important;
        }
        #md-continue-reading .md-cr-body {
            padding: 10px !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 8px !important;
            flex: 1 1 auto !important;
        }
        #md-continue-reading .md-cr-title {
            position: static !important;
            inset: auto !important;
            margin: 6px 0 !important;
            font: 800 13px/1.3 'DM Sans', sans-serif !important;
            display: -webkit-box !important;
            -webkit-line-clamp: 2 !important;
            -webkit-box-orient: vertical !important;
            overflow: hidden !important;
            color: var(--ink) !important;
        }
        #md-continue-reading .md-cr-title a {
            color: inherit !important;
            text-decoration: none !important;
        }
        #md-continue-reading .md-cr-title a:hover {
            color: var(--violet) !important;
        }
        #md-continue-reading .md-cr-badges {
            display: flex !important;
            flex-direction: row !important;
            gap: 6px !important;
            flex-wrap: wrap !important;
        }
        #md-continue-reading .md-cr-badge {
            font: 700 10.5px/1.2 'JetBrains Mono', monospace !important;
            padding: 2px 6px !important;
            border-radius: 999px !important;
            border: 1px solid var(--bd) !important;
            white-space: nowrap !important;
        }
        #md-continue-reading .md-cr-last {
            background: var(--soft) !important;
            color: var(--ink) !important;
        }
        #md-continue-reading .md-cr-next {
            background: var(--yellow) !important;
            color: #000000 !important;
            font-weight: 800 !important;
        }
        #md-continue-reading .md-cr-btn {
            margin-top: auto !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            padding: 7px 10px !important;
            background: var(--yellow) !important;
            color: #000000 !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 6px !important;
            box-shadow: 2px 2px 0 var(--bd) !important;
            font: 800 11.5px/1.2 'DM Sans', sans-serif !important;
            text-transform: uppercase !important;
            letter-spacing: .03em !important;
            text-decoration: none !important;
            cursor: pointer !important;
            transition: transform .1s, box-shadow .1s, background .1s !important;
        }
        #md-continue-reading .md-cr-btn:hover {
            background: var(--lime) !important;
            transform: translate(1px, 1px) !important;
            box-shadow: 1px 1px 0 var(--bd) !important;
        }

        /* =================================================================
           CONTINUE READING POLISH + LOCAL LIBRARY & MODALS (v2026-11-28.3)
           ================================================================= */
        #md-continue-reading .md-cr-head {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 12px !important;
            padding: 10px 14px !important;
            margin-bottom: 14px !important;
            background: var(--card) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh) !important;
        }
        #md-continue-reading .md-cr-head-left {
            display: inline-flex;
            align-items: center;
            gap: 10px;
        }
        #md-continue-reading .md-cr-icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 28px;
            height: 28px;
            border-radius: 6px;
            background: var(--yellow);
            color: #000000;
            border: 2px solid var(--bd);
            box-shadow: var(--sh-sm);
            flex-shrink: 0;
        }
        #md-continue-reading .md-cr-icon svg { width: 15px; height: 15px; }
        #md-continue-reading .section-title {
            font: 900 clamp(15px, 1.8vw, 19px)/1.2 'DM Sans', sans-serif !important;
        }
        #md-continue-reading .md-cr-clear {
            padding: 6px 12px !important;
            border-radius: 8px !important;
            border: 2px solid var(--bd) !important;
            background: var(--bg) !important;
            color: var(--ink) !important;
            box-shadow: var(--sh-sm) !important;
            font: 800 12px/1.2 'JetBrains Mono', monospace !important;
            cursor: pointer !important;
            transition: transform 0.14s ease, background-color 0.14s ease !important;
        }
        #md-continue-reading .md-cr-clear:hover { background: var(--yellow) !important; color: #000 !important; }
        #md-continue-reading .md-cr-clear:active { transform: scale(0.96) !important; }

        #md-continue-reading .md-cr-wrap { position: relative; }
        #md-continue-reading .md-cr-wrap[data-fade="r"] .md-cr-track {
            -webkit-mask-image: linear-gradient(to right, #000 0%, #000 calc(100% - 56px), transparent 100%);
            mask-image: linear-gradient(to right, #000 0%, #000 calc(100% - 56px), transparent 100%);
        }
        #md-continue-reading .md-cr-wrap[data-fade="l"] .md-cr-track {
            -webkit-mask-image: linear-gradient(to right, transparent 0%, #000 56px, #000 100%);
            mask-image: linear-gradient(to right, transparent 0%, #000 56px, #000 100%);
        }
        #md-continue-reading .md-cr-wrap[data-fade="lr"] .md-cr-track {
            -webkit-mask-image: linear-gradient(to right, transparent 0%, #000 56px, #000 calc(100% - 56px), transparent 100%);
            mask-image: linear-gradient(to right, transparent 0%, #000 56px, #000 calc(100% - 56px), transparent 100%);
        }
        #md-continue-reading .md-cr-track { scrollbar-width: none !important; }
        #md-continue-reading .md-cr-track::-webkit-scrollbar { display: none !important; }
        #md-continue-reading .md-cr-card { position: relative !important; }
        .md-cr-rm {
            position: absolute !important;
            top: 6px !important;
            right: 6px !important;
            z-index: 6 !important;
            width: 24px !important;
            height: 24px !important;
            border-radius: 6px !important;
            border: 2px solid var(--bd) !important;
            background: var(--card) !important;
            color: var(--ink) !important;
            box-shadow: var(--sh-sm) !important;
            font: 900 15px/1 sans-serif !important;
            cursor: pointer !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            padding: 0 !important;
        }
        .md-cr-rm:hover { background: var(--pink, #ff5d8f) !important; color: #fff !important; }
        .md-cr-rm:active { transform: scale(0.96) !important; }

        /* Header Bookmark button (#md-lib-btn) aligned with 40px search bar & theme toggle */
        body > nav .innav > .flex:last-child {
            display: flex !important;
            align-items: center !important;
            gap: 0 !important;
        }
        .md-hdr-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            width: 40px !important;
            height: 40px !important;
            min-width: 40px !important;
            min-height: 40px !important;
            padding: 0 !important;
            margin: 0 0 0 10px !important;
            border-radius: 8px !important;
            border: var(--bw) solid var(--bd) !important;
            background: var(--card) !important;
            color: var(--ink) !important;
            box-shadow: var(--sh-sm) !important;
            cursor: pointer !important;
            flex: 0 0 auto !important;
            box-sizing: border-box !important;
            transition: transform 0.14s ease, background-color 0.15s ease, color 0.15s ease !important;
        }
        @media (max-width: 768px) {
            .md-hdr-btn {
                width: 38px !important;
                height: 38px !important;
                min-width: 38px !important;
                min-height: 38px !important;
                margin: 0 0 0 8px !important;
            }
        }
        .md-hdr-btn:hover { background: var(--yellow) !important; color: #000 !important; }
        .md-hdr-btn:active { transform: scale(0.96) !important; }

        /* Catalog quick-save + button & Overview Add-to-List button */
        .md-lib-save {
            position: absolute !important;
            top: 6px !important;
            right: 6px !important;
            z-index: 8 !important;
            width: 28px !important;
            height: 28px !important;
            border-radius: 7px !important;
            border: 2px solid var(--bd) !important;
            background: var(--card) !important;
            color: var(--ink) !important;
            box-shadow: var(--sh-sm) !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            cursor: pointer !important;
            padding: 0 !important;
            opacity: 0;
            transition: opacity 0.15s ease, transform 0.14s ease, background-color 0.15s ease !important;
        }
        .updates-element:hover .md-lib-save,
        .owl-element:hover .md-lib-save,
        .md-lib-save.is-saved,
        .md-lib-save:focus-visible { opacity: 1 !important; }
        .md-lib-save.is-saved { background: var(--yellow) !important; color: #000000 !important; }
        .md-lib-save:active { transform: scale(0.96) !important; }
        @media (hover: none) { .md-lib-save { opacity: 0.92 !important; } }

        .md-ov-lib-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 8px !important;
            width: 100% !important;
            max-width: 320px !important;
            margin: 12px 0 4px !important;
            padding: 10px 16px !important;
            border-radius: 8px !important;
            border: var(--bw) solid var(--bd) !important;
            background: var(--card) !important;
            color: var(--ink) !important;
            box-shadow: var(--sh-sm) !important;
            font: 800 13px/1 'JetBrains Mono', monospace !important;
            text-transform: uppercase !important;
            letter-spacing: 0.04em !important;
            cursor: pointer !important;
            transition: transform 0.14s ease, background-color 0.15s ease !important;
        }
        .md-ov-lib-btn:hover,
        .md-ov-lib-btn.is-saved { background: var(--yellow) !important; color: #000000 !important; }
        .md-ov-lib-btn:active { transform: scale(0.96) !important; }

        /* Neobrutalist Modals (#md-lib-modal + #md-list-picker) */
        .md-modal-backdrop {
            position: fixed;
            inset: 0;
            z-index: 100020;
            background: rgba(0, 0, 0, 0.65);
            display: none;
            align-items: center;
            justify-content: center;
            padding: 16px;
        }
        .md-modal-backdrop.open { display: flex; }
        .md-modal {
            width: min(520px, 100%);
            max-height: min(86vh, 760px);
            display: flex;
            flex-direction: column;
            background: var(--card) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh-hover, 6px 6px 0 var(--bd)) !important;
            overflow: hidden;
            font-family: 'DM Sans', system-ui, sans-serif;
        }
        .md-modal-hd {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding: 13px 16px;
            background: var(--bg) !important;
            border-bottom: var(--bw) solid var(--bd) !important;
        }
        .md-modal-hd h3 {
            margin: 0;
            font: 800 15px/1.2 'JetBrains Mono', monospace !important;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: var(--ink) !important;
        }
        .md-modal-title-wrap { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
        .md-modal-sub {
            font: 600 12.5px/1.25 'DM Sans', sans-serif !important;
            color: var(--muted) !important;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 360px;
        }
        .md-lib-bkp-btn { margin-inline-start: auto; }
        .md-modal-close {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            width: 34px !important;
            height: 34px !important;
            min-width: 34px !important;
            min-height: 34px !important;
            padding: 0 !important;
            flex-shrink: 0 !important;
            border-radius: 8px !important;
            border: 2px solid var(--bd) !important;
            background: var(--card) !important;
            color: var(--ink) !important;
            box-shadow: var(--sh-sm) !important;
            cursor: pointer !important;
        }
        .md-modal-close svg { width: 16px !important; height: 16px !important; flex: none !important; display: block !important; }
        .md-modal-close:hover { background: var(--yellow) !important; color: #000 !important; }
        .md-modal-bd {
            padding: 16px;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 14px;
            background: var(--card) !important;
        }
        .md-lib-tabs { display: flex; flex-wrap: wrap; gap: 8px; }
        .md-lib-tab {
            padding: 7px 11px;
            border-radius: 8px;
            border: 2px solid var(--bd);
            background: var(--bg) !important;
            color: var(--ink) !important;
            box-shadow: var(--sh-sm);
            font: 800 12px/1.2 'JetBrains Mono', monospace;
            cursor: pointer;
        }
        .md-lib-tab.active,
        .md-lib-tab:hover { background: var(--yellow) !important; color: #000000 !important; }
        .md-lib-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(126px, 1fr));
            gap: 10px;
        }
        .md-lib-item {
            position: relative;
            display: flex;
            flex-direction: column;
            border-radius: 8px;
            border: 2px solid var(--bd);
            background: var(--bg);
            box-shadow: var(--sh-sm);
            overflow: hidden;
            color: var(--ink) !important;
        }
        .md-lib-thumb { aspect-ratio: 2 / 3; background: var(--soft); overflow: hidden; }
        .md-lib-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .md-lib-info { padding: 7px 8px; font: 800 12px/1.25 'DM Sans', sans-serif; color: var(--ink); }
        .md-lib-empty { opacity: 0.75; margin: 10px 0; font-size: 13px; color: var(--muted); }
        .md-lib-new-row { display: flex; gap: 8px; }
        .md-search-input {
            flex: 1;
            min-width: 0;
            padding: 9px 12px;
            border-radius: 8px;
            border: 2px solid var(--bd);
            background: var(--bg) !important;
            color: var(--ink) !important;
            box-shadow: var(--sh-sm);
            font: 700 15px/1.3 'DM Sans', sans-serif;
        }
        .md-lib-new-row button {
            padding: 0 14px;
            border-radius: 8px;
            border: 2px solid var(--bd);
            background: var(--yellow) !important;
            color: #000000 !important;
            box-shadow: var(--sh-sm);
            font: 800 13px/1 'JetBrains Mono', monospace;
            cursor: pointer;
        }
        .md-picker-list { display: flex; flex-direction: column; gap: 8px; }
        .md-picker-row {
            position: relative;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 10px 12px;
            border-radius: 8px;
            border: 2px solid var(--bd);
            background: var(--bg);
            color: var(--ink);
            box-shadow: var(--sh-sm);
            cursor: pointer;
        }
        .md-picker-row.is-checked { background: color-mix(in srgb, var(--yellow) 24%, var(--bg)); }
        .md-picker-left { display: inline-flex; align-items: center; gap: 10px; min-width: 0; }
        .md-picker-box {
            width: 20px;
            height: 20px;
            border-radius: 5px;
            border: 2px solid var(--bd);
            background: var(--card);
            color: #000000;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }
        .md-picker-row.is-checked .md-picker-box { background: var(--yellow); }
        .md-picker-box svg { width: 13px; height: 13px; stroke-width: 3; }
        .md-picker-name { font: 800 13.5px/1.2 'DM Sans', sans-serif; }
        .md-picker-cnt {
            padding: 2px 8px;
            border-radius: 6px;
            border: 1.5px solid var(--bd);
            background: var(--card);
            color: var(--muted);
            font: 800 11.5px/1.2 'JetBrains Mono', monospace;
        }
        .md-picker-cb { position: absolute; opacity: 0; width: 1px; height: 1px; pointer-events: none; }
        /* Fix inner orange box on Continue Reading h2.section-title */
        #md-continue-reading .section-title,
        #md-continue-reading .section-title span {
            background: transparent !important;
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            margin: 0 !important;
        }
        /* Wider, cleaner Library modal with single-row scrollable tabs & pinned footer */
        #md-lib-modal .md-modal { width: min(760px, 94vw) !important; }
        .md-lib-tabs-bar {
            position: relative;
            display: flex;
            flex-wrap: nowrap;
            gap: 8px;
            overflow-x: auto;
            padding: 10px 16px;
            background: var(--card);
            border-bottom: 2px solid var(--bd);
            scrollbar-width: none;
            flex-shrink: 0;
        }
        .md-lib-tabs-bar::-webkit-scrollbar { display: none; }
        .md-lib-tabs-bar .md-lib-tab { flex: 0 0 auto; white-space: nowrap; }
        .md-modal-ft {
            padding: 12px 16px;
            background: var(--bg);
            border-top: var(--bw) solid var(--bd);
            flex-shrink: 0;
        }
        #md-lib-modal .md-lib-grid {
            grid-template-columns: repeat(auto-fill, minmax(138px, 1fr)) !important;
            gap: 12px !important;
        }
        /* Shimmer cover loader + monogram fallback */
        .md-lib-thumb img,
        .md-cr-thumb-wrap .md-cr-img {
            position: relative;
            z-index: 1;
        }
        .md-cov-ph {
            position: absolute;
            inset: 0;
            z-index: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            font: 900 26px/1 'JetBrains Mono', monospace;
            color: var(--muted);
            letter-spacing: 0.06em;
            opacity: 0.65;
        }
        .md-lib-thumb { position: relative; }
        .is-loading-cov::after {
            content: '';
            position: absolute;
            inset: 0;
            background: linear-gradient(100deg, transparent 20%, rgba(255,255,255,0.14) 50%, transparent 80%);
            background-size: 220% 100%;
            animation: mdCovShimmer 1.15s ease-in-out infinite;
            pointer-events: none;
        }
        @keyframes mdCovShimmer {
            0% { background-position: 120% 0; }
            100% { background-position: -120% 0; }
        }
        @media (prefers-reduced-motion: reduce) { .is-loading-cov::after { animation: none; } }
        @media (max-width: 768px) {
            .md-modal-backdrop { align-items: flex-end; padding: 0; }
            .md-modal, #md-lib-modal .md-modal { width: 100% !important; max-height: 88vh; border-radius: 14px 14px 0 0 !important; border-bottom: none !important; }
            #md-continue-reading .md-cr-card { flex: 0 0 148px !important; width: 148px !important; }
        }

        /* =================================================================
           LATEST UPDATES: Grid + Full 2:3 Cover + Separated Chapter Blocks
           ================================================================= */
        [data-md="grid"] {
            display: grid !important;
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            gap: 16px !important; width: var(--col) !important; max-width: none !important;
            margin: 0 auto !important; padding: 6px !important; box-sizing: border-box !important;
            height: auto !important; float: none !important;
        }
        [data-md="gridrow"] { display: contents !important; }
        [data-mdc="grid"] {
            min-width: 0 !important; width: auto !important; max-width: none !important; height: auto !important;
            margin: 0 !important; padding: 12px 14px !important; float: none !important; box-sizing: border-box !important;
            background: var(--card) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important; border-radius: var(--r) !important;
            box-shadow: var(--sh) !important; transition: transform .15s, box-shadow .15s, background .15s !important;
        }
        [data-mdc="grid"]:hover { transform: translate(-2px, -2px); box-shadow: var(--sh-hover) !important; background: var(--cream) !important; }
        [data-mdc="grid"] div { background: transparent !important; }
        [data-mdc="grid"] [data-mdf] { display: flex !important; gap: 14px !important; align-items: flex-start !important; width: 100% !important; }
        [data-mdc="grid"] [data-mdf] > :last-child { flex: 1 1 0 !important; min-width: 0 !important; }

        /* Full 2:3 cover visible in latest updates */
        .updates-element .thumb,
        .updates-element .thumb img,
        [data-mdc="grid"]:not([data-md-trans="1"]) .thumb,
        [data-mdc="grid"]:not([data-md-trans="1"]) .thumb a,
        [data-mdc="grid"]:not([data-md-trans="1"]) .thumb img {
            width: 100px !important;
            height: 150px !important;
            aspect-ratio: 2 / 3 !important;
            object-fit: cover !important;
            flex: 0 0 100px !important;
            display: block !important;
        }
        [data-mdc="grid"]:not([data-md-trans="1"]) img {
            display: block !important;
            flex: 0 0 100px !important;
            width: 100px !important;
            height: 150px !important;
            aspect-ratio: 2 / 3 !important;
            max-width: none !important;
            object-fit: cover !important;
            object-position: top center !important;
            margin: 0 !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important;
            align-self: flex-start !important;
        }

        [data-md="title"] {
            display: -webkit-box !important; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden !important;
            overflow-wrap: anywhere;
            margin: 0 0 8px !important; padding: 0 !important; width: auto !important;
            background: none !important; border: 0 !important; box-shadow: none !important; border-radius: 0 !important;
            font: 900 15px/1.25 'DM Sans', sans-serif !important; color: var(--ink) !important; text-transform: none !important;
        }
        [data-md="titlebox"] {
            background: none !important; border: 0 !important; box-shadow: none !important; border-radius: 0 !important;
            padding: 0 !important; margin: 0 !important; width: auto !important; display: block !important;
        }

        /* Each chapter + date must be its own card/block separated from the rest */
        [data-md="row"] {
            display: flex !important; flex-flow: row nowrap !important; align-items: center !important; justify-content: space-between !important;
            gap: 8px !important; width: 100% !important; margin: 0 0 6px !important; padding: 5px 9px !important;
            box-sizing: border-box !important;
            background: var(--soft) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important;
            transition: transform .12s ease, box-shadow .12s ease, background .12s ease !important;
        }
        [data-md="row"]:last-child { margin-bottom: 0 !important; }
        [data-md="row"]:hover {
            background: var(--yellow) !important;
            transform: translate(-1px, -1px) !important;
            box-shadow: var(--sh) !important;
        }
        [data-md="row"] > * { min-width: 0; background: transparent !important; }
        [data-md="row"] > div { display: inline-flex !important; align-items: center !important; }
        [data-md="row"] > div:first-child { flex: 1 1 auto !important; min-width: 0 !important; }
        [data-md="row"] > div:last-child { flex: 0 0 auto !important; }

        [data-mdc="grid"] a[href*="chapter" i]:not([data-mdd]) {
            display: inline-flex !important; align-items: center; margin: 0 !important; padding: 0 !important;
            background: transparent !important; color: var(--ink) !important;
            border: 0 !important; border-radius: 0 !important; box-shadow: none !important;
            font: 800 12px/1.3 'JetBrains Mono', monospace !important; text-transform: none !important;
            white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
            text-decoration: none !important;
        }
        [data-mdc="grid"] a[href*="chapter" i]:not([data-mdd]):hover {
            text-decoration: underline !important;
        }
        [data-mdc="grid"] a[href*="chapter" i]:not([data-mdd]):visited { color: var(--muted) !important; }

        /* date: distinct chip inside the chapter block */
        [data-mdc="grid"] a[data-mdd] {
            display: inline-flex !important; align-items: center !important;
            margin: 0 !important; padding: 2px 7px !important;
            background: var(--card) !important; color: var(--muted) !important;
            border: 1px solid var(--bd) !important; border-radius: 6px !important;
            box-shadow: 1px 1px 0 var(--bd) !important;
            font: 700 10.5px/1.3 'JetBrains Mono', monospace !important;
            white-space: nowrap; text-align: right; text-decoration: none !important;
        }
        [data-mdc="grid"] a[data-mdd]:hover { text-decoration: underline !important; }
        [data-mdc="grid"] [data-mdd][data-new] {
            background: var(--lime) !important; color: var(--ink) !important; font-weight: 800 !important;
            border: var(--bw) solid var(--bd) !important;
        }

        /* ---------- Advanced Search Filter Box ---------- */
        form[action="advanced.php"],
        #browse-form {
            max-width: var(--col) !important;
            margin: 20px auto !important;
            padding: 20px !important;
            background: var(--card) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh) !important;
            box-sizing: border-box !important;
        }
        #genres-container {
            display: flex !important;
            flex-wrap: wrap !important;
            gap: 8px !important;
            list-style: none !important;
            padding: 0 !important;
            margin: 0 0 20px !important;
        }
        #genres-container li {
            display: inline-flex !important;
            align-items: center !important;
            gap: 6px !important;
            padding: 6px 12px !important;
            background: var(--cream) !important;
            color: var(--ink) !important;
            border: 2px solid var(--bd) !important;
            border-radius: 999px !important;
            box-shadow: var(--sh-sm) !important;
            font: 700 12px/1 'JetBrains Mono', monospace !important;
            cursor: pointer !important;
            user-select: none !important;
            transition: transform .1s, background .1s, box-shadow .1s !important;
        }
        #genres-container li:hover {
            transform: translate(-1px, -1px) !important;
            box-shadow: 2px 2px 0 var(--bd) !important;
            background: var(--yellow) !important;
        }
        #genres-container li:has(input:checked) {
            background: var(--yellow) !important;
            box-shadow: inset 1px 1px 0 var(--bd), 1px 1px 0 var(--bd) !important;
        }
        #genres-container input[type="checkbox"] {
            accent-color: var(--bd) !important;
            width: 14px !important;
            height: 14px !important;
            cursor: pointer !important;
        }
        #filters-container {
            display: flex !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            gap: 12px !important;
            padding-top: 14px !important;
            border-top: var(--bw) solid var(--bd) !important;
        }
        #filters-container select.form-control {
            background: var(--card) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 8px !important;
            padding: 8px 14px !important;
            font: 700 13px 'DM Sans', sans-serif !important;
            box-shadow: var(--sh-sm) !important;
            cursor: pointer !important;
            outline: none !important;
        }
        #filters-container #submitfilter {
            background: var(--yellow) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 8px !important;
            padding: 8px 24px !important;
            font: 800 14px 'DM Sans', sans-serif !important;
            text-transform: uppercase !important;
            letter-spacing: .04em !important;
            box-shadow: var(--sh-sm) !important;
            cursor: pointer !important;
            transition: transform .1s, box-shadow .1s !important;
        }
        #filters-container #submitfilter:hover {
            transform: translate(-1px, -1px) !important;
            box-shadow: 3px 3px 0 var(--bd) !important;
        }
        #filters-container #submitfilter:active {
            transform: translate(1px, 1px) !important;
            box-shadow: 1px 1px 0 var(--bd) !important;
        }

        /* ---------- Advanced Search & Filter Grid ---------- */
        .advanced-container {
            display: block !important;
            width: var(--col) !important;
            max-width: 100% !important;
            margin: 24px auto !important;
            padding: 6px !important;
            box-sizing: border-box !important;
        }
        #advanced-content,
        [data-md="grid"].advanced-container {
            display: grid !important;
            grid-template-columns: repeat(auto-fill, minmax(clamp(140px, 15vw, 190px), 1fr)) !important;
            gap: 16px !important;
            width: 100% !important;
            box-sizing: border-box !important;
        }
        /* ---------- Advanced Search Poster Overlay Cards ---------- */
        :is(.advanced-container, #advanced-content) .advanced-element,
        .advanced-container [data-mdc] {
            position: relative !important;
            display: block !important;
            aspect-ratio: 2 / 3 !important;
            background: #000000 !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh) !important;
            overflow: hidden !important;
            transition: transform .15s, box-shadow .15s !important;
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            box-sizing: border-box !important;
        }
        :is(.advanced-container, #advanced-content) .advanced-element:hover,
        .advanced-container [data-mdc]:hover {
            transform: translate(-2px, -2px) !important;
            box-shadow: var(--sh-hover) !important;
        }
        :is(.advanced-container, #advanced-content) .advanced-element a {
            position: relative !important;
            display: block !important;
            width: 100% !important;
            height: 100% !important;
            text-decoration: none !important;
            overflow: hidden !important;
        }
        :is(.advanced-container, #advanced-content) .advanced-element img {
            position: absolute !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            aspect-ratio: 2 / 3 !important;
            object-fit: cover !important;
            border: none !important;
            margin: 0 !important;
            display: block !important;
            z-index: 1 !important;
        }
        /* Black -> transparent gradient lying between text and cover image */
        :is(.advanced-container, #advanced-content) .advanced-element .shadowimg,
        :is(.advanced-container, #advanced-content) .advanced-element a::after {
            content: "" !important;
            position: absolute !important;
            inset: auto 0 0 0 !important;
            width: 100% !important;
            height: 55% !important; /* Bottom to mid-half */
            background: linear-gradient(to top, rgba(0, 0, 0, 0.95) 0%, rgba(0, 0, 0, 0.65) 40%, rgba(0, 0, 0, 0.15) 75%, transparent 100%) !important;
            z-index: 2 !important;
            pointer-events: none !important;
        }
        :is(.advanced-container, #advanced-content) .advanced-element h1 {
            position: absolute !important;
            bottom: 0 !important;
            left: 0 !important;
            right: 0 !important;
            z-index: 3 !important;
            padding: 10px 10px 8px !important;
            margin: 0 !important;
            color: #ffffff !important;
            font: 800 13.5px/1.25 'DM Sans', sans-serif !important;
            text-shadow: 1px 1px 0 #000000 !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 3px !important;
            pointer-events: none !important;
        }
        :is(.advanced-container, #advanced-content) .advanced-element h1 div {
            font: 700 11px/1 'JetBrains Mono', monospace !important;
            color: rgba(255, 255, 255, 0.85) !important;
            display: inline-flex !important;
            align-items: center !important;
            gap: 4px !important;
            margin: 0 !important;
            text-shadow: 1px 1px 0 #000000 !important;
        }
        :is(.advanced-container, #advanced-content) .advanced-element h1 div svg {
            stroke: #ffffff !important;
            filter: drop-shadow(1px 1px 0 #000);
        }

        /* ---------- Superior Neobrutalist Leaderboard Architecture ---------- */
        .leaderboard-container, .leaderboard-wrap {
            max-width: var(--col, 1200px);
            margin: 28px auto;
            padding: 0 16px;
            box-sizing: border-box;
        }
        /* 1. Podium Section (Top 3 Ranks) */
        .podium-section, [data-md-podium] {
            display: flex !important;
            align-items: flex-end !important;
            justify-content: center !important;
            gap: 16px !important;
            margin-bottom: 32px !important;
        }
        .podium-card {
            flex: 1 1 0 !important;
            max-width: 320px !important;
            background: var(--card) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh) !important;
            padding: 20px 16px !important;
            display: flex !important;
            flex-direction: column !important;
            align-items: center !important;
            text-align: center !important;
            gap: 10px !important;
            position: relative !important;
        }
        .podium-card.rank-1, .podium-card:nth-child(2) {
            min-height: 280px !important;
            border: 3px solid #000 !important;
            box-shadow: 6px 6px 0 #000 !important;
            transform: translateY(-12px) !important;
        }
        .podium-card.rank-2, .podium-card:first-child { min-height: 240px !important; }
        .podium-card.rank-3, .podium-card:last-child { min-height: 220px !important; }

        /* Rank Badges */
        .podium-badge {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            padding: 4px 14px !important;
            border: 2px solid #000 !important;
            border-radius: 999px !important;
            box-shadow: 2px 2px 0 #000 !important;
            font: 900 13px 'JetBrains Mono', monospace !important;
        }
        .podium-card.rank-1 .podium-badge, .podium-card:nth-child(2) .podium-badge { background: var(--yellow) !important; color: #000 !important; }
        .podium-card.rank-2 .podium-badge, .podium-card:first-child .podium-badge { background: var(--pink) !important; color: #000 !important; }
        .podium-card.rank-3 .podium-badge, .podium-card:last-child .podium-badge { background: var(--lime) !important; color: #000 !important; }

        /* 2. Leaderboard List (Ranks 4 - 100) */
        .leaderboard-list {
            display: flex !important;
            flex-direction: column !important;
            gap: 8px !important;
        }
        .leaderboard-row, .leaderboard-list > div, .leaderboard-list > a {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 14px !important;
            padding: 10px 18px !important;
            background: var(--card) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important;
            text-decoration: none !important;
            transition: transform .1s, box-shadow .1s, background .1s !important;
        }
        .leaderboard-row:hover, .leaderboard-list > :is(div, a):hover {
            transform: translate(-1px, -1px) !important;
            box-shadow: 3px 3px 0 var(--bd) !important;
            background: var(--cream) !important;
        }
        .leaderboard-rank {
            flex: 0 0 38px !important;
            height: 38px !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            background: var(--soft) !important;
            border: 2px solid var(--bd) !important;
            border-radius: 6px !important;
            font: 900 13px 'JetBrains Mono', monospace !important;
        }
        .leaderboard-score {
            padding: 4px 12px !important;
            background: var(--yellow) !important;
            color: #000 !important;
            border: 1.5px solid #000 !important;
            border-radius: 999px !important;
            box-shadow: 1.5px 1.5px 0 #000 !important;
            font: 800 12px 'JetBrains Mono', monospace !important;
        }

        /* ---------- Pagination ---------- */
        .pagination {
            display: flex !important;
            justify-content: center !important;
            align-items: center !important;
            margin: 32px auto !important;
            padding: 0 !important;
            width: 100% !important;
            max-width: var(--col) !important;
            background: transparent !important;
            background-image: none !important;
        }
        .pagination ul {
            display: flex !important;
            flex-wrap: wrap !important;
            justify-content: center !important;
            align-items: center !important;
            gap: 8px !important;
            list-style: none !important;
            padding: 0 !important;
            margin: 0 !important;
        }
        .pagination li,
        .pagination ul > a {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            min-width: 38px !important;
            height: 38px !important;
            padding: 0 12px !important;
            margin: 0 !important;
            background: var(--card) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important;
            font: 800 13px/1 'JetBrains Mono', monospace !important;
            text-decoration: none !important;
            cursor: pointer !important;
            box-sizing: border-box !important;
            transition: transform .1s, box-shadow .1s, background .1s !important;
        }
        .pagination ul > a > li {
            border: none !important;
            box-shadow: none !important;
            background: transparent !important;
            padding: 0 !important;
            margin: 0 !important;
            min-width: 0 !important;
            height: auto !important;
            color: inherit !important;
            font: inherit !important;
        }
        .pagination li a {
            color: inherit !important;
            text-decoration: none !important;
            font: inherit !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            width: 100% !important;
            height: 100% !important;
            background: transparent !important;
        }
        .pagination li:hover:not(:empty),
        .pagination ul > a:hover {
            background: var(--cream) !important;
            transform: translate(-1px, -1px) !important;
            box-shadow: 3px 3px 0 var(--bd) !important;
        }
        .pagination li[style*="ff6740" i],
        .pagination li.active,
        .pagination a.active {
            background: var(--yellow) !important;
            color: var(--ink) !important;
            border-color: var(--bd) !important;
            box-shadow: inset 1px 1px 0 var(--bd), 1px 1px 0 var(--bd) !important;
            pointer-events: none !important;
        }
        .pagination li:not(:has(a)):not([style*="ff6740" i]) {
            background: transparent !important;
            border: none !important;
            box-shadow: none !important;
            cursor: default !important;
            min-width: 20px !important;
            padding: 0 4px !important;
        }

        /* ---------- Page Titles (List, Updates, Translations, New Manga) ---------- */
        .big-fat-titles,
        h1.big-fat-titles {
            font: 900 clamp(22px, 3.5vw, 34px) 'DM Sans', sans-serif !important;
            color: var(--ink) !important;
            text-transform: uppercase !important;
            letter-spacing: -0.02em !important;
            margin: 24px auto 16px !important;
            text-align: center !important;
        }

        /* ---------- Static Info, Policy & Auth Form Pages ---------- */
        #login-container {
            max-width: var(--col) !important;
            margin: 32px auto !important;
            padding: 28px !important;
            background: var(--card) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh) !important;
            box-sizing: border-box !important;
        }
        #login-container:has(form) {
            max-width: min(520px, calc(100vw - 32px)) !important;
        }
        #login-container h1,
        #login-container h2,
        #login-container h3,
        #login-container p,
        #login-container span,
        #login-container div,
        #login-container li,
        #login-container label {
            color: var(--ink) !important;
        }
        #login-container h1 {
            font: 900 24px 'DM Sans', sans-serif !important;
            margin-bottom: 16px !important;
            border-bottom: var(--bw) solid var(--bd) !important;
            padding-bottom: 12px !important;
            text-align: center !important;
        }
        #login-container p {
            font: 500 15px/1.6 'DM Sans', sans-serif !important;
            margin: 12px 0 !important;
        }
        #login-container label {
            display: inline-block !important;
            font: 800 12px 'JetBrains Mono', monospace !important;
            text-transform: uppercase !important;
            margin-top: 10px !important;
            margin-bottom: 6px !important;
        }
        #login-container .form-input {
            width: 100% !important;
            box-sizing: border-box !important;
            background: var(--bg) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important;
            font: 600 14px 'DM Sans', sans-serif !important;
            padding: 10px 12px !important;
            margin: 4px 0 12px !important;
            transition: transform .1s, box-shadow .1s, background .1s !important;
        }
        #login-container .form-input:focus {
            outline: 3px solid var(--ink) !important;
            outline-offset: 1px !important;
            background: var(--card) !important;
        }
        #login-container .form-submit {
            width: 100% !important;
            box-sizing: border-box !important;
            background: var(--yellow) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 8px !important;
            box-shadow: var(--sh) !important;
            font: 900 15px 'DM Sans', sans-serif !important;
            text-transform: uppercase !important;
            padding: 12px !important;
            margin-top: 14px !important;
            cursor: pointer !important;
            transition: transform .1s, box-shadow .1s !important;
        }
        #login-container .form-submit:hover {
            transform: translate(-1px, -1px) !important;
            box-shadow: var(--sh-hover) !important;
            background: var(--lime) !important;
        }
        #login-container .form-submit:active {
            transform: translate(1px, 1px) !important;
            box-shadow: 1px 1px 0 var(--bd) !important;
        }
        #new-user {
            background: var(--cream) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important;
            padding: 12px !important;
            margin-top: 20px !important;
            font: 700 13.5px 'DM Sans', sans-serif !important;
            text-align: center !important;
        }
        #login-container a,
        #new-user a {
            color: var(--ink) !important;
            font-weight: 800 !important;
            text-decoration: underline !important;
            text-underline-offset: 3px !important;
        }
        #login-container .error {
            color: var(--coral) !important;
            font: 700 12.5px 'DM Sans', sans-serif !important;
            margin: 4px 0 !important;
        }

        /* ---------- User Bookmarks Page ---------- */
        #bookmarks-container {
            display: grid !important;
            grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)) !important;
            gap: 16px !important;
            width: var(--col) !important;
            max-width: 100% !important;
            margin: 24px auto !important;
            padding: 6px !important;
            box-sizing: border-box !important;
        }
        #bookmarks-container .book-elements {
            display: flex !important;
            flex-direction: row !important;
            align-items: stretch !important;
            gap: 14px !important;
            width: 100% !important;
            box-sizing: border-box !important;
            padding: 12px !important;
            margin: 0 !important;
            background: var(--card) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh) !important;
            transition: transform .15s, box-shadow .15s, background .15s !important;
        }
        #bookmarks-container .book-elements:hover {
            transform: translate(-2px, -2px) !important;
            box-shadow: var(--sh-hover) !important;
            background: var(--cream) !important;
        }
        #bookmarks-container .book-elements img {
            width: 84px !important;
            height: 118px !important;
            object-fit: cover !important;
            flex: 0 0 84px !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important;
            background: var(--soft) !important;
        }
        #bookmarks-container .infobook {
            flex: 1 1 auto !important;
            width: auto !important;
            padding: 0 !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            gap: 6px !important;
            min-width: 0 !important;
        }
        #bookmarks-container h1 {
            font: 900 16px/1.3 'DM Sans', sans-serif !important;
            margin: 0 !important;
            color: var(--ink) !important;
        }
        #bookmarks-container h1 a {
            color: var(--ink) !important;
            display: -webkit-box !important;
            -webkit-line-clamp: 2 !important;
            -webkit-box-orient: vertical !important;
            overflow: hidden !important;
        }
        #bookmarks-container span {
            font: 600 12px/1.4 'JetBrains Mono', monospace !important;
            color: var(--muted) !important;
        }
        #bookmarks-container a:not(h1 a) {
            color: var(--ink) !important;
        }
        #bookmarks-container :is(button, a)[onclick*="unfollow" i],
        #bookmarks-container .unfollow-btn {
            align-self: flex-start !important;
            padding: 5px 12px !important;
            background: var(--coral) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 6px !important;
            box-shadow: var(--sh-sm) !important;
            font: 800 11px/1 'JetBrains Mono', monospace !important;
            cursor: pointer !important;
            text-transform: uppercase !important;
            transition: transform .1s, box-shadow .1s !important;
        }
        #bookmarks-container :is(button, a)[onclick*="unfollow" i]:hover,
        #bookmarks-container .unfollow-btn:hover {
            transform: translate(-1px, -1px) !important;
            box-shadow: 2px 2px 0 var(--bd) !important;
        }
        .md-empty-bookmarks {
            grid-column: 1 / -1 !important;
            text-align: center !important;
            padding: 48px 24px !important;
            background: var(--card) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: var(--r) !important;
            box-shadow: var(--sh) !important;
            margin: 32px auto !important;
            max-width: 520px !important;
            box-sizing: border-box !important;
        }
        .md-empty-bookmarks h2 {
            font: 900 24px 'DM Sans', sans-serif !important;
            margin: 0 0 12px !important;
            color: var(--ink) !important;
        }
        .md-empty-bookmarks p {
            font: 500 15px/1.5 'DM Sans', sans-serif !important;
            color: var(--muted) !important;
            margin: 0 0 20px !important;
        }
        .md-empty-bookmarks .md-btn-browse {
            display: inline-flex !important;
            align-items: center !important;
            padding: 10px 20px !important;
            background: var(--yellow) !important;
            color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important;
            border-radius: 8px !important;
            box-shadow: var(--sh-sm) !important;
            font: 800 13px 'DM Sans', sans-serif !important;
            text-transform: uppercase !important;
            text-decoration: none !important;
        }

        /* ---------- Footer ---------- */
        body > footer, #footer, body > .footer, #footer-container {
            background: var(--yellow) !important; color: var(--ink) !important;
            border-top: var(--bw) solid var(--bd) !important; box-shadow: 0 -3px 0 var(--bd);
            margin-top: 56px !important; padding: 24px !important;
        }
        #footer-container div { color: var(--ink) !important; }
        #footer-container a { color: var(--ink) !important; font-weight: 800; }
        #footer-container a:hover { text-decoration: underline !important; text-underline-offset: 3px; }

        /* ---------- Back to top ---------- */
        #md-top {
            position: fixed; right: 20px; bottom: 20px; z-index: 90; width: 44px; height: 44px; padding: 0 !important;
            font-size: 20px !important; opacity: 0; pointer-events: none; transition: opacity .2s !important;
        }
        #md-top.show { opacity: 1; pointer-events: auto; }

        /* =================================================================
           SERIES (overview) PAGE — Dynamic Cover-Color Atmospheric Backdrop
           Desktop: top-left (cover) -> bottom-right fade; Mobile: top-down twilight-to-obsidian scheme
           ================================================================= */
        html[data-md-page="overview"][data-md-ov-tint="1"] body {
            background-image:
                radial-gradient(ellipse 68% 58% at 14% 16%, rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.24) 0%, transparent 72%),
                linear-gradient(135deg, rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.16) 0%, rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.05) 45%, transparent 82%),
                linear-gradient(var(--grid) 1px, transparent 1px),
                linear-gradient(90deg, var(--grid) 1px, transparent 1px) !important;
            background-size: 100% 100%, 100% 100%, 28px 28px, 28px 28px !important;
            background-attachment: fixed, fixed, scroll, scroll !important;
        }
        html[data-md-theme="dark"][data-md-page="overview"][data-md-ov-tint="1"] body {
            background-image:
                radial-gradient(ellipse 65% 58% at 14% 16%, rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.54) 0%, rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.22) 44%, transparent 76%),
                linear-gradient(135deg, rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.36) 0%, rgba(34, 21, 58, 0.55) 54%, rgba(16, 11, 30, 0.92) 100%),
                linear-gradient(var(--grid) 1px, transparent 1px),
                linear-gradient(90deg, var(--grid) 1px, transparent 1px) !important;
            background-size: 100% 100%, 100% 100%, 28px 28px, 28px 28px !important;
            background-attachment: fixed, fixed, scroll, scroll !important;
        }
        @media (max-width: 768px) {
            html[data-md-page="overview"][data-md-ov-tint="1"] body {
                background-image:
                    radial-gradient(ellipse 95% 42% at 24% 8%, rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.22) 0%, transparent 74%),
                    linear-gradient(180deg, rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.14) 0%, rgba(244, 240, 252, 0.4) 48%, transparent 100%),
                    linear-gradient(var(--grid) 1px, transparent 1px),
                    linear-gradient(90deg, var(--grid) 1px, transparent 1px) !important;
            }
            html[data-md-theme="dark"][data-md-page="overview"][data-md-ov-tint="1"] body {
                background-color: #0d0a18 !important;
                background-image:
                    radial-gradient(ellipse 100% 38% at 22% 6%, rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.46) 0%, transparent 72%),
                    linear-gradient(180deg, rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.28) 0%, rgba(22, 16, 42, 0.82) 42%, #0d0a18 85%),
                    linear-gradient(var(--grid) 1px, transparent 1px),
                    linear-gradient(90deg, var(--grid) 1px, transparent 1px) !important;
            }
        }

        /* =================================================================
           SERIES (overview) PAGE
           ================================================================= */
        ${OV} #manga-info-container {
            display: grid !important; grid-template-columns: minmax(200px, 280px) minmax(0, 1fr); gap: 20px;
            align-items: start;
            width: var(--col) !important; max-width: none !important; margin: 28px auto 0 !important; padding: 0 !important;
        }
        ${OV} #manga-page {
            float: none !important; width: auto !important; margin: 0 !important;
            position: sticky; top: 84px; display: flex; flex-direction: column; gap: 10px;
        }
        ${OV} #manga-page > .center-align { padding: 0; }
        ${OV} #manga-page img {
            display: block; width: 100% !important; height: auto !important; aspect-ratio: 2 / 3; object-fit: cover;
            border: var(--bw) solid var(--bd) !important; border-radius: 12px !important; box-shadow: var(--sh);
            outline: 1px solid oklch(0 0 0 / 0.1); outline-offset: -1px;
            background: var(--soft);
        }
        html[data-md-theme="dark"] ${OV} #manga-page img { outline-color: oklch(1 0 0 / 0.1); }
        ${OV} #read-first, ${OV} #bookmark {
            display: flex; align-items: center; justify-content: center; gap: 8px;
            width: 100% !important; max-width: 100% !important; min-height: 44px; box-sizing: border-box !important; float: none !important; margin: 0 !important; padding: 10px 14px !important; list-style: none;
            border: var(--bw) solid var(--bd); border-radius: 10px; box-shadow: var(--sh-sm);
            font: 800 13.5px/1.2 'DM Sans', sans-serif; text-transform: uppercase; letter-spacing: .05em; text-align: center;
            color: var(--ink) !important; transition: transform .12s ease, box-shadow .12s ease, background-color .14s ease;
        }
        ${OV} #read-first { background: var(--pink) !important; }
        ${OV} #bookmark { background: var(--lime) !important; }
        ${OV} #read-first:hover, ${OV} #bookmark:hover { transform: translate(-1px, -1px); box-shadow: 3px 3px 0 var(--bd); }
        ${OV} #read-first:active, ${OV} #bookmark:active, ${OV} .md-ov-lib-btn:active, ${OV} .md-more:active { transform: scale(0.96) !important; }
        ${OV} #manga-page .md-ov-lib-btn {
            display: flex !important; align-items: center; justify-content: center; gap: 8px;
            width: 100% !important; min-height: 44px; margin: 0 !important; padding: 10px 14px !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 10px !important; box-shadow: var(--sh-sm) !important;
            font: 800 13.5px/1.2 'DM Sans', sans-serif !important; text-transform: uppercase; letter-spacing: .05em;
            transition: transform .12s ease, box-shadow .12s ease, background-color .14s ease, color .14s ease !important;
        }
        ${OV} #manga-page .md-ov-lib-btn:hover { transform: translate(-1px, -1px); box-shadow: 3px 3px 0 var(--bd) !important; }
        ${OV} :is(#read-first, #bookmark) li { list-style: none; color: var(--ink) !important; background: transparent !important; padding: 0 !important; margin: 0 !important; }
        ${OV} #bookmark svg { fill: none; stroke: var(--ink) !important; top: 4px !important; }
        ${OV} #R-V-B { display: grid !important; grid-template-columns: repeat(2, 1fr); gap: 8px; width: auto !important; margin: 0 !important; }
        ${OV} #R-V-B .RVB {
            display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
            width: auto !important; float: none !important; margin: 0 !important; padding: 10px 8px !important; min-width: 0;
            background: var(--card) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd); border-radius: 10px; box-shadow: var(--sh-sm);
            font: 800 13px/1.2 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums; list-style: none;
        }
        ${OV} #R-V-B .RVB svg { position: static !important; width: 18px; height: 18px; }
        ${OV} #R-V-B .RVB:has(svg[fill="#606EFE"]) { display: none; }  /* bookmark count: account feature */
        ${OV} #R-V-B .Rate { display: none !important; }
        ${OV} #manga-info-rightColumn {
            float: none !important; width: auto !important; margin: 0 !important; min-width: 0;
            display: flex; flex-direction: column; gap: 20px;
        }
        ${OV} :is(#manga-info-rightColumn > .light-bg, #chapters-container) {
            background: var(--card) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 14px !important;
            box-shadow: var(--sh) !important; padding: 24px 26px !important; margin: 0 !important;
        }
        ${OV} .big-fat-titles {
            margin: 0 0 12px !important; text-align: left !important; color: var(--ink) !important;
            font: 900 clamp(24px, 3vw, 36px)/1.12 'DM Sans', sans-serif !important; letter-spacing: -.02em;
        }
        ${OV} .big-fat-titles::after { display: none !important; content: none !important; }
        ${OV} .genres-list { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 18px; padding: 0; text-align: left; }
        ${OV} .genres-list li {
            list-style: none; padding: 4px 10px; background: var(--soft); color: var(--ink) !important;
            border: 2px solid var(--bd); border-radius: 6px; box-shadow: 2px 2px 0 var(--bd);
            font: 700 11px/1.2 'JetBrains Mono', monospace; text-transform: uppercase; letter-spacing: .04em;
        }
        ${OV} .genres-list + br { display: none; }
        ${OV} .white-font {
            color: var(--ink) !important; font-size: 15px; line-height: 1.68; max-width: 74ch;
            margin: 0 0 14px; opacity: .92;
        }
        ${OV} .md-seo { display: none; }
        ${OV} #manga-info-stats {
            display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px;
            margin-top: 18px; padding-top: 18px; border-top: 2px solid var(--bd);
        }
        ${OV} #manga-info-stats > div {
            display: flex !important; flex-direction: column !important; gap: 4px; padding: 10px 13px; margin: 0;
            background: var(--cream); border: 2px solid var(--bd); border-radius: 8px;
            box-shadow: 2px 2px 0 var(--bd); min-width: 0;
        }
        ${OV} #manga-info-stats > div.md-stat-wide {
            grid-column: 1 / -1 !important;
        }
        ${OV} #manga-info-stats li {
            list-style: none; width: auto !important; font: 700 13.5px/1.4 'DM Sans', sans-serif; color: var(--ink) !important;
            overflow-wrap: break-word;
        }
        ${OV} #manga-info-stats li:first-child {
            font: 700 10px/1.2 'JetBrains Mono', monospace; text-transform: uppercase; letter-spacing: .08em; color: var(--muted) !important;
        }
        ${OV} .md-alt-chips {
            display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px;
        }
        ${OV} .md-alt-chip {
            display: inline-flex; align-items: center; padding: 3px 9px;
            background: var(--card); color: var(--ink); border: 1.5px solid var(--bd); border-radius: 6px;
            font: 600 12px/1.35 'DM Sans', sans-serif;
        }
        ${OV} .md-status-val { display: inline-flex; align-items: center; gap: 6px; }
        ${OV} .md-status-dot {
            width: 8px; height: 8px; border-radius: 999px; border: 1.5px solid var(--bd); flex: 0 0 auto;
            background: var(--lime);
        }
        ${OV} .md-status-dot[data-st="done"] { background: var(--blue); }
        ${OV} .md-status-dot[data-st="hiatus"] { background: var(--pink); }
        ${OV} #chapters-container h2 {
            margin: 0 0 14px !important; display: inline-block; padding: 0 6px;
            background: linear-gradient(transparent 62%, var(--yellow) 62%);
            font: 900 clamp(20px, 2.1vw, 26px)/1.2 'DM Sans', sans-serif !important; color: var(--ink) !important; text-transform: uppercase;
        }
        ${OV} #chapters-list {
            height: auto !important; max-height: 620px; overflow-y: auto; padding: 4px 6px 6px 2px !important;
            background: transparent !important; align-content: start; grid-auto-rows: min-content;
            display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); gap: 8px 12px;
            scrollbar-width: thin; scrollbar-color: var(--ink) transparent;
        }

        /* ---------- long descriptions ---------- */
        ${OV} .white-font.md-clamp { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 5; line-clamp: 5; overflow: hidden; margin-bottom: 6px; }
        ${OV} .md-more {
            display: inline-block; margin: 0 0 16px; padding: 4px 12px; cursor: pointer;
            background: var(--card) !important; color: var(--ink) !important; border: var(--bw) solid var(--bd); border-radius: 8px; box-shadow: var(--sh-sm);
            font: 800 12px 'DM Sans', sans-serif; letter-spacing: .04em; text-transform: uppercase;
        }
        ${OV} .md-more:hover { background: var(--yellow) !important; }

        /* ---------- chapter select mode ---------- */
        ${OV} #md-sel-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 10px; }
        ${OV} #md-sel-bar button {
            padding: 6px 12px !important; cursor: pointer; background: var(--card) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd); border-radius: 8px; box-shadow: var(--sh-sm);
            font: 800 12px 'DM Sans', sans-serif; letter-spacing: .04em; text-transform: uppercase; transition: transform .1s, box-shadow .1s;
        }
        ${OV} #md-sel-bar button:hover { background: var(--yellow) !important; transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--bd); }
        ${OV} #md-sel-bar button[aria-pressed="true"] { background: var(--ink-bg) !important; color: var(--on-ink) !important; }
        ${OV} #md-sel-bar .md-sel-dl { background: var(--lime) !important; }
        ${OV} #md-sel-bar .md-sel-dl[data-state="busy"] { --p: 0%; background: linear-gradient(90deg, var(--lime) var(--p), var(--card) var(--p)) !important; }
        ${OV} #md-sel-bar .md-sel-dl[data-state="prompt"] { background: var(--yellow) !important; }
        #md-bg { position: fixed; inset: 0; z-index: 2147483000; background: var(--bg); }
        #md-bg-stage { position: absolute; inset: 0; opacity: .9; filter: blur(3px); pointer-events: none; overflow: hidden; }
        #md-bg-stage iframe { width: 100%; height: 100%; border: 0; transform: scale(1.04); }
        #md-bg-card {
            position: absolute; left: 50%; bottom: 28px; transform: translateX(-50%); width: min(420px, calc(100% - 32px));
            background: var(--card); border: var(--bw) solid var(--bd); border-radius: 12px; box-shadow: var(--sh); padding: 16px;
            display: flex; flex-direction: column; gap: 10px; text-align: center; color: var(--ink); font: 700 14px 'DM Sans', sans-serif;
        }
        #md-bg-card b { font: 900 18px 'DM Sans', sans-serif; text-transform: uppercase; }
        #md-bg-card span { font: 600 12px 'JetBrains Mono', monospace; color: var(--muted); }
        ${OV} #md-sel-bar .md-sel-dl[disabled] { opacity: .5; cursor: not-allowed; }
        ${OV} #md-sel-bar [hidden] { display: none !important; }
        ${OV} #md-sel-bar .md-sel-count { font: 700 12px 'JetBrains Mono', monospace; color: var(--muted); }
        ${OV} #chapters-list[data-md-select] a.chplinks { position: relative; padding-left: 34px !important; cursor: pointer; user-select: none; }
        ${OV} #chapters-list[data-md-select] a.chplinks::before {
            content: ""; position: absolute; left: 10px; top: 50%; width: 14px; height: 14px; margin-top: -7px;
            background: var(--card); border: 2px solid var(--bd); border-radius: 3px; box-sizing: border-box;
        }
        ${OV} #chapters-list[data-md-select] a.chplinks.md-sel { background: var(--yellow) !important; }
        ${OV} #chapters-list[data-md-select] a.chplinks.md-sel::before {
            content: "\\2713"; background: var(--ink-bg); color: var(--on-ink); font: 900 11px/10px sans-serif; text-align: center;
        }
        ${OV} #chapters-list li { list-style: none; margin: 0; padding: 0; border: 0; }
        ${OV} #chapters-list a.chplinks {
            display: flex !important; justify-content: space-between; align-items: center; gap: 10px;
            padding: 7px 12px; background: var(--card); color: var(--ink) !important;
            border: var(--bw) solid var(--bd); border-radius: 8px; box-shadow: var(--sh-sm);
            font: 800 14px 'DM Sans', sans-serif; text-decoration: none !important;
            transition: transform .1s, box-shadow .1s, background .1s;
        }
        ${OV} #chapters-list a.chplinks span { float: none !important; font: 600 11px 'JetBrains Mono', monospace; color: var(--muted) !important; white-space: nowrap; }
        ${OV} #chapters-list a.chplinks:hover { background: var(--yellow); transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--bd); }
        ${OV} #chapters-list a.chplinks:visited { background: var(--soft); color: var(--ink) !important; }

        /* =================================================================
           CHAPTER (reader) PAGE
           ================================================================= */
        ${CP} :is(#gotopreader, #info-about-chapter, a[href*="premium.php"]:has(> img), button[onclick*="changeImageDomain"],
                   p:has(> button[onclick*="changeImageDomain"]), iframe[src*="discord" i],
                   div:has(> iframe[src*="discord" i]), a[href*="discord" i]) { display: none !important; }
        ${CP} .main-width { display: block !important; max-width: none !important; width: 100% !important; margin: 0 !important; }
        ${CP} .main-width > br { display: none; }
        ${CP} #md-top { display: none !important; }
        ${CP} img.imgholder[src*="/img/"] { display: none !important; }
        ${CP} img.imgholder {
            display: block !important; margin: 0 auto !important;
            width: min(100%, calc(var(--md-base) * var(--md-zoom))) !important; max-width: 100% !important; height: auto !important;
            min-height: 140px; background: var(--soft); color: var(--muted);
            border-inline: var(--bw) solid var(--rail);
        }
        ${CP} video.imgholder, ${CP} .main-width video {
            display: block !important; margin: 0 auto !important;
            width: min(100%, calc(var(--md-base) * var(--md-zoom))) !important; max-width: 100% !important; height: auto !important;
            background: #000; border-inline: var(--bw) solid var(--rail);
        }
        html[data-md-page="chapter"][data-md-stretch="1"] :is(video.imgholder, .main-width video) {
            width: 100vw !important; max-width: 100vw !important; border-inline: 0 !important;
        }
        ${CP} .md-pg-host { position: relative !important; }
        ${CP} .md-pg-wrap {
            position: relative !important; display: block !important; margin: 0 auto !important;
            width: min(100%, calc(var(--md-base) * var(--md-zoom))) !important; max-width: 100% !important;
            background: transparent; border-inline: var(--bw) solid var(--rail);
            overflow: visible; box-sizing: border-box;
        }
        ${CP} .md-pg-wrap[data-md-state="queued"],
        ${CP} .md-pg-wrap[data-md-state="loading"],
        ${CP} .md-pg-wrap[data-md-state="error"] {
            min-height: clamp(260px, 44vh, 420px);
            background: var(--page-bg, #0e0c18);
        }
        ${CP} .md-pg-wrap[data-md-state="queued"]::before,
        ${CP} .md-pg-wrap[data-md-state="loading"]::before {
            content: ""; position: absolute; inset: 0; pointer-events: none;
            background: linear-gradient(110deg, transparent 25%, rgba(255, 255, 255, 0.035) 50%, transparent 75%);
            background-size: 220% 100%;
            animation: mdPgShim 1.8s ease-in-out infinite;
        }
        @keyframes mdPgShim { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
        ${CP} .md-pg-wrap > img.imgholder {
            display: block !important;
            width: 100% !important; max-width: 100% !important; margin: 0 !important;
            border-inline: 0 !important; min-height: 0 !important; background: transparent !important;
            transform: none !important; filter: none !important;
            color: transparent !important; font-size: 0 !important;
            transition: opacity .4s ease;
        }
        ${CP} .md-pg-wrap[data-md-state="queued"] > img.imgholder,
        ${CP} .md-pg-wrap[data-md-state="error"] > img.imgholder { opacity: 0; }
        ${CP} .md-pg-wrap[data-md-state="loading"] > img.imgholder,
        ${CP} .md-pg-wrap[data-md-state="loaded"] > img.imgholder { opacity: 1; }
        /* Shared cross-page blur band: spans across page seams in one backdrop pass so adjacent pages truly morph/bleed */
        ${CP} .md-pg-band {
            position: absolute; z-index: 2; pointer-events: none;
            backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
            -webkit-mask-image: linear-gradient(to bottom,
                transparent 0px,
                rgba(0, 0, 0, 0.25) calc(var(--bt, 56px) * 0.35),
                rgba(0, 0, 0, 0.78) calc(var(--bt, 56px) * 0.72),
                #000 var(--bt, 56px),
                #000 calc(100% - var(--bb, 56px)),
                rgba(0, 0, 0, 0.78) calc(100% - var(--bb, 56px) * 0.72),
                rgba(0, 0, 0, 0.25) calc(100% - var(--bb, 56px) * 0.35),
                transparent 100%);
            mask-image: linear-gradient(to bottom,
                transparent 0px,
                rgba(0, 0, 0, 0.25) calc(var(--bt, 56px) * 0.35),
                rgba(0, 0, 0, 0.78) calc(var(--bt, 56px) * 0.72),
                #000 var(--bt, 56px),
                #000 calc(100% - var(--bb, 56px)),
                rgba(0, 0, 0, 0.78) calc(100% - var(--bb, 56px) * 0.72),
                rgba(0, 0, 0, 0.25) calc(100% - var(--bb, 56px) * 0.35),
                transparent 100%);
            opacity: 0;
            transition: opacity .45s cubic-bezier(.22, 1, .36, 1);
            will-change: opacity;
        }
        ${CP} .md-pg-band.is-on { opacity: 1; }
        ${CP} .md-pg-spin {
            position: absolute; inset: 0; z-index: 4; pointer-events: none;
            display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 9px;
            opacity: 1; transform: scale(1);
            transition: opacity .4s ease, transform .4s ease;
        }
        ${CP} .md-pg-wrap[data-md-state="loaded"] .md-pg-spin {
            opacity: 0; transform: scale(0.92); pointer-events: none;
        }
        ${CP} .md-pg-wrap[data-md-state="error"] .md-pg-spin { pointer-events: auto; cursor: pointer; }
        ${CP} .md-pg-ring-bg {
            position: relative; width: 52px; height: 52px; border-radius: 50%;
            display: grid; place-items: center;
            background: rgba(14, 11, 24, 0.78);
            border: 2px solid var(--bd); box-shadow: var(--sh-sm);
            backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
        }
        ${CP} .md-pg-pie {
            position: absolute; width: 20px; height: 20px; border-radius: 50%;
            background: conic-gradient(var(--yellow) calc(var(--pct, 0) * 1%), rgba(255, 255, 255, 0.14) 0);
            transition: background .12s linear;
        }
        ${CP} .md-pg-wrap[data-md-state="error"] .md-pg-pie { background: rgba(255, 86, 86, 0.35); }
        ${CP} .md-pg-ring {
            width: 34px; height: 34px; border-radius: 50%;
            border: 3px solid rgba(255, 255, 255, 0.2);
            border-top-color: var(--yellow);
            animation: mdPgSpin .82s linear infinite;
        }
        ${CP} .md-pg-wrap[data-md-state="loaded"] .md-pg-ring,
        ${CP} .md-pg-wrap[data-md-state="error"] .md-pg-ring { animation: none; }
        ${CP} .md-pg-wrap[data-md-state="error"] .md-pg-ring { border-color: var(--pink); }
        ${CP} .md-pg-num {
            padding: 3px 10px; border-radius: 999px;
            background: rgba(14, 11, 24, 0.78); color: #ffffff;
            border: 2px solid var(--bd); box-shadow: var(--sh-sm);
            font: 800 11px/1.2 'JetBrains Mono', monospace; letter-spacing: .04em;
        }
        @keyframes mdPgSpin { to { transform: rotate(360deg); } }
        html[data-md-page="chapter"][data-md-stretch="1"] .md-pg-wrap {
            width: 100vw !important; max-width: 100vw !important; border-inline: 0 !important;
        }
        ${CP} #discuscontainer { display: block !important; }
        ${CP} #cw-comments { display: block !important; }
        ${CP} .chapter-info {
            width: min(calc(var(--md-base) * max(var(--md-zoom), .75) + 4px), calc(100% - 24px), 1000px);
            margin: 22px auto !important; padding: 14px 16px !important; text-align: center;
            background: var(--card) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd); border-radius: 12px; box-shadow: var(--sh);
        }
        ${CP} .chapter-info h1 { margin: 0; font: 900 clamp(18px, 2.6vw, 24px)/1.2 'DM Sans', sans-serif; }
        ${CP} .chapter-info h1 a {
            color: var(--ink) !important; padding: 0 4px;
            background: linear-gradient(transparent 62%, var(--yellow) 62%);
        }
        ${CP} .chapter-info h1 a:hover { background: var(--yellow); }
        ${CP} .chapter-info h2 {
            display: inline-block; margin: 8px 0 12px; padding: 1px 12px;
            background: var(--blue); color: var(--ink) !important; border: var(--bw) solid var(--bd); border-radius: 999px;
            font: 800 13px/1.6 'JetBrains Mono', monospace; box-shadow: var(--sh-sm);
        }
        ${CP} .chapter-info:not(:has(h1)) { padding-block: 12px !important; }
        ${CP} .chapters-nav { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: center; }
        ${CP} .chapters-nav select {
            flex: 1 1 150px; max-width: 280px; min-width: 0; height: 40px; margin: 0 !important; font-size: 14px !important;
        }
        ${CP} .chapters-nav :is(a.prevchap, a.nextchap) { display: none !important; }
        ${CP} .md-nav {
            display: inline-flex !important; align-items: center; justify-content: center; gap: 6px; height: 40px; padding: 0 16px;
            background: var(--lime); color: var(--ink) !important; border: var(--bw) solid var(--bd); border-radius: 8px; box-shadow: var(--sh-sm);
            font: 800 13px 'DM Sans', sans-serif; text-transform: uppercase; letter-spacing: .04em; white-space: nowrap;
            transition: transform .1s, box-shadow .1s, background .1s;
        }
        ${CP} .md-nav:hover { background: var(--yellow); transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--bd); }
        ${CP} .md-nav[aria-disabled="true"] { opacity: .35; pointer-events: none; box-shadow: none; }

        /* reader dock */
        #md-dock {
            position: fixed; left: 50%; bottom: 14px; z-index: 120; transform: translateX(-50%);
            display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px;
            max-width: calc(100vw - 20px); padding: 7px;
            background: var(--card); color: var(--ink); border: var(--bw) solid var(--bd); border-radius: 12px; box-shadow: var(--sh);
            transition: transform .25s ease, opacity .25s ease;
        }
        #md-dock.hide { transform: translate(-50%, calc(100% + 28px)); opacity: 0; pointer-events: none; }
        #md-dock button {
            display: inline-flex; align-items: center; justify-content: center; gap: 6px;
            height: 38px; min-width: 38px; padding: 0 9px !important; margin: 0;
            background: var(--card) !important; color: var(--ink) !important; border-radius: 8px !important;
            font: 800 12.5px 'DM Sans', sans-serif !important; text-transform: uppercase; letter-spacing: .03em;
        }
        #md-dock button:hover:not(:disabled) { background: var(--yellow) !important; }
        #md-dock button svg { flex: none; }
        #md-dock .md-sep { width: var(--bw); align-self: stretch; margin: 2px 2px; background: var(--ink); }
        #md-dock .md-zoom { min-width: 54px; font: 800 12px 'JetBrains Mono', monospace !important; letter-spacing: 0; }
        #md-dock .md-dl { --p: 0%; min-width: 86px; }
        #md-dock .md-dl[data-state="busy"] { background: linear-gradient(90deg, var(--lime) var(--p), var(--card) var(--p)) !important; }
        #md-dock .md-dl[data-state="done"] { background: var(--lime) !important; }
        #md-dock .md-dl[data-state="error"] { background: var(--pink) !important; }
        #md-dock [data-act="bg"] svg { transition: transform .25s; }
        html[data-md-bg="dark"] #md-dock [data-act="bg"] svg { transform: rotate(180deg); }
        html[data-md-bg="black"] #md-dock [data-act="bg"] svg { transform: rotate(360deg); }
        #md-toast {
            position: fixed; left: 50%; bottom: 84px; z-index: 130; transform: translateX(-50%);
            max-width: calc(100vw - 24px); padding: 8px 14px; background: var(--ink-bg); color: var(--on-ink);
            border-radius: 8px; font: 700 13px 'DM Sans', sans-serif; opacity: 0; pointer-events: none; transition: opacity .2s;
        }
        #md-toast.show { opacity: 1; }

        /* Document-Start Frosted-Blur Loading Curtain (#md-loader) — MangaDemon Crest Edition */
        #md-loader {
            position: fixed !important; inset: 0 !important; z-index: 2147483640 !important;
            display: flex !important; align-items: center !important; justify-content: center !important;
            padding: 20px !important; box-sizing: border-box !important;
            background:
                radial-gradient(ellipse 55% 45% at 50% 48%, color-mix(in srgb, var(--yellow, #5a3fc2) 22%, transparent), transparent 72%),
                color-mix(in srgb, var(--page-bg, #150f26) 66%, transparent) !important;
            backdrop-filter: blur(18px) saturate(1.15) !important;
            -webkit-backdrop-filter: blur(18px) saturate(1.15) !important;
            transition: opacity .26s ease !important;
            pointer-events: all !important;
        }
        html[data-md-mode="novels"] #md-loader {
            background:
                radial-gradient(ellipse 55% 45% at 50% 48%, color-mix(in srgb, var(--lime, #238c7c) 22%, transparent), transparent 72%),
                color-mix(in srgb, var(--page-bg, #0f1523) 68%, transparent) !important;
        }
        #md-loader.is-done { opacity: 0 !important; pointer-events: none !important; }
        #md-loader .md-ld-card {
            display: flex; align-items: center; gap: 14px;
            padding: 14px 20px 14px 16px;
            background: var(--card, #241b3d); color: var(--ink, #ece8ff);
            border: 3px solid var(--bd, #000); border-radius: 12px;
            box-shadow: 5px 5px 0 var(--bd, #000);
            transition: transform .24s ease, opacity .24s ease;
        }
        #md-loader.is-done .md-ld-card { transform: scale(0.96) translateY(4px); opacity: 0; }
        #md-loader .md-ld-crest {
            width: 44px; height: 44px; flex: 0 0 44px;
            display: grid; place-items: center; overflow: hidden;
            background: #161616;
            border: 2.5px solid var(--bd, #000); border-radius: 10px;
            box-shadow: 2px 2px 0 var(--bd, #000);
            color: var(--yellow, #7c5cff);
        }
        #md-loader .md-ld-crest img {
            width: 32px !important; height: 32px !important; object-fit: contain !important; display: block !important;
            border: 0 !important; box-shadow: none !important; margin: 0 !important;
            animation: mdLogoPulse 1.25s ease-in-out infinite;
        }
        @keyframes mdLogoPulse {
            0%, 100% { transform: scale(0.92); opacity: .88; }
            50% { transform: scale(1.07); opacity: 1; }
        }
        #md-loader .md-ld-body { display: flex; flex-direction: column; gap: 6px; min-width: 158px; }
        #md-loader .md-ld-top { display: flex; align-items: center; gap: 7px; }
        #md-loader .md-ld-brand {
            font: 900 14.5px/1 'DM Sans', system-ui, sans-serif;
            letter-spacing: .04em; text-transform: uppercase; color: var(--ink, #ece8ff);
        }
        html[data-md-mode="novels"] #md-loader .md-ld-brand { font-family: 'Lora', Georgia, serif; letter-spacing: .02em; }
        #md-loader .md-ld-tag {
            padding: 2px 6px; border-radius: 5px; border: 1.5px solid var(--bd, #000);
            background: var(--yellow, #5a3fc2); color: #fff;
            font: 800 9.5px/1.2 'JetBrains Mono', monospace; text-transform: uppercase; letter-spacing: .07em;
        }
        html[data-md-mode="novels"] #md-loader .md-ld-tag { background: var(--lime, #238c7c); }
        #md-loader .md-ld-msg {
            font: 700 11px/1 'JetBrains Mono', monospace; color: var(--muted, #a9a0d0);
            text-transform: uppercase; letter-spacing: .06em;
        }
        #md-loader .md-ld-bars { display: flex; gap: 5px; margin-top: 2px; }
        #md-loader .md-ld-bars span {
            flex: 1; height: 6px; border-radius: 3px; border: 1.5px solid var(--bd, #000);
            background: var(--soft, #33295a); transform-origin: center;
            animation: mdBarPulse .95s ease-in-out infinite;
        }
        #md-loader .md-ld-bars span:nth-child(1) { --bar-c: var(--yellow, #5a3fc2); animation-delay: 0s; }
        #md-loader .md-ld-bars span:nth-child(2) { --bar-c: var(--pink, #a3315f); animation-delay: .16s; }
        #md-loader .md-ld-bars span:nth-child(3) { --bar-c: var(--lime, #1b7f68); animation-delay: .32s; }
        @keyframes mdCrestPulse {
            0%, 100% { transform: scale(0.86) rotate(0deg); opacity: .72; }
            50% { transform: scale(1.12) rotate(45deg); opacity: 1; }
        }
        @keyframes mdBarPulse {
            0%, 100% { background: var(--soft, #33295a); transform: scaleY(0.82); }
            45% { background: var(--bar-c); transform: scaleY(1.15); }
        }
        @media (prefers-reduced-motion: reduce) {
            #md-loader .md-ld-crest img, #md-loader .md-ld-bars span { animation: none !important; }
        }

        /* Hide native scrollbar in chapter reader (replaced by #md-progress rail) */
        html[data-md-page="chapter"],
        html[data-md-page="chapter"] body {
            scrollbar-width: none !important;
            -ms-overflow-style: none !important;
        }
        html[data-md-page="chapter"]::-webkit-scrollbar,
        html[data-md-page="chapter"] body::-webkit-scrollbar {
            display: none !important;
            width: 0 !important;
            height: 0 !important;
        }

        /* Synced Reader Top Bar (#md-rbar), Clamped Progress Rail (#md-progress), Icon Swaps & Modals */
        html[data-md-page="chapter"] body > nav { display: none !important; }
        html[data-md-page="chapter"] .chapter-info { display: none !important; }
        html[data-md-nr] [data-md-ntext][data-md-ntext][data-md-ntext] { padding-top: 36px !important; padding-bottom: 64px !important; }
        #disqus_thread, #discuscontainer:has(#disqus_thread), center:has(#disqus_thread) { display: none !important; }
        html[data-md-page="chapter"][data-md-stretch="1"] img.imgholder {
            width: 100% !important; max-width: 100% !important; border-inline: 0 !important;
        }
        #md-rbar {
            position: fixed; top: 0; left: 0; right: 0; z-index: 125;
            display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 10px;
            box-sizing: border-box; padding: max(9px, env(safe-area-inset-top)) 16px 9px;
            background: var(--card); color: var(--ink);
            border-bottom: var(--bw) solid var(--bd); box-shadow: 0 4px 0 var(--bd);
            transition: transform .22s cubic-bezier(.22, 1, .36, 1), opacity .2s ease;
        }
        html[data-md-page="chapter"][data-md-navhide="1"] #md-rbar {
            transform: translateY(calc(-100% - 12px)); opacity: 0; pointer-events: none;
        }
        #md-rbar .md-rb-left { display: inline-flex; align-items: center; gap: 8px; justify-self: start; min-width: 0; }
        #md-rbar .md-rb-right { display: inline-flex; align-items: center; gap: 8px; justify-self: end; min-width: 0; }
        #md-rbar a.md-rb-btn, #md-rbar button.md-rb-btn {
            display: inline-flex; align-items: center; justify-content: center; gap: 7px; flex: 0 0 auto;
            height: 36px; padding: 0 11px; box-sizing: border-box;
            background: var(--card); color: var(--ink) !important;
            border: var(--bw) solid var(--bd); border-radius: 8px; box-shadow: var(--sh-sm);
            font: 800 12px/1 'DM Sans', sans-serif; letter-spacing: .04em; text-transform: uppercase;
            text-decoration: none !important; cursor: pointer;
            transition: transform .12s ease, box-shadow .12s ease, background-color .14s ease, color .14s ease;
        }
        #md-rbar a.md-rb-btn:hover, #md-rbar button.md-rb-btn:hover { background: var(--yellow); color: #000 !important; transform: translate(-1px, -1px); box-shadow: 3px 3px 0 var(--bd); }
        #md-rbar .md-rb-btn:active, #md-rbar .md-rb-chap:active, #md-dock button:active:not(:disabled) { transform: scale(0.96) !important; }
        #md-rbar .md-rb-btn svg { width: 17px; height: 17px; flex: none; }
        #md-rbar .md-rb-title {
            justify-self: center; text-align: center; min-width: 0; max-width: min(46vw, 440px);
            display: flex; flex-direction: column; align-items: center; gap: 3px;
        }
        #md-rbar .md-rb-title b {
            display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
            font: 900 13.5px/1.15 'DM Sans', sans-serif; color: var(--ink);
        }
        #md-rbar .md-rb-chap {
            display: inline-flex; align-items: center; gap: 5px; padding: 2px 10px;
            border-radius: 7px; border: 2px solid var(--bd); background: var(--soft); color: var(--ink);
            box-shadow: var(--sh-sm); font: 800 11px/1.35 'JetBrains Mono', monospace;
            cursor: pointer; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
            transition: transform .12s ease, background-color .14s ease, color .14s ease;
        }
        #md-rbar .md-rb-chap:hover { background: var(--yellow); color: #000; }
        #md-dock .md-ic-swap {
            position: relative; display: inline-flex; width: 18px; height: 18px; align-items: center; justify-content: center;
        }
        #md-dock .md-ic-swap > span {
            position: absolute; inset: 0; display: inline-flex; align-items: center; justify-content: center;
            transition: opacity .16s ease, transform .18s ease, filter .16s ease;
        }
        #md-dock .md-ic-swap .ic-b, #md-dock button.is-on .md-ic-swap .ic-a {
            opacity: 0; transform: scale(0.75); filter: blur(2px);
        }
        #md-dock button.is-on .md-ic-swap .ic-b {
            opacity: 1; transform: scale(1); filter: blur(0);
        }
        #md-dock button.is-on {
            background: var(--yellow) !important; color: #000 !important; border-color: var(--bd) !important;
        }
        #md-progress {
            position: fixed; top: 12px; bottom: var(--md-prog-bottom, 12px); right: 8px;
            width: 6px; border-radius: 999px; background: rgba(127, 127, 127, 0.25);
            border: 1px solid var(--bd); z-index: 118; cursor: pointer; overflow: hidden;
            transition: opacity .2s ease, width .15s ease;
        }
        #md-progress:hover { width: 9px; }
        #md-progress[data-side="left"] { left: 8px; right: auto; }
        #md-progress[data-side="off"] { display: none !important; }
        #md-progress-fill {
            width: 100%; height: var(--md-prog-pct, 0%); background: var(--yellow); border-radius: 999px;
            transition: height .08s linear;
        }
        :fullscreen #md-progress, :-webkit-full-screen #md-progress { display: none !important; }
        .md-rchap-list {
            display: flex; flex-direction: column; gap: 7px; max-height: 54vh; overflow-y: auto; padding: 2px 4px 4px 2px;
        }
        .md-rchap-item {
            display: flex; align-items: center; justify-content: space-between; gap: 10px;
            padding: 9px 12px; border-radius: 8px; border: 2px solid var(--bd);
            background: var(--cream); color: var(--ink) !important; box-shadow: var(--sh-sm);
            text-decoration: none !important; font: 800 13px/1.3 'JetBrains Mono', monospace;
            transition: transform .12s ease, background-color .14s ease, color .14s ease;
        }
        .md-rchap-item:hover { transform: translate(-1px, -1px); box-shadow: var(--sh); background: var(--soft); }
        .md-rchap-item.is-cur { background: var(--yellow) !important; color: #000 !important; }
        .md-rchap-tools { display: flex; align-items: center; gap: 8px; }
        .md-rchap-tools .md-search-input { flex: 1; min-width: 0; }
        .md-rchap-bm-filter {
            flex: 0 0 auto; display: inline-flex; align-items: center; gap: 5px;
            height: 40px; padding: 0 12px; border-radius: 8px; border: 2px solid var(--bd);
            background: var(--cream); color: var(--ink); box-shadow: var(--sh-sm);
            font: 800 12px/1 'JetBrains Mono', monospace; cursor: pointer;
            transition: transform .12s ease, background-color .14s ease, color .14s ease;
        }
        .md-rchap-bm-filter svg { width: 14px; height: 14px; }
        .md-rchap-bm-filter.active { background: #f5b942 !important; color: #000 !important; }
        .md-rchap-row { display: flex; align-items: stretch; gap: 6px; }
        .md-rchap-row .md-rchap-item { flex: 1; min-width: 0; }
        .md-rchap-bm {
            flex: 0 0 38px; display: inline-flex; align-items: center; justify-content: center;
            border-radius: 8px; border: 2px solid var(--bd); background: var(--cream); color: var(--muted);
            box-shadow: var(--sh-sm); cursor: pointer;
            transition: transform .12s ease, background-color .14s ease, color .14s ease;
        }
        .md-rchap-bm svg { width: 15px; height: 15px; }
        .md-rchap-bm:hover { color: var(--ink); transform: translate(-1px, -1px); }
        .md-rchap-bm.is-bm { background: #f5b942 !important; color: #000 !important; }
        #md-rbar .md-rb-btn.is-bm { background: #f5b942 !important; color: #000 !important; }
        /* Gold border for bookmarked chapters across Overview & Chapter Switcher */
        #chapters-list a.chplinks[data-md-bm],
        #md-novel-ov a.md-nov-ch[data-md-bm],
        .md-rchap-item[data-md-bm] {
            border-color: #f5b942 !important;
            box-shadow: 0 0 0 1px rgba(245, 185, 66, 0.35), var(--sh-sm) !important;
        }
        /* Keep chapter date aligned right beside the bookmark button instead of floating center */
        #chapters-list a.chplinks > :not(.md-ov-ch-bm):last-of-type,
        #chapters-list a.chplinks > span:not(.md-ov-ch-bm),
        #md-novel-ov a.md-nov-ch > span:not(.md-ov-ch-bm) {
            margin-left: auto;
        }
        /* Overview chapter row bookmark button */
        .md-ov-ch-bm {
            flex: 0 0 auto; display: inline-flex !important; align-items: center !important; justify-content: center !important;
            width: 28px !important; height: 28px !important; margin-left: 8px !important; padding: 0 !important;
            border-radius: 6px !important; border: 1.5px solid var(--bd) !important;
            background: transparent !important; color: var(--muted) !important; box-shadow: none !important; cursor: pointer !important;
        }
        .md-ov-ch-bm svg { width: 13px; height: 13px; }
        .md-ov-ch-bm:hover { background: var(--soft) !important; color: var(--ink) !important; }
        .md-ov-ch-bm.is-bm { background: #f5b942 !important; color: #000 !important; border-color: #f5b942 !important; }
        /* Library Bookmarked Chapters & Starred Comments list view */
        .md-lib-list { display: flex; flex-direction: column; gap: 10px; }
        .md-lib-row {
            position: relative; display: flex; align-items: center; gap: 12px;
            padding: 10px 36px 10px 10px; border-radius: 10px; border: 2px solid var(--bd);
            background: var(--cream); color: var(--ink); box-shadow: var(--sh-sm);
            text-decoration: none !important; transition: transform .12s ease, box-shadow .12s ease;
        }
        .md-lib-row:hover { transform: translate(-1px, -1px); box-shadow: var(--sh); }
        .md-lib-row-cov {
            width: 44px; height: 62px; flex: 0 0 44px; border-radius: 6px; overflow: hidden;
            border: 2px solid var(--bd); background: var(--soft); display: grid; place-items: center;
            font: 900 12px/1 'DM Sans', sans-serif; color: var(--muted);
        }
        .md-lib-row-cov img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .md-lib-row-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
        .md-lib-row-title { font: 800 13.5px/1.25 'DM Sans', sans-serif; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .md-lib-row-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font: 700 11px/1.2 'JetBrains Mono', monospace; color: var(--muted); }
        .md-lib-row-pill {
            display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: 999px;
            background: #f5b942; color: #000; border: 1.5px solid var(--bd); font: 800 10.5px/1.2 'JetBrains Mono', monospace;
        }
        .md-lib-row-snip {
            font: 500 12.5px/1.4 'DM Sans', sans-serif; color: var(--ink); opacity: .9;
            display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
        }
        .md-lib-row-rm {
            position: absolute; top: 8px; right: 8px; width: 24px; height: 24px; padding: 0 !important;
            border-radius: 6px !important; border: 1.5px solid var(--bd) !important; background: var(--soft) !important;
            color: var(--ink) !important; font: 800 14px/1 sans-serif !important; cursor: pointer;
            display: inline-flex; align-items: center; justify-content: center;
        }
        .md-lib-row-rm:hover { background: var(--pink) !important; color: #000 !important; }
        .md-set-sec { display: flex; flex-direction: column; gap: 8px; }
        .md-set-lbl {
            font: 800 11px/1 'JetBrains Mono', monospace; text-transform: uppercase; letter-spacing: .07em; color: var(--muted);
        }
        .md-seg { display: grid; grid-template-columns: repeat(auto-fit, minmax(84px, 1fr)); gap: 8px; }
        .md-seg button {
            padding: 9px 12px !important; border-radius: 8px !important; border: 2px solid var(--bd) !important;
            background: var(--cream) !important; color: var(--ink) !important;
            box-shadow: var(--sh-sm) !important; font: 800 12.5px/1.2 'JetBrains Mono', monospace !important; cursor: pointer;
            transition: transform .12s ease, background-color .14s ease, color .14s ease;
        }
        .md-seg button:hover { transform: translate(-1px, -1px); }
        .md-seg button.active { background: var(--yellow) !important; color: #000 !important; }
        html[data-md-theme="dark"] .md-seg button.active { color: #ffffff !important; }
        .md-toggle-row {
            display: flex; align-items: center; justify-content: space-between; gap: 12px;
            padding: 10px 12px; border-radius: 8px; border: 2px solid var(--bd);
            background: var(--cream); box-shadow: var(--sh-sm); cursor: pointer; user-select: none;
        }
        .md-toggle-meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
        .md-toggle-meta strong { font: 800 13px/1.2 'DM Sans', sans-serif; color: var(--ink); }
        .md-toggle-meta span { font: 600 11px/1.25 'JetBrains Mono', monospace; color: var(--muted); }
        .md-switch {
            position: relative !important; flex: 0 0 auto; width: 52px !important; height: 30px !important;
            padding: 0 !important; margin: 0 !important; border-radius: 999px !important;
            border: 2px solid var(--bd) !important; box-shadow: var(--sh-sm) !important;
            background: var(--soft) !important; cursor: pointer; box-sizing: border-box !important;
            transition: background-color .2s ease;
        }
        .md-switch[aria-checked="true"] { background: var(--lime) !important; }
        .md-switch-knob {
            position: absolute; top: 0; bottom: 0; left: 3px; margin: auto 0;
            width: 20px; height: 20px; border-radius: 50%;
            background: #ffffff; border: 2px solid var(--bd); box-sizing: border-box;
            transition: transform .2s cubic-bezier(.34, 1.4, .64, 1);
        }
        .md-switch[aria-checked="true"] .md-switch-knob { transform: translateX(22px); }
        .md-range-row {
            display: flex; align-items: center; gap: 12px; padding: 10px 12px;
            border-radius: 8px; border: 2px solid var(--bd); background: var(--cream); box-shadow: var(--sh-sm);
        }
        .md-range-track { flex: 1; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
        .md-range-row input[type="range"] { width: 100%; flex: 1; margin: 0; accent-color: var(--yellow); }
        .md-range-val {
            min-width: 68px; text-align: right; font: 800 12.5px/1 'JetBrains Mono', monospace;
            font-variant-numeric: tabular-nums; color: var(--ink);
        }
        .md-range-ticks {
            display: grid; grid-template-columns: repeat(6, 1fr); width: 100%;
            font: 700 10.5px/1 'JetBrains Mono', monospace; color: var(--muted);
        }
        .md-range-ticks span { text-align: center; }
        .md-range-ticks span:first-child { text-align: left; }
        .md-range-ticks span:last-child { text-align: right; }
        /* End-of-Chapter Atmospheric Stage (#md-eoc) — cover-tinted glow + Neobrutalist frame wrapping comments */
        #md-eoc {
            --eoc-r: 112; --eoc-g: 52; --eoc-b: 168;
            display: block !important; position: relative !important; overflow: visible !important;
            width: min(var(--col-r), calc(100% - 24px), 960px) !important;
            margin: 36px auto 92px !important; padding: 0 !important; box-sizing: border-box !important;
            background: #120c21 !important;
            color: #ffffff;
            border: var(--bw) solid var(--bd) !important; border-radius: 16px !important; box-shadow: var(--sh) !important;
            font-family: 'DM Sans', system-ui, sans-serif; text-align: left;
        }
        html[data-md-mode="novels"] #md-eoc {
            --eoc-r: 28; --eoc-g: 106; --eoc-b: 96;
        }
        #md-eoc .md-eoc-bg {
            position: absolute !important; inset: 0 !important; z-index: 0 !important; pointer-events: none;
            overflow: hidden !important; border-radius: calc(16px - var(--bw)) !important;
            background: #120c21;
        }
        #md-eoc .md-eoc-bg img {
            width: 100%; height: 100%; object-fit: cover; display: block;
            transform: scale(1.18);
            filter: blur(34px) saturate(1.4) brightness(0.42);
            opacity: 0; transition: opacity .45s ease;
        }
        #md-eoc .md-eoc-bg img.is-ready { opacity: .68; }
        #md-eoc .md-eoc-bg::after {
            content: ""; position: absolute; inset: 0;
            background:
                radial-gradient(ellipse 88% 52% at 50% 6%, rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.78) 0%, transparent 72%),
                linear-gradient(to bottom,
                    rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.74) 0%,
                    rgba(var(--eoc-r), var(--eoc-g), var(--eoc-b), 0.48) 32%,
                    rgba(34, 21, 58, 0.84) 64%,
                    rgba(18, 12, 33, 0.98) 100%);
            transition: background .45s ease;
        }
        html #md-eoc > .md-eoc-inner {
            position: relative !important; inset: auto !important; z-index: 1 !important;
            display: flex !important; flex-direction: column !important; gap: 16px !important;
            padding: 24px 22px 24px !important; margin: 0 !important;
            transform: none !important; translate: none !important; box-sizing: border-box !important;
        }
        html #md-eoc .md-eoc-top {
            position: relative !important; inset: auto !important;
            display: flex !important; flex-wrap: wrap !important; align-items: center !important; justify-content: space-between !important;
            gap: 10px !important; margin: 0 !important; padding: 0 !important;
            transform: none !important; translate: none !important;
        }
        html #md-eoc .md-eoc-pill {
            position: relative !important; inset: auto !important;
            display: inline-flex !important; align-items: center !important; gap: 9px !important;
            height: 44px !important; box-sizing: border-box !important; margin: 0 !important; padding: 0 15px 0 5px !important;
            background: rgba(14, 11, 24, 0.74) !important; color: #ffffff !important; text-decoration: none !important;
            border: 2.5px solid var(--bd) !important; border-radius: 999px !important; box-shadow: var(--sh-sm) !important;
            font: 800 12px/1 'DM Sans', sans-serif !important; text-transform: uppercase; letter-spacing: .05em;
            backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
            translate: none !important;
            transition: transform .12s ease, background-color .14s ease, box-shadow .12s ease;
        }
        html #md-eoc .md-eoc-pill:hover { background: var(--yellow) !important; color: #000000 !important; transform: translate(-1px, -1px); box-shadow: 3px 3px 0 var(--bd) !important; }
        html #md-eoc .md-eoc-pill:active { transform: scale(0.96); }
        #md-eoc .md-eoc-ava {
            width: 32px !important; height: 32px !important; border-radius: 50% !important; overflow: hidden !important; flex: 0 0 32px !important;
            border: 2px solid var(--bd) !important; background: rgba(255,255,255,.12);
            display: grid !important; place-items: center !important; font: 900 11px/1 'DM Sans', sans-serif; color: #fff;
        }
        #md-eoc .md-eoc-ava img { width: 100%; height: 100%; object-fit: cover; display: block; }
        html #md-eoc .md-eoc-acts {
            position: relative !important; inset: auto !important;
            display: inline-flex !important; align-items: center !important; gap: 6px !important;
            height: 44px !important; box-sizing: border-box !important; margin: 0 !important; padding: 0 6px !important;
            background: rgba(14, 11, 24, 0.74) !important; border: 2.5px solid var(--bd) !important; border-radius: 999px !important;
            box-shadow: var(--sh-sm) !important; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
            transform: none !important; translate: none !important;
        }
        #md-eoc .md-eoc-act-btn {
            display: inline-flex !important; align-items: center !important; gap: 6px !important;
            height: 32px !important; padding: 0 12px !important; margin: 0 !important;
            border-radius: 999px !important; border: 2px solid var(--bd) !important; box-shadow: none !important;
            background: rgba(255,255,255,0.12) !important; color: #ffffff !important;
            font: 800 11.5px/1 'DM Sans', sans-serif !important; text-transform: uppercase; letter-spacing: .04em;
            cursor: pointer; transition: transform .12s ease, background-color .14s ease, color .14s ease;
        }
        #md-eoc .md-eoc-act-btn svg { width: 15px; height: 15px; flex: none; }
        #md-eoc .md-eoc-act-btn:hover { background: var(--yellow) !important; color: #000000 !important; }
        #md-eoc .md-eoc-act-btn.is-saved { background: var(--lime) !important; color: #ffffff !important; }
        #md-eoc .md-eoc-act-btn:active { transform: scale(0.96); }
        #md-eoc .md-eoc-banner {
            position: relative; width: 100%; min-height: 290px; padding: 12px 0 8px;
            border: 0 !important; box-shadow: none !important; background: transparent !important;
            display: flex; flex-direction: column; align-items: center; justify-content: flex-end;
            overflow: hidden;
        }
        #md-eoc .md-eoc-artwrap {
            position: relative; width: min(260px, 68vw); aspect-ratio: 2 / 3;
            display: flex; align-items: flex-end; justify-content: center;
            -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 58%, transparent 100%);
            mask-image: linear-gradient(to bottom, #000 0%, #000 58%, transparent 100%);
            pointer-events: none;
        }
        #md-eoc .md-eoc-artwrap img {
            width: 100%; height: 100%; object-fit: cover; object-position: top center;
            border-radius: 14px; border: 0 !important; box-shadow: none !important;
            display: block; opacity: 0; transition: opacity .35s ease;
        }
        #md-eoc .md-eoc-artwrap img.is-ready { opacity: 1; }
        #md-eoc .md-eoc-btxt {
            position: relative; z-index: 2; width: 100%; max-width: 780px; margin: -40px auto 0; padding: 0 18px 4px;
            text-align: center; box-sizing: border-box;
            display: flex; flex-direction: column; align-items: center; gap: 8px;
        }
        #md-eoc .md-eoc-btxt h2 {
            margin: 0; font: 900 clamp(18px, 2.6vw, 28px)/1.18 'DM Sans', sans-serif;
            color: #ffffff; text-wrap: balance; overflow-wrap: anywhere; text-shadow: 0 2px 12px rgba(0,0,0,0.7);
        }
        html[data-md-mode="novels"] #md-eoc .md-eoc-btxt h2 { font-family: 'Lora', Georgia, serif; }
        #md-eoc .md-eoc-chap-tag {
            display: inline-flex; align-items: center; padding: 3px 11px;
            background: rgba(14, 11, 24, 0.78); color: #ffffff;
            border: 2px solid var(--bd); border-radius: 999px; box-shadow: var(--sh-sm);
            font: 800 11.5px/1.3 'JetBrains Mono', monospace; letter-spacing: .04em;
        }
        #md-eoc .md-eoc-bar {
            display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
            padding: 14px 16px; border-radius: 12px;
            background: rgba(12, 10, 22, 0.64); border: var(--bw) solid var(--bd); box-shadow: var(--sh-sm);
            backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
        }
        #md-eoc .md-eoc-status {
            display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1 1 220px;
        }
        #md-eoc .md-eoc-status strong { font: 800 15px/1.25 'DM Sans', sans-serif; color: #ffffff; }
        #md-eoc .md-eoc-status span { font: 600 12px/1.3 'JetBrains Mono', monospace; color: rgba(255,255,255,0.74); }
        #md-eoc .md-eoc-nav { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
        #md-eoc .md-eoc-btn {
            display: inline-flex; align-items: center; justify-content: center; gap: 7px;
            min-height: 42px; padding: 0 16px; border-radius: 9px;
            border: var(--bw) solid var(--bd); box-shadow: var(--sh-sm);
            text-decoration: none !important; cursor: pointer;
            font: 800 13px/1 'DM Sans', sans-serif; text-transform: uppercase; letter-spacing: .04em;
            background: rgba(255,255,255,0.12); color: #ffffff !important;
            transition: transform .12s ease, box-shadow .12s ease, background-color .14s ease;
        }
        #md-eoc .md-eoc-btn.primary { background: var(--yellow) !important; color: #ffffff !important; }
        html[data-md-mode="novels"] #md-eoc .md-eoc-btn.primary { background: var(--lime) !important; }
        html:not([data-md-theme="dark"]) #md-eoc .md-eoc-btn.primary { color: #000000 !important; }
        #md-eoc .md-eoc-btn:hover { transform: translate(-1px, -1px); box-shadow: 3px 3px 0 var(--bd); }
        #md-eoc .md-eoc-btn:active { transform: scale(0.96); }
        html[data-md-eoc="off"] #md-eoc { display: none !important; }
        #md-eoc .md-eoc-comments { width: 100%; }
        #md-eoc .md-eoc-comments:empty { display: none; }
        #md-eoc #discuscontainer { width: 100% !important; margin: 0 !important; }
        #md-eoc #cw-comments { border-radius: 12px !important; box-shadow: var(--sh-sm) !important; }

        /* Mobile Chapter Reader Optimizations (<= 768px) */
        @media (max-width: 768px) {
            ${CP} img.imgholder, ${CP} video.imgholder, ${CP} .main-width video, ${CP} .md-pg-wrap {
                width: 100% !important; max-width: 100vw !important;
                border-inline: 0 !important;
            }
            ${CP} img.imgholder { min-height: 100px; }
            #md-rbar {
                grid-template-columns: auto minmax(0, 1fr) auto;
                gap: 6px; padding: max(8px, env(safe-area-inset-top)) 10px 8px;
            }
            #md-rbar .md-rb-left, #md-rbar .md-rb-right { gap: 4px; }
            #md-rbar .md-rb-lbl { display: none; }
            #md-rbar a.md-rb-btn, #md-rbar button.md-rb-btn {
                width: 34px; height: 34px; padding: 0;
            }
            #md-rbar .md-rb-btn svg { width: 16px; height: 16px; }
            .md-rchap-bm-filter span { display: none; }
            .md-rchap-bm-filter { width: 40px; padding: 0; justify-content: center; }
            .md-ov-ch-bm { width: 32px !important; height: 32px !important; margin-left: 6px !important; }
            #chapters-list a.chplinks { padding: 8px 10px !important; gap: 6px !important; }
            #cw-comments .sort-tabs { display: grid !important; grid-template-columns: repeat(3, 1fr) !important; width: 100% !important; }
            #cw-comments .sort-tabs button { width: 100% !important; justify-content: center !important; padding: 7px 6px !important; font-size: 11px !important; }
            #cw-comments .tools-right { width: 100% !important; display: flex !important; flex-wrap: nowrap !important; gap: 6px !important; }
            #cw-comments .tools-right label.search { flex: 1 1 auto !important; min-width: 0 !important; width: auto !important; }
            #cw-comments .cw-avatar { width: 32px !important; height: 32px !important; flex: 0 0 32px !important; }
            #cw-comments .cw-comment-head { flex-wrap: nowrap !important; align-items: flex-start !important; gap: 6px 8px !important; }
            #cw-comments .author-line { flex: 1 1 auto !important; min-width: 0 !important; gap: 4px 6px !important; }
            #cw-comments .author-line:has([class*="rank-"], .md-cw-pin-badge) .cw-name { flex: 1 0 100% !important; }
            #cw-comments .comment-meta { flex: 0 0 auto !important; gap: 5px !important; }
            #cw-comments .md-cw-star { width: 24px !important; height: 24px !important; }
            #cw-comments .md-cw-pin-badge { padding: 1px 6px !important; font-size: 9.5px !important; }
            #cw-comments .cw-time { display: none !important; }
            #md-rbar .md-rb-title { max-width: 100%; gap: 2px; }
            #md-rbar .md-rb-title b { font-size: 12px; }
            #md-rbar .md-rb-chap { max-width: 100%; font-size: 10.5px; padding: 2px 8px; }
            #md-progress { width: 4px; right: 3px; }
            #md-progress[data-side="left"] { left: 3px; right: auto; }
            #md-eoc {
                width: calc(100% - 14px) !important; margin: 18px auto 84px !important; padding: 0 !important;
                border-radius: 14px !important;
            }
            #md-eoc .md-eoc-bg { border-radius: calc(14px - var(--bw)) !important; }
            html #md-eoc > .md-eoc-inner { gap: 12px !important; padding: 14px 12px 14px !important; }
            html #md-eoc .md-eoc-top { flex-wrap: nowrap !important; justify-content: space-between !important; gap: 6px !important; }
            html #md-eoc .md-eoc-pill, html #md-eoc .md-eoc-acts { height: 34px !important; border-width: 2px !important; }
            html #md-eoc .md-eoc-pill { padding: 0 10px 0 3px !important; gap: 6px !important; font-size: 10.5px !important; letter-spacing: .03em !important; min-width: 0; }
            html #md-eoc .md-eoc-pill > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            #md-eoc .md-eoc-ava { width: 24px !important; height: 24px !important; flex-basis: 24px !important; }
            html #md-eoc .md-eoc-acts { padding: 0 4px !important; gap: 4px !important; flex: 0 0 auto; }
            #md-eoc .md-eoc-act-btn { height: 26px !important; padding: 0 8px !important; gap: 4px !important; font-size: 10px !important; }
            #md-eoc .md-eoc-act-btn svg { width: 13px; height: 13px; }
            #md-eoc .md-eoc-banner { min-height: 0 !important; padding: 4px 0 0 !important; }
            #md-eoc .md-eoc-artwrap { width: min(172px, 48vw) !important; }
            #md-eoc .md-eoc-btxt { margin-top: -32px !important; padding: 0 6px 2px !important; gap: 6px !important; }
            #md-eoc .md-eoc-btxt h2 { font-size: clamp(16px, 4.5vw, 20px) !important; line-height: 1.2 !important; }
            #md-eoc .md-eoc-chap-tag { font-size: 10.5px !important; padding: 2px 9px !important; }
            #md-eoc .md-eoc-bar { padding: 12px !important; flex-direction: column !important; align-items: stretch !important; gap: 10px !important; border-radius: 10px !important; }
            #md-eoc .md-eoc-status { flex: 0 0 auto !important; gap: 2px !important; }
            #md-eoc .md-eoc-status strong { font-size: 14px !important; }
            #md-eoc .md-eoc-status span { font-size: 11px !important; }
            #md-eoc .md-eoc-nav { width: 100%; display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
            #md-eoc .md-eoc-btn { min-height: 42px !important; padding: 0 12px !important; font-size: 12px !important; width: 100%; box-sizing: border-box; }
            #md-eoc #cw-comments .widget-head { padding: 12px !important; }
            #md-eoc #cw-comments #cw-title { font-size: 17px !important; }
            #md-eoc #cw-comments .discussion-toolbar { padding: 10px 12px !important; gap: 8px !important; }
            #md-eoc #cw-comments #cw-list { padding: 10px !important; gap: 8px !important; }
            #md-eoc #cw-comments .comment-main { padding: 10px 11px !important; gap: 9px !important; }
        }
        @media (max-width: 420px) {
            #md-eoc .md-eoc-act-btn[data-eoc="share"] span { display: none !important; }
            #md-eoc .md-eoc-act-btn[data-eoc="share"] { width: 26px !important; padding: 0 !important; justify-content: center !important; }
        }

        /* =================================================================
           COMMENTS WIDGET  (series + chapter pages)
           ================================================================= */
        #discuscontainer {
            max-width: none !important; width: var(--col-r) !important; margin: 0 auto !important; padding: 0 !important;
            border: 0 !important; background: transparent !important;
        }
        center:has(> #discuscontainer) { display: block !important; margin: 40px 0 !important; text-align: left !important; }
        ${OV} #discuscontainer { width: var(--col) !important; }
        #cw-comments {
            --ink: #ffffff !important; --muted: #a0a0a0 !important; --page: #000000 !important; --panel: #000000 !important;
            --raised: #111111 !important; --line: #333333 !important; color-scheme: dark !important;
            position: relative; margin: 0 !important; padding: 0 !important; overflow: hidden; text-align: left;
            background: #000000 !important; color: #ffffff !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 12px !important; box-shadow: var(--sh) !important;
            font: 500 15px/1.5 'DM Sans', sans-serif !important;
        }
        #cw-comments *, #cw-comments *::before, #cw-comments *::after { box-sizing: border-box; }
        #cw-comments [hidden] { display: none !important; }
        #cw-comments :where(div, section, p, span, small, strong, b, h2, h3, label, article, header, footer, form, summary, ul, li, a, time, details) {
            background: transparent !important; background-image: none !important;
            color: inherit !important; -webkit-text-fill-color: currentcolor !important;
            border: 0 !important; box-shadow: none !important; position: static;
            text-transform: none; letter-spacing: normal; opacity: 1;
        }
        #cw-comments :is(.cw-comment, .comment-main, .cw-comment-content, .cw-comment-body)::before,
        #cw-comments :is(.cw-comment, .comment-main, .cw-comment-content, .cw-comment-body)::after { display: none !important; content: none !important; }
        #cw-comments svg.icon { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
        #cw-comments svg.icon * { fill: none; stroke: currentColor; }
        #cw-comments a { text-decoration: underline !important; text-underline-offset: 3px; font-weight: 700; color: var(--yellow) !important; }

        /* account UI: composer, sign-in prompt, notifications, personal links, per-comment menu + reply */
        #cw-comments :is(.composer, #cw-composer, #cw-notifications, #cw-viewer-name, .cw-aux, details.cw-menu,
                         .cw-actions, .reactions-band, .reactions, #cw-gif-dialog, dialog#cw-gif-dialog) { display: none !important; }

        #cw-comments .widget-head {
            display: flex !important; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
            padding: 16px 20px !important; background: var(--yellow) !important; color: #000000 !important; border-bottom: var(--bw) solid var(--bd) !important;
        }
        #cw-comments .widget-head * { color: #000000 !important; -webkit-text-fill-color: #000000 !important; }
        #cw-comments .eyebrow { margin: 0 0 2px; font: 700 10.5px/1.2 'JetBrains Mono', monospace; letter-spacing: .14em; text-transform: uppercase; color: #000000 !important; }
        #cw-comments .title-line { display: flex; align-items: center; gap: 10px; }
        #cw-comments #cw-title { margin: 0; font: 900 clamp(22px, 3vw, 30px)/1.1 'DM Sans', sans-serif !important; text-transform: uppercase; letter-spacing: .01em; color: #000000 !important; }
        #cw-comments .count {
            padding: 2px 10px !important; background: #000000 !important; color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 999px !important;
            font: 800 12px/1.8 'JetBrains Mono', monospace !important;
        }
        #cw-comments .head-actions { display: flex; gap: 8px; }

        #cw-comments button, #cw-comments summary {
            display: inline-flex; align-items: center; justify-content: center; gap: 6px;
            margin: 0; padding: 5px 12px; cursor: pointer;
            background: #111111 !important; color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 8px !important; box-shadow: var(--sh-sm) !important;
            font: 800 13px/1.3 'DM Sans', sans-serif !important; text-transform: none;
        }
        #cw-comments button:hover:not(:disabled) { background: var(--yellow) !important; color: #000000 !important; -webkit-text-fill-color: #000000 !important; }

        #cw-comments .reactions-band {
            display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 20px !important;
        }
        #cw-comments .reactions-copy strong { display: block; font-weight: 800; font-size: 16px; }
        #cw-comments .reactions-copy small { display: block; color: var(--muted) !important; font-size: 13px; }
        #cw-comments .reactions { display: flex; flex-wrap: wrap; gap: 8px; }
        #cw-comments .reaction { padding: 5px 12px !important; border-radius: 999px !important; }
        #cw-comments .reaction .emoji { font-size: 18px; line-height: 1; }
        #cw-comments .reaction .number { font: 800 12px 'JetBrains Mono', monospace; }
        #cw-comments :is(.reaction, .like-btn)[aria-pressed="true"] { background: var(--lime) !important; }

        #cw-comments .discussion-toolbar {
            display: flex !important; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
            padding: 12px 20px !important; background: #0a0a0a !important; color: #ffffff !important;
            border-block: var(--bw) solid var(--bd) !important;
        }
        #cw-comments .sort-tabs { display: inline-flex; overflow: hidden; border: var(--bw) solid var(--bd) !important; border-radius: 8px; box-shadow: var(--sh-sm) !important; }
        #cw-comments .sort-tabs button {
            border: 0 !important; border-radius: 0 !important; box-shadow: none !important; height: 34px; padding: 0 16px;
            background: #111111 !important; color: #ffffff !important;
            font: 900 12.5px 'DM Sans', sans-serif !important; text-transform: uppercase; letter-spacing: .05em;
        }
        #cw-comments .sort-tabs button + button { border-left: var(--bw) solid var(--bd) !important; }
        #cw-comments .sort-tabs button[aria-pressed="true"] { background: var(--yellow) !important; color: #000000 !important; -webkit-text-fill-color: #000000 !important; }
        #cw-comments .tools-right { display: flex; align-items: center; gap: 8px; margin-left: auto; }
        #cw-comments label.search { position: relative; display: flex; align-items: center; }
        #cw-comments label.search svg { position: absolute; left: 10px; pointer-events: none; stroke: #888888; }
        #cw-comments label.search input {
            width: clamp(150px, 22vw, 230px); height: 36px; padding: 0 12px 0 32px !important;
            background: #111111 !important; color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 8px !important; box-shadow: var(--sh-sm) !important;
        }
        #cw-comments .manual-refresh { width: 36px; height: 36px; padding: 0 !important; }
        #cw-comments #cw-status { margin: 0; padding: 8px 20px 0; min-height: 0; color: #888888 !important; font: 600 12px 'JetBrains Mono', monospace; }
        #cw-comments #cw-status:empty { display: none; }

        #cw-comments #cw-list {
            display: flex !important; flex-direction: column !important; gap: 14px;
            width: auto !important; height: auto !important; overflow: visible !important;
            margin: 0 !important; padding: 16px 20px 20px !important; list-style: none;
            background: #000000 !important;
        }
        #cw-comments .cw-comment {
            display: block !important; width: auto !important; flex: none; padding: 12px 14px !important;
            background: #000000 !important; color: #ffffff !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 10px !important; box-shadow: var(--sh-sm) !important;
        }
        #cw-comments .comment-main { display: flex !important; align-items: flex-start; gap: 12px; }
        #cw-comments .cw-comment-content { flex: 1 1 auto; min-width: 0; }
        #cw-comments .cw-avatar {
            flex: 0 0 40px; width: 40px; height: 40px; display: grid; place-items: center; object-fit: cover; overflow: hidden;
            background: var(--yellow) !important; color: #000000 !important; border: var(--bw) solid var(--bd) !important; border-radius: 8px; font-weight: 900;
        }
        #cw-comments .cw-comment-head { display: flex !important; flex-wrap: nowrap !important; align-items: flex-start !important; justify-content: space-between !important; gap: 6px 12px !important; }
        #cw-comments .author-line { display: flex !important; flex-wrap: wrap !important; align-items: center !important; gap: 4px 6px !important; flex: 1 1 auto !important; min-width: 0 !important; }
        #cw-comments .cw-name { font-weight: 800; overflow-wrap: anywhere; color: #ffffff !important; }
        #cw-comments .badge {
            padding: 2px 8px !important; border-radius: 6px !important;
            background: rgba(160, 152, 200, 0.16) !important; color: #d8d4eb !important; -webkit-text-fill-color: #d8d4eb !important;
            border: 1px solid rgba(160, 152, 200, 0.30) !important;
            font: 700 10.5px/1.35 'JetBrains Mono', monospace !important; text-transform: uppercase; letter-spacing: .04em; white-space: nowrap;
        }
        /* AsuraScans-style understated rank pills (the aura gradient lives on the comment card itself) */
        #cw-comments .badge.rank-0 { background: rgba(210, 214, 224, 0.14) !important; color: #dde1eb !important; -webkit-text-fill-color: #dde1eb !important; border-color: rgba(210, 214, 224, 0.28) !important; }
        #cw-comments .badge.rank-1 { background: rgba(216, 198, 156, 0.15) !important; color: #e6d6b3 !important; -webkit-text-fill-color: #e6d6b3 !important; border-color: rgba(216, 198, 156, 0.30) !important; }
        #cw-comments .badge.rank-2 { background: rgba(61, 220, 151, 0.15) !important; color: #6ef0b4 !important; -webkit-text-fill-color: #6ef0b4 !important; border-color: rgba(61, 220, 151, 0.32) !important; }
        #cw-comments .badge.rank-3 { background: rgba(58, 141, 255, 0.17) !important; color: #80bcff !important; -webkit-text-fill-color: #80bcff !important; border-color: rgba(58, 141, 255, 0.34) !important; }
        #cw-comments .badge.rank-4 { background: rgba(148, 92, 255, 0.18) !important; color: #c4a6ff !important; -webkit-text-fill-color: #c4a6ff !important; border-color: rgba(148, 92, 255, 0.36) !important; }
        #cw-comments .badge.rank-5 { background: rgba(255, 174, 48, 0.17) !important; color: #ffc86e !important; -webkit-text-fill-color: #ffc86e !important; border-color: rgba(255, 174, 48, 0.34) !important; }
        #cw-comments .badge.rank-6 { background: rgba(255, 86, 86, 0.17) !important; color: #ff8f8f !important; -webkit-text-fill-color: #ff8f8f !important; border-color: rgba(255, 86, 86, 0.34) !important; }
        #cw-comments .badge.rank-7 { background: rgba(232, 72, 165, 0.18) !important; color: #ff99d6 !important; -webkit-text-fill-color: #ff99d6 !important; border-color: rgba(232, 72, 165, 0.35) !important; }
        #cw-comments .badge.rank-8 { background: rgba(220, 38, 62, 0.22) !important; color: #ff7084 !important; -webkit-text-fill-color: #ff7084 !important; border-color: rgba(220, 38, 62, 0.42) !important; }
        #cw-comments .comment-meta { display: flex; align-items: center; gap: 8px; }
        #cw-comments .cw-time { color: #888888 !important; font: 600 11px 'JetBrains Mono', monospace; white-space: nowrap; }
        #cw-comments .comment-collapse { width: 26px; height: 26px; padding: 0 !important; border-radius: 6px !important; box-shadow: none !important; }
        #cw-comments .cw-comment-body { margin-top: 6px; }
        #cw-comments .cw-text { white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; color: #ffffff !important; }
        #cw-comments .cw-text img { max-width: min(100%, 360px); height: auto; margin-top: 8px; border: var(--bw) solid var(--bd); border-radius: 8px; display: block; box-shadow: var(--sh-sm); }
        #cw-comments .md-cw-img-err {
            display: inline-flex !important; align-items: center; gap: 6px; margin-top: 6px; padding: 4px 10px;
            border-radius: 6px; background: #1a1829 !important; border: 1px dashed #3b3559 !important;
            color: #9e98ba !important; -webkit-text-fill-color: #9e98ba !important;
            font: 600 11.5px/1.3 'JetBrains Mono', monospace !important;
        }
        #cw-comments .cw-actions { display: flex; gap: 8px; margin-top: 8px; }
        #cw-comments .like-btn { height: 28px; padding: 0 10px !important; border-radius: 999px !important; font: 800 12px 'JetBrains Mono', monospace !important; }
        #cw-comments .cw-replies {
            display: flex; flex-direction: column; gap: 10px; margin: 12px 0 0 6px; padding-left: 14px;
            border-left: 3px solid var(--yellow);
        }
        #cw-comments .cw-replies .cw-comment { background: #0c0c0c !important; color: #ffffff !important; box-shadow: none !important; border: var(--bw) solid #222222 !important; }
        #cw-comments #cw-more { display: flex; width: calc(100% - 40px); margin: 0 20px 20px; height: 42px; background: var(--lime) !important; color: #000000 !important; text-transform: uppercase; letter-spacing: .05em; }
        #cw-comments .widget-footer {
            margin: 0 !important; padding: 12px 20px !important; background: #0a0a0a !important; border-top: var(--bw) solid var(--bd) !important;
        }
        #cw-comments .widget-footer p { margin: 0; color: #888888 !important; font: 600 11.5px 'JetBrains Mono', monospace; }
        #cw-comments dialog.cw-dialog {
            width: min(520px, calc(100vw - 32px)); padding: 0; background: #000000; color: #ffffff;
            border: var(--bw) solid var(--bd); border-radius: 12px; box-shadow: 6px 6px 0 var(--bd); font: 500 14.5px/1.5 'DM Sans', sans-serif;
        }
        #cw-comments dialog.cw-dialog::backdrop { background: rgba(0,0,0,.7); }
        #cw-comments dialog.cw-dialog .dialog-head { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; background: var(--yellow); color: #000000; border-bottom: var(--bw) solid var(--bd); }
        #cw-comments dialog.cw-dialog h3 { margin: 0; font-weight: 900; text-transform: uppercase; color: #000000; }
        #cw-comments dialog.cw-dialog #cw-dialog-body { padding: 14px 16px; color: #ffffff; }

        /* Comments readability & contrast polish (dark/light aware, elevated comment cards, legible spoilers) */
        html[data-md-theme="dark"] #cw-comments .widget-head,
        html[data-md-theme="dark"] #cw-comments .widget-head .eyebrow,
        html[data-md-theme="dark"] #cw-comments .widget-head #cw-title,
        html[data-md-theme="dark"] #cw-comments dialog.cw-dialog .dialog-head,
        html[data-md-theme="dark"] #cw-comments dialog.cw-dialog h3 {
            color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        #cw-comments .widget-head button,
        #cw-comments .widget-head button * {
            background: #141222 !important; color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
            border-color: #000000 !important;
        }
        #cw-comments .widget-head button:hover,
        #cw-comments .widget-head button:hover * {
            background: #231f3b !important; color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        #cw-comments .discussion-toolbar {
            background: #0d0c14 !important; border-block: 2px solid #242038 !important; padding: 12px 18px !important;
        }
        #cw-comments .sort-tabs { border: 2px solid #2e2948 !important; }
        #cw-comments .sort-tabs button { background: #151324 !important; color: #d6d2eb !important; -webkit-text-fill-color: #d6d2eb !important; }
        #cw-comments .sort-tabs button + button { border-left: 2px solid #2e2948 !important; }
        html[data-md-theme="dark"] #cw-comments .sort-tabs button[aria-pressed="true"],
        html[data-md-theme="dark"] #cw-comments button:hover:not(:disabled) {
            color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        #cw-comments label.search svg { stroke: #a8a2c4 !important; }
        #cw-comments label.search input {
            background: #151324 !important; border: 2px solid #2e2948 !important; color: #ffffff !important;
        }
        #cw-comments label.search input::placeholder { color: #8f89ad !important; -webkit-text-fill-color: #8f89ad !important; }
        #cw-comments .manual-refresh { background: #151324 !important; border: 2px solid #2e2948 !important; }
        #cw-comments #cw-list { display: flex !important; flex-direction: column !important; gap: 10px !important; padding: 14px 18px 18px !important; }
        #cw-comments #cw-list > .cw-comment[data-md-starred="1"] {
            order: -1 !important;
            border-color: #f5b942 !important;
            box-shadow: 0 0 0 1px rgba(245, 185, 66, 0.35), 0 4px 14px rgba(245, 185, 66, 0.14) !important;
        }
        #cw-comments .cw-comment[data-md-starred="1"] > .comment-main {
            background: radial-gradient(ellipse 68% 92% at 0% 0%, rgba(245, 185, 66, 0.18) 0%, rgba(245, 185, 66, 0.04) 50%, transparent 80%), #14121f !important;
        }
        #cw-comments .md-cw-star {
            display: inline-flex !important; align-items: center !important; justify-content: center !important;
            width: 26px !important; height: 26px !important; padding: 0 !important; margin: 0 !important;
            border-radius: 6px !important; border: 1.5px solid #2e2948 !important;
            background: #171426 !important; color: #9c95b8 !important; -webkit-text-fill-color: #9c95b8 !important;
            cursor: pointer !important; transition: transform .12s ease, background-color .15s ease, color .15s ease, border-color .15s ease !important;
        }
        #cw-comments .md-cw-star svg { width: 13px !important; height: 13px !important; }
        #cw-comments .md-cw-star:hover {
            border-color: #f5b942 !important; color: #f5b942 !important; -webkit-text-fill-color: #f5b942 !important;
            transform: scale(1.06);
        }
        #cw-comments .md-cw-star.is-starred {
            background: rgba(245, 185, 66, 0.2) !important; border-color: #f5b942 !important;
            color: #f5b942 !important; -webkit-text-fill-color: #f5b942 !important;
        }
        #cw-comments .md-cw-pin-badge {
            display: inline-flex !important; align-items: center !important; gap: 4px !important;
            padding: 2px 7px !important; border-radius: 999px !important;
            background: rgba(245, 185, 66, 0.18) !important; border: 1px solid rgba(245, 185, 66, 0.55) !important;
            color: #ffd166 !important; -webkit-text-fill-color: #ffd166 !important;
            font: 800 10px/1.2 'JetBrains Mono', monospace !important; letter-spacing: .05em !important;
            text-transform: uppercase !important;
        }
        #cw-comments .cw-comment {
            padding: 0 !important; border: 2px solid #242038 !important; border-radius: 10px !important;
            box-shadow: 0 2px 0 #141122 !important; overflow: hidden;
        }
        #cw-comments .comment-main {
            background: #11101b !important; padding: 13px 15px !important; gap: 12px !important;
        }
        #cw-comments .cw-avatar { border: 2px solid #2e2948 !important; }
        #cw-comments .cw-name { font: 800 14px/1.25 'DM Sans', sans-serif !important; color: #ffffff !important; }
        #cw-comments .cw-time { color: #a9a3c4 !important; font: 600 11.5px/1 'JetBrains Mono', monospace !important; }
        #cw-comments .comment-collapse {
            background: #1a1829 !important; border: 1.5px solid #353052 !important; color: #d6d2eb !important;
        }
        #cw-comments .cw-comment-body { margin-top: 7px !important; }
        #cw-comments .cw-text {
            font: 500 14.5px/1.62 'DM Sans', sans-serif !important; color: #f2f1f8 !important;
            -webkit-text-fill-color: #f2f1f8 !important;
        }
        #cw-comments .cw-replies {
            margin: 0 !important; padding: 10px 14px 12px 24px !important; background: #0b0a12 !important;
            border-top: 1.5px solid #242038 !important; border-left: 3px solid var(--yellow) !important;
        }
        #cw-comments .cw-replies .cw-comment { border: 1.5px solid #2a2542 !important; }
        #cw-comments .cw-replies .comment-main { background: #141221 !important; padding: 11px 13px !important; }
        /* Per-rank top-left comment card aura gradients (AsuraScans style) */
        #cw-comments .comment-main:has(.rank-0) { background: radial-gradient(ellipse 65% 88% at 0% 0%, rgba(210, 214, 224, 0.14) 0%, rgba(210, 214, 224, 0.04) 46%, transparent 78%), #11101b !important; }
        #cw-comments .comment-main:has(.rank-1) { background: radial-gradient(ellipse 65% 88% at 0% 0%, rgba(216, 198, 156, 0.16) 0%, rgba(216, 198, 156, 0.05) 46%, transparent 78%), #11101b !important; }
        #cw-comments .comment-main:has(.rank-2) { background: radial-gradient(ellipse 65% 88% at 0% 0%, rgba(61, 220, 151, 0.18) 0%, rgba(61, 220, 151, 0.05) 46%, transparent 78%), #11101b !important; }
        #cw-comments .comment-main:has(.rank-3) { background: radial-gradient(ellipse 65% 88% at 0% 0%, rgba(58, 141, 255, 0.21) 0%, rgba(58, 141, 255, 0.06) 46%, transparent 78%), #11101b !important; }
        #cw-comments .comment-main:has(.rank-4) { background: radial-gradient(ellipse 65% 88% at 0% 0%, rgba(148, 92, 255, 0.23) 0%, rgba(148, 92, 255, 0.07) 46%, transparent 78%), #11101b !important; }
        #cw-comments .comment-main:has(.rank-5) { background: radial-gradient(ellipse 65% 88% at 0% 0%, rgba(255, 174, 48, 0.21) 0%, rgba(255, 174, 48, 0.06) 46%, transparent 78%), #11101b !important; }
        #cw-comments .comment-main:has(.rank-6) { background: radial-gradient(ellipse 65% 88% at 0% 0%, rgba(255, 86, 86, 0.21) 0%, rgba(255, 86, 86, 0.06) 46%, transparent 78%), #11101b !important; }
        #cw-comments .comment-main:has(.rank-7) { background: radial-gradient(ellipse 65% 88% at 0% 0%, rgba(232, 72, 165, 0.22) 0%, rgba(232, 72, 165, 0.06) 46%, transparent 78%), #11101b !important; }
        #cw-comments .comment-main:has(.rank-8) { background: radial-gradient(ellipse 70% 92% at 0% 0%, rgba(220, 38, 62, 0.28) 0%, rgba(120, 16, 40, 0.11) 48%, transparent 80%), #11101b !important; }
        #cw-comments .cw-spoiler {
            position: relative !important; overflow: hidden !important;
            display: inline-block !important; max-width: 100% !important;
            min-height: 30px !important; padding: 7px 12px !important; margin: 4px 0 !important;
            border-radius: 8px !important; font: 500 14px/1.5 'DM Sans', sans-serif !important;
            text-align: left !important; white-space: pre-wrap !important; cursor: pointer !important;
            transition: background-color .18s ease, border-color .18s ease, color .18s ease !important;
        }
        #cw-comments .cw-spoiler[aria-expanded="false"] {
            min-width: 196px !important;
            background: #18142a !important;
            color: transparent !important; -webkit-text-fill-color: transparent !important;
            text-shadow: 0 0 12px rgba(210, 198, 255, 0.36) !important;
            border: 1.5px dashed #8a73ff !important; box-shadow: none !important;
            user-select: none !important;
        }
        #cw-comments .cw-spoiler[aria-expanded="false"]::after {
            content: "SPOILER · CLICK TO REVEAL";
            position: absolute !important; inset: 0 !important; z-index: 2 !important;
            display: flex !important; align-items: center !important; justify-content: center !important;
            padding: 4px 12px !important;
            background: rgba(22, 18, 39, 0.78) !important;
            backdrop-filter: blur(7px) !important; -webkit-backdrop-filter: blur(7px) !important;
            color: #e4ddff !important; -webkit-text-fill-color: #e4ddff !important;
            text-shadow: none !important;
            font: 800 11px/1.2 'JetBrains Mono', monospace !important; letter-spacing: .06em !important;
            pointer-events: none !important;
        }
        #cw-comments .cw-spoiler[aria-expanded="false"]:hover {
            border-color: #b4a3ff !important;
        }
        #cw-comments .cw-spoiler[aria-expanded="false"]:hover::after {
            background: rgba(38, 30, 68, 0.84) !important; color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        #cw-comments .cw-spoiler[aria-expanded="true"] {
            background: #191629 !important; color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
            text-shadow: none !important; user-select: text !important;
            border: 1.5px solid #6d4aff !important;
        }
        #cw-comments .cw-spoiler[aria-expanded="true"]::after { display: none !important; }
        #cw-comments .cw-spoiler[aria-expanded="true"]:empty::before {
            content: "(Empty spoiler)";
            font-style: italic; font-size: 12.5px; color: #9c95b8; -webkit-text-fill-color: #9c95b8;
        }
        #cw-comments .widget-footer { background: #0d0c14 !important; border-top: 2px solid #242038 !important; }
        #cw-comments .widget-footer p { color: #a9a3c4 !important; }

        /* ---------- Small screens ---------- */
        @media (max-width: 760px) {
            ${OV} #manga-info-container { grid-template-columns: 1fr; margin-top: 16px !important; gap: 16px; }
            ${OV} #manga-page {
                position: static !important;
                display: grid !important;
                grid-template-columns: 136px minmax(0, 1fr) !important;
                grid-template-rows: auto auto 1fr !important;
                gap: 8px 12px !important;
                align-items: start !important;
            }
            ${OV} #manga-page > .center-align {
                grid-column: 1 !important; grid-row: 1 / span 3 !important;
                width: 100% !important; max-width: none !important; margin: 0 !important;
            }
            ${OV} #manga-page #read-first {
                grid-column: 2 !important; grid-row: 1 !important;
                width: 100% !important; min-height: 42px !important; padding: 8px 10px !important; font-size: 12.5px !important;
            }
            ${OV} #manga-page .md-ov-lib-btn {
                grid-column: 2 !important; grid-row: 2 !important;
                width: 100% !important; min-height: 42px !important; padding: 8px 10px !important; font-size: 12.5px !important;
            }
            ${OV} #manga-page #R-V-B {
                grid-column: 2 !important; grid-row: 3 !important; align-self: end !important;
                width: 100% !important; gap: 6px !important;
            }
            ${OV} #manga-page #R-V-B .RVB { padding: 7px 4px !important; font-size: 12px !important; }
            ${OV} :is(#manga-info-rightColumn > .light-bg, #chapters-container) { padding: 16px !important; }
            ${OV} #manga-info-stats { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 8px !important; }
            #cw-comments :is(.widget-head, .reactions-band, .discussion-toolbar) { padding-inline: 14px !important; }
            #cw-comments #cw-list { padding-inline: 12px !important; }
            #cw-comments .tools-right, #cw-comments label.search, #cw-comments label.search input { width: 100%; }
        }
        @media (max-width: 768px) {
            :root { --col: calc(100% - 24px); --gap: 12px; }
            [data-md="grid"] { grid-template-columns: 1fr !important; }
            [data-mdc="grid"] { padding: 10px !important; }
            [data-mdc="grid"] [data-mdf] { gap: 10px !important; }
            [data-mdc="grid"] img { flex: 0 0 68px !important; width: 68px !important; height: 96px !important; }
            [data-mdc="rail"] { flex-basis: 130px !important; width: 130px !important; }
            body > nav #demon-title-lg { display: none; }
            body > nav .innav { padding-inline: 10px !important; gap: 8px; }
            :is(body > nav) .right-nav-cont input { width: 100%; }
            body > nav .innav > .flex:last-child { flex: 1 1 auto; min-width: 0; justify-content: flex-end; }
            [data-md="arrows"] { display: none; }
            #md-dock { gap: 4px; padding: 6px; bottom: 10px; }
            #md-dock button { padding: 0 7px !important; }
            #md-dock .md-lbl { display: none; }
            #md-dock .md-dl { min-width: 38px; }
            #md-dock .md-sep { display: none; }
        }
        @media (prefers-reduced-motion: reduce) {
            html { scroll-behavior: auto; }
            * { transition: none !important; }
        }
    ` + sharedCss;

    /* ====================================================================
     *  EXTRA CSS (added on top of either skin)
     * ==================================================================== */
    const extraCss = `
        /* DemonicScans home ad banner + ad slots */
        :is(.ds-ad-space, .main-width:has(> .ds-ad-space), ins[class^="eas"], ins[data-zoneid]) { display: none !important; }

        /* header logo lockup: dark pill, round logo badge, white wordmark (DemonicScans) */
        body > nav a[href="/index.php"]:has(> img[src*="title"]) {
            display: flex !important; align-items: center; gap: 10px;
            padding: 4px 16px 4px 4px !important; background: #161616 !important;
            border: 2px solid var(--bd) !important; border-radius: 999px !important; box-shadow: 2px 2px 0 var(--bd) !important;
            transition: transform .1s, box-shadow .1s;
        }
        body > nav a[href="/index.php"]:has(> img[src*="title"]):hover { transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--bd) !important; }
        body > nav a[href="/index.php"] img[src*="logo"] {
            width: 36px !important; height: 36px !important; padding: 3px; object-fit: contain;
            background: #2a2a2a; border-radius: 50% !important; border: 0 !important; box-shadow: none !important;
        }
        body > nav a[href="/index.php"] img[src*="title"] {
            width: auto !important; height: 22px !important; filter: none !important;
            border: 0 !important; border-radius: 0 !important; box-shadow: none !important;
        }

        /* mobile header controls: sidebar button, logo, search button, theme switch */
        @media (max-width: 768px) {
            body > nav .innav {
                display: flex !important;
                align-items: center !important;
                justify-content: space-between !important;
                min-height: 44px !important;
                padding-inline: 12px !important;
                gap: 8px !important;
            }
            body > nav .innav > .flex {
                display: flex !important;
                align-items: center !important;
                gap: 8px !important;
            }

            /* sidebar menu button */
            body > nav button[onclick*="pushMenuRight"] {
                width: 38px !important;
                height: 38px !important;
                min-width: 38px !important;
                min-height: 38px !important;
                padding: 0 !important;
                margin: 0 !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                background: var(--lime) !important;
                border: var(--bw) solid var(--bd) !important;
                border-radius: 8px !important;
                box-shadow: var(--sh-sm) !important;
            }
            body > nav button[onclick*="pushMenuRight"] span {
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                width: 100% !important;
                height: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
            }
            body > nav button[onclick*="pushMenuRight"] svg {
                width: 20px !important;
                height: 20px !important;
                display: block !important;
                margin: 0 !important;
            }

            /* logo circular badge on mobile */
            body > nav a[href="/index.php"]:has(> img[src*="title"]) {
                width: 38px !important;
                height: 38px !important;
                min-width: 38px !important;
                min-height: 38px !important;
                padding: 0 !important;
                margin: 0 !important;
                border-radius: 50% !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                background: #161616 !important;
                border: 2px solid var(--bd) !important;
                box-shadow: var(--sh-sm) !important;
                gap: 0 !important;
            }
            body > nav a[href="/index.php"] img[src*="logo"] {
                width: 30px !important;
                height: 30px !important;
                padding: 0 !important;
                margin: 0 !important;
                background: transparent !important;
                border-radius: 50% !important;
                display: block !important;
            }
            body > nav #demon-title-lg {
                display: none !important;
            }

            /* search button on mobile */
            :is(body > nav, #forced-Search) #header-search-input,
            :is(body > nav, #forced-Search) .right-nav-cont input,
            :is(body > nav, #forced-Search) .right-nav-cont #resultbox,
            :is(body > nav) #header-search-input {
                display: none !important;
            }
            :is(body > nav, #forced-Search) .right-nav-cont,
            :is(body > nav) .right-nav-cont {
                all: unset !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                width: auto !important;
                height: auto !important;
                margin: 0 !important;
                padding: 0 !important;
                border: none !important;
                box-shadow: none !important;
                background: transparent !important;
                position: relative !important;
            }
            :is(body > nav, #forced-Search) .right-nav-cont button,
            :is(body > nav) .right-nav-cont button {
                all: unset !important;
                font-family: inherit !important;
                box-sizing: border-box !important;
                width: 38px !important;
                height: 38px !important;
                min-width: 38px !important;
                min-height: 38px !important;
                border: var(--bw) solid var(--bd) !important;
                border-radius: 8px !important;
                box-shadow: var(--sh-sm) !important;
                background: var(--lime) !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                padding: 0 !important;
                margin: 0 !important;
                cursor: pointer !important;
                transition: transform .1s, box-shadow .1s !important;
            }
            :is(body > nav, #forced-Search) .right-nav-cont button:hover,
            :is(body > nav) .right-nav-cont button:hover {
                transform: translate(1px, 1px) !important;
                box-shadow: 1px 1px 0 var(--bd) !important;
                background: var(--yellow) !important;
            }
            :is(body > nav, #forced-Search) .right-nav-cont button span,
            :is(body > nav) .right-nav-cont button span {
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                width: 100% !important;
                height: 100% !important;
                margin: 0 !important;
                pointer-events: none !important;
            }
            :is(body > nav, #forced-Search) .right-nav-cont button :is(svg, img, i),
            :is(body > nav) .right-nav-cont button :is(svg, img, i) {
                width: 20px !important;
                height: 20px !important;
                display: block !important;
                margin: 0 !important;
            }

            /* theme switch on mobile */
            #md-theme {
                width: 62px !important;
                height: 38px !important;
                min-width: 62px !important;
                min-height: 38px !important;
                box-sizing: border-box !important;
                border: var(--bw) solid var(--bd) !important;
                border-radius: 999px !important;
                box-shadow: var(--sh-sm) !important;
                padding: 0 !important;
                margin: 0 !important;
                background: var(--card) !important;
                display: inline-flex !important;
                align-items: center !important;
                justify-content: flex-start !important;
                position: relative !important;
                cursor: pointer !important;
                overflow: hidden !important;
            }
            #md-theme:hover {
                transform: none !important;
            }
            #md-theme .md-th-i {
                display: none !important;
            }
            #md-theme .md-th-sw {
                display: block !important;
                position: relative !important;
                width: 100% !important;
                height: 100% !important;
                background: var(--cream) !important;
            }
            #md-theme .md-th-knob {
                position: absolute !important;
                top: 3px !important;
                left: 3px !important;
                width: 28px !important;
                height: 28px !important;
                box-sizing: border-box !important;
                border-radius: 50% !important;
                background: var(--yellow) !important;
                border: var(--bw) solid var(--bd) !important;
                display: grid !important;
                place-items: center !important;
                transition: transform .25s cubic-bezier(.3, 1.4, .5, 1), background .2s !important;
            }
            #md-theme .md-th-knob > span {
                grid-area: 1 / 1 !important;
                display: grid !important;
                place-items: center !important;
            }
            #md-theme .md-th-knob svg {
                width: 14px !important;
                height: 14px !important;
                display: block !important;
            }
            html[data-md-theme="dark"] #md-theme .md-th-sw {
                background: #1b1430 !important;
            }
            html[data-md-theme="dark"] #md-theme .md-th-knob {
                transform: translateX(24px) !important;
                background: var(--blue) !important;
            }
        }

        /* short comments */
        #cw-comments .cw-comment[data-mdx-hide] { display: none !important; }
        #cw-comments .cw-comment[data-mdx-main] > .comment-main { display: none !important; }
        #cw-comments[data-md-empty],
        #discuscontainer[data-md-empty],
        center[data-md-empty],
        #md-eoc .md-eoc-comments[data-md-empty] { display: none !important; }

        /* reader: header auto-hide */
        html:is([data-md-page="chapter"], [data-md-page="nchapter"]) :is(body > nav, body > header) { transition: transform .22s ease, opacity .22s ease !important; }
        html:is([data-md-page="chapter"], [data-md-page="nchapter"])[data-md-navhide] :is(body > nav, body > header) {
            transform: translateY(calc(-100% - 8px)) !important;
        }

        /* ===== DARK THEME: deep purple surfaces, light text, black borders + shadows ===== */
        html[data-md-theme="dark"] {
            --ink: #ece8ff; --muted: #a9a0d0; --bd: #000; --rail: #000;
            --bg: #150f26; --page-bg: #150f26; --card: #241b3d; --card-a: rgba(36,27,61,.97); --grid: rgba(255,255,255,.035);
            --yellow: #5a3fc2; --pink: #a3315f; --blue: #33479f; --lime: #1b7f68; --mint: #1d3a45; --cream: #2f2354; --soft: #33295a;
            --violet: #c1b0ff; --ink-bg: #7c5cff; --on-ink: #fff; --novel-ac: #5a3fc2; --amber: #fbbf24; --green: #34d399;
            --hair: rgba(255,255,255,.14);
            color-scheme: dark;
        }
        html[data-md-theme="dark"][data-md-mode="novels"] {
            --bg: #0f1523; --page-bg: #0f1523; --card: #161f33; --card-a: rgba(22,31,51,.97);
            --cream: #1c2740; --soft: #23304d; --grid: rgba(255,255,255,.032);
            --ink: #ece8df; --muted: #98a6c4; --yellow: #6b52d6; --lime: #238c7c; --blue: #3b63a8; --pink: #b3446a; --novel-ac: #238c7c;
        }
        html[data-md-theme="dark"][data-md-page="chapter"][data-md-bg="dark"] { --page-bg: #1b1430; --rail: #000; }
        html[data-md-theme="dark"] ::selection { background: #7c5cff; color: #fff; }
        html[data-md-theme="dark"] #cw-comments .cw-comment:is([data-viewer], [data-mine], [data-own], .mine, .own, .is-mine, .is-own, .is-me, .viewer, .md-mine) {
            background: #000 !important; --card: #000 !important; --panel: #000 !important;
        }
        html[data-md-theme="dark"] #cw-comments#cw-comments {
            --ink: #ece8ff !important; --muted: #a9a0d0 !important; --page: #000000 !important; --panel: #000000 !important;
            --raised: #111111 !important; --line: #333333 !important; color-scheme: dark !important;
        }
        /* the wordmark PNG is white: only flip it black on light surfaces */
        html[data-md-theme="dark"] :is(nav, #menu, #footer-container) img[src*="title"] { filter: none !important; }
        html[data-md-theme="dark"] #md-hero {
            background: #0b0813 !important;
        }
        html[data-md-theme="dark"] #md-hero .md-hero-bg {
            filter: blur(16px) brightness(0.32) saturate(1.2) !important;
            opacity: 1 !important;
        }
        html[data-md-theme="dark"] #md-hero::after {
            background: linear-gradient(to top, rgba(0,0,0,.75) 0%, rgba(0,0,0,.2) 60%, transparent 100%),
                        linear-gradient(to right, rgba(0,0,0,.85) 0%, rgba(0,0,0,.4) 55%, transparent 100%) !important;
        }
        html[data-md-theme="dark"] #md-hero .md-hero-body {
            color: #fff !important;
        }
        html[data-md-theme="dark"] #md-hero .md-hero-title {
            color: #fff !important;
            text-shadow: 2px 2px 0 #000 !important;
        }
        html[data-md-theme="dark"] #md-hero .md-hero-meta {
            color: #fff !important;
        }
        html[data-md-theme="dark"] #md-hero .md-hero-views {
            background: rgba(0, 0, 0, 0.55) !important;
            border-color: rgba(255, 255, 255, 0.35) !important;
            color: #fff !important;
            box-shadow: none !important;
        }
        html[data-md-theme="dark"] #md-hero .md-thumb-fill {
            background: linear-gradient(to bottom, rgba(193, 176, 255, 0.5) 0%, rgba(124, 92, 255, 0.2) 100%) !important;
            border-bottom-color: var(--violet) !important;
        }
        html[data-md-theme="dark"] #md-hero .md-hero-thumb.is-active {
            border-color: var(--violet) !important;
            box-shadow: 0 0 0 2px var(--violet), 3px 3px 0 #000 !important;
        }
        html[data-md-theme="dark"] #md-hero .md-hero-play {
            background: var(--yellow) !important;
            color: #000 !important;
        }
        html[data-md-theme="dark"] #md-hero .md-hero-more {
            background: #fff !important;
            color: #000 !important;
        }
        html[data-md-theme="dark"] #md-hero .md-hero-tag {
            color: #000 !important;
        }
        html[data-md-theme="dark"] #md-hero .md-hero-chapter {
            background: var(--yellow) !important;
            color: #000 !important;
            border-color: #000 !important;
        }

        /* ===== badges / dates / pills: always one tidy row ===== */
        [data-md="row"] { flex-wrap: nowrap !important; gap: 4px 6px !important; }
        [data-mdc="grid"] a[href*="chapter" i]:not([data-mdd]) {
            display: inline-block !important; flex: 0 1 auto; min-width: 0; max-width: 100%;
            overflow: hidden; text-overflow: ellipsis; padding: 2px 7px !important; font-size: 11.5px !important;
        }
        [data-mdc="grid"] a[data-mdd] { flex: none; font-size: 10.5px !important; }
        [data-mdc="grid"] [data-mdd][data-new] { padding: 0 7px !important; border-width: 2px !important; line-height: 1.55 !important; }

        /* ===== sliding pill theme toggle (header, top right) ===== */
        #md-theme {
            position: relative; flex: 0 0 auto; display: inline-flex !important; align-items: center; justify-content: flex-start !important;
            width: 62px !important; height: 36px !important; min-width: 62px !important; min-height: 36px !important;
            box-sizing: border-box !important; margin: 0 0 0 10px !important; padding: 0 !important; overflow: hidden !important;
            background: var(--card) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 999px !important; box-shadow: var(--sh-sm) !important;
            cursor: pointer; transition: transform .1s, box-shadow .1s, background .15s !important;
        }
        #md-theme:hover { transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--bd) !important; }
        #md-theme .md-th-i { display: none !important; }
        #md-theme .md-th-sw { display: block !important; position: relative !important; width: 100% !important; height: 100% !important; background: var(--cream) !important; }
        #md-theme .md-th-knob {
            position: absolute !important; top: 0 !important; bottom: 0 !important; left: 3px !important; margin: auto 0 !important;
            width: 26px !important; height: 26px !important;
            box-sizing: border-box !important; border-radius: 50% !important;
            background: var(--yellow) !important; border: var(--bw) solid var(--bd) !important;
            display: grid !important; place-items: center !important;
            transition: transform .25s cubic-bezier(.3, 1.4, .5, 1), background .2s !important;
        }
        #md-theme .md-th-knob > span { grid-area: 1 / 1 !important; display: grid !important; place-items: center !important; transition: transform .3s ease, opacity .2s ease !important; }
        #md-theme .md-th-knob svg { width: 14px !important; height: 14px !important; display: block !important; }
        #md-theme .md-th-sun svg { color: var(--ink) !important; }
        #md-theme .md-th-moon svg { color: var(--violet) !important; }
        #md-theme .md-th-moon { opacity: 0; transform: rotate(-70deg) scale(.4); }
        html[data-md-theme="dark"] #md-theme .md-th-sw { background: #1b1430 !important; }
        html[data-md-theme="dark"] #md-theme .md-th-knob { transform: translateX(26px) !important; background: var(--blue) !important; }
        html[data-md-theme="dark"] #md-theme .md-th-moon { opacity: 1; transform: none; }
        html[data-md-theme="dark"] #md-theme .md-th-sun { opacity: 0; transform: rotate(70deg) scale(.4); }
        body > #md-theme { position: fixed; top: 10px; right: 14px; z-index: 101; margin: 0 !important; }   /* only if no header was found */
        @media (max-width: 768px) {
            #md-theme { width: 62px !important; min-width: 62px !important; height: 38px !important; min-height: 38px !important; margin: 0 0 0 8px !important; flex: 0 0 auto !important; }
            #md-theme .md-th-knob { top: 0 !important; bottom: 0 !important; left: 3px !important; margin: auto 0 !important; width: 26px !important; height: 26px !important; }
            html[data-md-theme="dark"] #md-theme .md-th-knob { transform: translateX(26px) !important; }
            #md-theme .md-th-knob svg { width: 14px !important; height: 14px !important; }
        }
    `;

    function injectStyles() {
        const host = document.head || document.documentElement;
        if (!document.getElementById('md-fonts')) {
            const link = document.createElement('link');
            link.id = 'md-fonts';
            link.rel = 'stylesheet';
            link.href = FONT_URL;
            host.appendChild(link);
        }
        if (!document.getElementById('neobrutalism-demonic-css')) {
            const style = document.createElement('style');
            style.id = 'neobrutalism-demonic-css';
            style.textContent = (css + extraCss).replace(/#cw-comments(?![\w-])/g, '#cw-comments#cw-comments');
            host.appendChild(style);
        }
        // stay last in document order so equal-specificity !important rules from the site's sheets lose
        const mine = document.getElementById('neobrutalism-demonic-css');
        if (mine && mine.parentNode && mine.parentNode.lastElementChild !== mine) mine.parentNode.appendChild(mine);
    }

    /* ====================================================================
     *  ANNOYANCE REMOVER  (Veyra banner, 0-Ads popup, announcement bar)
     * ==================================================================== */
    // [pattern, tallest ancestor (px) we are willing to remove]
    const PATTERNS = [
        [/veyra/i, 420],
        [/0 ads sub|no-ads (membership|sub)|zero ads/i, 900],
        [/demonicscans@proton\.me|no-ads sub/i, 90],
        [/your ad could be here/i, 600],
        [/^advertising$/i, 350],
    ];

    function nukeAnnoyances() {
        if (!document.body) return;

        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        const hits = [];
        while (walker.nextNode()) {
            const text = walker.currentNode.nodeValue;
            if (!text || text.length < 5) continue;
            for (const [re, maxH] of PATTERNS) {
                if (re.test(text)) hits.push([walker.currentNode.parentElement, maxH]);
            }
        }

        for (const [start, maxH] of hits) {
            if (!start || !start.isConnected || start.closest('#cw-comments, #md-lib-modal, #md-list-picker, #md-rbar, #md-progress, #md-loader, #md-eoc, .md-modal-backdrop')) continue;
            let el = start;
            while (el.parentElement && el.parentElement !== document.body && el.parentElement.offsetHeight <= maxH) {
                el = el.parentElement;
            }
            const fixed = el.closest('[style*="fixed"], [class*="modal"], [class*="popup"]');
            (fixed || el).remove();
        }

        if (hits.length) {
            document.body.style.overflow = 'auto';
            document.documentElement.style.overflow = 'auto';
        }

        // Full-width fixed overlays sitting directly under <body>
        document.querySelectorAll('body > div').forEach(div => {
            if (div.id === 'forced-Search' || div.id === 'menu' || div.id === 'md-dock' || div.id === 'md-scrim' || div.id === 'md-bg' || div.id === 'md-toast' || div.id === 'md-lib-modal' || div.id === 'md-list-picker' || div.id === 'md-rbar' || div.id === 'md-progress' || div.id === 'md-loader' || div.id === 'md-eoc' || div.classList.contains('md-modal-backdrop')) return;
            const s = getComputedStyle(div);
            if (s.position === 'fixed' && +s.zIndex > 999 && div.offsetWidth >= innerWidth * 0.9) div.remove();
        });
    }

    /* ====================================================================
     *  SITE CHROME: sidebar, titlebar, search
     * ==================================================================== */
    const GONE_LINKS = /game_dash|bookmarks\.php|mycomments|signin|signup|discord\.gg|premium\.php/i;
    const menuEl = () => $('#menu');
    const menuOpen = () => { const m = menuEl(); return !!m && m.style.left === '0px'; };
    const closeMenu = () => { const m = menuEl(); if (m) m.style.left = '-280px'; };

    function syncMenuState() {
        const open = menuOpen();
        if (open) root.dataset.mdMenu = 'open'; else delete root.dataset.mdMenu;
    }

    function setupChrome() {
        // sidebar: drop account / game / ad links (CSS hides them instantly, this removes them for good)
        $$('#menu a[href]').forEach(a => { if (GONE_LINKS.test(a.getAttribute('href'))) a.remove(); });
        // titlebar: drop the account icon
        $$('body > nav a[href*="signin" i]').forEach(a => (a.closest('.cursor-pointer') || a).remove());

        if (root.dataset.mdChrome) return;
        const menu = menuEl();
        if (!menu) return;                       // DOM not there yet; try again on the next pass
        root.dataset.mdChrome = '1';

        // dimmed backdrop; any click that is not on the sidebar collapses it
        const scrim = document.createElement('div');
        scrim.id = 'md-scrim';
        document.body.appendChild(scrim);
        new MutationObserver(syncMenuState).observe(menu, { attributes: true, attributeFilter: ['style'] });
        syncMenuState();

        document.addEventListener('click', e => {
            const t = e.target;
            if (menuOpen() && !t.closest('#menu') && !t.closest('[onclick*="pushMenuRight"]')) closeMenu();

            // titlebar dropdown: click elsewhere closes it
            const box = $('#resultbox');
            if (box && !t.closest('body > nav .right-nav-cont')) box.style.display = 'none';
        });

        // magnifier in the titlebar: carry the typed text into the full-screen search
        document.addEventListener('click', e => {
            const btn = e.target.closest('body > nav .right-nav-cont button');
            if (!btn) return;
            const from = $('#header-search-input'), to = $('#search-bar'), box = $('#resultbox');
            if (box) box.style.display = 'none';
            if (from && to && from.value.trim()) {
                to.value = from.value;
                to.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));   // runs the site's inline onkeyup
            }
            setTimeout(() => { const f = $('#search-bar'); if (f && f.offsetParent) f.focus(); }, 60);
        }, true);

        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            closeMenu();
            const box = $('#resultbox'); if (box) box.style.display = 'none';
            const ov = $('#forced-Search'); if (ov && getComputedStyle(ov).display !== 'none') ov.style.display = 'none';
        });
    }

    /* ====================================================================
     *  LAYOUT ORGANISER  (home / list pages only: detects carousels, grids, headings by shape)
     * ==================================================================== */
    const CH = 'a[href*="chapter" i]';
    const META = /^(chapter|ch\.?|chap\.?)\s*[\d.]+|^\d{4}-\d{2}-\d{2}$|^\d+\s*(s|m|h|d|w|mo|y|min|hour|day|week|month|year)s?\s*ago$/i;
    const RELATIVE_TIME = /^\d+\s*(?:s|m|h|d|w|mo|y|sec|second|min|minute|hour|day|week|month|year)s?\s*ago$/i;
    const DATE = /^(?:uploaded:\s*)?(\d{4}-\d{2}-\d{2}|\d+\s*(?:s|m|h|d|w|mo|y|sec|second|min|minute|hour|day|week|month|year)s?\s*ago)$/i;
    const SKIP_TAGS = /^(STYLE|SCRIPT|LINK|TEMPLATE|NOSCRIPT)$/;
    // Things we must never treat as a content track or collapse as an "empty block"
    const UI_ZONES = 'header, nav, footer, #md-hero, #md-continue-reading, [data-md-hero-source], #md-top, #md-dock, #md-lib-modal, #md-list-picker, .md-modal-backdrop, #menu, #forced-Search, #resultbox, #footer-container, #cw-comments, #manga-info-container, .chapter-info';
    const VOID_SAFE = `${UI_ZONES}, [data-mdc], [data-md="rail"], [data-md="grid"], .shadowimg, .owl-nav, .owl-dots, .owl-stage-outer, .owl-stage`;

    const pad = n => String(n).padStart(2, '0');
    const NF = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

    // Site dates may be server-time (UTC) while the reader is elsewhere: accept either "today".
    function isFresh(text) {
        if (!text) return false;
        const clean = text.replace(/^uploaded:\s*/i, '').trim();
        if (/^\d+\s*(?:s|m|h|sec|second|min|minute|hour)s?\s*ago$/i.test(clean)) return true;
        const d = new Date();
        const local = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        return clean === local || clean === d.toISOString().slice(0, 10);
    }

    const hasContent = el =>
        el.textContent.trim() !== '' ||
        !!el.querySelector('img,iframe,video,canvas,svg,input,button,select,textarea,picture,a');

    function textLeaves(rootEl) {
        const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
        const map = new Map();
        while (walker.nextNode()) {
            const node = walker.currentNode;
            const parent = node.parentElement;
            const text = node.nodeValue.trim();
            if (!text || !parent || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(parent.tagName)) continue;
            map.set(parent, (map.get(parent) || '') + ' ' + text);
        }
        return [...map].map(([el, text]) => ({ el, text: text.trim() }));
    }

    // Parents whose children are mostly "things with an image" (covers / cards)
    function findTracks() {
        const set = new Set();
        for (const img of document.images) {
            if (img.closest(UI_ZONES)) continue;
            let node = img, depth = 0;
            while (node.parentElement && node.parentElement !== document.body && depth < 8) {
                const parent = node.parentElement;
                if (parent.closest(UI_ZONES)) break;
                if (parent.children.length >= 3) {
                    const withImg = [...parent.children].filter(c => c.tagName === 'IMG' || c.querySelector('img')).length;
                    if (withImg >= 3 && withImg / parent.children.length >= 0.7) { set.add(parent); break; }
                }
                node = parent; depth++;
            }
        }
        const all = [...set];
        return all.filter(t => !all.some(o => o !== t && t.contains(o)));   // keep deepest only
    }

    /* ---------- card helpers ---------- */

    // Wrap an element's own text nodes in <span data-md="lbl"> so the title can be line-clamped on its own.
    function wrapOwnText(el) {
        const nodes = [...el.childNodes].filter(n => n.nodeType === 3 && n.nodeValue.trim());
        if (!nodes.length) return null;
        const span = document.createElement('span');
        span.dataset.md = 'lbl';
        el.insertBefore(span, nodes[0]);
        nodes.forEach(n => span.appendChild(n));
        return span;
    }

    // The site truncates titles server-side ("The Extra's Acade..."); the full one lives in the link's title attribute.
    function restoreFullTitle(el, cell) {
        const raw = el.textContent.trim();
        if (!/(\.{3}|…)$/.test(raw)) return;
        const link = cell.querySelector('a[title]');
        const full = (link && link.getAttribute('title')) || (cell.querySelector('img[alt]') || {}).alt || '';
        const norm = s => s.replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
        const head = norm(raw.replace(/(\.{3}|…)$/, ''));
        if (full && full.length > head.length && norm(full).startsWith(head)) el.textContent = full;
    }

    function compactNumber(el, text) {
        const node = [...el.childNodes].find(n => n.nodeType === 3 && /\d/.test(n.nodeValue));
        if (!node) return;
        el.title = Number(text).toLocaleString('en') + ' views';
        node.nodeValue = ' ' + NF.format(Number(text));
    }

    // Mark each "Chapter N .... date" line as one flex row. Chapter + date links share an href,
    // so the row is the lowest ancestor that contains every link pointing at that chapter.
    function tagRows(cell, title) {
        const groups = new Map();
        cell.querySelectorAll(CH).forEach(a => {
            const href = a.getAttribute('href');
            if (!groups.has(href)) groups.set(href, []);
            groups.get(href).push(a);
        });
        groups.forEach(list => {
            let row = list[0].parentElement;
            while (row && row !== cell && !list.every(a => row.contains(a))) row = row.parentElement;
            if (!row || row === cell || row.dataset.md) return;
            if (row.querySelector('img') || (title && row.contains(title))) return;
            row.dataset.md = 'row';
        });
    }

    function formatTranslationCard(cell) {
        if (!cell || cell.nodeType !== 1 || cell.dataset.mdTransDone) return;
        cell.dataset.mdTransDone = '1';
        cell.dataset.mdTrans = '1';

        const a = cell.querySelector('a');
        if (!a) return;
        const img = cell.querySelector('img');
        const shadow = cell.querySelector('.shadowimg');
        if (shadow) shadow.remove();

        // Handle .updates-element on translationlist.php
        const existingH2 = cell.querySelector('h2');
        if (existingH2) {
            const h2a = existingH2.querySelector('a') || existingH2;
            const fullTitle = (existingH2.querySelector('a[title]') || {}).title ||
                              h2a.getAttribute('title') ||
                              a.getAttribute('title') ||
                              (img && (img.getAttribute('title') || img.getAttribute('alt'))) || '';
            if (fullTitle) h2a.textContent = fullTitle;
            existingH2.dataset.md = 'title';
            cell.querySelectorAll('a[href*="chapter"], .chap-date a, [data-md="row"] a').forEach(ca => {
                const t = ca.textContent.trim();
                if (/^chapter\s+\d/i.test(t)) {
                    ca.title = t;
                    ca.textContent = t.replace(/^chapter\s+/i, 'Ch. ');
                }
            });
            return;
        }

        // Retrieve full title if available
        let fullTitle = a.getAttribute('title') || (img && img.getAttribute('title')) || (img && img.getAttribute('alt')) || '';

        // Handle .owl-element on homepage: <h1>Title<br><div>Chapter</div><div>Date</div></h1>
        const h1 = cell.querySelector('h1');
        let rawTitle = '';
        let chText = '', dtText = '';
        if (h1) {
            for (const n of h1.childNodes) {
                if (n.nodeType === 3 && n.nodeValue.trim()) {
                    rawTitle = n.nodeValue.trim();
                    break;
                }
            }
            if (!fullTitle) fullTitle = rawTitle;

            const divs = [...h1.querySelectorAll('div')];
            for (const d of divs) {
                const txt = d.textContent.trim();
                if (/chapter/i.test(txt)) chText = txt;
                else if (/^\d{4}-\d{2}-\d{2}$/.test(txt) || /ago$/i.test(txt)) dtText = txt;
                else if (!chText) chText = txt;
                else if (!dtText) dtText = txt;
            }
            h1.remove();
        }

        let info = cell.querySelector('.md-trans-info');
        if (!info) {
            info = document.createElement('div');
            info.className = 'md-trans-info';
            if (img && img.nextSibling) {
                img.after(info);
            } else {
                a.appendChild(info);
            }
        } else {
            info.innerHTML = '';
        }
        info.style.setProperty('position', 'static', 'important');
        info.style.setProperty('inset', 'auto', 'important');

        const titleDiv = document.createElement('div');
        titleDiv.className = 'md-trans-title';
        titleDiv.dataset.md = 'title';
        titleDiv.textContent = fullTitle || rawTitle;
        info.appendChild(titleDiv);

        if (chText || dtText) {
            const metaDiv = document.createElement('div');
            metaDiv.className = 'md-trans-meta';
            metaDiv.dataset.md = 'row';
            if (chText) {
                const chSpan = document.createElement('span');
                chSpan.className = 'md-trans-chap';
                chSpan.title = chText;
                chSpan.textContent = chText.replace(/^chapter\s+/i, 'Ch. ');
                metaDiv.appendChild(chSpan);
            }
            if (dtText) {
                const dtSpan = document.createElement('span');
                dtSpan.className = 'md-trans-date';
                dtSpan.dataset.mdd = '1';
                if (isFresh(dtText)) dtSpan.dataset.new = '1';
                dtSpan.textContent = dtText;
                metaDiv.appendChild(dtSpan);
            }
            info.appendChild(metaDiv);
        }
    }

    function tagCell(cell, kind) {
        if (cell.nodeType !== 1 || SKIP_TAGS.test(cell.tagName) || cell.closest('#md-hero') || cell.closest('#md-continue-reading') || cell.closest('[data-md-hero-source]') || cell.hasAttribute('data-md-hero-source')) return;
        cell.dataset.mdc = kind;
        if (cell.dataset.mdDone) return;

        const leaves = textLeaves(cell);
        if (!leaves.length && !cell.querySelector('img')) return;
        cell.dataset.mdDone = '1';

        const isCh = el => !!el.closest(CH);
        const titleLeaf = leaves.find(l => !isCh(l.el) && !META.test(l.text) && l.text.length > 1);
        const title = titleLeaf ? titleLeaf.el : null;

        // Make every wrapper between the cell and `el` static, so absolute children anchor to the cell.
        const staticify = el => {
            for (let p = el.parentElement; p && p !== cell; p = p.parentElement)
                p.style.setProperty('position', 'static', 'important');
        };

        if (title) {
            // `top` = outermost ancestor of the title that holds no image and no chapter links
            let top = title;
            for (let p = title.parentElement; p && p !== cell; p = p.parentElement) {
                if (p.querySelector('img') || p.querySelector(CH)) break;
                top = p;
            }

            let label = title;
            if (cell.dataset.mdTrans === '1') {
                // portrait layout: title is already in natural flow underneath image
            } else if (kind === 'rail') {
                top.dataset.md = 'lblbox';
                if (top === title) label = wrapOwnText(title);
                else title.dataset.md = 'lbl';
                staticify(top);
            } else {
                title.dataset.md = 'title';
                if (top !== title) {
                    for (let p = title.parentElement; p; p = p.parentElement) {
                        p.dataset.md = 'titlebox';
                        if (p === top) break;
                    }
                }
            }
            if (CONFIG.fullTitles && label) restoreFullTitle(label, cell);
        }

        if (kind === 'rail' && cell.dataset.mdTrans !== '1') cell.querySelectorAll('img').forEach(staticify);

        for (const { el, text } of leaves) {
            if (el === title) continue;
            const dateMatch = text.match(DATE);
            if (dateMatch) {
                el.dataset.mdd = '1';
                if (isFresh(text)) el.dataset.new = '1';
                const timeStr = (dateMatch[1] || text).trim();
                if (RELATIVE_TIME.test(timeStr) && !/^uploaded:\s*/i.test(el.textContent)) {
                    el.textContent = `Uploaded: ${timeStr}`;
                }
            } else if (kind === 'rail' && !el.dataset.md && !isCh(el)) {
                el.dataset.md = 'sub';
                if (CONFIG.compactViews && /^\d{4,}$/.test(text)) compactNumber(el, text);
            }
        }

        if (kind === 'grid') {
            tagRows(cell, title);
            let f = cell;
            while (f.children.length === 1) f = f.firstElementChild;
            f.dataset.mdf = '1';
        }
    }

    /* ---------- section headings ---------- */

    function findHeading(sec) {
        const ok = p =>
            p.dataset.md !== 'head' && !p.closest('[data-md="head"]') && !p.matches(UI_ZONES) && !p.matches('.pagination, [class*="pagination"]') && !p.closest('.pagination, #forced-Search, #menu, #resultbox, #cw-comments') &&
            !p.querySelector('img') && p.children.length <= 3 &&
            (t => t.length > 0 && t.length <= 40 && !/see\s*more/i.test(t))(p.textContent.trim());
        let n = sec;
        for (let lvl = 0; lvl < 4 && n && n !== document.body; lvl++) {
            let p = n.previousElementSibling, k = 0;
            while (p && k < 3) { if (ok(p)) return p; p = p.previousElementSibling; k++; }
            n = n.parentElement;
        }
        return null;
    }

    function findMore(sec) {
        let n = sec;
        for (let lvl = 0; lvl < 4 && n && n !== document.body; lvl++) {
            let s = n.nextElementSibling, k = 0;
            while (s && k < 3) {
                if (s.matches('[data-md="rail"],[data-md="grid"]') || s.querySelector('[data-md="rail"],[data-md="grid"]')) break;
                if (/^see\s*more$/i.test(s.textContent.trim()) && !s.querySelector('img')) return s;
                s = s.nextElementSibling; k++;
            }
            n = n.parentElement;
        }
        return null;
    }

    function dragScroll(sec) {
        if (sec.__mdDrag) return;
        sec.__mdDrag = true;
        let down = false, moved = false, sx = 0, sl = 0, lx = 0, lt = 0, vx = 0, raf = 0;
        const stop = () => cancelAnimationFrame(raf);
        sec.addEventListener('pointerdown', e => {
            if (e.pointerType !== 'mouse' || e.button !== 0) return;
            stop(); down = true; moved = false; sx = lx = e.clientX; sl = sec.scrollLeft; lt = performance.now(); vx = 0;
        });
        addEventListener('pointermove', e => {
            if (!down) return;
            const dx = e.clientX - sx;
            if (!moved && Math.abs(dx) > 5) { moved = true; sec.dataset.mdDragging = '1'; sec.style.scrollSnapType = 'none'; }
            if (!moved) return;
            sec.scrollLeft = sl - dx;
            const now = performance.now();
            vx = (e.clientX - lx) / Math.max(1, now - lt); lx = e.clientX; lt = now;
        });
        const up = () => {
            if (!down) return;
            down = false;
            if (!moved) return;
            let v = -vx * 16;
            const glide = () => {
                sec.scrollLeft += v; v *= 0.93;
                if (Math.abs(v) > 0.4) raf = requestAnimationFrame(glide);
                else { delete sec.dataset.mdDragging; sec.style.scrollSnapType = ''; }
            };
            glide();
        };
        addEventListener('pointerup', up);
        addEventListener('pointercancel', up);
        sec.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
        sec.addEventListener('dragstart', e => e.preventDefault());
    }

    function makeArrows(sec) {
        dragScroll(sec);
        const nav = document.createElement('div');
        nav.dataset.md = 'arrows';
        const [prev, next] = [[-1, '‹', 'Scroll left'], [1, '›', 'Scroll right']].map(([dir, glyph, label]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = glyph;
            b.setAttribute('aria-label', label);
            b.addEventListener('click', () => sec.scrollBy({ left: dir * sec.clientWidth * 0.85, behavior: 'smooth' }));
            nav.appendChild(b);
            return b;
        });
        // grey the arrows out at either end
        const sync = () => {
            prev.disabled = sec.scrollLeft <= 2;
            next.disabled = sec.scrollLeft + sec.clientWidth >= sec.scrollWidth - 2;
        };
        sec.addEventListener('scroll', sync, { passive: true });
        sec.__mdSync = sync;
        return nav;
    }

    function buildHead(sec) {
        if (sec.closest('#md-hero') || sec.closest('#md-continue-reading') || sec.id === 'md-continue-reading' || sec.closest('[data-md-hero-source]') || sec.hasAttribute('data-md-hero-source') || sec.dataset.mdHead) return;
        const heading = findHeading(sec);
        if (!heading && document.readyState !== 'complete') return;   // retry later
        sec.dataset.mdHead = '1';

        const more = findMore(sec);
        const bar = document.createElement('div');
        bar.dataset.md = 'head';
        const anchor = heading || sec;
        anchor.parentElement.insertBefore(bar, anchor);

        if (heading) { heading.dataset.md = 'headtext'; bar.appendChild(heading); }
        else bar.style.justifyContent = 'flex-end';
        if (more && sec.dataset.md === 'rail') {
            more.dataset.md = 'more';
            bar.appendChild(more);
        } else if (more && sec.dataset.md === 'grid') {
            more.dataset.md = 'see-more-bottom';
            sec.after(more);
        }
        if (CONFIG.arrows && sec.dataset.md === 'rail') bar.appendChild(makeArrows(sec));
    }

    function repositionSeeMore() {
        $$('.main-width').forEach(mw => {
            const more = mw.querySelector(':scope > h3.see-more, :scope > .see-more, h3.see-more, [data-md="see-more-bottom"]');
            const grid = mw.querySelector('[data-md="grid"]') || mw.querySelector(':scope > div:not(h1):not(h3)');
            if (more && grid && more !== grid) {
                more.dataset.md = 'see-more-bottom';
                if (grid.nextElementSibling !== more) {
                    grid.after(more);
                }
            }
        });
    }

    /* ---------- dead ad slots ---------- */

    function collapseVoids() {
        if (!CONFIG.collapseGaps || document.readyState !== 'complete') return;
        document.querySelectorAll('[data-md="void"]').forEach(v => { if (hasContent(v)) delete v.dataset.md; });
        document.querySelectorAll('body div, body section').forEach(d => {
            if (d.dataset.md || d.closest(VOID_SAFE)) return;
            if (d.offsetHeight < 90 || hasContent(d)) return;
            if (getComputedStyle(d).backgroundImage !== 'none') return;
            d.dataset.md = 'void';
        });
    }

    /* ---------- main pass ---------- */

    function flattenOwlCarousels() {
        document.querySelectorAll('.owl-carousel').forEach(carousel => {
            if (carousel.hasAttribute('data-md-hero-source') || carousel.closest('[data-md-hero-source]')) return;
            const elements = [...carousel.querySelectorAll('.owl-element')];
            if (elements.length && carousel.querySelector('.owl-stage-outer, .owl-stage, .owl-item')) {
                elements.forEach(item => {
                    item.style.width = '';
                    item.style.margin = '';
                    item.style.transform = '';
                    carousel.appendChild(item);
                });
                carousel.querySelectorAll('.owl-stage-outer, .owl-stage, .owl-nav, .owl-dots, .cloned, .owl-item').forEach(el => el.remove());
            }
            carousel.classList.remove('owl-loaded', 'owl-drag', 'owl-refresh');
            carousel.style.display = '';
            carousel.style.width = '';
        });
    }

    let lastSummary = '';
    function organize() {
        flattenOwlCarousels();

        // 1. classify tracks
        for (const t of findTracks()) {
            if (t.closest('#md-hero') || t.closest('#md-continue-reading') || t.id === 'md-continue-reading' || t.closest('[data-md-hero-source]') || t.hasAttribute('data-md-hero-source') || t.dataset.md) continue;
            const isPaginatedList = /newmangalist|lastupdates|lastnvupdates|translationlist|advanced-search/i.test(location.pathname) || !!document.querySelector('.pagination');
            if (t.classList.contains('advanced-container') || t.querySelector('.advanced-element') || t.querySelector('.updates-element') || isPaginatedList) {
                t.dataset.md = 'grid';
                continue;
            }
            const wide = t.scrollWidth > t.clientWidth + 40 ||
                (t.parentElement && t.parentElement.scrollWidth > t.parentElement.clientWidth + 40);
            t.dataset.md = (t.querySelector(CH) && !wide) ? 'grid' : 'rail';
        }

        // 2. grids made of several row-containers -> parent is the grid, rows dissolve
        document.querySelectorAll('[data-md="grid"],[data-md="gridrow"]').forEach(t => {
            if (t.closest('#md-hero') || t.closest('#md-continue-reading') || t.id === 'md-continue-reading' || t.closest('[data-md-hero-source]') || t.hasAttribute('data-md-hero-source')) return;
            const p = t.parentElement;
            if (!p || p === document.body) return;
            const sibs = [...p.children].filter(c => c.dataset.md === 'grid' || c.dataset.md === 'gridrow');
            if (sibs.length >= 2) {
                p.dataset.md = 'grid';
                sibs.forEach(s => { if (s !== p) s.dataset.md = 'gridrow'; });
            }
        });

        // 3. tag cells, wrappers, headings
        document.querySelectorAll('[data-md="rail"],[data-md="grid"]').forEach(sec => {
            if (sec.closest('#md-hero') || sec.closest('#md-continue-reading') || sec.id === 'md-continue-reading' || sec.closest('[data-md-hero-source]') || sec.hasAttribute('data-md-hero-source')) return;
            for (let p = sec.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement)
                p.dataset.mdw = '1';
            const kind = sec.dataset.md;
            const heading = findHeading(sec);
            if (heading && /translations?/i.test(heading.textContent)) {
                sec.dataset.mdSection = 'translations';
            }
            const isTransSec = sec.dataset.mdSection === 'translations' || location.pathname.includes('translationlist');
            const cells = kind === 'grid'
                ? [...sec.children].flatMap(c => c.dataset.md === 'gridrow' ? [...c.children] : [c])
                : [...sec.children];
            cells.forEach(c => {
                if (isTransSec) formatTranslationCard(c);
                tagCell(c, kind);
            });
            buildHead(sec);
        });

        collapseVoids();
        repositionSeeMore();
        document.querySelectorAll('[data-md="rail"]').forEach(r => r.__mdSync && r.__mdSync());

        if (CONFIG.debug) {
            const summary = `rails:${document.querySelectorAll('[data-md="rail"]').length} grids:${document.querySelectorAll('[data-md="grid"]').length}`;
            if (summary !== lastSummary) { lastSummary = summary; console.log('[MD] detected', summary); }
        }
    }

    /* ====================================================================
     *  SERIES (overview) PAGE
     * ==================================================================== */
    // "Latest Novel Updates": heading, "see more" and grid all live in one .main-width block
    function removeNovels() {
        if (root.dataset.mdMode === 'novels') return;
        $$('.main-width').forEach(sec => {
            const h = sec.querySelector(':scope > h1.section-title, :scope > .section-title');
            if ((h && /novel/i.test(h.textContent)) || sec.querySelector(':scope > h3.see-more a[href*="nvupdates" i]')) sec.remove();
        });
    }

    function readNovelsMeta() {
        return readRawJson('md-novels-meta', {});
    }
    function saveNovelMeta(slug, patch) {
        if (!slug) return;
        const db = readNovelsMeta();
        db[slug] = Object.assign({}, db[slug] || { slug }, patch, { updatedAt: Date.now() });
        writeRawJson('md-novels-meta', db);
    }
    function absPath(raw, base = location.origin + '/') {
        if (!raw) return '';
        try {
            const u = new URL(raw, base);
            return u.pathname + u.search;
        } catch (_) {
            return raw.startsWith('/') ? raw : '/' + raw;
        }
    }
    function parseChapNum(label, href) {
        const m = String(label || '').match(/(\d+(?:\.\d+)?)/) || String(href || '').match(/chapter[\/=](\d+(?:\.\d+)?)/i);
        return m ? parseFloat(m[1]) : NaN;
    }
    function cleanChapLabel(raw) {
        return String(raw || '').replace(/\s+/g, ' ').trim().replace(/^chapter\s*:\s*/i, 'Chapter ');
    }
    function extractNovelCardsFromDoc(doc) {
        const found = [];
        doc.querySelectorAll('.updates-element').forEach(card => {
            const novA = card.querySelector('a[href*="/novel/"]');
            if (!novA) return;
            const href = absPath(novA.getAttribute('href') || '');
            const slug = seriesSlugFromUrl(href);
            if (!slug) return;
            const img = card.querySelector('img');
            const rawCov = img ? (img.getAttribute('data-src') || img.getAttribute('src') || '') : '';
            const cover = rawCov && !rawCov.startsWith('data:') ? rawCov : '';
            const h2 = card.querySelector('h2');
            const title = ((h2 && h2.textContent) || novA.getAttribute('title') || novA.textContent || slug.replace(/-/g, ' ')).replace(/\s+/g, ' ').trim();
            // Deduplicate chapter links by normalized URL so date links merge into their chapter row
            const byHref = new Map();
            card.querySelectorAll('a[href*="chaptered.php"], a[href*="/chapter/"], a[href*="chapter="]').forEach(a => {
                const rawH = a.getAttribute('href') || '';
                if (!rawH) return;
                const normH = absPath(rawH);
                const txt = a.textContent.replace(/\s+/g, ' ').trim();
                const isDate = /^\d{4}-\d{2}-\d{2}$/.test(txt) || /\bago$/i.test(txt);
                const prev = byHref.get(normH) || { href: normH, label: '', date: '' };
                if (isDate) {
                    if (!prev.date) prev.date = txt;
                } else if (txt) {
                    prev.label = cleanChapLabel(txt);
                }
                const row = a.closest('.chap-date, div, li');
                if (!prev.date && row) {
                    const m = (row.textContent || '').match(/\d{4}-\d{2}-\d{2}|\d+\s+\w+\s+ago/i);
                    if (m) prev.date = m[0];
                }
                byHref.set(normH, prev);
            });
            const chapLinks = [...byHref.values()].filter(c => c.label || c.href);
            chapLinks.forEach(c => {
                if (!c.label) {
                    const n = parseChapNum('', c.href);
                    c.label = Number.isFinite(n) ? 'Chapter ' + n : 'Chapter';
                }
            });
            const rec = {
                slug,
                title,
                url: '/novel/' + slug,
                cover,
                latestChapterUrl: chapLinks[0] ? chapLinks[0].href : '',
                latestChapterLabel: chapLinks[0] ? chapLinks[0].label : '',
                lastUpdated: chapLinks[0] ? chapLinks[0].date : '',
                recentChapters: chapLinks,
            };
            found.push(rec);
        });
        return found;
    }

    async function buildNovelOverview(slug) {
        if (document.getElementById('md-novel-ov')) return;
        if (!document.querySelector('meta[name="viewport"]')) {
            const vp = document.createElement('meta');
            vp.name = 'viewport';
            vp.content = 'width=device-width, initial-scale=1, viewport-fit=cover';
            (document.head || root).appendChild(vp);
        }
        if (!document.getElementById('md-fonts-nr')) {
            const l = document.createElement('link');
            l.id = 'md-fonts-nr'; l.rel = 'stylesheet';
            l.href = 'https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400..700;1,400..700&display=swap';
            (document.head || root).appendChild(l);
        }
        const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const escA = s => esc(s).replace(/"/g, '&quot;');
        const fallbackTitle = toTitleCase(slug.replace(/[-_]+/g, ' '));
        let meta = readNovelsMeta()[slug] || { slug, title: fallbackTitle, url: '/novel/' + slug, cover: '', recentChapters: [] };
        // Normalize any stale cached relative URLs from earlier builds
        if (meta.latestChapterUrl) meta.latestChapterUrl = absPath(meta.latestChapterUrl);
        if (Array.isArray(meta.recentChapters)) {
            const seen = new Set();
            meta.recentChapters = meta.recentChapters
                .filter(c => c && c.href && !/^\d{4}-\d{2}-\d{2}$/.test((c.label || '').trim()))
                .map(c => ({ href: absPath(c.href), label: cleanChapLabel(c.label), date: c.date || '' }))
                .filter(c => { if (seen.has(c.href)) return false; seen.add(c.href); return true; });
        }
        const covers = getCoverCache();
        if (!meta.cover && covers[slug]) meta.cover = covers[slug];
        const hist = getHistory().find(h => h.slug === slug);

        document.title = (meta.title || fallbackTitle) + ' — MangaDemon Novels';
        document.body.innerHTML = `
            <div id="md-nov-nav">
                <div class="md-nn-left">
                    <a class="md-nn-btn" href="/lastnvupdates.php">${ICON.prev}<span>Novels</span></a>
                    <span class="md-nn-brand">MangaDemon <span class="md-nn-pill">Novel</span></span>
                </div>
                <div class="md-nn-right"></div>
            </div>
            <main id="md-novel-ov">
                <aside class="md-nov-left">
                    <div class="md-nov-cover" id="md-nov-cov">${meta.cover ? `<img src="${escA(meta.cover)}" alt="${escA(meta.title)}">` : `<span class="md-nov-monogram">${esc((meta.title || slug).slice(0, 2).toUpperCase())}</span>`}</div>
                    <a class="md-nov-cta primary" id="md-nov-first" href="${escA(meta.latestChapterUrl || '#')}" ${meta.latestChapterUrl ? '' : 'aria-disabled="true"'}>Read First Chapter</a>
                    <a class="md-nov-cta secondary" id="md-nov-latest" href="${escA((hist && hist.chapterUrl) || meta.latestChapterUrl || '#')}" ${(hist && hist.chapterUrl) || meta.latestChapterUrl ? '' : 'aria-disabled="true"'}>${hist && hist.chapterNum ? 'Continue Ch. ' + esc(hist.chapterNum) : 'Read Latest'}</a>
                    <button type="button" class="md-nov-cta" id="md-nov-lib-btn"></button>
                    <div class="md-nov-stats">
                        <div class="md-nov-stat"><small>Chapters</small><b id="md-nov-count">${meta.recentChapters && meta.recentChapters.length ? meta.recentChapters.length + '+' : '…'}</b></div>
                        <div class="md-nov-stat"><small>Updated</small><b id="md-nov-date">${esc(meta.lastUpdated || '—')}</b></div>
                    </div>
                </aside>
                <section class="md-nov-right">
                    <div class="md-nov-card">
                        <span class="md-nov-kicker">Web Novel · Preview</span>
                        <h1 id="md-nov-title">${esc(meta.title || fallbackTitle)}</h1>
                        <div class="md-nov-excerpt" id="md-nov-excerpt"><div class="md-nov-loader"><span class="md-nov-spin"></span>Loading novel preview &amp; chapters…</div></div>
                    </div>
                    <div class="md-nov-card">
                        <div class="md-nov-ch-head">
                            <h2 id="md-nov-ch-heading">Chapters</h2>
                            <div class="md-nov-ch-tools">
                                <input type="search" id="md-nov-search" placeholder="Filter chapters…" aria-label="Filter chapters">
                                <button type="button" id="md-nov-sort">Newest</button>
                            </div>
                        </div>
                        <div class="md-nov-ch-grid" id="md-nov-ch-grid"><div class="md-nov-loader"><span class="md-nov-spin"></span>Fetching full chapter list…</div></div>
                    </div>
                </section>
            </main>`;

        setupThemeToggle();
        decorateLibraryButtons();
        setupModeToggle();
        if (meta.cover) sampleCoverTint(meta.cover, root, () => { root.dataset.mdOvTint = '1'; });
        const libBtn = $('#md-nov-lib-btn');
        const syncLib = () => {
            const saved = isInAnyList(slug);
            libBtn.classList.toggle('is-saved', saved);
            libBtn.innerHTML = (saved ? ICON.bookmarkFill : ICON.bookmark) + `<span>${saved ? 'In Library' : 'Add to Library'}</span>`;
        };
        syncLib();
        libBtn.addEventListener('click', () => openListPicker({ slug, title: meta.title || fallbackTitle, url: '/novel/' + slug, cover: meta.cover || '' }, syncLib));

        // Always refresh metadata from /lastnvupdates.php if chapter URL, cover, or date is missing
        if (!meta.latestChapterUrl || !meta.cover || !meta.lastUpdated) {
            for (let page = 1; page <= 5; page++) {
                try {
                    const res = await fetch(page === 1 ? '/lastnvupdates.php' : `/lastnvupdates.php?list=${page}`, { credentials: 'same-origin' });
                    if (!res.ok) break;
                    const html = await res.text();
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    const cards = extractNovelCardsFromDoc(doc);
                    cards.forEach(c => { saveNovelMeta(c.slug, c); if (c.cover) saveCover(c.slug, c.cover); });
                    const hit = cards.find(c => c.slug.toLowerCase() === slug.toLowerCase());
                    if (hit) { meta = Object.assign({}, meta, hit); break; }
                    if (!cards.length) break;
                } catch (_) { break; }
            }
            if (meta.title) { $('#md-nov-title').textContent = meta.title; document.title = meta.title + ' — MangaDemon Novels'; }
            if (meta.cover) { $('#md-nov-cov').innerHTML = `<img src="${escA(meta.cover)}" alt="${escA(meta.title)}">`; sampleCoverTint(meta.cover, root, () => { root.dataset.mdOvTint = '1'; }); }
            if (meta.lastUpdated) $('#md-nov-date').textContent = meta.lastUpdated;
        }

        // Fetch full chapter directory + opening excerpt from the novel's working chapter page
        let chapters = (meta.recentChapters || []).slice();
        let excerptHtml = '';
        const fetchTarget = meta.latestChapterUrl || `/reader/novel/${slug}/chapter/1`;
        try {
            const res = await fetch(fetchTarget, { credentials: 'same-origin' });
            if (res.ok) {
                const html = await res.text();
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const h1 = doc.querySelector('.chapter-info h1');
                if (h1 && h1.textContent.trim()) {
                    meta.title = h1.textContent.trim();
                    $('#md-nov-title').textContent = meta.title;
                    document.title = meta.title + ' — MangaDemon Novels';
                }
                const sel = doc.querySelector('.chapters-nav select') || [...doc.querySelectorAll('select')].find(s => s.options.length > 5);
                if (sel && sel.options.length) {
                    const base = new URL(fetchTarget, location.origin).href;
                    chapters = [...sel.options].map(opt => {
                        const rawV = opt.getAttribute('value') || opt.value || '';
                        return {
                            href: rawV ? absPath(rawV, base) : '',
                            label: cleanChapLabel(opt.textContent),
                        };
                    }).filter(c => c.href);
                }
                // Extract opening paragraphs from #nov-chap-container or largest <p> block
                let textBox = doc.querySelector('#nov-chap-container');
                if (!textBox) {
                    const sums = new Map();
                    doc.querySelectorAll('p').forEach(p => {
                        if (p.closest('#comments-section, #cw-comments, header, footer, nav')) return;
                        const par = p.parentElement;
                        if (par) sums.set(par, (sums.get(par) || 0) + p.textContent.length);
                    });
                    let best = null, len = 0;
                    sums.forEach((l, el) => { if (l > len) { best = el; len = l; } });
                    if (best && len > 200) textBox = best;
                }
                if (textBox) {
                    const paras = [...textBox.querySelectorAll('p')].map(p => p.textContent.trim()).filter(t => t.length > 20 && !/^=+$/.test(t));
                    const sample = paras.slice(0, 3);
                    if (sample.length) excerptHtml = sample.map(p => `<p>${esc(p)}</p>`).join('');
                }
            }
        } catch (_) {}

        // Sort chapters deterministically by numeric chapter order (ascending: Ch. 1 .. Ch. N)
        chapters.sort((a, b) => {
            const na = parseChapNum(a.label, a.href), nb = parseChapNum(b.label, b.href);
            if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
            return 0;
        });

        $('#md-nov-excerpt').innerHTML = excerptHtml || `<p>Browse all available chapters below or jump right into reading <strong>${esc(meta.title || fallbackTitle)}</strong>.</p>`;

        // Wire First (lowest chapter) & Latest/Continue (highest chapter) buttons
        const firstCh = chapters.length ? chapters[0] : null;
        const latestCh = chapters.length ? chapters[chapters.length - 1] : null;
        const firstBtn = $('#md-nov-first');
        const latestBtn = $('#md-nov-latest');
        if (firstCh) { firstBtn.href = firstCh.href; firstBtn.removeAttribute('aria-disabled'); }
        if (latestCh && !(hist && hist.chapterUrl)) { latestBtn.href = latestCh.href; latestBtn.removeAttribute('aria-disabled'); latestBtn.textContent = 'Read ' + latestCh.label; }

        $('#md-nov-count').textContent = chapters.length ? String(chapters.length) : '0';
        $('#md-nov-ch-heading').textContent = chapters.length ? `${chapters.length} Chapters Available` : 'Chapters';

        // Searchable + sortable chapter directory (default: Newest first)
        let newestFirst = true;
        const grid = $('#md-nov-ch-grid');
        const searchInp = $('#md-nov-search');
        const sortBtn = $('#md-nov-sort');
        const renderChaps = () => {
            const q = (searchInp.value || '').trim().toLowerCase();
            let list = newestFirst ? chapters.slice().reverse() : chapters.slice();
            if (q) list = list.filter(c => c.label.toLowerCase().includes(q));
            grid.innerHTML = list.length
                ? list.map(c => `<a class="md-nov-ch-item" href="${escA(c.href)}"><span>${esc(c.label)}</span></a>`).join('')
                : '<p style="color:var(--muted);font-size:13px;margin:6px 0">No matching chapters found.</p>';
        };
        searchInp.addEventListener('input', renderChaps);
        sortBtn.addEventListener('click', () => {
            newestFirst = !newestFirst;
            sortBtn.textContent = newestFirst ? 'Newest' : 'Oldest';
            renderChaps();
        });
        renderChaps();
    }

    function fixNovelLinks() {
        if (root.dataset.mdMode !== 'novels') return;
        // Harvest novel metadata from /lastnvupdates.php so /novel/<slug> overview pages load instantly with cover & chapters
        const cards = extractNovelCardsFromDoc(document);
        cards.forEach(c => {
            saveNovelMeta(c.slug, c);
            if (c.cover) saveCover(c.slug, c.cover);
        });
        // If DemonicScans returned "File not found." on /novel/<slug>, build our full Literary Novel Overview Page
        if (/^\/novel\//i.test(location.pathname) && !document.querySelector('#manga-info-container, #nov-chap-container, #md-novel-ov')) {
            const bodyTxt = (document.body.textContent || '').trim();
            if (/^file not found\.?$/i.test(bodyTxt) || (bodyTxt.length < 120 && /not found/i.test(bodyTxt))) {
                const slug = seriesSlugFromUrl(location.pathname);
                if (slug) buildNovelOverview(slug);
            }
        }
    }


    /* ====================================================================
     *  CONTINUE READING (Cookie storage & section renderer)
     * ==================================================================== */
    function toTitleCase(str) {
        if (!str) return '';
        return str.toLowerCase().replace(/(?:^|[^\p{L}\p{N}])\p{L}/gu, m => m.toUpperCase());
    }

    function normalizeSeriesPath(url) {
        if (!url) return '';
        try {
            const u = new URL(url, location.origin);
            return u.pathname.replace(/\/+$/, '').toLowerCase();
        } catch (e) {
            return String(url).replace(/^[a-z]+:\/\/[^/]+/i, '').replace(/\/+$/, '').toLowerCase();
        }
    }

    function getCrCookie() {
        try {
            const match = document.cookie.match(/(?:^|;\s*)md_cr=([^;]*)/);
            if (!match) return [];
            const decoded = decodeURIComponent(match[1]);
            const parsed = JSON.parse(decoded);
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }

    function setCrCookie(items) {
        try {
            let list = Array.isArray(items) ? [...items] : [];
            if (list.length > 10) list = list.slice(0, 10);

            let encoded = encodeURIComponent(JSON.stringify(list));
            while (encoded.length > 3800 && list.length > 1) {
                list.pop(); // prune oldest
                encoded = encodeURIComponent(JSON.stringify(list));
            }
            if (encoded.length > 3800) {
                list = [];
                encoded = encodeURIComponent('[]');
            }
            const maxAge = 365 * 24 * 60 * 60;
            document.cookie = `md_cr=${encoded}; path=/; max-age=${maxAge}; SameSite=Lax`;
        } catch (_) {}
    }

    /* ====================================================================
     *  COVER CACHE, CONTINUE READING & LOCAL LIBRARY (MangaRead Parity)
     * ==================================================================== */
    const DEFAULT_LISTS = ['Currently Reading', 'Plan to Read', 'Completed'];

    function readRawJson(key, def) {
        try {
            const v = localStorage.getItem(key);
            if (v === null) return def;
            const parsed = JSON.parse(v);
            return parsed == null ? def : parsed;
        } catch (_) { return def; }
    }
    function writeRawJson(key, val) {
        try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
    }

    function seriesSlugFromUrl(u) {
        const p = normalizeSeriesPath(u);
        const m = p.match(/^\/(?:manga|title)\/([^/]+)/i);
        return m ? m[1].toLowerCase() : p.replace(/^\/+|\/+$/g, '').toLowerCase();
    }

    function getCoverCache() {
        const c = readRawJson('md-covers', {});
        return c && typeof c === 'object' ? c : {};
    }

    function saveCover(slug, url) {
        if (!slug || !url || url.startsWith('data:')) return;
        const c = getCoverCache();
        if (c[slug] !== url) {
            c[slug] = url;
            const keys = Object.keys(c);
            if (keys.length > 260) delete c[keys[0]];
            writeRawJson('md-covers', c);
        }
        // Backfill missing covers in library & history
        const lib = getLibrary();
        let libDirty = false;
        Object.keys(lib).forEach(k => {
            (lib[k] || []).forEach(it => {
                if (it && it.slug === slug && !it.cover) { it.cover = url; libDirty = true; }
            });
        });
        if (libDirty) setLibrary(lib);
        const hist = getHistory();
        let histDirty = false;
        hist.forEach(it => {
            if (it && it.slug === slug && !it.cover) { it.cover = url; histDirty = true; }
        });
        if (histDirty) setHistory(hist);
    }

    function harvestCovers() {
        $$('.updates-element, .owl-element, [data-md="card"]').forEach(card => {
            const a = card.querySelector('a[href*="/manga/"], a[href*="/title/"]');
            const img = card.querySelector('img');
            const src = img && (img.getAttribute('data-src') || img.currentSrc || img.src || '');
            if (a && src && !src.startsWith('data:')) saveCover(seriesSlugFromUrl(a.href), src);
        });
        if (PAGE() === 'overview') {
            const img = $('#manga-info-container img, #manga-page img') || null;
            const src = (img && (img.currentSrc || img.src)) || document.querySelector('meta[property="og:image"]')?.content || '';
            if (src) saveCover(seriesSlugFromUrl(location.href), src);
        }
    }

    const coverFetchTried = new Set();
    const coverQueue = [];
    let coverActive = 0;

    function resolveMissingCover(slug, seriesUrl, thumbEl) {
        if (!slug || !seriesUrl || coverFetchTried.has(slug)) return;
        coverFetchTried.add(slug);
        coverQueue.push({ slug, seriesUrl, thumbEl });
        drainCoverQueue();
    }

    function drainCoverQueue() {
        while (coverActive < 3 && coverQueue.length) {
            const job = coverQueue.shift();
            coverActive++;
            fetch(job.seriesUrl, { credentials: 'same-origin' })
                .then(r => r.ok ? r.text() : '')
                .then(html => {
                    if (!html) return;
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    const og = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
                    const img = doc.querySelector('#manga-info-container img, #manga-page img');
                    const src = og || img?.getAttribute('data-src') || img?.getAttribute('src') || '';
                    if (src && !src.startsWith('data:')) {
                        const resolved = new URL(src, location.origin).href;
                        saveCover(job.slug, resolved);
                        $$(`[data-cov-slug="${CSS.escape(job.slug)}"]`).forEach(el => {
                            el.classList.remove('is-loading-cov');
                            el.querySelectorAll('.md-cov-ph').forEach(p => p.remove());
                            let im = el.querySelector('img');
                            if (!im) {
                                im = document.createElement('img');
                                im.className = el.classList.contains('md-cr-thumb-wrap') ? 'md-cr-img' : '';
                                im.loading = 'lazy';
                                im.decoding = 'async';
                                el.prepend(im);
                            }
                            im.src = resolved;
                        });
                    } else {
                        $$(`[data-cov-slug="${CSS.escape(job.slug)}"]`).forEach(el => el.classList.remove('is-loading-cov'));
                    }
                })
                .catch(() => {
                    $$(`[data-cov-slug="${CSS.escape(job.slug)}"]`).forEach(el => el.classList.remove('is-loading-cov'));
                })
                .finally(() => {
                    coverActive--;
                    drainCoverQueue();
                });
        }
    }

    function migrateLegacyCrCookie() {
        if (localStorage.getItem('md-cr-migrated') === '1') return;
        const legacy = getCrCookie();
        if (legacy.length) {
            const hist = readRawJson('md-history', []);
            const bySlug = new Map(hist.map(x => [x.slug, x]));
            for (const it of legacy) {
                if (!it || !it.title) continue;
                const sUrl = new URL(it.seriesUrl || it.id || '/', location.origin).href;
                const slug = seriesSlugFromUrl(sUrl);
                if (!slug || bySlug.has(slug)) continue;
                const chUrl = new URL(it.nextUrl || it.lastReadUrl || sUrl, location.origin).href;
                const pct = it.latestNum > 0 ? Math.min(100, Math.round((it.lastReadNum / it.latestNum) * 100)) : 0;
                bySlug.set(slug, {
                    slug,
                    series: toTitleCase(it.title),
                    seriesUrl: sUrl,
                    chapterLabel: it.lastReadLbl || (it.lastReadNum ? `Ch. ${it.lastReadNum}` : 'Chapter'),
                    chapterUrl: chUrl,
                    nextLabel: it.nextLbl || (it.nextNum && it.nextNum > it.lastReadNum ? `Ch. ${it.nextNum}` : ''),
                    nextUrl: it.nextUrl ? new URL(it.nextUrl, location.origin).href : '',
                    cover: it.img || '',
                    pct,
                    updatedAt: it.ts || Date.now()
                });
            }
            const merged = [...bySlug.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 30);
            writeRawJson('md-history', merged);
        }
        try { localStorage.setItem('md-cr-migrated', '1'); } catch (_) {}
    }

    function getHistory() {
        migrateLegacyCrCookie();
        const arr = readRawJson('md-history', []);
        return Array.isArray(arr) ? arr : [];
    }

    function setHistory(arr) {
        writeRawJson('md-history', (Array.isArray(arr) ? arr : []).slice(0, 30));
    }

    function getLibrary() {
        const lib = readRawJson('md-library', null);
        if (lib && typeof lib === 'object') {
            DEFAULT_LISTS.forEach(name => { if (!Array.isArray(lib[name])) lib[name] = []; });
            return lib;
        }
        return { 'Currently Reading': [], 'Plan to Read': [], 'Completed': [] };
    }

    function setLibrary(lib) {
        writeRawJson('md-library', lib);
    }

    function isInAnyList(slug) {
        const lib = getLibrary();
        return Object.values(lib).some(arr => Array.isArray(arr) && arr.some(it => it.slug === slug));
    }

    function upsertInList(listName, item) {
        const lib = getLibrary();
        if (!Array.isArray(lib[listName])) lib[listName] = [];
        lib[listName] = [item, ...lib[listName].filter(x => x.slug !== item.slug)];
        setLibrary(lib);
    }

    function removeFromList(listName, slug) {
        const lib = getLibrary();
        if (!Array.isArray(lib[listName])) return;
        lib[listName] = lib[listName].filter(x => x.slug !== slug);
        setLibrary(lib);
    }

    function saveContinueReading() {
        try {
            const ctx = chapterContext();
            if (!ctx.series && !ctx.seriesUrl) return;
            const seriesUrl = new URL(ctx.seriesUrl || location.pathname, location.origin).href;
            const slug = seriesSlugFromUrl(seriesUrl);
            if (!slug) return;
            const seriesTitle = toTitleCase(ctx.series);
            const sel = $('.chapters-nav select');
            const opts = sel ? [...sel.options] : [];
            const lastReadNum = parseFloat(ctx.num) || 0;

            let latestNum = lastReadNum;
            let nextUrl = ctx.next || '';
            let nextNum = lastReadNum;
            let nextLbl = '';

            if (opts.length) {
                const parsedOpts = opts.map(o => {
                    const text = o.textContent.trim();
                    const val = o.value || '';
                    const m = text.match(/[\d.]+/);
                    const n = m ? parseFloat(m[0]) : 0;
                    return { num: n, url: val, label: text };
                }).filter(o => !isNaN(o.num) && o.num > 0);
                if (parsedOpts.length) {
                    latestNum = Math.max(...parsedOpts.map(o => o.num));
                    const higher = parsedOpts.filter(o => o.num > lastReadNum).sort((a, b) => a.num - b.num);
                    if (higher.length > 0) {
                        nextUrl = higher[0].url;
                        nextNum = higher[0].num;
                        nextLbl = higher[0].label;
                    }
                }
            }

            const ogImg = document.querySelector('meta[property="og:image"]')?.content ||
                          document.querySelector('meta[name="image"]')?.content || '';
            const covers = getCoverCache();
            const prev = getHistory().find(x => x.slug === slug);
            const cover = ogImg || covers[slug] || (prev && prev.cover) || '';
            if (cover) saveCover(slug, cover);

            const pct = latestNum > 0 ? Math.min(100, Math.round((lastReadNum / latestNum) * 100)) : 0;
            const chapterUrl = location.href;
            const resolvedNext = nextUrl ? new URL(nextUrl, location.origin).href : '';
            const entry = {
                slug,
                series: seriesTitle,
                seriesUrl,
                chapterLabel: ctx.label || (lastReadNum ? `Ch. ${lastReadNum}` : 'Chapter'),
                chapterUrl,
                nextLabel: nextNum > lastReadNum ? (nextLbl || `Ch. ${nextNum}`) : '',
                nextUrl: nextNum > lastReadNum ? resolvedNext : '',
                cover,
                pct,
                updatedAt: Date.now()
            };
            const nextHist = [entry, ...getHistory().filter(x => x.slug !== slug)];
            setHistory(nextHist);

            // Auto-sync with Currently Reading list
            upsertInList('Currently Reading', {
                slug,
                title: seriesTitle,
                url: seriesUrl,
                cover,
                chapterLabel: entry.chapterLabel,
                chapterUrl: entry.nextUrl || chapterUrl,
                addedAt: Date.now()
            });
        } catch (_) {}
    }

    function renderContinueReading(heroEl) {
        const isHome = (location.pathname === '/' || /^\/(index\.php)?$/i.test(location.pathname)) && !location.search;
        const existing = $('#md-continue-reading');
        if (!isHome) { if (existing) existing.remove(); return; }
        const items = getHistory();
        if (!items.length) { if (existing) existing.remove(); return; }

        const covers = getCoverCache();
        const sig = JSON.stringify(items.slice(0, 16).map(it => [it.slug, it.nextUrl || it.chapterUrl || '', it.chapterLabel || '', it.nextLabel || '', it.cover || covers[it.slug] || '', it.pct || 0]));
        if (existing && existing.dataset.mdCrSig === sig) return;
        const sec = existing || document.createElement('section');
        sec.id = 'md-continue-reading';
        sec.className = 'main-width';
        sec.dataset.mdContinueReading = '1';
        sec.dataset.mdCrSig = sig;

        const cardsHtml = items.slice(0, 16).map(item => {
            const displayTitle = toTitleCase(item.series || item.slug);
            const coverSrc = item.cover || covers[item.slug] || '';
            const resumeHref = item.nextUrl || item.chapterUrl || item.seriesUrl || '#';
            const pct = Math.max(0, Math.min(100, Number(item.pct) || 0));
            const esc = s => String(s || '').replace(/</g, '&lt;');
            const escA = s => String(s || '').replace(/"/g, '&quot;');
            return `<div class="md-cr-card" data-slug="${escA(item.slug)}">
                <button type="button" class="md-cr-rm" data-rm="${escA(item.slug)}" title="Remove from Continue Reading" aria-label="Remove">&times;</button>
                <a href="${escA(resumeHref)}" class="md-cr-thumb-wrap${coverSrc ? '' : ' is-loading-cov'}" data-cov-slug="${escA(item.slug)}" title="${escA(displayTitle)}">
                    ${coverSrc ? `<img src="${escA(coverSrc)}" alt="${escA(displayTitle)}" loading="lazy" decoding="async" class="md-cr-img">` : `<span class="md-cov-ph">${esc(displayTitle.slice(0, 2).toUpperCase())}</span>`}
                    <div class="md-cr-progress"><div class="md-cr-bar" style="width:${pct}%"></div></div>
                </a>
                <div class="md-cr-body">
                    <h3 class="md-cr-title" title="${escA(displayTitle)}"><a href="${escA(item.seriesUrl || resumeHref)}">${esc(displayTitle)}</a></h3>
                    <div class="md-cr-badges">
                        <span class="md-cr-badge md-cr-last">${esc(item.chapterLabel || 'Reading')}</span>
                        ${item.nextLabel ? `<span class="md-cr-badge md-cr-next">Next: ${esc(item.nextLabel)}</span>` : ''}
                    </div>
                </div>
            </div>`;
        }).join('');

        sec.innerHTML = `<div class="md-cr-head">
                <div class="md-cr-head-left">
                    <span class="md-cr-icon" aria-hidden="true">${ICON.bookmarkFill}</span>
                    <h2 class="section-title"><span>Continue Reading</span></h2>
                </div>
                <button type="button" class="md-cr-clear">Clear history</button>
            </div>
            <div class="md-cr-wrap" data-fade="none"><div class="md-cr-track" data-md="cr-track">${cardsHtml}</div></div>`;

        if (!existing) {
            if (heroEl && heroEl.parentNode) heroEl.after(sec);
            else {
                const hero = $('#md-hero');
                if (hero && hero.parentNode) hero.after(sec);
                else ($('main') || document.body).prepend(sec);
            }
        }

        items.slice(0, 16).forEach(it => {
            if (!it.cover && !covers[it.slug] && it.seriesUrl) resolveMissingCover(it.slug, it.seriesUrl);
        });
        const crWrap = $('.md-cr-wrap', sec);
        const crTrack = $('.md-cr-track', sec);
        if (crWrap && crTrack) {
            const syncFade = () => {
                const maxScroll = crTrack.scrollWidth - crTrack.clientWidth;
                if (maxScroll <= 4) { crWrap.dataset.fade = 'none'; return; }
                const l = crTrack.scrollLeft > 8;
                const r = crTrack.scrollLeft < maxScroll - 8;
                crWrap.dataset.fade = l && r ? 'lr' : r ? 'r' : l ? 'l' : 'none';
            };
            crTrack.addEventListener('scroll', syncFade, { passive: true });
            addEventListener('resize', syncFade, { passive: true });
            requestAnimationFrame(syncFade);
        }

        const clearBtn = $('.md-cr-clear', sec);
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                const slugs = getHistory().map(x => x.slug);
                setHistory([]);
                setCrCookie([]);
                slugs.forEach(s => removeFromList('Currently Reading', s));
                sec.remove();
                toast('Cleared reading history');
            });
        }
        $$('.md-cr-rm', sec).forEach(btn => {
            btn.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                const slug = btn.dataset.rm;
                setHistory(getHistory().filter(x => x.slug !== slug));
                removeFromList('Currently Reading', slug);
                renderContinueReading(heroEl || $('#md-hero'));
            });
        });
    }

    function openListPicker(item, onChange) {
        let wrap = document.getElementById('md-list-picker');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'md-list-picker';
            wrap.className = 'md-modal-backdrop';
            wrap.addEventListener('click', e => { if (e.target === wrap) wrap.classList.remove('open'); });
            document.body.appendChild(wrap);
        }
        const esc = s => String(s || '').replace(/</g, '&lt;');
        const escA = s => String(s || '').replace(/"/g, '&quot;');
        const render = () => {
            const lib = getLibrary();
            const rows = Object.keys(lib).map(name => {
                const has = lib[name].some(x => x.slug === item.slug);
                return `<label class="md-picker-row${has ? ' is-checked' : ''}">
                    <span class="md-picker-left">
                        <span class="md-picker-box" aria-hidden="true">${has ? ICON.check : ''}</span>
                        <span class="md-picker-name">${esc(name)}</span>
                    </span>
                    <span class="md-picker-cnt">${lib[name].length}</span>
                    <input type="checkbox" class="md-picker-cb" data-list="${escA(name)}" ${has ? 'checked' : ''}>
                </label>`;
            }).join('');
            wrap.innerHTML = `<div class="md-modal md-picker-modal" role="dialog" aria-label="Save to list">
                <div class="md-modal-hd">
                    <div class="md-modal-title-wrap">
                        <h3>Save to List</h3>
                        <span class="md-modal-sub" title="${escA(item.title)}">${esc(item.title)}</span>
                    </div>
                    <button type="button" class="md-modal-close" aria-label="Close">${ICON.stop}</button>
                </div>
                <div class="md-modal-bd">
                    <div class="md-picker-list">${rows}</div>
                    <div class="md-lib-new-row">
                        <input type="text" class="md-search-input" placeholder="New list name…">
                        <button type="button">Add</button>
                    </div>
                </div>
            </div>`;
            $('.md-modal-close', wrap).addEventListener('click', () => wrap.classList.remove('open'));
            $$('input.md-picker-cb', wrap).forEach(cb => {
                cb.addEventListener('change', () => {
                    const ln = cb.dataset.list;
                    if (cb.checked) upsertInList(ln, { ...item, addedAt: Date.now() });
                    else removeFromList(ln, item.slug);
                    if (onChange) onChange();
                    render();
                });
            });
            const inp = $('.md-lib-new-row input', wrap);
            $('.md-lib-new-row button', wrap).addEventListener('click', () => {
                const name = inp.value.trim();
                if (!name) return;
                upsertInList(name, { ...item, addedAt: Date.now() });
                if (onChange) onChange();
                render();
            });
        };
        render();
        wrap.classList.add('open');
    }

    /* ---------- Chapter Bookmarks (md-chap-bookmarks) & Starred Comments (md-starred-comments) ---------- */
    const CHAP_BM_KEY = 'md-chap-bookmarks';
    const STAR_CM_KEY = 'md-starred-comments';

    function chapBookmarkKey(url) {
        if (!url) return '';
        let path = '', search = '';
        try {
            const u = new URL(url, location.origin);
            path = u.pathname || '';
            search = u.search || '';
        } catch (_) {
            path = String(url).split('?')[0];
        }
        // Iteratively decode double/triple-encoded slugs (e.g. %25252D -> %252D -> %2D -> -)
        for (let i = 0; i < 4 && /%[0-9a-f]{2}/i.test(path); i++) {
            try { const d = decodeURIComponent(path); if (d === path) break; path = d; } catch (_) { break; }
        }
        path = path.replace(/\/+$/, '').toLowerCase();
        // Normalize /title/<slug>/chapter/<num>(/1)? and /reader/novel/<slug>/chapter/<num>(/1)?
        const mTitle = path.match(/^\/(?:title|manga)\/([^/]+)\/chapter\/([^/]+)(?:\/\d+)?$/i);
        if (mTitle) {
            const cleanSlug = mTitle[1].replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            return `/title/${cleanSlug}/chapter/${mTitle[2]}`;
        }
        const mNov = path.match(/^\/reader\/novel\/([^/]+)\/chapter\/([^/]+)(?:\/\d+)?$/i);
        if (mNov) {
            const cleanSlug = mNov[1].replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            return `/reader/novel/${cleanSlug}/chapter/${mNov[2]}`;
        }
        // Preserve chapter query params on chaptered.php
        if (/chaptered\.php$/i.test(path) && search) {
            const p = new URLSearchParams(search);
            const manga = (p.get('manga') || '').trim();
            const chap = (p.get('chapter') || '').trim();
            if (manga && chap) return `/chaptered.php?manga=${manga}&chapter=${chap}`;
        }
        return path;
    }
    function getChapterBookmarks() {
        try {
            const raw = JSON.parse(localStorage.getItem(CHAP_BM_KEY) || '{}');
            return raw && typeof raw === 'object' ? raw : {};
        } catch (_) { return {}; }
    }
    function setChapterBookmarks(map) {
        try { localStorage.setItem(CHAP_BM_KEY, JSON.stringify(map || {})); } catch (_) {}
    }
    function normSeriesId(s) {
        let v = String(s || '').trim();
        for (let i = 0; i < 4 && /%[0-9a-f]{2}/i.test(v); i++) {
            try { const d = decodeURIComponent(v); if (d === v) break; v = d; } catch (_) { break; }
        }
        return v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }
    function extractChapNum(label, url) {
        const fromUrl = String(url || '').match(/(?:\/chapter\/|[?&]chapter=)([0-9]+(?:\.[0-9]+)?)/i);
        if (fromUrl) return String(Number(fromUrl[1]));
        const fromLbl = String(label || '').match(/(?:ch(?:apter|\.)?\s*|^\s*)([0-9]+(?:\.[0-9]+)?)/i);
        if (fromLbl) return String(Number(fromLbl[1]));
        return '';
    }
    function chapSemanticKey(meta) {
        if (!meta) return '';
        const slug = normSeriesId(meta.seriesSlug || seriesSlugFromUrl(meta.seriesUrl || meta.url || ''));
        const num = extractChapNum(meta.chapLabel || meta.label, meta.url);
        return (slug && num !== '') ? `${slug}::${num}` : '';
    }
    function findChapterBookmarkKey(map, url, meta) {
        const k = chapBookmarkKey(url || (meta && meta.url) || location.href);
        const sem = chapSemanticKey({ ...(meta || {}), url: url || (meta && meta.url) || '' });
        if (k && map[k]) return k;
        for (const existing of Object.keys(map)) {
            const rec = map[existing];
            if (k && (chapBookmarkKey(existing) === k || chapBookmarkKey(rec?.url) === k)) return existing;
            if (sem && rec && chapSemanticKey(rec) === sem) return existing;
        }
        return '';
    }
    function isChapterBookmarked(url, meta) {
        const map = getChapterBookmarks();
        return !!findChapterBookmarkKey(map, url || (meta && meta.url) || location.href, meta);
    }
    function toggleChapterBookmark(rec) {
        const url = rec && rec.url ? new URL(rec.url, location.origin).href : location.href;
        const k = chapBookmarkKey(url);
        if (!k) return false;
        const map = getChapterBookmarks();
        const hit = findChapterBookmarkKey(map, url, rec);
        if (hit) {
            delete map[hit];
            setChapterBookmarks(map);
            return false;
        }
        const covers = getCoverCache();
        const slug = (rec && rec.seriesSlug) || seriesSlugFromUrl((rec && rec.seriesUrl) || url);
        map[k] = {
            key: k,
            url,
            seriesSlug: slug,
            seriesTitle: toTitleCase((rec && rec.seriesTitle) || slug.replace(/[-_]+/g, ' ') || 'Series'),
            seriesUrl: (rec && rec.seriesUrl) || (slug ? '/manga/' + slug : '/'),
            chapLabel: cleanChapLabel((rec && rec.chapLabel) || 'Chapter'),
            cover: (rec && rec.cover) || covers[slug] || '',
            savedAt: Date.now(),
        };
        setChapterBookmarks(map);
        return true;
    }

    function commentPageKey(url) {
        try { return new URL(url || location.href, location.origin).pathname.replace(/\/+$/, '').toLowerCase(); }
        catch (_) { return location.pathname.replace(/\/+$/, '').toLowerCase(); }
    }
    function getStarredComments() {
        try {
            const raw = JSON.parse(localStorage.getItem(STAR_CM_KEY) || '{}');
            return raw && typeof raw === 'object' ? raw : {};
        } catch (_) { return {}; }
    }
    function setStarredComments(map) {
        try { localStorage.setItem(STAR_CM_KEY, JSON.stringify(map || {})); } catch (_) {}
    }
    function getPageStarredMap(pk) {
        const all = getStarredComments();
        const key = pk || commentPageKey();
        return (all[key] && typeof all[key] === 'object') ? all[key] : {};
    }
    function hashStr(s) {
        let h = 2166136261;
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
        return (h >>> 0).toString(36);
    }
    function commentIdOf(el) {
        if (!el) return '';
        const direct = el.dataset.id || el.dataset.commentId || el.dataset.cid || (el.id && el.id !== 'cw-comments' ? el.id : '');
        if (direct) return String(direct);
        const author = ($(':scope > .comment-main .cw-name', el)?.textContent || '').trim();
        const tEl = $(':scope > .comment-main .cw-time', el);
        const time = ((tEl && (tEl.dataset.mdOrigTime || tEl.getAttribute('datetime') || tEl.textContent)) || '').trim();
        const txt = ($(':scope > .comment-main .cw-text', el)?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90);
        return 'h_' + hashStr(author + '|' + time + '|' + txt);
    }
    function toggleStarredComment(pk, item) {
        const key = pk || commentPageKey();
        const all = getStarredComments();
        if (!all[key] || typeof all[key] !== 'object') all[key] = {};
        if (all[key][item.id]) {
            delete all[key][item.id];
            if (!Object.keys(all[key]).length) delete all[key];
            setStarredComments(all);
            return false;
        }
        all[key][item.id] = { ...item, pageKey: key, starredAt: Date.now() };
        setStarredComments(all);
        return true;
    }

    function openLibraryModal() {
        let wrap = document.getElementById('md-lib-modal');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'md-lib-modal';
            wrap.className = 'md-modal-backdrop';
            wrap.addEventListener('click', e => { if (e.target === wrap) wrap.classList.remove('open'); });
            document.body.appendChild(wrap);
        }
        let activeTab = 'Currently Reading';
        const esc = s => String(s || '').replace(/</g, '&lt;');
        const escA = s => String(s || '').replace(/"/g, '&quot;');
        const render = (smoothTabScroll = false) => {
            const prevBar = $('.md-lib-tabs-bar', wrap);
            const prevScroll = prevBar ? prevBar.scrollLeft : 0;
            const lib = getLibrary();
            const names = Object.keys(lib);
            const chapBms = Object.values(getChapterBookmarks()).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
            const starMap = getStarredComments();
            const starList = [];
            for (const [pk, grp] of Object.entries(starMap)) {
                if (!grp || typeof grp !== 'object') continue;
                for (const it of Object.values(grp)) if (it && it.id) starList.push({ ...it, pageKey: pk });
            }
            starList.sort((a, b) => (b.starredAt || 0) - (a.starredAt || 0));

            const isBmTab = activeTab === '__chap_bookmarks__';
            const isStarTab = activeTab === '__starred_comments__';
            if (!isBmTab && !isStarTab && !lib[activeTab]) activeTab = names[0] || 'Currently Reading';
            const covers = getCoverCache();
            const items = (!isBmTab && !isStarTab) ? (lib[activeTab] || []) : [];
            const tabsHtml =
                names.map(n =>
                    `<button type="button" class="md-lib-tab${n === activeTab ? ' active' : ''}" data-tab="${escA(n)}">${esc(n)} (${lib[n].length})</button>`
                ).join('') +
                `<button type="button" class="md-lib-tab${isBmTab ? ' active' : ''}" data-tab="__chap_bookmarks__">Bookmarks (${chapBms.length})</button>` +
                `<button type="button" class="md-lib-tab${isStarTab ? ' active' : ''}" data-tab="__starred_comments__">★ Comments (${starList.length})</button>`;

            let bodyHtml = '';
            if (isBmTab) {
                bodyHtml = chapBms.length ? `<div class="md-lib-list">${chapBms.map(b => {
                    const cov = b.cover || covers[b.seriesSlug] || '';
                    return `<div class="md-lib-row">
                        <a href="${escA(b.url)}" style="display:contents;color:inherit;text-decoration:none">
                            <div class="md-lib-row-cov">${cov ? `<img src="${escA(cov)}" alt="" loading="lazy">` : esc((b.seriesTitle || 'CH').slice(0, 2).toUpperCase())}</div>
                            <div class="md-lib-row-body">
                                <div class="md-lib-row-title">${esc(b.seriesTitle || b.seriesSlug || 'Series')}</div>
                                <div class="md-lib-row-meta"><span class="md-lib-row-pill">${esc(b.chapLabel || 'Chapter')}</span></div>
                            </div>
                        </a>
                        <button type="button" class="md-lib-row-rm" data-rm-bm="${escA(b.key)}" title="Remove bookmark">&times;</button>
                    </div>`;
                }).join('')}</div>` : '<p class="md-lib-empty">No bookmarked chapters yet. Tap the bookmark button in any chapter reader.</p>';
            } else if (isStarTab) {
                bodyHtml = starList.length ? `<div class="md-lib-list">${starList.map(s =>
                    `<div class="md-lib-row">
                        <a href="${escA(s.url || s.pageKey || '#')}" style="display:contents;color:inherit;text-decoration:none">
                            <div class="md-lib-row-body">
                                <div class="md-lib-row-title">${esc(s.title || s.pageKey || 'Page')}</div>
                                <div class="md-lib-row-meta">
                                    <span class="md-lib-row-pill">★ ${esc(s.author || 'Reader')}</span>
                                    ${s.time ? `<span>${esc(s.time)}</span>` : ''}
                                </div>
                                ${s.text ? `<div class="md-lib-row-snip">${esc(s.text)}</div>` : ''}
                            </div>
                        </a>
                        <button type="button" class="md-lib-row-rm" data-rm-star-pk="${escA(s.pageKey)}" data-rm-star-id="${escA(s.id)}" title="Unstar comment">&times;</button>
                    </div>`
                ).join('')}</div>` : '<p class="md-lib-empty">No starred comments yet. Tap ★ on any comment to pin & save it.</p>';
            } else {
                const gridHtml = items.length ? items.map(it => {
                    const img = it.cover || covers[it.slug] || '';
                    const href = it.url || (it.slug ? '/manga/' + it.slug : '#');
                    return `<div class="md-lib-item">
                        <button type="button" class="md-cr-rm" data-rm="${escA(it.slug)}" title="Remove from list">&times;</button>
                        <a href="${escA(href)}" style="text-decoration:none;color:inherit">
                            <div class="md-lib-thumb${img ? '' : ' is-loading-cov'}" data-cov-slug="${escA(it.slug)}">${img ? `<img src="${escA(img)}" alt="" loading="lazy">` : `<span class="md-cov-ph">${esc((it.title || it.slug).slice(0, 2).toUpperCase())}</span>`}</div>
                            <div class="md-lib-info">${esc(it.title || it.slug)}</div>
                        </a>
                    </div>`;
                }).join('') : '<p class="md-lib-empty">No series in this list yet.</p>';
                bodyHtml = `<div class="md-lib-grid">${gridHtml}</div>`;
            }

            wrap.innerHTML = `<div class="md-modal" role="dialog" aria-label="Library">
                <div class="md-modal-hd">
                    <h3>Library</h3>
                    <button type="button" class="md-lib-tab md-lib-bkp-btn" aria-label="Reading backups" data-md-reading-backups>Backups</button>
                    <button type="button" class="md-modal-close" aria-label="Close">${ICON.stop}</button>
                </div>
                <div class="md-lib-tabs-bar">${tabsHtml}</div>
                <div class="md-modal-bd">
                    ${bodyHtml}
                </div>
                <div class="md-modal-ft">
                    <div class="md-lib-new-row">
                        <input type="text" class="md-search-input" placeholder="Create custom list…">
                        <button type="button">Create</button>
                    </div>
                </div>
            </div>`;
            const tabsBar = $('.md-lib-tabs-bar', wrap);
            const activeBtn = tabsBar && $('.md-lib-tab.active', tabsBar);
            if (tabsBar && activeBtn) {
                tabsBar.scrollLeft = prevScroll;
                requestAnimationFrame(() => {
                    const barRect = tabsBar.getBoundingClientRect();
                    const btnRect = activeBtn.getBoundingClientRect();
                    const delta = (btnRect.left + btnRect.width / 2) - (barRect.left + barRect.width / 2);
                    const maxScroll = Math.max(0, tabsBar.scrollWidth - tabsBar.clientWidth);
                    const target = Math.max(0, Math.min(maxScroll, tabsBar.scrollLeft + delta));
                    tabsBar.scrollTo({ left: target, behavior: smoothTabScroll ? 'smooth' : 'auto' });
                });
            }
            items.forEach(it => {
                if (!it.cover && !covers[it.slug] && it.url) resolveMissingCover(it.slug, it.url);
            });
            const dlg = $('.md-modal', wrap);
            if (dlg) dlg.addEventListener('reading-library-updated', () => {
                render(false);
                try { renderContinueReading($('#md-hero')); } catch (_) {}
            });
            $('.md-modal-close', wrap).addEventListener('click', () => wrap.classList.remove('open'));
            $$('.md-lib-tab[data-tab]', wrap).forEach(t => t.addEventListener('click', () => { activeTab = t.dataset.tab; render(true); }));
            $$('.md-cr-rm', wrap).forEach(b => b.addEventListener('click', () => { removeFromList(activeTab, b.dataset.rm); render(false); }));
            $$('[data-rm-bm]', wrap).forEach(b => b.addEventListener('click', () => {
                const map = getChapterBookmarks();
                delete map[b.dataset.rmBm];
                setChapterBookmarks(map);
                syncChapterBookmarkUI();
                render(false);
            }));
            $$('[data-rm-star-id]', wrap).forEach(b => b.addEventListener('click', () => {
                toggleStarredComment(b.dataset.rmStarPk, { id: b.dataset.rmStarId });
                try { commentsTweaks(); } catch (_) {}
                render(false);
            }));
            const inp = $('.md-lib-new-row input', wrap);
            $('.md-lib-new-row button', wrap).addEventListener('click', () => {
                const name = inp.value.trim();
                if (!name) return;
                const l = getLibrary();
                if (!l[name]) l[name] = [];
                setLibrary(l);
                activeTab = name;
                render(true);
            });
        };
        render(false);
        wrap.classList.add('open');
    }

    function decorateLibraryButtons() {
        // 1. Header Bookmark button next to #md-theme
        const slot = themeSlot();
        if (slot && !document.getElementById('md-lib-btn')) {
            const btn = document.createElement('button');
            btn.id = 'md-lib-btn';
            btn.type = 'button';
            btn.className = 'md-hdr-btn';
            btn.title = 'Library & Backups';
            btn.setAttribute('aria-label', 'Open Library');
            btn.innerHTML = ICON.bookmark;
            btn.addEventListener('click', () => openLibraryModal());
            const th = document.getElementById('md-theme');
            if (th && th.parentNode === slot.parent) slot.parent.insertBefore(btn, th);
            else slot.parent.appendChild(btn);
        }

        // 2. Quick-save + button on catalog cards (.updates-element, .owl-element)
        $$('.updates-element, .owl-element').forEach(card => {
            if (card.closest(UI_ZONES) || card.querySelector('.md-lib-save')) return;
            const a = card.querySelector('a[href*="/manga/"], a[href*="/title/"]');
            const img = card.querySelector('img');
            if (!a || !img) return;
            const thumbHost = img.closest('.updates-element-thumb, .thumb, a') || card;
            if (thumbHost.querySelector('.md-lib-save')) return;
            const url = new URL(a.href, location.origin).href;
            const slug = seriesSlugFromUrl(url);
            const title = toTitleCase((a.getAttribute('title') || card.querySelector('h2, h3, .title')?.textContent || a.textContent || '').replace(/\s+/g, ' ').trim());
            const cover = img.getAttribute('data-src') || img.currentSrc || img.src || '';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'md-lib-save' + (isInAnyList(slug) ? ' is-saved' : '');
            btn.title = 'Save to list';
            btn.setAttribute('aria-label', 'Save ' + title + ' to list');
            btn.innerHTML = isInAnyList(slug) ? ICON.bookmarkFill : ICON.plus;
            btn.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                openListPicker({ slug, title, url, cover }, () => {
                    const saved = isInAnyList(slug);
                    btn.classList.toggle('is-saved', saved);
                    btn.innerHTML = saved ? ICON.bookmarkFill : ICON.plus;
                });
            });
            thumbHost.style.position = 'relative';
            thumbHost.appendChild(btn);
        });

        // 3. Full-width Add to List button on series overview pages (placed in left rail under Read First)
        if (PAGE() === 'overview' && !document.getElementById('md-ov-lib-btn')) {
            const leftRail = $('#manga-page');
            const host = leftRail || $('#manga-info-rightColumn') || $('#manga-info-container');
            if (host) {
                const slug = seriesSlugFromUrl(location.href);
                const title = toTitleCase(($('#manga-info-rightColumn h1, h1')?.textContent || document.title.split(' - ')[0] || '').trim());
                const cover = ($('#manga-info-container img')?.currentSrc || $('#manga-info-container img')?.src || document.querySelector('meta[property="og:image"]')?.content || '');
                const btn = document.createElement('button');
                btn.id = 'md-ov-lib-btn';
                btn.type = 'button';
                btn.className = 'md-ov-lib-btn';
                const syncOv = () => {
                    const saved = isInAnyList(slug);
                    btn.classList.toggle('is-saved', saved);
                    btn.innerHTML = (saved ? ICON.bookmarkFill : ICON.bookmark) + `<span>${saved ? 'In Library' : 'Add to List'}</span>`;
                };
                syncOv();
                btn.addEventListener('click', () => {
                    openListPicker({ slug, title, url: location.href, cover }, syncOv);
                });
                const readFirst = leftRail && $('#read-first', leftRail);
                const rvb = leftRail && $('#R-V-B', leftRail);
                if (readFirst) readFirst.after(btn);
                else if (rvb) rvb.before(btn);
                else host.appendChild(btn);
            }
        }
        // 4. Per-chapter bookmark toggle buttons on Series Overview pages (#chapters-list)
        if (PAGE() === 'overview') {
            const ovSlug = seriesSlugFromUrl(location.href);
            const ovTitle = toTitleCase(($('#manga-info-rightColumn h1, #md-novel-ov h1, h1')?.textContent || document.title.split(' - ')[0] || '').trim());
            const ovCover = ($('#manga-info-container img, #md-novel-ov img')?.currentSrc || $('#manga-info-container img, #md-novel-ov img')?.src || document.querySelector('meta[property="og:image"]')?.content || '');
            $$('#chapters-list a.chplinks, #md-novel-ov a.md-nov-ch').forEach(a => {
                if (a.querySelector('.md-ov-ch-bm')) return;
                const href = new URL(a.getAttribute('href') || a.href, location.origin).href;
                const lbl = (a.firstChild && a.firstChild.nodeType === 3 ? a.firstChild.nodeValue : a.textContent || '').replace(/\s+/g, ' ').trim();
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'md-ov-ch-bm';
                const paint = () => {
                    const on = isChapterBookmarked(href, { seriesSlug: ovSlug, seriesUrl: location.href, chapLabel: lbl });
                    a.toggleAttribute('data-md-bm', on);
                    b.classList.toggle('is-bm', on);
                    b.innerHTML = on ? ICON.bookmarkFill : ICON.bookmark;
                    b.title = on ? 'Remove chapter bookmark' : 'Bookmark chapter';
                    b.setAttribute('aria-label', b.title);
                };
                paint();
                b.addEventListener('click', e => {
                    e.preventDefault();
                    e.stopPropagation();
                    const on = toggleChapterBookmark({ url: href, seriesSlug: ovSlug, seriesTitle: ovTitle, seriesUrl: location.href, chapLabel: lbl, cover: ovCover });
                    paint();
                    toast(on ? `Bookmarked ${cleanChapLabel(lbl)}` : 'Removed chapter bookmark');
                });
                a.appendChild(b);
            });
        }
    }

    /* ---------- Netflix-style hero banner: timed carousel for "Most Viewed Today" ---------- */
    function buildHero() {
        const isHome = location.pathname === '/' || /^\/(index\.php)?$/i.test(location.pathname);
        if (!isHome) return;

        // Helper: Title Case (first letter of each word capitalized)
        function toTitleCase(str) {
            if (!str) return '';
            return str.toLowerCase().replace(/(?:^|[^\p{L}\p{N}])\p{L}/gu, m => m.toUpperCase());
        }

        // Helper: normalize series path for chapter cache lookup
        function normalizeSeriesPath(url) {
            if (!url) return '';
            try {
                const u = new URL(url, location.origin);
                return u.pathname.replace(/\/+$/, '').toLowerCase();
            } catch (e) {
                return String(url).replace(/^[a-z]+:\/\/[^/]+/i, '').replace(/\/+$/, '').toLowerCase();
            }
        }

        // Harvest chapter map from current page DOM
        const chapterMap = new Map();
        function harvestChapterMap() {
            try {
                const cards = document.querySelectorAll('[data-mdc="grid"], .updates-element, .card, div:has(> a[href*="chapter" i])');
                for (const card of cards) {
                    const sLink = card.querySelector('a[href*="/title/"], a[href*="/series/"], a[href*="/manga/"], [data-md="title"] a, h2 a, h3 a, a:has(img)');
                    const cLink = card.querySelector(CH);
                    if (sLink && cLink) {
                        const p = normalizeSeriesPath(sLink.getAttribute('href') || sLink.href);
                        const text = cLink.textContent.trim().replace(/\s+/g, ' ');
                        if (p && text && !chapterMap.has(p)) chapterMap.set(p, text);
                    }
                }
                for (const ch of document.querySelectorAll(CH)) {
                    const p = ch.closest('[data-mdc], .updates-element, .card, li, tr') || ch.parentElement;
                    if (!p) continue;
                    const sLink = p.querySelector('a[href*="/title/"], a[href*="/series/"], a[href*="/manga/"]');
                    if (sLink && sLink !== ch) {
                        const path = normalizeSeriesPath(sLink.getAttribute('href') || sLink.href);
                        const text = ch.textContent.trim().replace(/\s+/g, ' ');
                        if (path && text && !chapterMap.has(path)) chapterMap.set(path, text);
                    }
                }
            } catch (e) { /* ignore */ }
        }
        harvestChapterMap();

        // 1. Locate the "Most Viewed Today" carousel and its heading
        let carousel = document.querySelector('#carousel');
        let heading = null;
        if (carousel) {
            const prev = carousel.previousElementSibling;
            if (prev && /most\s*viewed/i.test(prev.textContent)) heading = prev;
        } else {
            const h = [...document.querySelectorAll('h1, h2, h3, .section-title')].find(el => /most\s*viewed/i.test(el.textContent));
            if (h) {
                heading = h;
                carousel = h.parentElement.querySelector('#carousel, .owl-carousel, [data-md="rail"]') || h.nextElementSibling;
            }
        }
        if (!carousel) {
            const rails = [...document.querySelectorAll('.owl-carousel, [data-md="rail"]')];
            carousel = rails.find(r => /most\s*viewed/i.test(r.closest('.main-width, section, div, #wrapperFst')?.textContent || ''));
        }
        if (!carousel) return;

        // 2. Extract all distinct series items (handling uninitialized, initialized, and cloned owl stages)
        const seen = new Set();
        const items = [];
        const candidateLinks = [...carousel.querySelectorAll('a[href]')].filter(a => a.querySelector('img'));
        const candidateNodes = candidateLinks.length
            ? candidateLinks
            : [...carousel.querySelectorAll('.owl-item:not(.cloned), .owl-element, [data-mdc="rail"], .card')];

        for (const node of candidateNodes) {
            if (node.closest('.cloned')) continue;
            const a = node.matches('a[href]') ? node : node.querySelector('a[href]');
            const img = node.matches('img') ? node : node.querySelector('img');
            if (!a || !img) continue;

            const href = a.href || a.getAttribute('href');
            if (!href || seen.has(href)) continue;

            const src = img.currentSrc || img.src || img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || '';
            if (!src || src.startsWith('data:image/svg') || /placeholder|blank/i.test(src)) continue;

            // Upscale: swap small size params in CDN URLs to get higher-res cover images
            // e.g. /resize/150x/ -> /resize/400x/  or  ?width=150 -> ?width=400
            function upscaleSrc(url) {
                return url
                    .replace(/(\/resize\/)(\d+)(x(?:\/|$))/gi, (_, pre, _w, suf) => pre + '400' + suf)
                    .replace(/([?&]w(?:idth)?=)\d+/gi, '$1400')
                    .replace(/([?&]h(?:eight)?=)\d+/gi, '$1600')
                    .replace(/_\d+x\d+(\.\w+)$/i, '$1') // Cloudinary-style suffix
                    .replace(/\/(\d+)x(\d+)\//g, (m, w, h) => w < 300 ? '/400x600/' : m); // path segments
            }
            const hqSrc = upscaleSrc(src);

            let title = a.getAttribute('title') || img.getAttribute('title') || img.getAttribute('alt') || '';
            const card = node.closest('.owl-element, .owl-item, [data-mdc], div') || node;
            if (!title) {
                const tEl = card.querySelector('h1, h2, h3, [data-md="title"], .title');
                if (tEl) {
                    title = tEl.childNodes[0]?.textContent?.trim() || tEl.textContent.trim();
                }
            }
            title = title.replace(/\s+/g, ' ').trim();
            if (!title) continue;

            // Extract views
            let views = '';
            const viewDiv = card.querySelector('div:has(svg), h1 div, .views, [data-md="views"]');
            const vText = (viewDiv?.textContent || card.querySelector('svg')?.parentElement?.textContent || '').trim();
            if (vText) {
                const compactMatch = vText.match(/\b\d+(?:\.\d+)?\s*[KMBkmb]\b/);
                if (compactMatch) {
                    views = compactMatch[0].toUpperCase() + ' views';
                } else {
                    const rawDigits = vText.replace(/[^\d]/g, '');
                    if (rawDigits) {
                        const num = Number(rawDigits);
                        if (!isNaN(num) && num > 0) views = NF.format(num) + ' views';
                    }
                }
            }

            // Extract latest chapter — ONLY from the pre-harvested map (Latest Updates grid),
            // never from carousel card links (they point to Chapter 1, not latest).
            let chapter = chapterMap.get(normalizeSeriesPath(href)) || '';

            seen.add(href);
            items.push({ href, src: hqSrc, srcLow: src, title, views, chapter });
        }

        if (items.length === 0 || (items.length < 2 && document.readyState !== 'complete')) return;

        // Check if hero banner already exists and has all items
        const existingHero = document.querySelector('#md-hero');
        if (existingHero) {
            const currentThumbsCount = existingHero.querySelectorAll('.md-hero-thumb').length;
            if (currentThumbsCount >= items.length && items.length > 1) {
                return;
            }
            // Hero was created with incomplete items; remove and rebuild
            existingHero.remove();
        }

        const hero = document.createElement('section');
        hero.id = 'md-hero';
        hero.innerHTML = `
            <div class="md-hero-bg"></div>
            <div class="md-hero-body">
                <span class="md-hero-tag">Most Viewed Today</span>
                <h2 class="md-hero-title"></h2>
                <div class="md-hero-meta">
                    <span class="md-hero-views"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg><span class="md-hero-views-text"></span></span>
                    <span class="md-hero-chapter"></span>
                </div>
                <div class="md-hero-cta">
                    <a class="md-hero-btn md-hero-play">&#9654; Read now</a>
                    <a class="md-hero-btn md-hero-more">More info</a>
                </div>
                <div class="md-hero-thumbs" role="tablist" aria-label="Most viewed series"></div>
            </div>
            <a class="md-hero-card" title="Read now">
                <span class="md-hero-card-art"><img alt="Book cover"></span>
            </a>
        `;

        const thumbsContainer = hero.querySelector('.md-hero-thumbs');
        let currentSlide = 0;
        let slideTimer = null;

        function setProgressRate(rate) {
            const activeFill = hero.querySelector('.md-hero-thumb.is-active .md-thumb-fill');
            if (!activeFill || typeof activeFill.getAnimations !== 'function') return;
            activeFill.getAnimations().forEach(anim => {
                try { anim.playbackRate = rate; } catch (_) {}
            });
        }

        function restartTimer() {
            clearTimeout(slideTimer);
            if (items.length <= 1) return;
            if (hero.matches(':hover')) return;
            let delay = 5800;
            const activeFill = hero.querySelector('.md-hero-thumb.is-active .md-thumb-fill');
            if (activeFill && typeof activeFill.getAnimations === 'function') {
                const anims = activeFill.getAnimations();
                const a = anims.find(an => an.animationName === 'mdProgressFall') || anims[0];
                if (a && typeof a.currentTime === 'number') {
                    if (a.currentTime >= 5500) {
                        delay = 50;
                    } else {
                        const rem = 5500 - a.currentTime;
                        if (rem > 0 && rem <= 5500) delay = rem + 300;
                    }
                }
            }
            slideTimer = setTimeout(() => {
                if (!hero.matches(':hover')) {
                    showSlide((currentSlide + 1) % items.length);
                }
            }, delay);
        }

        items.forEach((item, idx) => {
            const thumb = document.createElement('button');
            thumb.type = 'button';
            thumb.className = 'md-hero-thumb';
            const displayTitle = toTitleCase(item.title);
            thumb.setAttribute('aria-label', displayTitle || ('Series ' + (idx + 1)));
            thumb.setAttribute('title', displayTitle);
            thumb.innerHTML = `
                <img src="${item.src.replace(/"/g, '%22')}" alt="${displayTitle.replace(/"/g, '&quot;')}" loading="lazy" decoding="async">
                <div class="md-thumb-fill"></div>
            `;
            thumb.addEventListener('click', (e) => {
                e.preventDefault();
                showSlide(idx);
            });
            const fill = thumb.querySelector('.md-thumb-fill');
            fill.addEventListener('animationend', (e) => {
                if (e.animationName === 'mdProgressFall' && thumb.classList.contains('is-active')) {
                    showSlide((currentSlide + 1) % items.length);
                }
            });
            thumbsContainer.appendChild(thumb);
        });

        // Mouse wheel horizontal scroll on thumbnails
        thumbsContainer.addEventListener('wheel', (e) => {
            if (e.deltaY !== 0 && !e.deltaX) {
                e.preventDefault();
                thumbsContainer.scrollLeft += e.deltaY;
            }
        }, { passive: false });

        // Hover: slow the active card's progress bar to 0.1x (it keeps running, so the carousel still advances)
        hero.addEventListener('mouseenter', () => {
            clearTimeout(slideTimer);
            setProgressRate(0.1);
        });
        hero.addEventListener('mouseleave', () => {
            setProgressRate(1.0);
            restartTimer();
        });

        function showSlide(idx) {
            currentSlide = (idx + items.length) % items.length;
            const cur = items[currentSlide];

            // Background crossfade
            const bg = hero.querySelector('.md-hero-bg');
            if (bg) {
                bg.style.opacity = '0.15';
                setTimeout(() => {
                    bg.style.backgroundImage = 'url("' + cur.src.replace(/"/g, '%22') + '")';
                    bg.style.opacity = '';
                }, 140);
            }

            // Title crossfade with toTitleCase
            const titleEl = hero.querySelector('.md-hero-title');
            if (titleEl) {
                titleEl.style.opacity = '0.2';
                titleEl.style.transform = 'translateY(2px)';
                setTimeout(() => {
                    titleEl.textContent = toTitleCase(cur.title);
                    titleEl.style.opacity = '1';
                    titleEl.style.transform = 'translateY(0)';
                }, 120);
            }

            // Views pill update
            const viewsEl = hero.querySelector('.md-hero-views');
            const viewsText = hero.querySelector('.md-hero-views-text');
            if (viewsEl && viewsText) {
                if (cur.views) {
                    viewsText.textContent = cur.views;
                    viewsEl.style.display = 'inline-flex';
                } else {
                    viewsEl.style.display = 'none';
                }
            }

            // Chapter pill update (with async fetch fallback if not in initial DOM)
            const chapEl = hero.querySelector('.md-hero-chapter');
            if (chapEl) {
                // Format chapter text: strip redundant "chapter" if present, then prefix nicely
                function fmtChapter(raw) {
                    if (!raw) return '';
                    // "Chapter 151" -> "Latest: Ch. 151", "Ch. 42" -> "Latest: Ch. 42"
                    const m = raw.match(/(?:chapter|ch\.?)\s*([\d.]+)/i);
                    if (m) return 'Latest: Ch.\u00a0' + m[1];
                    // Fallback: just prefix whatever was found
                    return 'Latest: ' + raw;
                }
                if (cur.chapter) {
                    chapEl.textContent = fmtChapter(cur.chapter);
                    chapEl.style.display = 'inline-flex';
                } else {
                    const cached = chapterMap.get(normalizeSeriesPath(cur.href));
                    if (cached) {
                        cur.chapter = cached;
                        chapEl.textContent = fmtChapter(cached);
                        chapEl.style.display = 'inline-flex';
                    } else {
                        chapEl.style.display = 'none';
                        if (!cur.fetchingChapter) {
                            cur.fetchingChapter = true;
                            fetch(cur.href, { credentials: 'same-origin' })
                                .then(res => res.text())
                                .then(html => {
                                    const doc = new DOMParser().parseFromString(html, 'text/html');
                                    // First link in #chapters-list = latest chapter
                                    const ch = doc.querySelector('#chapters-list a.chplinks, #chapters-list li:first-child a[href*="chapter" i], #chapters-list a[href*="chapter" i]');
                                    if (ch) {
                                        const t = [...ch.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim());
                                        const raw = (t ? t.nodeValue : ch.textContent).replace(/\s+/g, ' ').trim();
                                        if (raw) {
                                            cur.chapter = raw;
                                            chapterMap.set(normalizeSeriesPath(cur.href), raw);
                                            if (currentSlide === idx && chapEl) {
                                                chapEl.textContent = fmtChapter(raw);
                                                chapEl.style.display = 'inline-flex';
                                            }
                                        }
                                    }
                                })
                                .catch(() => {});
                        }
                    }
                }
            }

            // Links update
            hero.querySelectorAll('a.md-hero-btn, a.md-hero-card').forEach(b => { b.href = cur.href; });

            // Tilted cover update
            const cardImg = hero.querySelector('.md-hero-card img');
            if (cardImg) {
                cardImg.style.opacity = '0.35';
                setTimeout(() => {
                    cardImg.src = cur.src;
                    cardImg.alt = toTitleCase(cur.title);
                    cardImg.style.opacity = '1';
                }, 140);
            }

            // Update active state on thumbnails
            const allThumbs = thumbsContainer.querySelectorAll('.md-hero-thumb');
            allThumbs.forEach((th, i) => {
                const f = th.querySelector('.md-thumb-fill');
                if (i === currentSlide) {
                    th.classList.add('is-active');
                    if (f) {
                        f.style.animation = 'none';
                        void f.offsetWidth; // force reflow
                        f.style.animation = '';
                        if (hero.matches(':hover')) {
                            requestAnimationFrame(() => setProgressRate(0.1));
                        }
                    }
                    // centre the selected thumb in the strip (offsetLeft is already relative to the strip)
                    const left = th.offsetLeft - (thumbsContainer.clientWidth - th.offsetWidth) / 2;
                    thumbsContainer.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
                } else {
                    th.classList.remove('is-active');
                    if (f) f.style.animation = 'none';
                }
            });

            restartTimer();
        }

        // Initialize first slide
        showSlide(0);

        // Insert hero banner before the heading/bar or carousel
        const headBar = heading ? heading.closest('[data-md="head"]') : null;
        const anchor = headBar || heading || carousel;
        anchor.before(hero);

        // Hide only the duplicate "Most Viewed Today" carousel and its heading
        carousel.setAttribute('data-md-hero-source', '1');
        carousel.style.setProperty('display', 'none', 'important');
        if (headBar) {
            headBar.setAttribute('data-md-hero-source', '1');
            headBar.style.setProperty('display', 'none', 'important');
        } else if (heading) {
            heading.setAttribute('data-md-hero-source', '1');
            heading.style.setProperty('display', 'none', 'important');
        }

        renderContinueReading(hero);
    }

    /* ---------- long series descriptions ---------- */
    function setupShowMore(box) {
        const d = $('.white-font', box);
        if (!d || d.dataset.mdMore) return;
        d.dataset.mdMore = '1';
        const apply = () => {
            if (d.__mdBtn) return;
            d.classList.add('md-clamp');
            if (d.scrollHeight <= d.clientHeight + 4) { d.classList.remove('md-clamp'); return; }   // short enough
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'md-more'; b.textContent = 'Show more'; b.setAttribute('aria-expanded', 'false');
            b.addEventListener('click', () => {
                const open = d.classList.toggle('md-clamp') === false;
                b.textContent = open ? 'Show less' : 'Show more';
                b.setAttribute('aria-expanded', String(open));
            });
            d.after(b); d.__mdBtn = b;
        };
        apply();
        if (document.readyState !== 'complete') addEventListener('load', apply, { once: true });
        document.fonts && document.fonts.ready && document.fonts.ready.then(() => { if (!d.__mdBtn) apply(); });
    }

    /* ---------- chapter select mode: many chapters -> one .zip of .cbz files ---------- */
    const SEL_DEMONIC = {
        host: () => $('#chapters-list'),
        links: list => $$('a.chplinks', list),
        label: a => {
            const t = [...a.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim());
            return (t ? t.nodeValue : a.textContent).replace(/\s+/g, ' ').trim();
        },
        series: (doc, box) => ((doc.querySelector('.chapter-info h1 a') || doc.querySelector('.chapter-info h1') || $('h1', box) || {}).textContent || document.title).trim(),
        pages: (doc, url) => pageMedia(doc)
            .map(el => extractMediaUrl(el, url)).filter(Boolean),
        framePages: doc => pageMedia(doc),
    };

    function setupSelect(box, A) {
        A = A || SEL_DEMONIC;
        const list = A.host();
        if (!list || $('#md-sel-bar')) return;
        const bar = document.createElement('div');
        bar.id = 'md-sel-bar';
        bar.innerHTML =
            '<button type="button" data-s="toggle" aria-pressed="false">Select</button>' +
            '<span class="md-sel-tools" hidden style="display:contents">' +
            '<button type="button" data-s="all">Select all</button>' +
            '<button type="button" data-s="inv">Select unselected</button>' +
            '<button type="button" class="md-sel-dl" data-s="dl" disabled>Download .zip</button>' +
            '<button type="button" class="md-sel-pdf" data-s="pdf" disabled>Download .pdf</button>' +
            '<span class="md-sel-count"></span></span>';
        list.parentNode.insertBefore(bar, list);
        const tools = $('.md-sel-tools', bar), count = $('.md-sel-count', bar), dl = $('.md-sel-dl', bar), pdfBtn = $('.md-sel-pdf', bar), tog = $('[data-s="toggle"]', bar);
        const links = () => A.links(list);
        // selection lives in a Set (keyed by href) so it survives the site re-rendering its own list
        const picked = new Set();
        const key = a => a.getAttribute('href');
        const isSel = a => picked.has(key(a));
        const setSel = (a, on) => { if (on) picked.add(key(a)); else picked.delete(key(a)); a.classList.toggle('md-sel', on); };
        const sync = () => links().forEach(a => a.classList.toggle('md-sel', picked.has(key(a))));
        const chosen = () => links().filter(isSel);
        let job = null, lastIdx = -1, lastFail = '', curFmt = 'zip';

        const refresh = () => {
            const n = chosen().length;
            count.textContent = job ? '' : n + ' of ' + links().length + ' selected';
            pdfBtn.disabled = !n || !!job; pdfBtn.textContent = n ? `Download ${n} .pdf` : 'Download .pdf';
            if (!job) { dl.disabled = !n; dl.dataset.state = ''; dl.style.removeProperty('--p'); dl.textContent = n ? `Download ${n} .zip` : 'Download .zip'; }
        };
        const setMode = on => {
            tog.setAttribute('aria-pressed', String(on));
            tog.textContent = on ? 'Done' : 'Select';
            tools.hidden = !on;
            if (on) list.setAttribute('data-md-select', ''); else { list.removeAttribute('data-md-select'); picked.clear(); sync(); }
            refresh();
        };

        bar.addEventListener('click', e => {
            const b = e.target.closest('button[data-s]');
            if (!b || b.disabled && b.dataset.s !== 'dl') return;
            const act = b.dataset.s;
            if (act === 'toggle') { if (job) return;  setMode(!list.hasAttribute('data-md-select')); }
            else if (act === 'all') { links().forEach(a => setSel(a, true)); refresh(); }
            else if (act === 'inv') { links().forEach(a => setSel(a, !isSel(a))); refresh(); }
            else if (act === 'dl') {
                if (job) { job.cancelled = true; job.aborts.forEach(f => f()); }
                else download('zip');
            }
            else if (act === 'pdf') { if (!job) download('pdf'); }

        });

        list.addEventListener('click', e => {
            if (!list.hasAttribute('data-md-select')) return;
            const a = e.target.closest('a');
            if (!a || !links().includes(a)) return;
            e.preventDefault(); e.stopPropagation();
            const all = links(), i = all.indexOf(a);
            if (e.shiftKey && lastIdx >= 0) {
                const [lo, hi] = [Math.min(i, lastIdx), Math.max(i, lastIdx)], on = !isSel(a);
                for (let k = lo; k <= hi; k++) setSel(all[k], on);
            } else setSel(a, !isSel(a));
            lastIdx = i; refresh();
        }, true);

        const linkLabel = A.label;
        const numOf = a => parseFloat((linkLabel(a).match(/\d+(?:\.\d+)?/) || [0])[0]);

        const sleep = ms => new Promise(r => setTimeout(r, ms));
        const seriesOf = doc => A.series(doc, box);
        const pagesOf = (doc, url) => A.pages(doc, url);
        const ctxOf = (a, doc, url, srcs) => {
            const label = linkLabel(a);
            return { series: seriesOf(doc), label, num: (label.match(/\d+(?:\.\d+)?/) || [''])[0], url, srcs, raw: curFmt === 'pdf' };
        };

        // normal route: read the chapter's HTML, then pull the images
        async function chapterCbz(a, ctl, onProg) {
            const url = new URL(a.getAttribute('href'), location.href).href;
            const ac = new AbortController();
            ctl.aborts.add(() => ac.abort());
            const r = await fetch(url, { credentials: 'include', signal: ac.signal });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
            ctl.referer = url;
            return buildCbz(ctxOf(a, doc, url, pagesOf(doc, url)), onProg, ctl);
        }

        /* ---- fallback route: open the chapter in a (blurred) background frame running OUR reader, scroll through it
              smoothly page by page so the site's lazy loading fires, and grab each page once it has loaded ---- */
        const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        function smoothScroll(win, to, ctl) {
            return new Promise(res => {
                const from = win.scrollY, dist = to - from;
                if (Math.abs(dist) < 2) return res();
                const ms = Math.min(1400, Math.max(450, Math.abs(dist) * 0.9)), t0 = performance.now();
                const tick = () => {
                    if (ctl.cancelled) return res();
                    const t = Math.min(1, (performance.now() - t0) / ms);
                    win.scrollTo(0, from + dist * easeInOut(t));
                    if (t < 1) setTimeout(tick, 16); else res();
                };
                tick();
            });
        }
        const imgOk = i => i.tagName === 'VIDEO' ? !!(extractMediaUrl(i) && (i.readyState >= 1 || i.getAttribute('src') || i.querySelector('source[src]'))) : (i.complete && i.naturalWidth > 0);
        const framePages = doc => A.framePages(doc);

        function openFrame(url, ctl) {
            return new Promise((resolve, reject) => {
                const f = document.createElement('iframe');
                f.name = 'md-bg-frame'; f.src = url; f.setAttribute('aria-hidden', 'true');
                const fail = e => { clearTimeout(to); f.remove(); reject(e); };
                const to = setTimeout(() => fail(new Error('page timeout')), 60000);
                ctl.aborts.add(() => fail(new Error('cancelled')));
                f.addEventListener('load', async () => {
                    const t0 = Date.now();
                    try {
                        while (Date.now() - t0 < 25000 && !ctl.cancelled) {
                            const d = f.contentDocument;
                            if (d && framePages(d).length) break;
                            await sleep(300);
                        }
                    } catch (e) { return fail(new Error('frame blocked')); }
                    clearTimeout(to);
                    if (!framePages(f.contentDocument).length) return fail(new Error('no pages found'));
                    resolve(f);
                });
                $('#md-bg-stage').appendChild(f);
            });
        }

        async function canvasBytes(img) {            // last resort when the request route is refused
            try {
                const c = document.createElement('canvas');
                c.width = img.naturalWidth; c.height = img.naturalHeight;
                c.getContext('2d').drawImage(img, 0, 0);
                const blob = await new Promise(r => c.toBlob(r, 'image/png'));
                return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
            } catch (e) { return null; }           // cross-origin images taint the canvas
        }

        async function chapterViaFrame(a, ctl, status, onFrac) {
            const url = new URL(a.getAttribute('href'), location.href).href;
            status('opening page');
            const f = await openFrame(url, ctl);
            try {
                const win = f.contentWindow, doc = f.contentDocument;
                ctl.referer = url;
                const n = framePages(doc).length, datas = new Array(n), srcs = new Array(n), jobs = [];
                for (let i = 0; i < n && !ctl.cancelled; i++) {
                    const img = framePages(doc)[i];
                    if (!img) throw new Error('page list changed');
                    status(`scrolling · page ${i + 1}/${n}`);
                    await smoothScroll(win, Math.max(0, img.getBoundingClientRect().top + win.scrollY - 60), ctl);
                    // wait for this page to load (scrolling to it is what makes the site load it); nudge once if it stalls
                    let t0 = Date.now(), nudged = false;
                    while (!imgOk(img) && !ctl.cancelled) {
                        if (!nudged && Date.now() - t0 > 12000) { nudged = true; try { const u = img.currentSrc || img.src; img.src = ''; img.src = u; } catch (e) { /* ignore */ } t0 = Date.now(); }
                        else if (nudged && Date.now() - t0 > 20000) throw new Error(`page ${i + 1} would not load`);
                        await sleep(200);
                    }
                    srcs[i] = extractMediaUrl(img, url);
                    status(`downloading · page ${i + 1}/${n}`);
                    // grab it while the next page is scrolled into view
                    jobs.push((async () => {
                        try { datas[i] = await fetchPage(srcs[i], ctl); }
                        catch (e) { datas[i] = await canvasBytes(img); if (!datas[i]) throw e; }
                        onFrac((i + 1) / n);
                    })());
                    if (jobs.length >= 4) await jobs.shift();
                    await sleep(120);
                }
                await Promise.all(jobs);
                if (ctl.cancelled) throw new Error('cancelled');
                return packCbz(ctxOf(a, doc, url, srcs), datas, srcs);
            } finally { f.remove(); }
        }

        function stage(on) {
            let w = $('#md-bg');
            if (!on) { if (w) w.remove(); return null; }
            if (!w) {
                w = document.createElement('div'); w.id = 'md-bg';
                w.innerHTML = '<div id="md-bg-stage"></div><div id="md-bg-card"><b></b><span></span><button type="button">Cancel</button></div>';
                document.body.appendChild(w);
            }
            return { title: t => { $('b', w).textContent = t; }, text: t => { $('span', w).textContent = t; }, cancel: $('button', w) };
        }

        async function download(fmt = 'zip') {
            const sel = chosen().sort((x, y) => numOf(x) - numOf(y));
            if (!sel.length) return;
            curFmt = fmt;
            const pdfChapters = [];
            const ctl = job = { cancelled: false, aborts: new Set() };
            dl.dataset.state = 'busy';
            const entries = [], failed = [];
            let series = '';
            const total = sel.length;
            const setP = (done, frac, txt) => {
                dl.style.setProperty('--p', Math.round((done + frac) / total * 100) + '%');
                dl.textContent = txt + ' · Cancel';
            };
            const keep = async (a, res) => {
                if (res.raw) {                                   // PDF: turn every page into a JPEG blob right away, then drop the raw bytes
                    const imgs = [];
                    for (let i = 0; i < res.pages.length; i++) { imgs.push(await toJpegPart(res.pages[i])); res.pages[i] = null; }
                    pdfChapters.push({ num: parseFloat(res.num) || 0, label: res.label, imgs });
                    series = series || res.series;
                } else {
                    const buf = await res.blob.arrayBuffer();
                    entries.push({ name: res.filename, data: new Uint8Array(buf) });
                    series = series || res.filename.replace(/ - Chapter .*$/, '');
                }
                setSel(a, false);
            };
            try {
                // ---- phase 1: fast route, 3 tries per chapter ----
                let done = 0;
                for (let i = 0; i < total && !ctl.cancelled; i++) {
                    const prefix = `Ch ${i + 1}/${total}`;
                    setP(done, 0, prefix);
                    let ok = false, why = '';
                    for (let attempt = 1; attempt <= 3 && !ok && !ctl.cancelled; attempt++) {
                        try {
                            await keep(sel[i], await chapterCbz(sel[i], ctl, (n, t) => setP(done, n / t, `${prefix}${attempt > 1 ? ' (retry ' + attempt + ')' : ''} · ${n}/${t}`)));
                            ok = true;
                        } catch (e) {
                            if (ctl.cancelled) break;
                            why = e.message; console.warn('[MD] chapter failed', linkLabel(sel[i]), e);
                            await sleep(1500 * attempt);
                        }
                    }
                    if (ok) { done++; await sleep(400); } else if (!ctl.cancelled) failed.push({ a: sel[i], why });
                }

                // ---- phase 2, automatic: the chapters that failed, opened and scrolled in the background ----
                const still = [];
                if (failed.length && !ctl.cancelled) {
                    const st = stage(true);
                    st.cancel.onclick = () => { ctl.cancelled = true; ctl.aborts.forEach(f => f()); };
                    for (let j = 0; j < failed.length && !ctl.cancelled; j++) {
                        const { a } = failed[j], label = linkLabel(a);
                        const head = `${label} · background ${j + 1}/${failed.length}`;
                        st.title(head);
                        const upd = txt => { st.text(txt); dl.textContent = `${head} · Cancel`; };
                        let ok = false, why = '';
                        for (let attempt = 1; attempt <= 2 && !ok && !ctl.cancelled; attempt++) {
                            try {
                                await keep(a, await chapterViaFrame(a, ctl, upd, fr => dl.style.setProperty('--p', Math.round((done + fr) / total * 100) + '%')));
                                ok = true; done++;
                            } catch (e) { if (ctl.cancelled) break; why = e.message; console.warn('[MD] background route failed', label, e); await sleep(1000); }
                        }
                        if (!ok && !ctl.cancelled) still.push({ a, why });
                    }
                    stage(false);
                }
                if (ctl.cancelled) { toast('Download cancelled'); return; }

                dl.style.setProperty('--p', '100%');
                if (fmt === 'pdf' && pdfChapters.length) {
                    dl.textContent = 'Building PDF…';
                    await sleep(50);
                    pdfChapters.sort((x, y) => x.num - y.num);
                    const pdfName = `${safeName(series || 'Chapters')} - ${pdfChapters.length} chapter${pdfChapters.length > 1 ? 's' : ''}.pdf`;
                    saveBlob(buildPdf(pdfChapters, series || 'Chapters'), pdfName);
                    toast(still.length ? `Saved ${pdfName}; ${still.length} could not be fetched` : 'Saved ' + pdfName, still.length ? 6000 : 3500);
                } else if (fmt === 'zip' && entries.length) {
                    entries.sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
                    const zipName = `${series || 'Chapters'} - ${entries.length} chapter${entries.length > 1 ? 's' : ''}.zip`;
                    saveBlob(makeZip(entries), zipName);
                    toast(still.length ? `Saved ${zipName}; ${still.length} could not be fetched` : 'Saved ' + zipName, still.length ? 6000 : 3500);
                } else toast('Download failed: nothing could be fetched', 4500);
                if (still.length) lastFail = 'Not included: ' + still.map(f => linkLabel(f.a) + ' (' + f.why + ')').join('; ') + ' - still selected, press Download to retry';
            } finally {
                stage(false); job = null; refresh();
                if (lastFail) { count.textContent = lastFail; lastFail = ''; }
            }
        }
        bar.__all = () => {
            if (job) return toast('A download is already running');
            const n = links().length;
            if (!n) return toast('No unlocked chapters found');
            if (!confirm(`Download all ${n} unlocked chapters as one .pdf? (large series take a while)`)) return;
            if (!list.hasAttribute('data-md-select')) setMode(true);
            links().forEach(a => setSel(a, true)); refresh(); download('pdf');
        };
        bar.__sync = () => { sync(); refresh(); };
        refresh();
    }

    function setupOverview() {
        const box = $('#manga-info-container');
        if (!box || box.dataset.mdOv) return;
        box.dataset.mdOv = '1';

        if (CONFIG.hideSeoBlurb) {
            const blurb = $('.white-font', box);
            const first = blurb && [...blurb.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim());
            if (first && /manga|manhwa|manhua|english/i.test(first.nodeValue)) {
                const span = document.createElement('span');
                span.className = 'md-seo';
                blurb.insertBefore(span, first);
                span.appendChild(first);
                // the two <br> that followed the boilerplate
                let n = span.nextSibling, k = 0;
                while (n && k < 2) { const nx = n.nextSibling; if (n.nodeName === 'BR') { n.remove(); k++; } n = nx; }
            }
        }
        // stat rows: remove empties, span full-width for Alternatives with clean chips, add status indicator
        $$('#manga-info-stats > div', box).forEach(row => {
            const lbl = row.children[0];
            const val = row.children[1];
            if (!val) return;
            const raw = val.textContent.replace(/^[\s\u00a0]+/, '').trim();
            if (!raw.replace(/[\s\u00a0]/g, '')) { row.remove(); return; }
            const lblTxt = (lbl ? lbl.textContent : '').trim().toLowerCase();
            if (/alternat/.test(lblTxt) || raw.length > 48) {
                row.classList.add('md-stat-wide');
                const parts = raw.split(/[;\n|]+/).map(s => s.trim()).filter(Boolean);
                if (parts.length > 1) {
                    const seen = new Set();
                    const uniq = parts.filter(p => { const k = p.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
                    val.textContent = '';
                    const wrap = document.createElement('div');
                    wrap.className = 'md-alt-chips';
                    uniq.forEach(t => {
                        const chip = document.createElement('span');
                        chip.className = 'md-alt-chip';
                        chip.textContent = t;
                        wrap.appendChild(chip);
                    });
                    val.appendChild(wrap);
                } else {
                    val.textContent = raw.replace(/;\s*$/, '');
                }
            } else if (/status/.test(lblTxt)) {
                const st = /complet|end/i.test(raw) ? 'done' : (/hiatus|drop|cancel/i.test(raw) ? 'hiatus' : 'live');
                val.textContent = '';
                const sp = document.createElement('span');
                sp.className = 'md-status-val';
                const dot = document.createElement('span');
                dot.className = 'md-status-dot';
                dot.dataset.st = st;
                sp.append(dot, document.createTextNode(raw));
                val.appendChild(sp);
            } else {
                val.textContent = raw;
            }
        });
        if (CONFIG.hideAccountUi) $$('#bookmark, #rate-container, #rate-active', box).forEach(e => e.remove());
        try { setupShowMore(box); } catch (e) { console.warn('[MD] more', e); }
        try { setupSelect(box, SEL_DEMONIC); } catch (e) { console.warn('[MD] select', e); }
        const covImg = $('#manga-page img, #manga-info-container img', box);
        const covSrc = (covImg && (covImg.getAttribute('data-src') || covImg.currentSrc || covImg.getAttribute('src'))) || (document.querySelector('meta[property="og:image"]') || {}).content || '';
        if (covSrc && !covSrc.startsWith('data:')) {
            sampleCoverTint(covSrc, root, () => { root.dataset.mdOvTint = '1'; });
        }
    }

    /* ====================================================================
     *  READER (chapter page)
     * ==================================================================== */
    const SVG = body => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
    const ICON = {
        prev: SVG('<path d="m15 18-6-6 6-6"/>'),
        next: SVG('<path d="m9 18 6-6-6-6"/>'),
        minus: SVG('<path d="M5 12h14"/>'),
        plus: SVG('<path d="M12 5v14M5 12h14"/>'),
        bg: SVG('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>'),
        down: SVG('<path d="M12 4v12m0 0-5-5m5 5 5-5M5 20h14"/>'),
        up: SVG('<path d="M12 19V5m0 0-6 6m6-6 6 6"/>'),
        refresh: SVG('<path d="M20 11a8 8 0 1 0-1.5 5.5M20 4v7h-7"/>'),
        check: SVG('<path d="m5 12 5 5 9-10"/>'),
        stop: SVG('<path d="M6 6l12 12M18 6 6 18"/>'),
        book: SVG('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M8 7.5h7M8 11h5"/>'),
        comic: SVG('<rect x="3" y="3" width="8" height="10"/><rect x="13" y="3" width="8" height="6"/><rect x="13" y="11" width="8" height="10"/><rect x="3" y="15" width="8" height="6"/>'),
        aa: SVG('<path d="M3 19 8.5 5 14 19M5 14.5h7M15.5 19l3.2-8 3.3 8M16.7 16h4"/>'),
        play: SVG('<path d="m7 4 13 8-13 8z" fill="currentColor"/>'),
        list: SVG('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'),
        lock: SVG('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
        pause: SVG('<path d="M8 5v14M16 5v14"/>'),
        star: SVG('<path d="m12 2.8 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.6 6.2 20.7l1.1-6.5-4.7-4.6 6.5-.9z"/>'),
        starFill: SVG('<path d="m12 2.8 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.6 6.2 20.7l1.1-6.5-4.7-4.6 6.5-.9z" fill="currentColor"/>'),
        sun: SVG('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
        moon: SVG('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
        bookmark: SVG('<path d="M6 4h12v17l-6-4-6 4V4z"/>'),
        bookmarkFill: SVG('<path d="M6 4h12v17l-6-4-6 4V4z" fill="currentColor"/>'),
        home: SVG('<path d="M3 11 12 3l9 8M5 9.5V20h5v-6h4v6h5V9.5"/>'),
        chat: SVG('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"/>'),
        stretch: SVG('<path d="M4 12h16M4 12l4-4M4 12l4 4M20 12l-4-4M20 12l-4 4"/>'),
        shrinkW: SVG('<path d="M9 12H3m6 0-3-3m3 3-3 3M15 12h6m-6 0 3-3m-3 3 3 3"/>'),
        scroll: SVG('<polygon points="7 5 19 12 7 19 7 5" fill="currentColor" stroke="none"/>'),
        expand: SVG('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
        compress: SVG('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
        gear: SVG('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
        share: SVG('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>'),
    };

    const reader = { zoom: 1, bg: 'paper', dock: null, dl: null };
    const BGS = ['paper', 'dark', 'black'];

    function chapterContext() {
        const sel = $('.chapters-nav select');
        const opts = sel ? [...sel.options] : [];
        const i = sel ? (sel.selectedIndex >= 0 ? sel.selectedIndex : Math.max(0, opts.findIndex(o => o.selected))) : -1;
        const seriesA = $('.chapter-info h1 a');
        const series = (seriesA || $('.chapter-info h1') || {}).textContent || document.title;
        const label = ($('.chapter-info h2') || {}).textContent || (opts[i] ? opts[i].textContent : '');
        const num = ((label.match(/[\d]+(?:\.\d+)?/) || [])[0]) || '';
        const prevA = $('.chapters-nav a.prevchap, a.prevchap');
        const nextA = $('.chapters-nav a.nextchap, a.nextchap');
        return {
            series: series.trim(), label: label.trim(), num,
            prev: (prevA && prevA.getAttribute('href')) || (opts[i - 1] ? opts[i - 1].value : null),
            next: (nextA && nextA.getAttribute('href')) || (opts[i + 1] ? opts[i + 1].value : null),
            seriesUrl: seriesA ? seriesA.href : null,
            mangaId: new URLSearchParams(location.search).get('manga'),
        };
    }

    function extractMediaUrl(el, baseUrl) {
        if (!el) return '';
        let raw = '';
        if (el.tagName === 'VIDEO') {
            const srcEl = el.querySelector('source[src], source[data-src]');
            raw = el.dataset.mdSrc || el.currentSrc || el.getAttribute('src') || el.getAttribute('data-src') ||
                (srcEl && (srcEl.getAttribute('src') || srcEl.getAttribute('data-src'))) || '';
        } else {
            raw = el.dataset.mdSrc || el.currentSrc || el.getAttribute('data-src') || el.getAttribute('src') || '';
        }
        raw = String(raw || '').trim();
        if (!raw || raw.startsWith('data:') || /\/img\//.test(raw)) return '';
        try { return new URL(raw, baseUrl || location.href).href; } catch (_) { return raw; }
    }

    function pageMedia(doc) {
        const scope = doc || document;
        return $$('img.imgholder, video.imgholder, .main-width video', scope).filter(el => {
            if (el.closest('#md-eoc, #cw-comments, #discuscontainer, nav, header, footer')) return false;
            return !!extractMediaUrl(el);
        });
    }

    function pageImages() {
        return $$('img.imgholder').filter(img => !/\/img\//.test(img.dataset.mdSrc || img.getAttribute('src') || ''));
    }

    function toast(msg, ms = 2200) {
        let t = $('#md-toast');
        if (!t) { t = document.createElement('div'); t.id = 'md-toast'; document.body.appendChild(t); }
        t.textContent = msg; t.classList.add('show');
        clearTimeout(t.__h); t.__h = setTimeout(() => t.classList.remove('show'), ms);
    }

    function applyZoom(z) {
        const steps = CONFIG.reader.zoomSteps;
        reader.zoom = Math.min(steps[steps.length - 1], Math.max(steps[0], z));
        root.style.setProperty('--md-zoom', reader.zoom);
        store.set('zoom', reader.zoom);
        const lbl = $('#md-dock .md-zoom');
        if (lbl) lbl.textContent = Math.round(reader.zoom * 100) + '%';
        if (pageLoader.host) pageLoader.syncBleed();
    }
    function stepZoom(dir) {
        const steps = CONFIG.reader.zoomSteps;
        let i = steps.findIndex(s => Math.abs(s - reader.zoom) < 0.001);
        if (i < 0) i = steps.reduce((b, s, k) => Math.abs(s - reader.zoom) < Math.abs(steps[b] - reader.zoom) ? k : b, 0);
        applyZoom(steps[Math.min(steps.length - 1, Math.max(0, i + dir))]);
    }
    // dark mode never shows a bright "paper" page behind the chapter (the stored choice is left alone)
    function paintBg() {
        let eff = reader.bg;
        if (eff === 'paper' && root.dataset.mdTheme === 'dark') eff = 'dark';
        if (eff === 'paper') delete root.dataset.mdBg; else root.dataset.mdBg = eff;
    }
    function applyBg(name) {
        reader.bg = BGS.includes(name) ? name : 'paper';
        store.set('bg', reader.bg);
        paintBg();
    }
    function cycleBg() {
        const dark = root.dataset.mdTheme === 'dark';
        const list = dark ? ['dark', 'black'] : BGS;
        const cur = dark && reader.bg === 'paper' ? 'dark' : reader.bg;
        applyBg(list[(list.indexOf(cur) + 1) % list.length]);
        toast('Background: ' + reader.bg);
    }

    // images are served from two mirrors; swap every page to the other one
    const MIRRORS = [['demoniclibs.com', 'librarydm.com'], ['librarydm.com', 'demoniclibs.com']];
    const swapMirror = url => { for (const [a, b] of MIRRORS) if (url.includes(a)) return url.replace(a, b); return url; };
    function switchMirror() {
        pageMedia().forEach(el => {
            const cur = extractMediaUrl(el);
            if (!cur) return;
            const next = swapMirror(cur);
            if (el.dataset.mdSrc) el.dataset.mdSrc = next;
            if (el.tagName === 'VIDEO') {
                const srcEl = el.querySelector('source[src]');
                if (srcEl) srcEl.src = next;
                else el.src = next;
                try { el.load(); } catch (_) {}
                return;
            }
            const wrap = el.closest('.md-pg-wrap');
            if (!wrap || wrap.dataset.mdState !== 'queued') {
                if (wrap) wrap.dataset.mdState = 'loading';
                el.src = next;
            }
        });
        toast('Switched media mirror');
    }

    /* ---------- .cbz export (ZIP "store", no compression: pages are already compressed) ---------- */

    const CRC_T = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
        return t;
    })();
    function crc32(u8) {
        let c = 0xFFFFFFFF;
        for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    }

    function makeZip(entries) {                       // entries: [{ name, data: Uint8Array }]
        const enc = new TextEncoder();
        const d = new Date();
        const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
        const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
        const parts = [], central = [];
        let offset = 0, cdSize = 0;
        for (const e of entries) {
            const name = enc.encode(e.name), crc = crc32(e.data), size = e.data.length;
            const lh = new DataView(new ArrayBuffer(30));
            lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
            lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
            lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
            parts.push(lh.buffer, name, e.data);

            const ch = new DataView(new ArrayBuffer(46));
            ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
            ch.setUint16(10, 0, true); ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true);
            ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, name.length, true);
            ch.setUint32(42, offset, true);
            central.push(ch.buffer, name);
            offset += 30 + name.length + size;
            cdSize += 46 + name.length;
        }
        const end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
        end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
        return new Blob([...parts, ...central, end.buffer], { type: 'application/octet-stream' });
    }

    function sniffExt(u8, url) {
        const s = (i, n) => String.fromCharCode(...u8.subarray(i, i + n));
        if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'webp';
        if (u8[0] === 0xFF && u8[1] === 0xD8) return 'jpg';
        if (u8[0] === 0x89 && s(1, 3) === 'PNG') return 'png';
        if (s(0, 3) === 'GIF') return 'gif';
        if (s(4, 8) === 'ftypavif') return 'avif';
        if (s(4, 4) === 'ftyp') return 'mp4';
        if (u8[0] === 0x1A && u8[1] === 0x45 && u8[2] === 0xDF && u8[3] === 0xA3) return 'webm';
        const m = String(url || '').split('?')[0].match(/\.(webp|jpe?g|png|gif|avif|mp4|webm|m4v)$/i);
        return m ? m[1].toLowerCase().replace('jpeg', 'jpg').replace('m4v', 'mp4') : 'webp';
    }

    const getGM = () =>
        typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
            : (typeof GM !== 'undefined' && GM.xmlHttpRequest ? GM.xmlHttpRequest.bind(GM) : null);

    // GM_xmlhttpRequest is used because the image CDN does not send CORS headers
    function fetchBuf(url, ctl) {
        return new Promise((resolve, reject) => {
            if (ctl.cancelled) return reject(new Error('cancelled'));
            const gm = getGM();
            if (!gm) {
                const ac = new AbortController();
                ctl.aborts.add(() => ac.abort());
                return fetch(url, { credentials: 'omit', signal: ac.signal })
                    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(resolve, reject);
            }
            const h = gm({
                method: 'GET', url, responseType: 'arraybuffer', timeout: 60000,
                headers: { Referer: ctl.referer || location.origin + '/' },
                onload: r => (r.status >= 200 && r.status < 300 && r.response) ? resolve(r.response) : reject(new Error('HTTP ' + r.status)),
                onerror: () => reject(new Error('network error')),
                ontimeout: () => reject(new Error('timeout')),
                onabort: () => reject(new Error('cancelled')),
            });
            ctl.aborts.add(() => { try { h && h.abort && h.abort(); } catch (e) { /* ignore */ } });
        });
    }

    async function fetchPage(url, ctl) {
        const tries = [url, swapMirror(url), url];
        let err;
        for (let i = 0; i < tries.length; i++) {
            try { return new Uint8Array(await fetchBuf(tries[i], ctl)); }
            catch (e) { err = e; if (ctl.cancelled) throw e; await new Promise(r => setTimeout(r, 400 * (i + 1))); }
        }
        throw err;
    }

    const xmlEsc = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
    const safeName = s => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();

    /* ---- PDF writer: one page per image, JPEG data embedded as-is, a bookmark per chapter ---- */
    function jpegInfo(u8) {
        if (u8[0] !== 0xFF || u8[1] !== 0xD8) return null;
        let i = 2;
        while (i + 9 < u8.length) {
            if (u8[i] !== 0xFF) { i++; continue; }
            const m = u8[i + 1];
            if (m === 0xFF) { i++; continue; }
            if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
            if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC)
                return { h: (u8[i + 5] << 8) | u8[i + 6], w: (u8[i + 7] << 8) | u8[i + 8], comps: u8[i + 9] };
            i += 2 + ((u8[i + 2] << 8) | u8[i + 3]);
        }
        return null;
    }
    async function videoToJpegPart(u8, ext) {
        const mime = ext === 'webm' ? 'video/webm' : 'video/mp4';
        const url = URL.createObjectURL(new Blob([u8], { type: mime }));
        try {
            const v = document.createElement('video');
            v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
            await new Promise((res, rej) => {
                const to = setTimeout(() => rej(new Error('video frame timeout')), 8000);
                v.onloadeddata = () => { clearTimeout(to); res(); };
                v.onerror = () => { clearTimeout(to); rej(new Error('video decode failed')); };
            });
            const vw = v.videoWidth || 800, vh = v.videoHeight || 1200;
            const k = Math.min(1, 16000 / Math.max(vw, vh));
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(vw * k)); c.height = Math.max(1, Math.round(vh * k));
            const x = c.getContext('2d');
            x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.drawImage(v, 0, 0, c.width, c.height);
            const W = c.width, H = c.height;
            const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
            c.width = c.height = 1;
            if (!blob) throw new Error('could not capture video frame');
            return { blob, w: W, h: H, gray: false };
        } finally {
            URL.revokeObjectURL(url);
        }
    }
    async function toJpegPart(u8) {                      // -> { blob, w, h, gray } (blob keeps the bytes off the JS heap)
        const inf = jpegInfo(u8);
        if (inf && (inf.comps === 1 || inf.comps === 3) && inf.w && inf.h) return { blob: new Blob([u8]), w: inf.w, h: inf.h, gray: inf.comps === 1 };
        const ext = sniffExt(u8, '');
        if (ext === 'mp4' || ext === 'webm') return videoToJpegPart(u8, ext);
        const bmp = await createImageBitmap(new Blob([u8]));
        const k = Math.min(1, 16000 / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
        const x = c.getContext('2d');
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
        const W = c.width, H = c.height;                  // (a closed ImageBitmap reports 0x0)
        if (bmp.close) bmp.close();
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
        if (!blob) throw new Error('could not convert a page');
        c.width = c.height = 1;
        return { blob, w: W, h: H, gray: false };
    }
    function buildPdf(chapters, title) {                 // chapters: [{ label, imgs: [{blob,w,h,gray}] }]
        const enc = new TextEncoder(), parts = [], offs = [];
        let off = 0;
        const w = x => { parts.push(x); off += x.size !== undefined ? x.size : x.length; };
        const ws = s => w(enc.encode(s));
        const hex16 = s => { let o = '<FEFF'; for (let i = 0; i < s.length; i++) o += s.charCodeAt(i).toString(16).padStart(4, '0'); return o + '>'; };
        ws('%PDF-1.4\n%âãÏÓ\n');
        let id = 4;                                      // 1 catalog, 2 pages, 3 outline root
        const kids = [], marks = [];
        for (const ch of chapters) {
            let first = null;
            for (const im of ch.imgs) {
                let W = im.w * 0.75, H = im.h * 0.75;
                const k = Math.min(1, 14400 / Math.max(W, H)); W = +(W * k).toFixed(2); H = +(H * k).toFixed(2);
                const iid = id++, cid = id++, pid = id++;
                offs[iid] = off;
                ws(`${iid} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /${im.gray ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.blob.size} >>\nstream\n`);
                w(im.blob); ws('\nendstream\nendobj\n');
                const cs = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
                offs[cid] = off; ws(`${cid} 0 obj\n<< /Length ${cs.length} >>\nstream\n${cs}\nendstream\nendobj\n`);
                offs[pid] = off; ws(`${pid} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${iid} 0 R >> >> /Contents ${cid} 0 R >>\nendobj\n`);
                kids.push(pid); if (first === null) first = pid;
            }
            if (first !== null) marks.push({ title: ch.label, page: first, id: id++ });
        }
        marks.forEach((m, i) => {
            offs[m.id] = off;
            ws(`${m.id} 0 obj\n<< /Title ${hex16(m.title)} /Parent 3 0 R${i ? ` /Prev ${marks[i - 1].id} 0 R` : ''}${i < marks.length - 1 ? ` /Next ${marks[i + 1].id} 0 R` : ''} /Dest [${m.page} 0 R /Fit] >>\nendobj\n`);
        });
        offs[3] = off;
        ws(marks.length ? `3 0 obj\n<< /Type /Outlines /First ${marks[0].id} 0 R /Last ${marks[marks.length - 1].id} 0 R /Count ${marks.length} >>\nendobj\n` : '3 0 obj\n<< /Type /Outlines /Count 0 >>\nendobj\n');
        offs[2] = off; ws(`2 0 obj\n<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>\nendobj\n`);
        offs[1] = off; ws('1 0 obj\n<< /Type /Catalog /Pages 2 0 R /Outlines 3 0 R /PageMode /UseOutlines >>\nendobj\n');
        const info = id++;
        offs[info] = off; ws(`${info} 0 obj\n<< /Title ${hex16(title)} /Producer (Neobrutalism userscript) >>\nendobj\n`);
        const xref = off;
        ws(`xref\n0 ${id}\n0000000000 65535 f \n`);
        for (let n = 1; n < id; n++) ws(String(offs[n]).padStart(10, '0') + ' 00000 n \n');
        ws(`trailer\n<< /Size ${id} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
        return new Blob(parts, { type: 'application/pdf' });
    }

    async function buildCbz(ctx, onProgress, ctl) {
        const srcs = ctx.srcs || pageMedia().map(el => extractMediaUrl(el)).filter(Boolean);
        if (!srcs.length) throw new Error('no pages found');
        const total = srcs.length, out = new Array(total);
        let next = 0, done = 0;
        const worker = async () => {
            while (next < total && !ctl.cancelled) {
                const i = next++;
                out[i] = await fetchPage(srcs[i], ctl);
                onProgress(++done, total);
            }
        };
        await Promise.all(Array.from({ length: Math.min(CONFIG.reader.concurrency, total) }, worker));
        if (ctl.cancelled) throw new Error('cancelled');
        return packCbz(ctx, out, srcs);
    }

    function packCbz(ctx, out, srcs) {
        if (ctx.raw) return { raw: true, pages: out, srcs, label: ctx.label || 'Chapter ' + ctx.num, num: ctx.num, series: ctx.series };
        const total = srcs.length;
        const exts = out.map((data, i) => sniffExt(data, srcs[i]));
        const hasVideo = exts.some(e => e === 'mp4' || e === 'webm');
        const [whole, frac] = (ctx.num || '0').split('.');
        const baseName = `${safeName(ctx.series)} - Chapter ${whole.padStart(3, '0')}${frac ? '.' + frac : ''}`;

        // Single-video animated chapter -> save the video file directly
        if (total === 1 && hasVideo) {
            const ext = exts[0];
            return { blob: new Blob([out[0]], { type: ext === 'webm' ? 'video/webm' : 'video/mp4' }), filename: `${baseName}.${ext}` };
        }

        const width = Math.max(3, String(total).length);
        const entries = out.map((data, i) => ({ name: String(i + 1).padStart(width, '0') + '.' + exts[i], data }));
        const info =
            '<?xml version="1.0" encoding="utf-8"?>\n<ComicInfo xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">\n' +
            `  <Title>${xmlEsc(ctx.label || 'Chapter ' + ctx.num)}</Title>\n  <Series>${xmlEsc(ctx.series)}</Series>\n` +
            (ctx.num ? `  <Number>${xmlEsc(ctx.num)}</Number>\n` : '') +
            `  <Web>${xmlEsc(ctx.url || location.href)}</Web>\n  <PageCount>${total}</PageCount>\n  <LanguageISO>en</LanguageISO>\n</ComicInfo>\n`;
        entries.push({ name: 'ComicInfo.xml', data: new TextEncoder().encode(info) });

        // Mixed image+video animated chapter -> .zip so OS/media tools open clips; image/GIF/WebP chapters -> .cbz
        const filename = `${baseName}.${hasVideo ? 'zip' : 'cbz'}`;
        return { blob: makeZip(entries), filename };
    }

    function saveBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename; a.style.display = 'none';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    function setDl(state, label, pct) {
        const b = reader.dl;
        if (!b) return;
        b.dataset.state = state;
        b.style.setProperty('--p', (pct || 0) + '%');
        const icon = state === 'busy' ? ICON.stop : state === 'done' ? ICON.check : state === 'error' ? ICON.refresh : ICON.down;
        b.innerHTML = `${icon}<span class="md-lbl">${label}</span>`;
        b.title = state === 'busy' ? 'Click to cancel' : 'Download this chapter as .cbz (Mihon compatible)';
    }

    async function toggleDownload() {
        if (reader.job) { reader.job.cancelled = true; reader.job.aborts.forEach(f => f()); return; }   // second click = cancel
        const ctl = reader.job = { cancelled: false, aborts: new Set() };
        const ctx = chapterContext();
        setDl('busy', '0/' + pageImages().length, 0);
        try {
            const { blob, filename } = await buildCbz(ctx, (n, t) => setDl('busy', `${n}/${t}`, Math.round(n / t * 100)), ctl);
            saveBlob(blob, filename);
            setDl('done', 'Saved');
            toast('Saved ' + filename, 3500);
        } catch (e) {
            if (ctl.cancelled) { setDl('idle', 'CBZ'); toast('Download cancelled'); }
            else { setDl('error', 'Retry'); toast('Download failed: ' + e.message, 4500); }
        } finally {
            reader.job = null;
            if (reader.dl && reader.dl.dataset.state === 'done') setTimeout(() => { if (!reader.job) setDl('idle', 'CBZ'); }, 3000);
        }
    }

    /* ---------- prev/next, dock, keys ---------- */

    function navButtons(ctx) {
        $$('.chapters-nav').forEach(nav => {
            if (nav.dataset.mdNav) return;
            const sel = $('select', nav);
            if (!sel) return;
            nav.dataset.mdNav = '1';
            const mk = (cls, label, href) => {
                const a = document.createElement('a');
                a.className = 'md-nav ' + cls;
                a.innerHTML = label;
                if (href) a.href = href; else a.setAttribute('aria-disabled', 'true');
                return a;
            };
            nav.insertBefore(mk('md-prevchap', ICON.prev + '<span>Prev</span>', ctx.prev), sel);
            nav.appendChild(mk('md-nextchap', '<span>Next</span>' + ICON.next, ctx.next));
        });
    }

    let autoScrollRaf = 0;
    let autoScrollLast = 0;
    let autoScrollCarry = 0;
    let autoScrollSpeed = Number(store.get('autoScrollSpeed', 150)) || 150;

    function setAutoScroll(on) {
        const btn = reader.dock && $('[data-act="autoscroll"]', reader.dock);
        if (!on) {
            if (autoScrollRaf) cancelAnimationFrame(autoScrollRaf);
            autoScrollRaf = 0;
            autoScrollCarry = 0;
            if (btn) btn.classList.remove('is-on');
            return;
        }
        if (btn) btn.classList.add('is-on');
        autoScrollSpeed = Number(store.get('autoScrollSpeed', autoScrollSpeed)) || 150;
        autoScrollLast = performance.now();
        autoScrollCarry = 0;
        const tick = now => {
            if (!autoScrollRaf) return;
            const dt = Math.min(0.1, Math.max(0, (now - autoScrollLast) / 1000));
            autoScrollLast = now;
            autoScrollCarry += autoScrollSpeed * dt;
            const step = Math.trunc(autoScrollCarry);
            if (step !== 0) {
                try { window.scrollBy({ top: step, left: 0, behavior: 'instant' }); }
                catch (_) { window.scrollBy(0, step); }
                autoScrollCarry -= step;
            }
            if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) {
                setAutoScroll(false);
                return;
            }
            autoScrollRaf = requestAnimationFrame(tick);
        };
        autoScrollRaf = requestAnimationFrame(tick);
    }

    function applyStretch(on, persist = true) {
        const val = !!on;
        if (val) root.dataset.mdStretch = '1';
        else delete root.dataset.mdStretch;
        if (persist) store.set('stretch', val);
        const btn = reader.dock && $('[data-act="stretch"]', reader.dock);
        if (btn) btn.classList.toggle('is-on', val);
    }

    function syncFullscreenBtn() {
        const btn = reader.dock && $('[data-act="fullscreen"]', reader.dock);
        if (btn) btn.classList.toggle('is-on', !!document.fullscreenElement);
    }
    document.addEventListener('fullscreenchange', syncFullscreenBtn);

    function toggleFullscreen() {
        if (!document.fullscreenElement) {
            (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen || (() => {})).call(document.documentElement);
        } else {
            (document.exitFullscreen || document.webkitExitFullscreen || (() => {})).call(document);
        }
    }

    function setupProgressRail() {
        if (PAGE() !== 'chapter' || !document.body) return;
        let rail = document.getElementById('md-progress');
        if (!rail) {
            rail = document.createElement('div');
            rail.id = 'md-progress';
            rail.title = 'Reading progress (click to jump)';
            rail.innerHTML = '<div id="md-progress-fill"></div>';
            document.body.appendChild(rail);
            const bounds = () => {
                const ntext = $('[data-md-ntext]');
                if (ntext) {
                    const r = ntext.getBoundingClientRect();
                    return { firstTop: r.top + scrollY, lastRect: r, lastBot: r.bottom + scrollY };
                }
                const imgs = pageImages();
                if (!imgs.length) return null;
                const lastRect = imgs[imgs.length - 1].getBoundingClientRect();
                return { firstTop: imgs[0].getBoundingClientRect().top + scrollY, lastRect, lastBot: lastRect.bottom + scrollY };
            };
            rail.addEventListener('click', e => {
                const b = bounds();
                if (!b) return;
                const rect = rail.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
                const targetY = b.firstTop + ratio * Math.max(0, b.lastBot - b.firstTop - innerHeight);
                window.scrollTo({ top: targetY, behavior: 'smooth' });
            });
            const update = () => {
                const side = store.get('progSide', 'right');
                rail.dataset.side = side;
                if (side === 'off') return;
                const b = bounds();
                if (!b) { rail.style.opacity = '0'; return; }
                const span = Math.max(1, b.lastBot - b.firstTop - innerHeight);
                const pct = Math.max(0, Math.min(100, ((scrollY - b.firstTop) / span) * 100));
                rail.style.setProperty('--md-prog-pct', pct.toFixed(1) + '%');
                const distFromBottom = Math.max(0, Math.round(innerHeight - b.lastRect.bottom));
                rail.style.setProperty('--md-prog-bottom', distFromBottom + 'px');
                rail.style.opacity = b.lastRect.bottom < 48 ? '0' : '1';
            };
            let raf = 0;
            const sched = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); };
            addEventListener('scroll', sched, { passive: true });
            addEventListener('resize', sched, { passive: true });
            setTimeout(update, 300);
            rail.__update = update;
        } else if (rail.__update) {
            rail.__update();
        }
    }

    function toggleChapterModal() {
        let wrap = document.getElementById('md-rchap-modal');
        const dockBtn = reader.dock && $('[data-act="chapters"]', reader.dock);
        if (wrap && wrap.classList.contains('open')) {
            wrap.classList.remove('open');
            if (dockBtn) dockBtn.classList.remove('is-on');
            return;
        }
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'md-rchap-modal';
            wrap.className = 'md-modal-backdrop';
            wrap.addEventListener('click', e => {
                if (e.target === wrap) {
                    wrap.classList.remove('open');
                    if (dockBtn) dockBtn.classList.remove('is-on');
                }
            });
            document.body.appendChild(wrap);
        }
        const sel = $('.chapters-nav select');
        const chapters = sel ? [...sel.options].map(opt => ({
            href: opt.value || '#',
            label: opt.textContent.trim(),
            current: opt.selected,
        })) : [];
        const esc = s => String(s || '').replace(/</g, '&lt;');
        const escA = s => String(s || '').replace(/"/g, '&quot;');
        const ctx = chapterContext();
        const curSlug = seriesSlugFromUrl(ctx.seriesUrl || location.pathname);
        const curSeriesTitle = toTitleCase(ctx.series || curSlug.replace(/[-_]+/g, ' ') || 'Series');
        const curCover = getCoverCache()[curSlug] || '';
        let bmOnly = false;
        wrap.innerHTML = `<div class="md-modal" role="dialog" aria-label="Chapters">
            <div class="md-modal-hd">
                <h3>Chapters (${chapters.length})</h3>
                <button type="button" class="md-modal-close" aria-label="Close">${ICON.stop}</button>
            </div>
            <div class="md-modal-bd">
                <div class="md-rchap-tools">
                    <input type="search" class="md-search-input" placeholder="Filter chapters…">
                    <button type="button" class="md-rchap-bm-filter" title="Show bookmarked chapters only">${ICON.bookmarkFill}<span>Bookmarked</span></button>
                </div>
                <div class="md-rchap-list"></div>
            </div>
        </div>`;
        wrap.classList.add('open');
        if (dockBtn) dockBtn.classList.add('is-on');
        $('.md-modal-close', wrap).addEventListener('click', () => {
            wrap.classList.remove('open');
            if (dockBtn) dockBtn.classList.remove('is-on');
        });
        const listEl = $('.md-rchap-list', wrap);
        const inp = $('.md-search-input', wrap);
        const bmFilterBtn = $('.md-rchap-bm-filter', wrap);
        const render = q => {
            const needle = (q || '').trim().toLowerCase();
            const bms = getChapterBookmarks();
            const filtered = chapters.filter(c => {
                if (bmOnly && !findChapterBookmarkKey(bms, c.href, { seriesSlug: curSlug, seriesUrl: ctx.seriesUrl, chapLabel: c.label })) return false;
                return !needle || c.label.toLowerCase().includes(needle);
            });
            listEl.innerHTML = filtered.length ? filtered.map(c => {
                const isBm = !!findChapterBookmarkKey(bms, c.href, { seriesSlug: curSlug, seriesUrl: ctx.seriesUrl, chapLabel: c.label });
                return `<div class="md-rchap-row">
                    <a class="md-rchap-item${c.current ? ' is-cur' : ''}"${isBm ? ' data-md-bm' : ''} href="${escA(c.href)}"><span>${esc(c.label)}</span></a>
                    <button type="button" class="md-rchap-bm${isBm ? ' is-bm' : ''}" data-ch-href="${escA(c.href)}" data-ch-lbl="${escA(c.label)}" title="${isBm ? 'Remove bookmark' : 'Bookmark chapter'}">${isBm ? ICON.bookmarkFill : ICON.bookmark}</button>
                </div>`;
            }).join('') : `<p style="opacity:.7;font-size:13px">${bmOnly ? 'No bookmarked chapters in this series yet.' : 'No matching chapters.'}</p>`;
            $$('.md-rchap-bm', listEl).forEach(b => b.addEventListener('click', () => {
                const on = toggleChapterBookmark({
                    url: b.dataset.chHref,
                    seriesSlug: curSlug,
                    seriesTitle: curSeriesTitle,
                    seriesUrl: ctx.seriesUrl || '/',
                    chapLabel: b.dataset.chLbl,
                    cover: curCover,
                });
                syncChapterBookmarkUI();
                toast(on ? `Bookmarked ${cleanChapLabel(b.dataset.chLbl)}` : 'Removed chapter bookmark');
                render(inp.value);
            }));
        };
        render('');
        inp.addEventListener('input', () => render(inp.value));
        bmFilterBtn.addEventListener('click', () => {
            bmOnly = !bmOnly;
            bmFilterBtn.classList.toggle('active', bmOnly);
            render(inp.value);
        });
        const curEl = $('.md-rchap-item.is-cur', listEl);
        if (curEl) requestAnimationFrame(() => curEl.scrollIntoView({ block: 'center' }));
    }

    const PAGE_BATCH_STOPS = [1, 2, 3, 5, 10, 0]; // 0 = All
    function getPageBatch() {
        const raw = Number(store.get('pageLoadBatch', 3));
        return PAGE_BATCH_STOPS.includes(raw) ? raw : 3;
    }

    const pageLoader = {
        items: [],
        queue: [],
        active: 0,
        io: null,
        ro: null,
        host: null,
        bands: [],
        rafId: 0,
        limit() { const v = getPageBatch(); return v === 0 ? Infinity : v; },
        syncBleed() {
            if (this.rafId) return;
            this.rafId = requestAnimationFrame(() => {
                this.rafId = 0;
                this._paintBands();
            });
        },
        _paintBands() {
            const list = this.items;
            const host = this.host;
            if (!host || !host.isConnected) return;
            const busy = it => { const s = it && it.wrap && it.wrap.dataset.mdState; return s === 'loading' || s === 'queued'; };
            const ranges = [];
            let i = 0;
            while (i < list.length) {
                if (!busy(list[i]) || !list[i].wrap.isConnected) { i++; continue; }
                const start = i;
                while (i + 1 < list.length && busy(list[i + 1]) && list[i + 1].wrap.isConnected) i++;
                ranges.push([start, i]);
                i++;
            }
            const hr = host.getBoundingClientRect();
            for (let r = 0; r < ranges.length; r++) {
                const [s, e] = ranges[r];
                const fr = list[s].wrap.getBoundingClientRect();
                const lr = list[e].wrap.getBoundingClientRect();
                if (!fr.width || !lr.height) continue;
                let band = this.bands[r];
                if (!band) {
                    band = document.createElement('div');
                    band.className = 'md-pg-band';
                    band.setAttribute('aria-hidden', 'true');
                    host.appendChild(band);
                    this.bands[r] = band;
                }
                const bt = s > 0 ? 56 : 0;
                const bb = e < list.length - 1 ? 56 : 0;
                const top = (fr.top - hr.top) - bt;
                const height = (lr.bottom - fr.top) + bt + bb;
                const left = fr.left - hr.left;
                band.style.top = top + 'px';
                band.style.left = left + 'px';
                band.style.width = fr.width + 'px';
                band.style.height = height + 'px';
                band.style.setProperty('--bt', bt + 'px');
                band.style.setProperty('--bb', bb + 'px');
                band.classList.add('is-on');
            }
            for (let r = ranges.length; r < this.bands.length; r++) {
                if (this.bands[r]) this.bands[r].classList.remove('is-on');
            }
        },
        pump() {
            const lim = this.limit();
            while (this.active < lim && this.queue.length) {
                const item = this.queue.shift();
                if (!item || !item.img.isConnected || item.wrap.dataset.mdState === 'loaded') continue;
                this.start(item);
            }
            this.syncBleed();
        },
        start(item) {
            const { img, wrap } = item;
            if (item.started) return;
            item.started = true;
            this.active++;
            wrap.dataset.mdState = 'loading';
            const pie = $('.md-pg-pie', wrap);
            const setPct = p => {
                const v = Math.max(0, Math.min(100, Math.round(p)));
                if (pie) pie.style.setProperty('--pct', String(v));
            };
            setPct(0);
            this.syncBleed();

            let done = false;
            const finish = ok => {
                if (done) return;
                done = true;
                const finalize = () => {
                    if (ok) setPct(100);
                    wrap.dataset.mdState = ok ? 'loaded' : 'error';
                    if (!ok) {
                        const num = $('.md-pg-num', wrap);
                        if (num) num.textContent = `Page ${item.idx + 1} · Tap to retry`;
                    }
                    this.active = Math.max(0, this.active - 1);
                    this.syncBleed();
                    this.pump();
                };
                if (ok && typeof img.decode === 'function') {
                    Promise.race([img.decode().catch(() => {}), new Promise(r => setTimeout(r, 250))]).then(finalize);
                } else finalize();
            };

            // Stream natively in <img> so progressive blurred previews paint immediately (single download)
            let curPct = 6, sawPixels = false;
            setPct(curPct);
            const ticker = setInterval(() => {
                if (done) { clearInterval(ticker); return; }
                if (!sawPixels && img.naturalWidth > 0) {
                    sawPixels = true;
                    curPct = Math.max(curPct, 38);
                    this.syncBleed(); // immediately clear dark empty-slot fade once preview pixels arrive
                }
                const target = sawPixels ? 92 : 28;
                curPct += (target - curPct) * (sawPixels ? 0.08 : 0.14);
                setPct(curPct);
            }, 140);

            const loadDirect = (url, timeoutMs) => new Promise(resolve => {
                let settled = false;
                const doneDir = ok => { if (settled) return; settled = true; clearTimeout(t); resolve(ok); };
                const t = setTimeout(() => doneDir(img.naturalWidth > 0), timeoutMs);
                img.addEventListener('load', () => {
                    this.syncBleed();
                    doneDir(true);
                }, { once: true });
                img.addEventListener('error', () => doneDir(img.naturalWidth > 0), { once: true });
                img.loading = 'eager';
                img.decoding = 'async';
                if (img.dataset.mdSrcset) img.setAttribute('srcset', img.dataset.mdSrcset);
                img.src = url;
                if (img.complete && img.naturalWidth > 0) doneDir(true);
            });

            const baseUrl = img.dataset.mdSrc || img.getAttribute('data-src') || '';
            const mirrorUrl = swapMirror(baseUrl);
            const tries = [baseUrl];
            if (mirrorUrl && mirrorUrl !== baseUrl) tries.push(mirrorUrl);
            tries.push(baseUrl + (baseUrl.includes('?') ? '&' : '?') + '_rt=' + Date.now());

            (async () => {
                if (!baseUrl) { clearInterval(ticker); finish(false); return; }
                for (let attempt = 0; attempt < tries.length; attempt++) {
                    if (attempt > 0) { curPct = 10; setPct(curPct); }
                    const ok = await loadDirect(tries[attempt], attempt === 0 ? 35000 : 25000);
                    if (ok) { clearInterval(ticker); finish(true); return; }
                    await new Promise(r => setTimeout(r, 600 * (attempt + 1)));
                }
                clearInterval(ticker);
                finish(img.naturalWidth > 0);
            })();
        },
        prioritize(item) {
            if (!item) return;
            const idx = this.items.indexOf(item);
            const windowItems = [item, this.items[idx + 1], this.items[idx - 1]].filter(
                it => it && !it.started && it.wrap && it.wrap.dataset.mdState !== 'loaded'
            );
            for (let k = windowItems.length - 1; k >= 0; k--) {
                const it = windowItems[k];
                const q = this.queue.indexOf(it);
                if (q > 0) { this.queue.splice(q, 1); this.queue.unshift(it); }
            }
            this.pump();
        },
        setBatch(val) {
            const clean = PAGE_BATCH_STOPS.includes(Number(val)) ? Number(val) : 3;
            store.set('pageLoadBatch', clean);
            this.pump();
        }
    };

    function setupSequentialPages() {
        if (isNovelChapter()) return;
        const imgs = pageImages();
        if (!imgs.length) return;
        if (!pageLoader.io && typeof IntersectionObserver !== 'undefined') {
            pageLoader.io = new IntersectionObserver(entries => {
                for (const en of entries) {
                    if (en.isIntersecting && en.target.__mdPgItem) pageLoader.prioritize(en.target.__mdPgItem);
                }
            }, { rootMargin: '600px 0px' });
        }
        const total = imgs.length;
        const batch = getPageBatch();
        imgs.forEach((img, idx) => {
            if (img.dataset.mdPgInit === '1') return;
            img.dataset.mdPgInit = '1';
            const realSrc = img.dataset.mdSrc || img.getAttribute('data-src') || img.getAttribute('src') || '';
            if (!realSrc) return;
            img.dataset.mdSrc = realSrc;
            if (img.getAttribute('srcset')) img.dataset.mdSrcset = img.getAttribute('srcset');

            const wrap = document.createElement('div');
            wrap.className = 'md-pg-wrap';
            wrap.dataset.mdState = 'queued';
            const spin = document.createElement('div');
            spin.className = 'md-pg-spin';
            spin.setAttribute('aria-hidden', 'true');
            spin.innerHTML = `<span class="md-pg-ring-bg"><span class="md-pg-pie"></span><span class="md-pg-ring"></span></span><span class="md-pg-num">Page ${idx + 1} / ${total}</span>`;

            if (img.parentNode) {
                if (!pageLoader.host) {
                    pageLoader.host = img.parentNode;
                    pageLoader.host.classList.add('md-pg-host');
                    if (typeof ResizeObserver !== 'undefined' && !pageLoader.ro) {
                        pageLoader.ro = new ResizeObserver(() => pageLoader.syncBleed());
                        pageLoader.ro.observe(pageLoader.host);
                    }
                    addEventListener('resize', () => pageLoader.syncBleed(), { passive: true });
                }
                img.parentNode.insertBefore(wrap, img);
            }
            wrap.appendChild(img);
            wrap.appendChild(spin);

            const item = { img, wrap, idx, started: false };
            wrap.__mdPgItem = item;
            pageLoader.items.push(item);
            spin.addEventListener('click', () => {
                if (wrap.dataset.mdState !== 'error') return;
                const num = $('.md-pg-num', wrap);
                if (num) num.textContent = `Page ${idx + 1} / ${total}`;
                item.started = false;
                const u = img.dataset.mdSrc || '';
                if (u) img.dataset.mdSrc = u + (u.includes('?') ? '&' : '?') + '_r=' + Date.now();
                pageLoader.start(item);
            });

            if (img.complete && img.naturalWidth > 0) {
                wrap.dataset.mdState = 'loaded';
                item.started = true;
                return;
            }
            if (batch !== 0) {
                img.removeAttribute('src');
                img.removeAttribute('srcset');
            }
            pageLoader.queue.push(item);
            if (pageLoader.io) pageLoader.io.observe(wrap);
        });
        pageLoader.pump();
    }

    function applyEocVisibility(hidden) {
        const off = !!hidden;
        store.set('eocHidden', off);
        root.dataset.mdEoc = off ? 'off' : 'on';
        const rbComm = $('#md-rbar [data-k="comments"]');
        const cw = document.getElementById('cw-comments');
        if (rbComm) rbComm.style.display = (off || (cw && cw.hasAttribute('data-md-empty'))) ? 'none' : '';
    }

    function openSettingsModal() {
        let wrap = document.getElementById('md-settings-modal');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'md-settings-modal';
            wrap.className = 'md-modal-backdrop';
            wrap.addEventListener('click', e => { if (e.target === wrap) wrap.classList.remove('open'); });
            document.body.appendChild(wrap);
        }
        const render = () => {
            const curTheme = root.dataset.mdTheme || 'dark';
            const speed = Number(store.get('autoScrollSpeed', 150)) || 150;
            const progSide = store.get('progSide', 'right');
            const eocHidden = !!store.get('eocHidden', false);
            const batchVal = getPageBatch();
            const batchIdx = Math.max(0, PAGE_BATCH_STOPS.indexOf(batchVal));
            const batchLbl = v => (v === 0 ? 'All' : v + (v === 1 ? ' page' : ' pages'));
            wrap.innerHTML = `<div class="md-modal" role="dialog" aria-label="Reader Settings">
                <div class="md-modal-hd">
                    <h3>Reader Settings</h3>
                    <button type="button" class="md-modal-close" aria-label="Close">${ICON.stop}</button>
                </div>
                <div class="md-modal-bd">
                    <div class="md-set-sec">
                        <span class="md-set-lbl">Theme</span>
                        <div class="md-seg" data-g="theme">
                            <button type="button" data-v="light" class="${curTheme === 'light' ? 'active' : ''}">Light</button>
                            <button type="button" data-v="dark" class="${curTheme === 'dark' ? 'active' : ''}">Dark</button>
                        </div>
                    </div>
                    <div class="md-set-sec">
                        <span class="md-set-lbl">Auto-Scroll Speed</span>
                        <div class="md-range-row">
                            <input type="range" id="md-set-speed" min="40" max="800" step="20" value="${speed}">
                            <span class="md-range-val" id="md-set-speed-val">${speed} px/s</span>
                        </div>
                    </div>
                    <div class="md-set-sec">
                        <span class="md-set-lbl">Sequential Page Load</span>
                        <div class="md-range-row">
                            <div class="md-range-track">
                                <input type="range" id="md-set-batch" min="0" max="${PAGE_BATCH_STOPS.length - 1}" step="1" value="${batchIdx}">
                                <div class="md-range-ticks"><span>1</span><span>2</span><span>3</span><span>5</span><span>10</span><span>All</span></div>
                            </div>
                            <span class="md-range-val" id="md-set-batch-val">${batchLbl(batchVal)}</span>
                        </div>
                    </div>
                    <div class="md-set-sec">
                        <span class="md-set-lbl">Progress Rail</span>
                        <div class="md-seg" data-g="prog">
                            <button type="button" data-v="left" class="${progSide === 'left' ? 'active' : ''}">Left</button>
                            <button type="button" data-v="right" class="${progSide === 'right' ? 'active' : ''}">Right</button>
                            <button type="button" data-v="off" class="${progSide === 'off' ? 'active' : ''}">Off</button>
                        </div>
                    </div>
                    <div class="md-set-sec">
                        <span class="md-set-lbl">End-of-Chapter Card</span>
                        <div class="md-toggle-row" id="md-set-eoc-row">
                            <div class="md-toggle-meta">
                                <strong>Show End-of-Chapter Card</strong>
                                <span>${eocHidden ? 'Hidden' : 'Visible after last page'}</span>
                            </div>
                            <button type="button" class="md-switch" id="md-set-eoc" role="switch" aria-checked="${!eocHidden ? 'true' : 'false'}" aria-label="Show End-of-Chapter Card">
                                <span class="md-switch-knob"></span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>`;
            $('.md-modal-close', wrap).addEventListener('click', () => wrap.classList.remove('open'));
            $$('[data-g="theme"] button', wrap).forEach(b => b.addEventListener('click', () => { setTheme(b.dataset.v); render(); }));
            const spInp = $('#md-set-speed', wrap);
            const spVal = $('#md-set-speed-val', wrap);
            const syncSpeed = () => {
                const v = Math.max(40, Math.min(800, Number(spInp.value) || 150));
                autoScrollSpeed = v;
                store.set('autoScrollSpeed', v);
                spVal.textContent = v + ' px/s';
            };
            spInp.addEventListener('input', syncSpeed);
            spInp.addEventListener('change', syncSpeed);
            const btInp = $('#md-set-batch', wrap);
            const btVal = $('#md-set-batch-val', wrap);
            const syncBatch = () => {
                const idx = Math.max(0, Math.min(PAGE_BATCH_STOPS.length - 1, Number(btInp.value) || 0));
                const v = PAGE_BATCH_STOPS[idx];
                btVal.textContent = batchLbl(v);
                pageLoader.setBatch(v);
            };
            btInp.addEventListener('input', syncBatch);
            btInp.addEventListener('change', syncBatch);
            $$('[data-g="prog"] button', wrap).forEach(b => b.addEventListener('click', () => {
                store.set('progSide', b.dataset.v);
                const rail = document.getElementById('md-progress');
                if (rail && rail.__update) rail.__update();
                render();
            }));
            const eocRow = $('#md-set-eoc-row', wrap);
            if (eocRow) eocRow.addEventListener('click', () => {
                applyEocVisibility(!store.get('eocHidden', false));
                render();
            });
        };
        render();
        wrap.classList.add('open');
    }

    function syncChapterBookmarkUI() {
        const btn = $('#md-rbar [data-k="chap-bm"]');
        if (btn) {
            const c = chapterContext();
            const slug = seriesSlugFromUrl(c.seriesUrl || location.pathname);
            const on = isChapterBookmarked(location.href, {
                seriesSlug: slug,
                seriesUrl: c.seriesUrl || '',
                chapLabel: c.label || (c.num ? 'Chapter ' + c.num : ''),
            });
            btn.classList.toggle('is-bm', on);
            btn.innerHTML = (on ? ICON.bookmarkFill : ICON.bookmark) + `<span class="md-rb-lbl">${on ? 'Bookmarked' : 'Bookmark'}</span>`;
            btn.title = on ? 'Remove chapter bookmark (M)' : 'Bookmark this chapter (M)';
        }
        const ovSlug = PAGE() === 'overview' ? seriesSlugFromUrl(location.href) : '';
        $$('#chapters-list a.chplinks, #md-novel-ov a.md-nov-ch').forEach(a => {
            const b = $('.md-ov-ch-bm', a);
            if (!b) return;
            const href = new URL(a.getAttribute('href') || a.href, location.origin).href;
            const lbl = (a.firstChild && a.firstChild.nodeType === 3 ? a.firstChild.nodeValue : a.textContent || '').replace(/\s+/g, ' ').trim();
            const on = isChapterBookmarked(href, { seriesSlug: ovSlug, seriesUrl: location.href, chapLabel: lbl });
            a.toggleAttribute('data-md-bm', on);
            b.classList.toggle('is-bm', on);
            b.innerHTML = on ? ICON.bookmarkFill : ICON.bookmark;
            b.title = on ? 'Remove chapter bookmark' : 'Bookmark chapter';
            b.setAttribute('aria-label', b.title);
        });
    }
    addEventListener('pageshow', () => { try { syncChapterBookmarkUI(); } catch (_) {} });
    addEventListener('storage', e => { if (e.key === CHAP_BM_KEY) { try { syncChapterBookmarkUI(); } catch (_) {} } });

    function toggleCurrentChapterBookmark() {
        const c = chapterContext();
        const slug = seriesSlugFromUrl(c.seriesUrl || location.pathname);
        const on = toggleChapterBookmark({
            url: location.href,
            seriesSlug: slug,
            seriesTitle: toTitleCase(c.series || slug.replace(/[-_]+/g, ' ') || 'Series'),
            seriesUrl: c.seriesUrl || '/',
            chapLabel: cleanChapLabel(c.label || (c.num ? 'Chapter ' + c.num : 'Chapter')),
            cover: getCoverCache()[slug] || '',
        });
        syncChapterBookmarkUI();
        toast(on ? `Bookmarked ${cleanChapLabel(c.label || (c.num ? 'Chapter ' + c.num : 'chapter'))}` : 'Removed chapter bookmark');
    }

    function syncReaderBar(ctx) {
        const bar = document.getElementById('md-rbar');
        if (!bar) return;
        const c = ctx || chapterContext();
        const ser = $('[data-k="series"]', bar);
        if (ser && c.seriesUrl) ser.setAttribute('href', c.seriesUrl);
        const b = $('.md-rb-title b', bar);
        const ch = $('.md-rb-chap', bar);
        if (b && c.series) b.textContent = toTitleCase(c.series);
        if (ch) ch.textContent = c.label || (c.num ? 'Chapter ' + c.num : 'Chapters');
        syncChapterBookmarkUI();
    }

    function buildReaderBar(ctx) {
        if (document.getElementById('md-rbar') || !document.body) { syncReaderBar(ctx); return; }
        const novel = isNovelChapter();
        const bar = document.createElement('div');
        bar.id = 'md-rbar';
        bar.innerHTML =
            '<div class="md-rb-left">' +
                `<a class="md-rb-btn" data-k="home" href="${novel ? '/lastnvupdates.php' : '/'}" title="${novel ? 'Novels' : 'Home'}">${ICON.home}<span class="md-rb-lbl">${novel ? 'Novels' : 'Home'}</span></a>` +
                '<a class="md-rb-btn" data-k="series" href="#" title="Series page">' + ICON.list + '<span class="md-rb-lbl">Series</span></a>' +
                '<button type="button" class="md-rb-btn" data-k="library" title="Library & Backups">' + ICON.bookmark + '<span class="md-rb-lbl">Library</span></button>' +
            '</div>' +
            '<div class="md-rb-title"><b></b><button type="button" class="md-rb-chap" title="Switch chapter (C)"></button></div>' +
            '<div class="md-rb-right">' +
                '<button type="button" class="md-rb-btn" data-k="chap-bm" title="Bookmark this chapter (M)">' + ICON.bookmark + '<span class="md-rb-lbl">Bookmark</span></button>' +
                ((!novel || $('#cw-comments')) ? '<button type="button" class="md-rb-btn" data-k="comments" title="Jump to comments">' + ICON.chat + '<span class="md-rb-lbl">Comments</span></button>' : '') +
                '<button type="button" class="md-rb-btn" data-k="settings" title="Reader settings">' + ICON.gear + '<span class="md-rb-lbl">Settings</span></button>' +
            '</div>';
        document.body.appendChild(bar);
        $('[data-k="library"]', bar).addEventListener('click', () => openLibraryModal());
        const bmBtn = $('[data-k="chap-bm"]', bar);
        if (bmBtn) bmBtn.addEventListener('click', () => toggleCurrentChapterBookmark());
        syncChapterBookmarkUI();
        const cBtn = $('[data-k="comments"]', bar);
        if (cBtn) cBtn.addEventListener('click', () => {
            const target = $('#cw-comments') || $('#discuscontainer') || $('#comments-section');
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            else toast('No comments section on this page');
        });
        $('[data-k="settings"]', bar).addEventListener('click', () => {
            if (novel && nr.panel) nr.panel.classList.toggle('open');
            else openSettingsModal();
        });
        $('.md-rb-chap', bar).addEventListener('click', () => toggleChapterModal());
        syncReaderBar(ctx);
    }

    function buildDock(ctx) {
        if (reader.dock) return;
        const d = reader.dock = document.createElement('div');
        d.id = 'md-dock';
        const btn = (act, icon, title, label) =>
            `<button type="button" data-act="${act}" title="${title}" aria-label="${title}">${icon}${label ? `<span class="md-lbl">${label}</span>` : ''}</button>`;
        const swapBtn = (act, icA, icB, title) =>
            `<button type="button" data-act="${act}" title="${title}" aria-label="${title}"><span class="md-ic-swap"><span class="ic-a">${icA}</span><span class="ic-b">${icB}</span></span></button>`;
        d.innerHTML =
            btn('prev', ICON.prev, 'Previous chapter (←)') +
            swapBtn('chapters', ICON.list, ICON.stop, 'Chapter list (C)') +
            btn('next', ICON.next, 'Next chapter (→)') +
            '<span class="md-sep"></span>' +
            btn('zoom-out', ICON.minus, 'Zoom out (-)') +
            '<button type="button" class="md-zoom" data-act="zoom-reset" title="Reset zoom (0)" aria-label="Reset zoom">100%</button>' +
            btn('zoom-in', ICON.plus, 'Zoom in (+)') +
            swapBtn('stretch', ICON.stretch, ICON.shrinkW, 'Stretch to fit width') +
            '<span class="md-sep"></span>' +
            swapBtn('autoscroll', ICON.scroll, ICON.pause, 'Auto-scroll (P)') +
            swapBtn('fullscreen', ICON.expand, ICON.compress, 'Fullscreen (F)') +
            btn('bg', ICON.bg, 'Background colour (B)') +
            btn('mirror', ICON.refresh, 'Images not loading? Switch mirror') +
            '<button type="button" class="md-dl" data-act="download"></button>' +
            btn('top', ICON.up, 'Back to top');
        document.body.appendChild(d);

        reader.dl = $('.md-dl', d);
        setDl('idle', 'CBZ');
        $('[data-act="prev"]', d).disabled = !ctx.prev;
        $('[data-act="next"]', d).disabled = !ctx.next;
        applyStretch(store.get('stretch', false), false);
        syncFullscreenBtn();

        d.addEventListener('click', e => {
            const b = e.target.closest('button[data-act]');
            if (!b || b.disabled) return;
            switch (b.dataset.act) {
                case 'prev': if (ctx.prev) location.href = ctx.prev; break;
                case 'chapters': toggleChapterModal(); break;
                case 'next': if (ctx.next) location.href = ctx.next; break;
                case 'zoom-out': stepZoom(-1); break;
                case 'zoom-in': stepZoom(1); break;
                case 'zoom-reset': applyZoom(1); break;
                case 'stretch': applyStretch(root.dataset.mdStretch !== '1'); break;
                case 'autoscroll': setAutoScroll(!autoScrollRaf); break;
                case 'fullscreen': toggleFullscreen(); break;
                case 'bg': cycleBg(); break;
                case 'mirror': switchMirror(); break;
                case 'series': if (ctx.seriesUrl) location.href = ctx.seriesUrl; break;
                case 'download': toggleDownload(); break;
                case 'top': scrollTo({ top: 0, behavior: 'smooth' }); break;
            }
        });

        // hidden until you tap the page (see readerChrome); stays open while a download is running
        readerChrome(d, () => !!reader.job);

        addEventListener('keydown', e => {
            if (document.querySelector('[data-md-shelf-open]')) return;
            const a = document.activeElement || e.target;
            if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') e.stopPropagation();
                return;
            }
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.key === 'ArrowLeft' && ctx.prev) location.href = ctx.prev;
            else if (e.key === 'ArrowRight' && ctx.next) location.href = ctx.next;
            else if (e.key === '-' || e.key === '_') stepZoom(-1);
            else if (e.key === '+' || e.key === '=') stepZoom(1);
            else if (e.key === '0') applyZoom(1);
            else if (e.key === 'b' || e.key === 'B') cycleBg();
            else if (e.key === 'p' || e.key === 'P') setAutoScroll(!autoScrollRaf);
            else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
            else if (e.key === 'c' || e.key === 'C') toggleChapterModal();
            else if (e.key === 'm' || e.key === 'M') toggleCurrentChapterBookmark();
        }, true);
    }

    function sampleCoverTint(srcUrl, el, onDone) {
        if (!srcUrl || !el) return;
        const extractFromImg = (im, revokeUrl) => {
            try {
                const c = document.createElement('canvas');
                c.width = c.height = 32;
                const x = c.getContext('2d', { willReadFrequently: true });
                if (!x) return;
                x.drawImage(im, 0, 0, 32, 32);
                const data = x.getImageData(0, 0, 32, 32).data;
                // Hue-bucketed saturation-weighted primary color extraction (picks the cover's true signature color)
                const buckets = Array.from({ length: 12 }, () => ({ r: 0, g: 0, b: 0, w: 0 }));
                let allR = 0, allG = 0, allB = 0, allW = 0;
                for (let i = 0; i < data.length; i += 4) {
                    const pr = data[i], pg = data[i + 1], pb = data[i + 2];
                    const r1 = pr / 255, g1 = pg / 255, b1 = pb / 255;
                    const max = Math.max(r1, g1, b1), min = Math.min(r1, g1, b1);
                    const d = max - min;
                    const lum = (max + min) / 2;
                    if (lum < 0.08 || lum > 0.88) continue;
                    const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * lum - 1));
                    const w = 0.2 + sat * sat * 4;
                    allR += pr * w; allG += pg * w; allB += pb * w; allW += w;
                    if (sat >= 0.22) {
                        let h = 0;
                        if (d > 0) {
                            if (max === r1) h = ((g1 - b1) / d + (g1 < b1 ? 6 : 0));
                            else if (max === g1) h = (b1 - r1) / d + 2;
                            else h = (r1 - g1) / d + 4;
                            h *= 60;
                        }
                        const bi = Math.min(11, Math.floor(h / 30));
                        buckets[bi].r += pr * w; buckets[bi].g += pg * w; buckets[bi].b += pb * w; buckets[bi].w += w;
                    }
                }
                const top = buckets.reduce((best, b) => (b.w > best.w ? b : best), { w: 0 });
                const pick = top.w > 0 ? top : { r: allR, g: allG, b: allB, w: allW };
                if (pick.w > 0) {
                    let cr = Math.round(pick.r / pick.w);
                    let cg = Math.round(pick.g / pick.w);
                    let cb = Math.round(pick.b / pick.w);
                    // Normalize brightness so the top glow stays rich and legible against white text
                    const peak = Math.max(cr, cg, cb, 1);
                    if (peak > 195) { const s = 195 / peak; cr = Math.round(cr * s); cg = Math.round(cg * s); cb = Math.round(cb * s); }
                    else if (peak < 115) { const s = 115 / peak; cr = Math.min(200, Math.round(cr * s)); cg = Math.min(200, Math.round(cg * s)); cb = Math.min(200, Math.round(cb * s)); }
                    el.style.setProperty('--eoc-r', String(cr));
                    el.style.setProperty('--eoc-g', String(cg));
                    el.style.setProperty('--eoc-b', String(cb));
                    if (typeof onDone === 'function') onDone(cr, cg, cb);
                }
            } catch (_) {} finally {
                if (revokeUrl) try { URL.revokeObjectURL(revokeUrl); } catch (_) {}
            }
        };
        const absUrl = (() => { try { return new URL(srcUrl, location.href).href; } catch (_) { return srcUrl; } })();
        if (typeof GM_xmlhttpRequest === 'function') {
            try {
                GM_xmlhttpRequest({
                    method: 'GET',
                    url: absUrl,
                    responseType: 'blob',
                    onload: res => {
                        if (res.status >= 200 && res.status < 300 && res.response) {
                            const blobUrl = URL.createObjectURL(res.response);
                            const im = new Image();
                            im.onload = () => extractFromImg(im, blobUrl);
                            im.onerror = () => { try { URL.revokeObjectURL(blobUrl); } catch (_) {} };
                            im.src = blobUrl;
                        }
                    },
                });
                return;
            } catch (_) {}
        }
        try {
            const im = new Image();
            im.crossOrigin = 'anonymous';
            im.onload = () => extractFromImg(im, null);
            im.src = absUrl;
        } catch (_) {}
    }

    function buildEndOfChapterCard(ctx) {
        if (!document.body || document.getElementById('md-eoc')) return;
        const c = ctx || chapterContext();
        const isNov = isNovelChapter();
        const seriesUrl = c.seriesUrl || (isNov ? '/lastnvupdates.php' : '/');
        const slug = seriesSlugFromUrl(seriesUrl) || seriesSlugFromUrl(location.pathname);
        const seriesTitle = toTitleCase(c.series || slug.replace(/[-_]+/g, ' ') || 'Series');
        const chapLabel = cleanChapLabel(c.label || (c.num ? 'Chapter ' + c.num : 'Current Chapter'));
        const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const escA = s => esc(s).replace(/"/g, '&quot;');

        const covers = getCoverCache();
        const histHit = getHistory().find(h => h.slug === slug);
        const novMeta = isNov ? readNovelsMeta()[slug] : null;
        let cover = covers[slug] || (histHit && histHit.cover) || (novMeta && novMeta.cover) || '';

        const wrap = document.createElement('div');
        applyEocVisibility(store.get('eocHidden', false));
        wrap.id = 'md-eoc';
        wrap.setAttribute('role', 'region');
        wrap.setAttribute('aria-label', 'End of chapter');

        const hasNext = !!c.next;
        const statusTitle = hasNext ? `Finished ${chapLabel}` : "You've reached the latest chapter!";
        const statusSub = hasNext ? 'Ready to jump into the next chapter?' : 'Check back soon or browse the series page.';
        const navHtml =
            (c.prev ? `<a class="md-eoc-btn" href="${escA(c.prev)}">${ICON.prev}<span>Previous</span></a>` : '') +
            (hasNext
                ? `<a class="md-eoc-btn primary" href="${escA(c.next)}"><span>Next Chapter</span>${ICON.next}</a>`
                : `<button type="button" class="md-eoc-btn primary" data-eoc="chapters">${ICON.list}<span>Chapters</span></button>`);

        wrap.innerHTML = `
            <div class="md-eoc-bg" aria-hidden="true"><img alt="" decoding="async"></div>
            <div class="md-eoc-inner" style="position:relative;margin:0;top:auto;transform:none;">
                <div class="md-eoc-top" style="position:relative;margin:0;padding:0;top:auto;transform:none;">
                    <a class="md-eoc-pill" href="${escA(seriesUrl)}">
                        <span class="md-eoc-ava">${esc(seriesTitle.slice(0, 2).toUpperCase())}</span>
                        <span>Series Page</span>
                    </a>
                    <div class="md-eoc-acts">
                        <button type="button" class="md-eoc-act-btn" data-eoc="lib"></button>
                        <button type="button" class="md-eoc-act-btn" data-eoc="share">${ICON.share}<span>Share</span></button>
                    </div>
                </div>
                <div class="md-eoc-banner">
                    <div class="md-eoc-artwrap"><img alt="${escA(seriesTitle)}" decoding="async"></div>
                    <div class="md-eoc-btxt">
                        <h2>${esc(seriesTitle)}</h2>
                        <span class="md-eoc-chap-tag">${esc(chapLabel)}</span>
                    </div>
                </div>
                <div class="md-eoc-bar">
                    <div class="md-eoc-status">
                        <strong>${esc(statusTitle)}</strong>
                        <span>${esc(statusSub)}</span>
                    </div>
                    <div class="md-eoc-nav">${navHtml}</div>
                </div>
                <div class="md-eoc-comments"></div>
            </div>`;

        // Mount right before #discuscontainer (or after chapter images / novel text) and wrap live #cw-comments inside
        const disc = $('#discuscontainer');
        const discCenter = disc && disc.closest('center');
        const anchor = discCenter || disc;
        if (anchor && anchor.parentNode) {
            anchor.parentNode.insertBefore(wrap, anchor);
            if ($('#cw-comments', disc)) {
                $('.md-eoc-comments', wrap).appendChild(disc);
                if (discCenter && !discCenter.children.length) discCenter.remove();
                try { commentsTweaks(); } catch (_) {}
            }
        } else {
            const ntext = $('[data-md-ntext]');
            const imgs = pageImages();
            const tail = ntext || (imgs.length ? imgs[imgs.length - 1] : null);
            if (tail && tail.parentNode) tail.parentNode.insertBefore(wrap, tail.nextSibling);
            else document.body.appendChild(wrap);
        }

        // Apply cover image + dominant color tint; also upgrade to full-res cover from series page
        const cleanCoverUrl = u => String(u || '').replace(/-\d+x\d+(?=\.[a-z]+($|\?))/i, '').replace(/([_-])thumb(?=\.[a-z]+($|\?))/i, '');
        const applyArt = url => {
            if (!url) return;
            const hi = cleanCoverUrl(url);
            const bgImg = $('.md-eoc-bg img', wrap);
            const bnImg = $('.md-eoc-artwrap img', wrap);
            const ava = $('.md-eoc-ava', wrap);
            [bgImg, bnImg].forEach(im => {
                if (!im) return;
                im.onload = () => im.classList.add('is-ready');
                im.onerror = () => { if (im.src !== url) im.src = url; };
                im.src = hi;
                if (im.complete && im.naturalWidth > 0) im.classList.add('is-ready');
            });
            if (ava) ava.innerHTML = `<img src="${escA(hi)}" alt="">`;
            sampleCoverTint(hi, wrap);
        };
        if (cover) applyArt(cover);
        if (seriesUrl && /^https?:|^\/(manga|title|novel)\//i.test(seriesUrl)) {
            fetch(seriesUrl, { credentials: 'same-origin' })
                .then(r => (r.ok ? r.text() : ''))
                .then(html => {
                    if (!html) return;
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    const im = doc.querySelector('#manga-info-container img, #manga-page img');
                    const og = doc.querySelector('meta[property="og:image"]');
                    const found = (im && (im.getAttribute('data-src') || im.getAttribute('src'))) || (og && og.content) || '';
                    if (found && !found.startsWith('data:') && found !== cover) {
                        cover = found;
                        if (slug) saveCover(slug, found);
                        applyArt(found);
                    }
                }).catch(() => {});
        }
        const chBtn = $('[data-eoc="chapters"]', wrap);
        if (chBtn) chBtn.addEventListener('click', () => toggleChapterModal());

        // Library toggle & Share copy button
        const libBtn = $('[data-eoc="lib"]', wrap);
        const syncLib = () => {
            const saved = isInAnyList(slug);
            libBtn.classList.toggle('is-saved', saved);
            libBtn.innerHTML = (saved ? ICON.bookmarkFill : ICON.bookmark) + `<span>${saved ? 'In Library' : 'Save'}</span>`;
        };
        syncLib();
        libBtn.addEventListener('click', () => {
            openListPicker({ slug, title: seriesTitle, url: seriesUrl, cover }, syncLib);
        });
        $('[data-eoc="share"]', wrap).addEventListener('click', async () => {
            try {
                if (navigator.share) { await navigator.share({ title: `${seriesTitle} — ${chapLabel}`, url: location.href }); return; }
            } catch (_) {}
            try {
                await navigator.clipboard.writeText(location.href);
                toast('Chapter link copied!');
            } catch (_) {
                toast('Copy failed — use address bar');
            }
        });
    }

    function setupReader() {
        purgeDiscord();
        const ctx = chapterContext();
        if (!reader.init) {
            reader.init = true;
            applyBg(store.get('bg', 'paper'));
            applyZoom(store.get('zoom', 1));
        }
        setupSequentialPages();
        navButtons(ctx);
        buildReaderBar(ctx);
        buildDock(ctx);
        setupProgressRail();
        buildEndOfChapterCard(ctx);
        saveContinueReading();
    }

    /* ====================================================================
     *  COMIC <-> NOVEL SWITCH
     * ==================================================================== */
    function setupModeToggle() {
        if (!document.body) return;
        const toN = root.dataset.mdMode !== 'novels';
        let b = document.getElementById('md-mode');
        if (!b) { b = document.createElement('a'); b.id = 'md-mode'; document.body.appendChild(b); }
        if (!b.__scroll) {                      // slides away while reading down, like the dock
            b.__scroll = true; let last = scrollY;
            addEventListener('scroll', () => {
                const y = scrollY, dy = y - last;
                if (Math.abs(dy) < 8) return;
                b.classList.toggle('hide', dy > 0 && y > 240);
                last = y;
            }, { passive: true });
        }
        if (b.dataset.to === (toN ? 'novels' : 'comics')) return;
        b.dataset.to = toN ? 'novels' : 'comics';
        b.href = toN ? '/lastnvupdates.php' : '/';
        b.title = toN ? 'Switch to the novel site' : 'Back to the comic site';
        b.setAttribute('aria-label', b.title);
        b.innerHTML = (toN ? ICON.book : ICON.comic) +
            `<span class="md-mode-t"><small>${toN ? 'Switch to' : 'Back to'}</small><b>${toN ? 'Novels' : 'Comics'}</b></span>`;
    }

    /* ====================================================================
     *  NOVEL READER  (works on Asura's NovelReader island; falls back to "the biggest block of <p>" elsewhere)
     * ==================================================================== */
    const NR_DEF = { theme: 'paper', font: 'serif', size: 19, lh: 1.8, ps: 0.9, w: 66, ta: 'left', ls: 0, indent: false, sep: false, speed: 60 };
    const NR_THEMES = {
        paper: { bg: '#f7f3e8', fg: '#1c1a17', name: 'Paper' }, white: { bg: '#ffffff', fg: '#111111', name: 'White' },
        sepia: { bg: '#f0e2c4', fg: '#3a2c18', name: 'Sepia' }, mint: { bg: '#dcefe3', fg: '#10281b', name: 'Mint' },
        dusk: { bg: '#2b2a33', fg: '#e4e0d8', name: 'Dusk' }, black: { bg: '#000000', fg: '#c8c8c8', name: 'Black' },
    };
    const NR_FONTS = {
        serif: ["'Lora', Georgia, serif", 'Serif'], sans: ["'DM Sans', system-ui, sans-serif", 'Sans'],
        mono: ["'JetBrains Mono', ui-monospace, monospace", 'Mono'], easy: ["'Atkinson Hyperlegible', 'DM Sans', sans-serif", 'Easy-read'],
    };
    const NR_SLIDERS = [
        ['size', 'Size', 13, 36, 1, v => v + 'px'], ['lh', 'Line gap', 1.2, 2.6, 0.05, v => (+v).toFixed(2)],
        ['ps', 'Paragraphs', 0, 2.2, 0.1, v => (+v).toFixed(1) + 'em'], ['w', 'Width', 36, 120, 2, v => v + 'ch'],
        ['ls', 'Letters', 0, 0.12, 0.01, v => (+v).toFixed(2) + 'em'], ['speed', 'Auto-scroll', 10, 260, 5, v => v + 'px/s'],
    ];
    const nr = { s: null, dock: null, panel: null, ctx: null, auto: false };

    function nrLoad() { nr.s = Object.assign({}, NR_DEF, store.get('nr', {})); if (!NR_THEMES[nr.s.theme]) nr.s.theme = 'paper'; if (!NR_FONTS[nr.s.font]) nr.s.font = 'serif'; }
    function nrApply() {
        const s = nr.s, t = NR_THEMES[s.theme], st = root.style;
        root.dataset.mdNr = '1'; root.dataset.mdNsep = s.sep ? 'on' : 'off'; root.dataset.mdNth = s.theme;
        st.setProperty('--nr-bg', t.bg); st.setProperty('--nr-fg', t.fg); st.setProperty('--nr-ff', NR_FONTS[s.font][0]);
        st.setProperty('--nr-fs', s.size + 'px'); st.setProperty('--nr-lh', s.lh); st.setProperty('--nr-ps', s.ps + 'em');
        st.setProperty('--nr-w', s.w + 'ch'); st.setProperty('--nr-ta', s.ta); st.setProperty('--nr-ls', s.ls + 'em');
        st.setProperty('--nr-ti', s.indent ? '1.6em' : '0');
        nrSyncPanel();
    }
    function nrSet(patch) { Object.assign(nr.s, patch); store.set('nr', nr.s); nrApply(); }

    function findNovelText() {
        const direct = $('#nov-chap-container');
        if (direct) return direct;
        const sums = new Map();
        $$('p').forEach(p => {
            if (p.closest('#comments-section, #cw-comments, header, footer, nav, #md-np, #md-dock')) return;
            const el = p.parentElement; sums.set(el, (sums.get(el) || 0) + p.textContent.length);
        });
        let best = null, len = 0;
        sums.forEach((l, el) => { if (l > len) { best = el; len = l; } });
        if (best && len > 300) return best;
        // no <p> markup: descend from <body> into the child that still holds most of the text
        let cur = document.body;
        for (let guard = 0; guard < 25 && cur; guard++) {
            const total = cur.textContent.length;
            const kid = [...cur.children].filter(c => !/^(SCRIPT|STYLE|NAV|HEADER|FOOTER)$/.test(c.tagName) && !c.matches('#comments-section, #cw-comments, #md-np, #md-dock, #md-mode'))
                .sort((a, b) => b.textContent.length - a.textContent.length)[0];
            if (!kid || kid.textContent.length < total * 0.8) break;
            cur = kid;
        }
        return cur && cur !== document.body && cur.textContent.length > 1500 ? cur : null;
    }
    function markNovelText() {
        const el = findNovelText();
        if (!el) return null;
        if (!el.hasAttribute('data-md-ntext')) {
            $$('[data-md-ntext],[data-md-nanc]').forEach(x => { x.removeAttribute('data-md-ntext'); x.removeAttribute('data-md-nanc'); });
            el.setAttribute('data-md-ntext', '');
            for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) a.setAttribute('data-md-nanc', '');
        }
        return el;
    }

    function novelContext() {
        const c = chapterContext(), a = $('.chapter-info h1 a');
        const m = location.pathname.match(/^\/reader\/novel\/([^/]+)/i);
        const fallbackSeries = m ? '/novel/' + m[1] : '/lastnvupdates.php';
        return { series: c.series, label: c.label, title: c.label, prev: c.prev, next: c.next, seriesUrl: a ? a.href : fallbackSeries };
    }

    function nrDownloadTxt() {
        const el = $('[data-md-ntext]');
        if (!el) return toast('Chapter text not found');
        const paras = $$('p', el).map(p => p.textContent.trim()).filter(Boolean);
        const body = (paras.length ? paras : el.innerText.split(/\n+/)).filter(l => !/^=+$/.test(l)).join('\n\n');
        const c = nr.ctx || novelContext();
        const head = [c.series, c.label + (c.title && !/^Chapter/i.test(c.title) ? ' - ' + c.title : '')].filter(Boolean).join('\n') + '\n\n';
        const name = (c.series + ' - ' + (c.label || 'chapter')).replace(/[\\/:*?"<>|]+/g, '_').trim() + '.txt';
        saveBlob(new Blob([head + body + '\n'], { type: 'text/plain;charset=utf-8' }), name);
        toast('Saved ' + name);
    }

    function nrToggleAuto(on) {
        nr.auto = on === undefined ? !nr.auto : on;
        const b = nr.dock && $('[data-act="auto"]', nr.dock);
        if (b) { b.dataset.on = nr.auto ? '1' : '0'; b.innerHTML = (nr.auto ? ICON.pause : ICON.play) + '<span class="md-lbl">' + (nr.auto ? 'Stop' : 'Scroll') + '</span>'; }
        if (!nr.auto) return;
        let last = performance.now(), acc = 0;
        const tick = t => {
            if (!nr.auto) return;
            acc += nr.s.speed * Math.min(0.1, (t - last) / 1000); last = t;
            const step = Math.floor(acc);
            if (step) { acc -= step; window.scrollBy({ top: step, behavior: 'instant' }); }
            if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) return nrToggleAuto(false);
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    }

    function nrSyncPanel() {
        const p = nr.panel;
        if (!p) return;
        const s = nr.s;
        $$('[data-np="theme"]', p).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === s.theme)));
        $$('[data-np="font"]', p).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === s.font)));
        $$('[data-np="ta"]', p).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === s.ta)));
        $('[data-np="indent"]', p).setAttribute('aria-pressed', String(s.indent));
        $('[data-np="sep"]', p).setAttribute('aria-pressed', String(s.sep));
        const ps = store.get('progSide', 'right');
        $$('[data-np="prog"]', p).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === ps)));
        NR_SLIDERS.forEach(([k, , , , , fmt]) => {
            const r = $(`[data-np-r="${k}"]`, p), o = $(`[data-np-o="${k}"]`, p);
            if (r && document.activeElement !== r) r.value = s[k];
            if (o) o.textContent = fmt(s[k]);
        });
    }

    function buildNovelPanel() {
        if (nr.panel) return;
        const p = nr.panel = document.createElement('div');
        p.id = 'md-np';
        p.innerHTML =
            '<div class="np-h"><span>Reading settings</span><button type="button" data-np="close" aria-label="Close">&times;</button></div>' +
            '<div class="np-r"><span>Theme</span><div class="np-sw">' +
            Object.entries(NR_THEMES).map(([k, t]) => `<button type="button" data-np="theme" data-v="${k}" title="${t.name}" style="--sb:${t.bg};--sf:${t.fg}">Aa</button>`).join('') + '</div></div>' +
            '<div class="np-r"><span>Font</span><div class="np-ch">' +
            Object.entries(NR_FONTS).map(([k, f]) => `<button type="button" data-np="font" data-v="${k}" style="font-family:${f[0]} !important">${f[1]}</button>`).join('') + '</div></div>' +
            NR_SLIDERS.map(([k, label, min, max, step]) =>
                `<label class="np-r"><span>${label}</span><input type="range" data-np-r="${k}" min="${min}" max="${max}" step="${step}"><output data-np-o="${k}"></output></label>`).join('') +
            '<div class="np-r"><span>Align</span><div class="np-ch"><button type="button" data-np="ta" data-v="left">Left</button><button type="button" data-np="ta" data-v="justify">Justify</button>' +
            '<button type="button" data-np="indent">Indent</button><button type="button" data-np="sep">Show ===== rule</button></div></div>' +
            '<div class="np-r"><span>Progress</span><div class="np-ch"><button type="button" data-np="prog" data-v="left">Left</button><button type="button" data-np="prog" data-v="right">Right</button><button type="button" data-np="prog" data-v="off">Off</button></div></div>' +
            '<div class="np-r"><span></span><div class="np-ch"><button type="button" data-np="reset">Reset to defaults</button></div></div>';
        document.body.appendChild(p);
        p.addEventListener('input', e => {
            const r = e.target.closest('[data-np-r]');
            if (r) nrSet({ [r.dataset.npR]: +r.value });
        });
        p.addEventListener('click', e => {
            const b = e.target.closest('[data-np]');
            if (!b) return;
            const v = b.dataset.v;
            switch (b.dataset.np) {
                case 'close': p.classList.remove('open'); break;
                case 'theme': nrSet({ theme: v }); break;
                case 'font': nrSet({ font: v }); break;
                case 'ta': nrSet({ ta: v }); break;
                case 'indent': nrSet({ indent: !nr.s.indent }); break;
                case 'sep': nrSet({ sep: !nr.s.sep }); break;
                case 'prog': store.set('progSide', v); { const rail = document.getElementById('md-progress'); if (rail && rail.__update) rail.__update(); } nrSyncPanel(); break;
                case 'reset': nr.s = Object.assign({}, NR_DEF); store.set('nr', nr.s); nrApply(); break;
            }
        });
        document.addEventListener('pointerdown', e => {
            if (p.classList.contains('open') && !e.target.closest('#md-np, #md-dock, #md-rbar [data-k="settings"]')) p.classList.remove('open');
        }, true);
    }

    function nrCycleTheme() {
        const keys = Object.keys(NR_THEMES);
        nrSet({ theme: keys[(keys.indexOf(nr.s.theme) + 1) % keys.length] });
        toast('Theme: ' + NR_THEMES[nr.s.theme].name);
    }

    function setupNovelReader() {
        if (!document.body) return;
        purgeDiscord();
        const el = markNovelText();
        if (!nr.s) {
            nrLoad();
            const l = document.createElement('link');
            l.id = 'md-fonts-nr'; l.rel = 'stylesheet';
            l.href = 'https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400..700;1,400..700&family=Atkinson+Hyperlegible:wght@400;700&display=swap';
            (document.head || root).appendChild(l);
        }
        if (!el) return;                       // text not rendered yet; the next pass will retry
        nrApply();
        if (nr.dock) return;
        nr.ctx = novelContext();
        const ctx = nr.ctx;
        buildNovelPanel();
        buildReaderBar(ctx);
        setupProgressRail();
        buildEndOfChapterCard(ctx);
        const d = nr.dock = document.createElement('div');
        d.id = 'md-dock';
        const btn = (act, icon, title, label) => `<button type="button" data-act="${act}" title="${title}" aria-label="${title}">${icon}${label ? `<span class="md-lbl">${label}</span>` : ''}</button>`;
        const swapBtn = (act, icA, icB, title) => `<button type="button" data-act="${act}" title="${title}" aria-label="${title}"><span class="md-ic-swap"><span class="ic-a">${icA}</span><span class="ic-b">${icB}</span></span></button>`;
        d.innerHTML =
            btn('prev', ICON.prev, 'Previous chapter (←)') +
            swapBtn('chapters', ICON.list, ICON.stop, 'Chapter list (C)') +
            btn('next', ICON.next, 'Next chapter (→)') +
            '<span class="md-sep"></span>' +
            btn('auto', ICON.play, 'Auto-scroll', 'Scroll') +
            swapBtn('fullscreen', ICON.expand, ICON.compress, 'Fullscreen (F)') +
            btn('txt', ICON.down, 'Save this chapter as .txt', '.txt') +
            btn('top', ICON.up, 'Back to top');
        document.body.appendChild(d);
        $('[data-act="prev"]', d).disabled = !ctx.prev;
        $('[data-act="next"]', d).disabled = !ctx.next;
        d.addEventListener('click', e => {
            const b = e.target.closest('button[data-act]');
            if (!b || b.disabled) return;
            switch (b.dataset.act) {
                case 'prev': if (ctx.prev) location.href = ctx.prev; break;
                case 'chapters': toggleChapterModal(); break;
                case 'next': if (ctx.next) location.href = ctx.next; break;
                case 'auto': nrToggleAuto(); break;
                case 'fullscreen': toggleFullscreen(); break;
                case 'panel': nr.panel.classList.toggle('open'); break;
                case 'txt': nrDownloadTxt(); break;
                case 'top': scrollTo({ top: 0, behavior: 'smooth' }); break;
            }
        });
        // hidden until you tap the page (see readerChrome); stays open during auto-scroll or while the settings panel is open
        readerChrome(d, () => nr.auto || nr.panel.classList.contains('open'));
        ['wheel', 'touchstart'].forEach(t => addEventListener(t, () => { if (nr.auto) nrToggleAuto(false); }, { passive: true }));
        addEventListener('keydown', e => {
            const a = document.activeElement || e.target;
            if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') e.stopPropagation();
                return;
            }
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (nr.auto && /^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| )$/.test(e.key)) nrToggleAuto(false);
            if (e.key === 'ArrowLeft' && ctx.prev) location.href = ctx.prev;
            else if (e.key === 'ArrowRight' && ctx.next) location.href = ctx.next;
            else if (e.key === '[') nrSet({ size: Math.max(13, nr.s.size - 1) });
            else if (e.key === ']') nrSet({ size: Math.min(36, nr.s.size + 1) });
            else if (e.key === 't' || e.key === 'T') nrCycleTheme();
            else if (e.key === 'c' || e.key === 'C') toggleChapterModal();
            else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
            else if (e.key === 'Escape') nr.panel.classList.remove('open');
        }, true);
        nrToggleAuto(false);
        nrSyncPanel();
    }

    /* ====================================================================
     *  DEMONICSCANS: purge Discord, comments (Top + hide short + allow GIFs), dark circle favicon
     * ==================================================================== */
    function purgeMembershipPopup(rootEl = document) {
        if (typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('reader-membership-open')) {
            document.documentElement.classList.remove('reader-membership-open');
            document.documentElement.style.overflow = 'auto';
        }
        if (!rootEl || !rootEl.querySelectorAll) return;
        const targets = rootEl.querySelectorAll(
            '#subpanel, dialog.reader-membership-promo, #popcont, .payment-widget, ' +
            'dialog:not(.cw-dialog):not(#md-comments-dialog):has(.reader-membership-close), ' +
            'dialog:not(.cw-dialog):not(#md-comments-dialog):has(.reader-membership-subscribe), ' +
            'dialog:not(.cw-dialog):not(#md-comments-dialog):has(a[href*="game_noads_paypal"]), ' +
            'script[data-reader-ad-src], script[data-reader-ad-inline], ins.pubadx-slot'
        );
        targets.forEach(el => {
            if (el.tagName === 'DIALOG' && el.open && typeof el.close === 'function') {
                try { el.close(); } catch (_) {}
            }
            el.remove();
        });
    }

    function purgeDiscord(rootEl = document) {
        if (!rootEl) return;
        purgeMembershipPopup(rootEl);
        rootEl.querySelectorAll('iframe[src*="discord" i], a[href*="discord" i], div:has(> iframe[src*="discord" i])').forEach(el => {
            if (el.matches && (el.matches('.main-width') || el.closest('#cw-comments') || el.closest('#discuscontainer'))) return;
            el.remove();
        });
        rootEl.querySelectorAll('h4, p, div, span').forEach(el => {
            if (el.closest && (el.closest('#cw-comments') || el.closest('#discuscontainer') || el.matches('.main-width'))) return;
            const txt = el.textContent || '';
            if (/discord\.gg|in our discord server|contact slayer|unable to load disqus/i.test(txt)) {
                el.remove();
            }
        });
    }

    let cwSortDone = false, cwSortTries = 0, cwObsTimer = null;
    function commentsTweaks() {
        const cw = document.getElementById('cw-comments');
        if (!cw) return;
        if (!cw.dataset.mdCwObs) {
            cw.dataset.mdCwObs = '1';
            const kick = () => { clearTimeout(cwObsTimer); cwObsTimer = setTimeout(commentsTweaks, 80); };
            new MutationObserver(kick).observe(cw, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-ready'] });
            cw.addEventListener('input', kick, true);
        }
        if (CONFIG.topComments && !cwSortDone && cw.dataset.ready === '1') {
            const best = cw.querySelector('.sort-tabs button[data-sort="best"]');
            if (best) {
                if (best.getAttribute('aria-pressed') === 'true') cwSortDone = true;
                else if (cwSortTries++ < 6) best.click();
            }
        }
        // hide (never delete) so the widget's paging keeps working; replies are processed before their parents
        const all = [...cw.querySelectorAll('#cw-list .cw-comment')].reverse();
        for (const a of all) {
            const t = a.querySelector(':scope > .comment-main .cw-text');
            if (!t) continue;
            const raw = (t.textContent || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
            const linkEl = t.querySelector('a[href]');
            const urlMatch = raw.match(/^https?:\/\/[^\s]+$/i);
            const isSingleLink = !!urlMatch || (!!linkEl && (raw === (linkEl.textContent || '').trim() || !t.textContent.replace(linkEl.textContent || '', '').trim()));
            const url = urlMatch ? urlMatch[0] : (linkEl ? (linkEl.getAttribute('href') || linkEl.href) : '');
            t.querySelectorAll('img').forEach(im => {
                if (im.dataset.mdImgGuard) return;
                im.dataset.mdImgGuard = '1';
                const markBroken = () => {
                    if (im.dataset.mdImgRetried !== '1' && im.getAttribute('referrerpolicy') === 'no-referrer') {
                        im.dataset.mdImgRetried = '1';
                        const orig = im.getAttribute('src') || '';
                        im.removeAttribute('referrerpolicy');
                        im.referrerPolicy = 'strict-origin-when-cross-origin';
                        if (orig) im.src = orig + (orig.includes('?') ? '&' : '?') + '_r=1';
                        return;
                    }
                    if (!im.parentNode) return;
                    const chip = document.createElement('span');
                    chip.className = 'md-cw-img-err';
                    chip.textContent = 'Image unavailable';
                    im.replaceWith(chip);
                };
                im.addEventListener('error', markBroken);
                if (im.complete && im.naturalWidth === 0) markBroken();
            });
            let image = !!t.querySelector('img, .md-cw-img-err');

            // If it's a single link, render the GIF/image directly if not already rendered
            if (isSingleLink && !image && url) {
                const isMediaUrl = /\.(gif|webp|png|jpe?g)($|\?)/i.test(url) || /giphy\.com|tenor\.com|imgur\.com|discordapp\.(com|net)/i.test(url);
                if (isMediaUrl || isSingleLink) {
                    const gifImg = document.createElement('img');
                    gifImg.src = url;
                    gifImg.alt = 'GIF';
                    gifImg.loading = 'lazy';
                    gifImg.decoding = 'async';
                    gifImg.style.cssText = 'max-width: min(100%, 360px); height: auto; display: block; margin-top: 8px; border: var(--bw) solid var(--bd); border-radius: 8px;';
                    gifImg.onerror = () => { gifImg.style.display = 'none'; };
                    t.appendChild(gifImg);
                    image = true;
                }
            }

            const isTopLevel = !!(a.parentElement && a.parentElement.id === 'cw-list');
            const pk = commentPageKey();
            const cid = commentIdOf(a);
            const pageStars = getPageStarredMap(pk);
            const isStarred = !!(cid && pageStars[cid]);
            if (isTopLevel) {
                a.toggleAttribute('data-md-starred', isStarred);
                if (isStarred) a.dataset.mdStarred = '1';
                else a.removeAttribute('data-md-starred');
                const authLine = $(':scope > .comment-main .author-line', a);
                if (authLine) {
                    let pin = $('.md-cw-pin-badge', authLine);
                    if (isStarred && !pin) {
                        pin = document.createElement('span');
                        pin.className = 'md-cw-pin-badge';
                        pin.textContent = '★ Starred';
                        authLine.appendChild(pin);
                    } else if (!isStarred && pin) {
                        pin.remove();
                    }
                }
                // Format comment timestamp as concise relative time (desktop only; hidden on mobile via CSS)
                const timeEl = $(':scope > .comment-main .cw-time', a);
                if (timeEl && !timeEl.dataset.mdTimeFmt) {
                    const orig = (timeEl.textContent || '').trim();
                    const dtAttr = timeEl.getAttribute('datetime') || timeEl.getAttribute('title') || '';
                    timeEl.dataset.mdOrigTime = orig;
                    timeEl.dataset.mdTimeFmt = '1';
                    const parsed = (() => {
                        if (dtAttr) { const d = new Date(dtAttr); if (!isNaN(d)) return d; }
                        const m = orig.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
                        if (m) {
                            const a1 = +m[1], a2 = +m[2], y = +m[3];
                            const d = a1 > 12 ? new Date(y, a2 - 1, a1) : new Date(y, a1 - 1, a2);
                            if (!isNaN(d)) return d;
                        }
                        const d = new Date(orig);
                        return !isNaN(d) ? d : null;
                    })();
                    if (parsed) {
                        const diffSec = Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 1000));
                        const units = [
                            ['year', 31536000],
                            ['month', 2592000],
                            ['day', 86400],
                            ['hour', 3600],
                            ['minute', 60],
                            ['second', 1],
                        ];
                        let rem = diffSec;
                        const parts = [];
                        for (const [name, secs] of units) {
                            const v = Math.floor(rem / secs);
                            if (v > 0) {
                                parts.push(`${v} ${name}${v === 1 ? '' : 's'}`);
                                rem -= v * secs;
                                if (parts.length >= 2) break;
                            } else if (parts.length) break;
                        }
                        timeEl.title = orig;
                        timeEl.textContent = parts.length ? (parts.join(' ') + ' ago') : 'just now';
                    }
                }
                const metaHost = $(':scope > .comment-main .comment-meta', a) || $(':scope > .comment-main .cw-comment-head', a);
                if (metaHost) {
                    let sb = $('.md-cw-star', metaHost);
                    if (!sb) {
                        sb = document.createElement('button');
                        sb.type = 'button';
                        sb.className = 'md-cw-star';
                        const colBtn = $('.comment-collapse', metaHost);
                        if (colBtn) metaHost.insertBefore(sb, colBtn);
                        else metaHost.appendChild(sb);
                        sb.addEventListener('click', ev => {
                            ev.preventDefault();
                            ev.stopPropagation();
                            const author = ($(':scope > .comment-main .cw-name', a)?.textContent || 'Reader').trim();
                            const time = ($(':scope > .comment-main .cw-time', a)?.textContent || '').trim();
                            const snippet = ($(':scope > .comment-main .cw-text', a)?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 220);
                            const cCtx = PAGE() === 'chapter' ? chapterContext() : null;
                            const pageTitle = cCtx
                                ? `${toTitleCase(cCtx.series || 'Series')} — ${cleanChapLabel(cCtx.label || (cCtx.num ? 'Chapter ' + cCtx.num : 'Chapter'))}`
                                : toTitleCase(($('#manga-info-rightColumn h1, #md-novel-ov h1, h1')?.textContent || document.title.split(' - ')[0] || 'Series').trim());
                            const on = toggleStarredComment(pk, { id: cid, author, time, text: snippet, title: pageTitle, url: location.href });
                            toast(on ? 'Starred & pinned comment' : 'Unstarred comment');
                            commentsTweaks();
                        });
                    }
                    sb.classList.toggle('is-starred', isStarred);
                    sb.innerHTML = isStarred ? ICON.starFill : ICON.star;
                    sb.title = isStarred ? 'Unstar comment' : 'Star & pin comment to top';
                    sb.setAttribute('aria-label', sb.title);
                }
            }

            const words = raw.split(/\s+/).filter(Boolean).length;
            const spoiler = !!t.querySelector('.cw-spoiler');
            const short = words <= CONFIG.maxCommentWords && !spoiler && !image && !isSingleLink && !isStarred;
            const liveReplies = [...a.querySelectorAll('.cw-comment')].some(r => !r.hasAttribute('data-mdx-hide'));
            a.removeAttribute('data-mdx-hide');
            a.removeAttribute('data-mdx-main');
            // a short comment with longer replies only loses its own text, the replies stay
            if (short) a.setAttribute(liveReplies ? 'data-mdx-main' : 'data-mdx-hide', '1');
        }
        // Hide the entire discussion block when there are no visible comments (0 comments or all filtered out)
        const listEl = cw.querySelector('#cw-list');
        const listTxt = (listEl && listEl.textContent || '').trim();
        const searchInp = cw.querySelector('label.search input, input[type="search"]');
        const isSearching = !!(searchInp && searchInp.value && searchInp.value.trim());
        const isLoading = /loading/i.test(listTxt) && !all.length;
        const isReady = cw.dataset.ready === '1' || all.length > 0 || /no comments/i.test(listTxt);
        const hasVisible = all.some(c => !c.hasAttribute('data-mdx-hide') && !c.hidden && c.style.display !== 'none');
        const hideEmpty = isReady && !isLoading && !isSearching && !hasVisible;
        cw.toggleAttribute('data-md-empty', hideEmpty);
        const disc = cw.closest('#discuscontainer');
        if (disc) disc.toggleAttribute('data-md-empty', hideEmpty);
        const eocComments = cw.closest('.md-eoc-comments');
        if (eocComments) eocComments.toggleAttribute('data-md-empty', hideEmpty);
        const discCenter = disc && disc.parentElement && disc.parentElement.tagName === 'CENTER' ? disc.parentElement : null;
        if (discCenter) discCenter.toggleAttribute('data-md-empty', hideEmpty);
        const rbComm = $('#md-rbar [data-k="comments"]');
        if (rbComm) rbComm.style.display = (hideEmpty || root.dataset.mdEoc === 'off') ? 'none' : '';
    }

    let faviconDone = false;
    function faviconOnce() {
        if (faviconDone || !document.head) return;
        faviconDone = true;
        const img = new Image();
        img.onload = () => {
            try {
                const S = 128, c = document.createElement('canvas');
                c.width = c.height = S;
                const x = c.getContext('2d');
                x.fillStyle = '#161616';
                x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); x.fill();
                const box = S * 0.68, r = Math.min(box / img.width, box / img.height), w = img.width * r, h = img.height * r;
                x.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
                const url = c.toDataURL('image/png');
                $$('link[rel~="icon"], link[rel="apple-touch-icon"]').forEach(l => l.remove());
                ['icon', 'apple-touch-icon'].forEach(rel => {
                    const l = document.createElement('link');
                    l.rel = rel; l.type = 'image/png'; l.href = url;
                    document.head.appendChild(l);
                });
            } catch (e) { faviconDone = false; }
        };
        img.src = '/img/logo.png';
    }

    /* ====================================================================
     *  READER CHROME (both sites, comic + novel readers):
     *  dock hidden until you tap the page; header hides while reading down
     * ==================================================================== */
    const TAP_IGNORE = 'a, button, input, select, textarea, label, summary, details, dialog, iframe, [role="button"], ' +
        '#md-dock, #md-rbar, #md-progress, #md-loader, #md-eoc, .md-modal-backdrop, #md-np, #md-mode, #md-toast, #md-lock, #md-scrim, #md-bg, #menu, #forced-Search, ' +
        '#cw-comments, #comments-section, nav, header';

    function headerAutoHide() {
        if (!CONFIG.readerHeaderAutoHide) return;
        let last = scrollY;
        addEventListener('scroll', () => {
            if (PAGE() === 'chapter') return;
            const y = scrollY, dy = y - last;
            if (Math.abs(dy) < 6) return;
            last = y;
            const nav = $('body > nav, body > header');
            const busy = (nav && nav.contains(document.activeElement)) || menuOpen();
            if (busy || y < 80 || dy < 0) delete root.dataset.mdNavhide; else root.dataset.mdNavhide = '1';
        }, { passive: true });
    }

    function readerChrome(dock, busy) {
        const tapMode = CONFIG.readerDockOnTap;
        const isBusy = () => !!(busy && busy());
        const shown = () => !dock.classList.contains('hide');
        let openY = scrollY, last = scrollY;
        const show = on => {
            dock.classList.toggle('hide', !on);
            document.documentElement.classList.toggle('md-chrome-on', on);
            if (on) { delete root.dataset.mdNavhide; openY = scrollY; }
            else { root.dataset.mdNavhide = '1'; }
        };

        if (tapMode) {
            dock.classList.add('hide');
            root.dataset.mdNavhide = '1';
            document.addEventListener('click', e => {
                if (e.button !== 0) return;
                const t = e.target;
                if (!(t instanceof Element) || t.closest(TAP_IGNORE)) return;
                const sel = getSelection();
                if (sel && !sel.isCollapsed && String(sel).trim()) return;      // selecting text, not tapping
                show(!shown());
            }, true);
            addEventListener('keydown', e => { if (e.key === 'Escape' && shown() && !isBusy()) show(false); });
            if (!store.get('tapHint', false)) {
                store.set('tapHint', true);
                setTimeout(() => toast('Tap the page to show the reader tools', 3500), 900);
            }
        }
        addEventListener('scroll', () => {
            const y = scrollY, dy = y - last;
            if (Math.abs(dy) < 8) return;
            last = y;
            if (tapMode) {
                if (CONFIG.dockHideOnScroll && shown() && dy > 0 && y - openY > CONFIG.dockScrollPx && !isBusy()) show(false);
            } else {
                const nearEnd = innerHeight + y >= document.documentElement.scrollHeight - 320;
                dock.classList.toggle('hide', dy > 0 && y > 240 && !nearEnd && !isBusy());
            }
        }, { passive: true });

        if (!readerChrome.nav) { readerChrome.nav = true; headerAutoHide(); }
    }

    /* ====================================================================
     *  DARK MODE SWITCH (header, top right, both sites)
     *  The light skin is inverted with CSS (see extraCss); media are flipped back.
     * ==================================================================== */
    function setTheme(t, save = true) {
        root.dataset.mdTheme = t;
        if (save) store.set('theme', t);
        const b = document.getElementById('md-theme');
        if (b) {
            b.setAttribute('aria-checked', String(t === 'dark'));
            b.title = t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
            b.setAttribute('aria-label', b.title);
        }
        try { if (reader.init) paintBg(); } catch (e) { /* no reader on this page */ }
    }

    // where the switch lives: far right of the header (DemonicScans: next to the search box)
    function themeSlot() {
        const novRight = $('#md-nov-nav .md-nn-right');
        if (novRight) return { parent: novRight, before: null };
        const right = $('body > nav .innav > .flex:last-child');
        return right ? { parent: right, before: null } : null;
    }

    function setupThemeToggle() {
        if (!document.body) return;
        let b = document.getElementById('md-theme');
        if (!b) {
            b = document.createElement('button');
            b.id = 'md-theme'; b.type = 'button'; b.setAttribute('role', 'switch');
            const icons = `<span class="md-th-sun">${ICON.sun}</span><span class="md-th-moon">${ICON.moon}</span>`;
            b.innerHTML = `<span class="md-th-i">${icons}</span><span class="md-th-sw"><span class="md-th-knob">${icons}</span></span>`;
            b.addEventListener('click', e => {
                setTheme(root.dataset.mdTheme === 'dark' ? 'light' : 'dark');
                if (e.detail > 0) b.blur();            // mouse/touch: don't keep the header "busy" for the auto-hide
            });
            setTheme(root.dataset.mdTheme, false);
        }
        const slot = themeSlot();
        if (slot) {
            if (b.parentNode !== slot.parent) slot.parent.insertBefore(b, slot.before && slot.before.parentNode === slot.parent ? slot.before : null);
        } else if (!b.isConnected) document.body.appendChild(b);
    }

    /* ====================================================================
     *  EXTRAS
     * ==================================================================== */
    function addExtras() {
        if (CONFIG.backToTop && !document.getElementById('md-top')) {
            const b = document.createElement('button');
            b.id = 'md-top';
            b.type = 'button';
            b.textContent = '↑';
            b.setAttribute('aria-label', 'Back to top');
            b.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));
            document.body.appendChild(b);
            addEventListener('scroll', () => b.classList.toggle('show', scrollY > 800), { passive: true });
        }
    }

    // "/" focuses the search box
    addEventListener('keydown', e => {
        if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
        const a = document.activeElement;
        if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
        const input = $('#header-search-input') || $('body > nav input') || $('input[type="search"]');
        if (input) { e.preventDefault(); input.focus(); input.select(); }
    });

    function setupBookmarks() {
        const cont = $('#bookmarks-container');
        if (!cont || cont.dataset.mdDone) return;
        cont.dataset.mdDone = '1';
        if (!cont.querySelector('.book-elements')) {
            const empty = document.createElement('div');
            empty.className = 'md-empty-bookmarks';
            empty.innerHTML = `
                <h2>No Bookmarks Yet</h2>
                <p>You haven't bookmarked any series yet. Click Bookmark on any series page to keep track of it here.</p>
                <a href="/lastupdates.php" class="md-btn-browse">Browse Manga</a>
            `;
            cont.appendChild(empty);
        }
    }

    /* ====================================================================
     *  DOCUMENT-START LOADING CURTAIN (#md-loader)
     * ==================================================================== */
    function initLoadingCurtain() {
        if (document.readyState === 'complete') return;
        if (document.getElementById('md-loader')) return;
        const page = PAGE();
        const isNov = root.dataset.mdMode === 'novels';
        const msg = page === 'chapter'
            ? (isNov ? 'Opening chapter…' : 'Summoning chapter…')
            : page === 'overview'
                ? (isNov ? 'Opening novel…' : 'Opening series…')
                : (isNov ? 'Loading novels…' : 'Loading archive…');
        const el = document.createElement('div');
        el.id = 'md-loader';
        el.setAttribute('aria-busy', 'true');
        el.setAttribute('aria-label', msg);
        el.innerHTML =
            '<div class="md-ld-card">' +
                '<div class="md-ld-crest" aria-hidden="true">' +
                    '<img src="/img/logo.png" alt="" decoding="async">' +
                '</div>' +
                '<div class="md-ld-body">' +
                    '<div class="md-ld-top">' +
                        '<span class="md-ld-brand">MangaDemon</span>' +
                        `<span class="md-ld-tag">${isNov ? 'Novels' : 'Comics'}</span>` +
                    '</div>' +
                    `<div class="md-ld-msg">${msg}</div>` +
                    '<div class="md-ld-bars"><span></span><span></span><span></span></div>' +
                '</div>' +
            '</div>';
        (document.documentElement || document.body).appendChild(el);
        const dismiss = () => {
            if (!el.isConnected || el.dataset.mdDone) return;
            el.dataset.mdDone = '1';
            el.classList.add('is-done');
            setTimeout(() => { if (el.isConnected) el.remove(); }, 280);
        };
        window.addEventListener('load', () => setTimeout(dismiss, 120), { once: true });
        setTimeout(dismiss, 2200);
    }

    /* ====================================================================
     *  RUN LOOP
     * ==================================================================== */
    injectStyles();
    try { initLoadingCurtain(); } catch (_) {}

    function run() {
        injectStyles();
        if (!document.body) return;
        refinePage();
        try { nukeAnnoyances(); } catch (e) { console.warn('[MD] nuke', e); }
        try { purgeDiscord(); } catch (e) {}
        try { purgeMembershipPopup(); } catch (e) {}
        try { setupChrome(); } catch (e) { console.warn('[MD] chrome', e); }
        try { setupThemeToggle(); } catch (e) { console.warn('[MD] theme', e); }
        try { harvestCovers(); decorateLibraryButtons(); } catch (e) { console.warn('[MD] lib', e); }
        try { commentsTweaks(); faviconOnce(); } catch (e) { console.warn('[MD] extras', e); }
        try {
            const page = PAGE();
            if (page === 'list' || page === 'translations') { removeNovels(); fixNovelLinks(); buildHero(); organize(); repositionSeeMore(); setupBookmarks(); try { renderContinueReading($('#md-hero')); } catch (_) {} }
            else if (page === 'overview') { fixNovelLinks(); setupOverview(); }
            else if (page === 'chapter') { purgeDiscord(); purgeMembershipPopup(); (isNovelChapter() ? setupNovelReader : setupReader)(); }
            addExtras(); setupModeToggle();
        } catch (e) { console.warn('[MD] page', e); }
    }

    let timer = null;
    function schedule() {
        clearTimeout(timer);
        timer = setTimeout(run, 150);
    }

    addEventListener('DOMContentLoaded', () => { try { if (PAGE() === 'chapter' && !isNovelChapter()) setupSequentialPages(); } catch (_) {} schedule(); });
    addEventListener('load', schedule);
    new MutationObserver(muts => {
        if (document.documentElement && document.documentElement.classList.contains('reader-membership-open')) {
            document.documentElement.classList.remove('reader-membership-open');
            document.documentElement.style.overflow = 'auto';
        }
        if (document.querySelector('#subpanel, dialog.reader-membership-promo, #popcont, .payment-widget')) {
            purgeMembershipPopup();
        }
        // ignore our own widgets (progress text updates etc.) so they don't re-trigger a full pass
        if (muts.every(m => { const el = m.target.nodeType === 1 ? m.target : m.target.parentElement; return el && el.closest('#md-hero, #md-continue-reading, #md-dock, #md-rbar, #md-progress, #md-loader, #md-eoc, #md-toast, #md-scrim, #md-sel-bar, #md-novel-ov, #md-nov-nav, .md-modal-backdrop, .md-pg-wrap, .md-pg-band'); })) return;
        schedule();
    }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
})();