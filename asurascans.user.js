// ==UserScript==
// @name         Asura Scans Neobrutalism + De-bloat
// @namespace    https://github.com/17Arigato-jwd/neobrutal-scans
// @version      2026-11-28.2
// @description  Neobrutalist skin for Asura Scans (comic + novel sides): removes ads/popups/account UI/community links, comic<->novel switch, novel reader formatting, adds reader tools (zoom, background, .cbz download) and multi-chapter select + zip download.
// @author       17Arigato-jwd
// @homepageURL  https://github.com/17Arigato-jwd/neobrutal-scans
// @supportURL   https://github.com/17Arigato-jwd/neobrutal-scans/issues
// @updateURL    https://raw.githubusercontent.com/17Arigato-jwd/neobrutal-scans/main/asurascans.user.js
// @downloadURL  https://raw.githubusercontent.com/17Arigato-jwd/neobrutal-scans/main/asurascans.user.js
// @match        *://asurascans.com/*
// @match        *://*.asurascans.com/*
// @match        *://asuracomic.net/*
// @match        *://*.asuracomic.net/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=asuracomic.net
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @connect      asurascans.com
// @connect      asuracomic.net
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
        mountReadingImport('asurascans');
        if (location.hash?.startsWith('#neobrutal-page=')) resumeImportedPage('asurascans');
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
    else mount();
})();
// END GENERATED READING IMPORT
(function boot() {
    'use strict';
    // never run inside frames, except our own background reader frame
    if (window.top !== window.self && window.name !== 'md-bg-frame') return;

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
        maxWidth: 1280,
        collapseGaps: true,
        backToTop: true,
        compactViews: true,
        reader: {
            baseWidth: 720,
            zoomSteps: [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2],
            concurrency: 4,
        },
        readerDockOnTap: true,
        readerHeaderAutoHide: true,
        debug: false,
    };

    const IS_ASURA = true;
    const root = document.documentElement;
    root.dataset.mdSite = 'asura';

    const store = {
        get: (k, def) => { try { const v = localStorage.getItem('md-' + k); return v === null ? def : JSON.parse(v); } catch (_) { return def; } },
        set: (k, v) => { try { localStorage.setItem('md-' + k, JSON.stringify(v)); } catch (_) {} }
    };
    const savedTheme = (() => {
        const theme = store.get('theme', null);
        if (theme === 'light' || theme === 'dark') return theme;
        try {
            const t = localStorage.getItem('md-theme');
            if (t === 'light' || t === 'dark') return t;
        } catch (_) {}
        return 'dark';
    })();
    root.dataset.mdTheme = savedTheme;

    function detectPage() {
        const p = location.pathname;
        if (/^\/comics\/[^/]+\/chapter\//i.test(p)) return 'chapter';
        if (/^\/novels\/[^/]+\/chapter\//i.test(p)) return 'nchapter';
        if (/^\/comics\/[^/]+\/?$/i.test(p)) return 'overview';
        if (/^\/novels\/[^/]+\/?$/i.test(p)) return 'noverview';
        if (/^\/novels\/?$/i.test(p)) return 'nlist';
        if (/^\/comics\/?$/i.test(p) || p === '/') return 'list';
        return 'other';
    }
    const PAGE = () => root.dataset.mdPage || detectPage();
    const isNovelChapter = () => PAGE() === 'nchapter';

    function detectMode() {
        if (/^\/novels(\/|$)/i.test(location.pathname)) return 'novels';
        const d = root.getAttribute('data-content-mode');
        if (d === 'novel' || d === 'novels') return 'novels';
        if (d === 'comic' || d === 'comics') return 'comics';
        const st = store.get('mode', null);
        if (st) return st;
        return 'comics';
    }
    root.dataset.mdMode = detectMode();
    new MutationObserver(() => {
        const m = detectMode();
        if (root.dataset.mdMode !== m) root.dataset.mdMode = m;
    }).observe(root, { attributes: true, attributeFilter: ['data-content-mode'] });

    /* ====================================================================
     *  DOM HELPERS
     * ==================================================================== */
    const $ = (s, r = document) => r.querySelector(s);
    const $$ = (s, r = document) => [...r.querySelectorAll(s)];
    const rect = el => el.getBoundingClientRect();
    function updateText(el, text) {
        if (el.textContent !== text) el.textContent = text;
    }

    const OV = 'html[data-md-page="overview"]';
    const CP = 'html[data-md-page="chapter"]';
    const A = 'html[data-md-site="asura"]';
    const AO = A + '[data-md-page="overview"]';
    const AC = A + '[data-md-page="chapter"]';

    const sharedCss = `
        /* ----- novel palette & layout: violet / teal, ruled paper, square cards, shadows fall down-LEFT ----- */
        html[data-md-mode="novels"] {
            --bg: #e8e2fa; --grid: rgba(76,29,149,.075); --yellow: #c4b5fd; --pink: #fda4af; --blue: #7dd3fc; --lime: #5eead4;
            --mint: #e0f2fe; --cream: #f5f0ff; --soft: #ddd6f3; --violet: #4c1d95;
            --r: 3px; --bw: 3px; --sh: -6px 6px 0 var(--bd); --sh-sm: -3px 3px 0 var(--bd); --sh-hover: -8px 8px 0 var(--bd);
        }
        html[data-md-mode="novels"]:not([data-md-nr]) body {
            background:
                repeating-linear-gradient(to bottom, transparent 0 31px, var(--grid) 31px 32px),
                linear-gradient(to right, transparent 0 63px, rgba(244,63,94,.28) 63px 65px, transparent 65px),
                var(--page-bg) !important;
        }
        html[data-md-mode="novels"] :is(h1, h2, h3, h4, .big-fat-titles, .section-title):not(#md-np *) { font-family: 'Lora', Georgia, 'Times New Roman', serif !important; }
        html[data-md-mode="novels"] :is(header.asura-site-header, body > nav) {
            background: var(--yellow) !important; border-bottom: 4px double var(--bd) !important; box-shadow: 0 6px 0 var(--lime) !important;
        }
        html[data-md-mode="novels"] :is(main, body) h2:not(#md-np *):not(#cw-comments *):not(#nx) {
            background: none !important; display: block; text-transform: none !important; letter-spacing: 0;
            border-left: 12px solid var(--bd); padding: 2px 0 2px 12px !important; font-style: italic; font-weight: 800 !important;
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
        }
        html[data-md-nr] [data-md-nanc][data-md-nanc] { background: transparent !important; background-image: none !important; box-shadow: none !important; }
        html[data-md-nr] [data-md-ntext][data-md-ntext][data-md-ntext] {
            max-width: min(var(--nr-w), 100%) !important; width: 100% !important; margin-inline: auto !important;
            font-family: var(--nr-ff) !important; font-size: var(--nr-fs) !important; line-height: var(--nr-lh) !important;
            letter-spacing: var(--nr-ls) !important; text-align: var(--nr-ta) !important; color: var(--nr-fg) !important;
            -webkit-user-select: text !important; user-select: text !important; -webkit-touch-callout: default !important;
            background: transparent !important; border: 0 !important; box-shadow: none !important;
            hyphens: auto; -webkit-hyphens: auto; overflow-wrap: anywhere;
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
            #md-dock { flex-wrap: nowrap !important; gap: 3px !important; padding: 5px !important; left: 8px !important; right: 8px !important; transform: none !important; max-width: none !important; justify-content: space-between; bottom: calc(8px + env(safe-area-inset-bottom)) !important; }
            #md-dock.hide { transform: translateY(calc(100% + 28px)) !important; }
            #md-dock button { height: 38px !important; min-width: 0 !important; flex: 1 1 0; padding: 0 2px !important; }
            #md-dock .md-sep { display: none !important; }
            #md-dock .md-lbl { display: none !important; }
            #md-dock .md-dl { min-width: 0 !important; }
            #md-dock .md-zoom { font-size: 11px !important; flex: 1.4 1 0 !important; }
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
            background: #0b0813;
            box-sizing: border-box;
            padding: clamp(24px, 4vw, 44px);
            gap: 24px;
        }
        #md-hero .md-hero-bg {
            position: absolute;
            inset: -20px;
            background-size: cover;
            background-position: center 25%;
            filter: blur(16px) brightness(0.32) saturate(1.2);
            transform: scale(1.08);
            pointer-events: none;
            transition: opacity .35s ease;
        }
        #md-hero::after {
            content: "";
            position: absolute;
            inset: 0;
            background: linear-gradient(to top, rgba(0,0,0,.75) 0%, rgba(0,0,0,.2) 60%, transparent 100%),
                        linear-gradient(to right, rgba(0,0,0,.85) 0%, rgba(0,0,0,.4) 55%, transparent 100%);
            pointer-events: none;
        }
        #md-hero .md-hero-body {
            position: relative !important;
            z-index: 2 !important;
            max-width: min(580px, calc(100% - 470px)) !important;
            color: #fff !important;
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
            color: #fff !important;
            font: 900 clamp(20px, 3.2vw, 36px)/1.2 'DM Sans', sans-serif !important;
            text-transform: none !important;
            text-shadow: 2px 2px 0 #000 !important;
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
            color: #fff !important;
        }
        #md-hero .md-hero-views {
            display: inline-flex !important;
            align-items: center !important;
            gap: 5px !important;
            padding: 4px 10px !important;
            background: rgba(0, 0, 0, 0.55) !important;
            border: 1.5px solid rgba(255, 255, 255, 0.35) !important;
            border-radius: 999px !important;
            color: #fff !important;
            font-size: 11.5px !important;
            backdrop-filter: blur(4px) !important;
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
            margin: 0 !important;
            padding: 4px 2px 8px !important;
            overflow-x: auto !important;
            overflow-y: hidden !important;
            scrollbar-width: none !important;
            -webkit-overflow-scrolling: touch !important;
            max-width: 100% !important;
            position: relative !important;
            z-index: 4 !important;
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
        #md-hero:hover .md-thumb-fill {
            animation-duration: 55s !important;
        }
        @keyframes mdProgressFall {
            0% { height: 0%; }
            100% { height: 100%; }
        }

        /* Tilted book card on the right, scaled up and clipped under the hero bottom edge */
        #md-hero .md-hero-card {
            position: absolute;
            z-index: 3;
            right: 150px;
            bottom: -75px;
            width: 320px;
            aspect-ratio: 2 / 3;
            border: var(--bw) solid #000;
            border-radius: 14px;
            box-shadow: 10px 10px 0 #000;
            overflow: hidden;
            transform: rotate(6.5deg);
            transform-origin: bottom center;
            transition: transform .25s cubic-bezier(.2, 1.2, .4, 1), box-shadow .25s ease;
            background: #111;
            display: block;
            text-decoration: none !important;
        }
        #md-hero .md-hero-card:hover {
            transform: rotate(3deg) translateY(-8px) scale(1.02);
            box-shadow: 14px 14px 0 #000;
        }
        #md-hero .md-hero-card img {
            display: block;
            width: 100%;
            height: 100%;
            object-fit: cover;
            object-position: center;
            transition: opacity .25s ease;
        }

        @media (max-width: 1240px) {
            #md-hero .md-hero-card {
                right: clamp(24px, 5vw, 100px);
                width: clamp(240px, 24vw, 300px);
                bottom: -65px;
            }
            #md-hero .md-hero-body { max-width: min(560px, 56%); }
        }
        @media (max-width: 768px) {
            #md-hero { flex-direction: column; align-items: flex-start; padding: 22px 18px; min-height: 0; }
            #md-hero .md-hero-body { max-width: 100%; min-height: 0 !important; }
            #md-hero .md-hero-card { display: none; }
            #md-hero .md-hero-thumb { flex: 0 0 38px; width: 38px; height: 56px; }
        }
        html[data-md-page="list"] body > :not(nav) .main-width > h1.section-title a, html[data-md-page="list"] .main-width > .section-title { font-weight: 900; letter-spacing: .02em; }
        /* home carousels: Netflix-style rows */
        html[data-md-page="list"] [data-md="rail"] { cursor: grab; scroll-behavior: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
        html[data-md-page="list"] [data-md="rail"]::-webkit-scrollbar { display: none; }
        html[data-md-page="list"] [data-md="rail"][data-md-dragging] { cursor: grabbing; }
        html[data-md-page="list"] [data-md="rail"][data-md-dragging] a { pointer-events: none; }
    `;
    const cssAsura = `
        :root {
            --ink: #111; --bg: #f5f2ea; --card: #fff; --grid: rgba(0,0,0,.045);
            --yellow: #ffdc58; --pink: #ff6b6b; --blue: #88aaee; --lime: #a3e635; --mint: #e3f6ec; --cream: #fffbeb;
            --muted: #555; --rail: #111; --bd: var(--ink); --card-a: rgba(255,255,255,.97); --ink-bg: var(--ink); --on-ink: #fff; --novel-ac: #b8a4ff; --amber: #92400e; --green: #047857; --hair: rgba(17,17,17,.18); --page-bg: var(--bg);
            --bw: 2px; --r: 10px; --gap: 16px;
            --sh: 4px 4px 0 var(--bd);
            --sh-hover: 6px 6px 0 var(--bd);
            --sh-sm: 2px 2px 0 var(--bd);
            --maxw: 1280px;
            --col: min(var(--maxw), calc(100% - 48px));
            --md-zoom: 1;
            --md-base: 720px;
            --violet: #6d28d9;
            --soft: #efe9d8;
            color-scheme: light;
        }

        /* ---------- chapter select mode ---------- */
        html[data-md-page="overview"] #md-sel-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 10px; }
        html[data-md-page="overview"] #md-sel-bar button {
            padding: 6px 12px !important; cursor: pointer; background: var(--card) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd); border-radius: 8px; box-shadow: var(--sh-sm);
            font: 800 12px 'DM Sans', sans-serif; letter-spacing: .04em; text-transform: uppercase; transition: transform .1s, box-shadow .1s;
        }
        html[data-md-page="overview"] #md-sel-bar button:hover { background: var(--yellow) !important; transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--bd); }
        html[data-md-page="overview"] #md-sel-bar button[aria-pressed="true"] { background: var(--ink-bg) !important; color: var(--on-ink) !important; }
        html[data-md-page="overview"] #md-sel-bar .md-sel-dl { background: var(--lime) !important; }
        html[data-md-page="overview"] #md-sel-bar .md-sel-dl[data-state="busy"] { --p: 0%; background: linear-gradient(90deg, var(--lime) var(--p), var(--card) var(--p)) !important; }
        html[data-md-page="overview"] #md-sel-bar .md-sel-count { font: 800 12px 'JetBrains Mono', monospace; color: var(--muted); padding: 0 4px; }
        html[data-md-page="overview"] #md-sel-bar [hidden] { display: none !important; }

        /* ---------- Back to top ---------- */
        #md-top, #scroll-top-btn {
            position: fixed; z-index: 95; right: 28px; bottom: 28px;
            width: 46px; height: 46px; padding: 0;
            background: var(--yellow) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 999px !important;
            box-shadow: var(--sh) !important;
            font: 900 20px/1 system-ui, sans-serif !important; cursor: pointer;
            display: inline-flex; align-items: center; justify-content: center;
            opacity: 0; pointer-events: none; transform: translateY(10px);
            transition: opacity .18s ease, transform .18s ease, background .1s, box-shadow .1s;
        }
        #md-top.show, #scroll-top-btn.show { opacity: 1; pointer-events: auto; transform: translateY(0); }
        #md-top:hover, #scroll-top-btn:hover { background: var(--card) !important; transform: translate(-1px, -1px); box-shadow: var(--sh-hover) !important; }
` + `
        ${A} { --md-base: 720px; --violet: #6d28d9; --soft: #efe9d8; }
        ${AC}:not([data-md-bg]) { --page-bg: #000; }
        ${A} html, html${A.slice(4)} { background: var(--page-bg) !important; scroll-behavior: smooth; }
        ${A} body.min-h-screen, ${A} body {
            background:
                linear-gradient(to right, var(--grid) 1px, transparent 1px) 0 0 / 32px 32px,
                linear-gradient(to bottom, var(--grid) 1px, transparent 1px) 0 0 / 32px 32px,
                var(--page-bg) !important;
            color: var(--ink) !important; font-family: 'DM Sans', system-ui, sans-serif !important;
        }
        ${A} ::selection { background: var(--yellow); color: var(--ink); }
        ${A} a { text-decoration: none !important; }
        ${A} :focus-visible { outline: 3px solid var(--ink) !important; outline-offset: 2px !important; }
        ${A} #md-top { display: none !important; }

        /* --- account / novels / premium / promo clutter --- */
        ${A} :is(
            astro-island[component-url*="UserMenu"], astro-island[component-url*="NotificationBell"], astro-island[component-url*="UpgradeButton"],
            astro-island[component-url*="MobileModeToggle"], astro-island[component-url*="Banner"], astro-island[component-url*="OnboardingModal"],
            astro-island[component-url*="GuildInviteModal"], astro-island[component-url*="RatingButton"], astro-island[component-url*="BookmarkButton"],
            astro-island[component-url*="ReportSeriesDataButton"], astro-island[component-url*="SiteReportButton"],
            a[href^="/register"], a[href^="/login"], a[href*="/bookmarks"], [data-content-bookmarks-link],
            [data-content-mode-link], astro-island[component-url*="Announcement"], astro-island[component-url*="Promo"],
            astro-island[component-url*="Subscri"], astro-island[component-url*="Mythic"],
            a[href*="discord"], a[href*="reddit"], a[href*="toraka"], .toraka-badge, div:has(> .toraka-badge),
            footer div:has(> a[href*="reddit"]), a[href*="announcement" i], a[href*="ebook" i], a[href*="/premium"], a[href*="/subscri"],
            a[href*="/pricing"], a[href*="/upgrade"], a[href*="/membership"], #footer-report-issue,
            div:has(> #comment-composer),
            #comments-section :is(button[title="More"], button[class*="hover:text-[#913FE2]"],
                [id^="comment-"] div[class*="gap-4"][class*="mt-2"][class*="text-xs"])
        ) { display: none !important; }

        /* --- surfaces: dark -> paper / cards --- */
        ${A} :is([class~="bg-black"], [class*="bg-[#13111A]" i]):not(body):not(html) { background: var(--bg) !important; }
        ${A} :is([class*="bg-[#1D1B22]" i], [class*="bg-[#1C1924]" i], [class*="bg-zinc-9"], [class*="bg-zinc-8"], [class*="bg-[#1e1830]" i]):not(.asura-site-header):not([class*="/20"]) {
            background: var(--card) !important; background-image: none !important;
            border: var(--bw) solid var(--bd) !important; border-radius: var(--r) !important; box-shadow: var(--sh-sm) !important;
        }
        ${A} :is(section, article):is([class*="bg-[#1D1B22]" i], [class*="bg-[#1C1924]" i]) { box-shadow: var(--sh) !important; }
        ${A} :is([class*="bg-white/5"], [class*="bg-white/10"], [class*="bg-white/[0"], [class*="bg-zinc-700"], [class*="bg-[#222222]" i]):not(.asura-site-header *) { background: var(--soft) !important; }
        ${A} [class*="bg-[#913FE2]"]:not([class*="bg-[#913FE2]/"]):not(.asura-site-header) {
            background: var(--lime) !important; border: var(--bw) solid var(--bd) !important; box-shadow: var(--sh-sm) !important;
        }
        ${A} [class*="bg-[#913FE2]/"] { background: var(--yellow) !important; }
        ${A} [class*="bg-[linear-gradient"] { background: var(--ink) !important; height: 2px !important; opacity: .15; }
        ${A} [class*="border-white"], ${A} [class*="border-zinc"], ${A} [class*="border-[#312f40]" i] { border-color: var(--bd) !important; }
        ${A} [class*="divide-"] > :not(:first-child) { border-color: var(--hair) !important; }
        ${A} :is(input, textarea, select) {
            background: var(--card) !important; color: var(--ink) !important; border: var(--bw) solid var(--bd) !important; border-radius: 8px !important;
        }
        ${A} ::placeholder { color: var(--muted) !important; opacity: 1; }
        ${A} label input:not([type="checkbox"]):not([type="radio"]) { border: 0 !important; box-shadow: none !important; background: transparent !important; }

        /* --- text --- */
        ${A} :is([class*="text-white"], [class*="text-zinc-"], [class*="text-gray-"], [class*="text-neutral-"], [class*="text-slate-"], [class*="text-[#999]"], [class*="text-[#fff" i]):not(:is([class*="bg-black/"], [class*="from-black"], [class~="bg-[#111]"]) *):not([class*="bg-black/"]) { color: var(--ink) !important; }
        ${A} :is([class*="text-white/"], [class*="text-zinc-4"], [class*="text-zinc-5"], [class*="text-[#999]"]):not(:is([class*="bg-black/"], [class*="from-black"]) *) { color: var(--muted) !important; }
        ${A} :is([class~="text-[#913FE2]"], [class~="text-[#A78BFA]"], [class*="text-violet-"], [class*="text-purple-"]):not(:is([class*="bg-black/"], [class*="from-black"]) *) { color: var(--violet) !important; }
        ${A} [class*="text-emerald-"], ${A} [class*="text-green-"] { color: var(--green) !important; }
        ${A} [class*="bg-clip-text"] { -webkit-text-fill-color: currentcolor !important; background: none !important; color: var(--ink) !important; }
        ${A} :is([class*="bg-black/"], [class*="from-black"]) :is([class*="text-white"], h3, span) { color: #fff !important; }

        /* --- header --- */
        ${A} header.asura-site-header { background: var(--yellow) !important; border-bottom: 3px solid var(--bd) !important; box-shadow: none !important; }
        ${A} header.asura-site-header :is(a, button) { font-weight: 800 !important; }
        ${A} header.asura-site-header nav a:hover, ${A} header.asura-site-header #resources-btn:hover { background: var(--card) !important; box-shadow: var(--sh-sm); }
        ${A} header.asura-site-header astro-island[component-url*="SearchBar"] button {
            background: var(--card) !important; border: var(--bw) solid var(--bd) !important; border-radius: 8px !important; box-shadow: var(--sh-sm) !important;
        }
        ${A} header.asura-site-header kbd { background: var(--soft) !important; color: var(--ink) !important; border: 1px solid var(--bd); }
        ${A} #resources-menu { background: var(--card) !important; border: var(--bw) solid var(--bd) !important; box-shadow: var(--sh) !important; border-radius: 10px !important; }
        ${A} footer > div { background: var(--card) !important; border-top: 3px solid var(--bd) !important; }
        ${A} footer .bg-clip-text { color: var(--ink) !important; }

        /* --- buttons / chips --- */
        ${A} :is(main, footer) a[class*="px-3"][class*="py-1"]:not([class*="bg-"]) { border: 1.5px solid var(--bd); border-radius: 8px; }
        ${A} a[href^="/browse?genres"] { background: var(--blue) !important; color: var(--ink) !important; border: var(--bw) solid var(--bd) !important; border-radius: 999px !important; font-weight: 800 !important; }
        ${A} a:is([data-continue-link], [class*="bg-[#E8E8E8]" i]) { background: var(--pink) !important; color: var(--ink) !important; border: var(--bw) solid var(--bd) !important; box-shadow: var(--sh-sm) !important; font-weight: 800 !important; }
        ${A} :is(h1, h2, h3) { color: var(--ink); }

        /* --- home --- */
        ${A}:is([data-md-page="list"], [data-md-page="nlist"]) main section h2 { background: linear-gradient(transparent 62%, var(--yellow) 62%); display: inline-block; padding: 0 6px; text-transform: uppercase; font-weight: 900 !important; }
        ${A}[data-md-page="list"] .hero-section-embla { background: var(--bg) !important; border-bottom: 3px solid var(--bd); }
        ${A}[data-md-page="list"] .hero-section-embla > img, ${A}[data-md-page="list"] .hero-section-embla > [class*="backdrop-blur"], ${A}[data-md-page="list"] .hero-section-embla > [class*="bg-gradient"] { display: none !important; }
        ${A} .embla-hero__slide a, ${A} .embla-trending__slide a > div:first-child { border: var(--bw) solid var(--bd) !important; border-radius: 10px !important; box-shadow: var(--sh-sm) !important; overflow: hidden; }

        /* --- series page --- */
        ${AO} main > .relative > .absolute { display: none !important; }
        ${AO} #description-text { color: var(--ink) !important; }
        ${AO} [class*="max-h-[500px]"] { max-height: 640px !important; }
        ${AO} a[href*="/chapter/"][class*="group"] { border-bottom: 1.5px solid var(--hair); }
        ${AO} a[href*="/chapter/"][class*="group"]:hover { background: var(--yellow) !important; }
        ${AO} #desktop-cover-container, ${AO} #mobile-cover-container { border: var(--bw) solid var(--bd) !important; box-shadow: var(--sh) !important; border-radius: var(--r) !important; }
        ${AO} a[href*="/chapter/"][class*="group"] { background: var(--card) !important; }
        ${A} [data-md-hide] { display: none !important; }
        ${A} [data-series-download] {
            background: var(--lime) !important; background-image: none !important; color: var(--ink) !important; font-weight: 800 !important;
            border: var(--bw) solid var(--bd) !important; box-shadow: var(--sh-sm) !important;
        }
        ${A} [data-series-download] :is(.absolute, [class*="uppercase"]) { display: none !important; }
        ${A} :is([class*="text-amber-"]):not(:is([class*="bg-black/"], [class*="from-black"]) *) { color: var(--amber) !important; }
        ${A} a[class*="from-amber-400"] { background: var(--cream) !important; background-image: none !important; }

        /* --- remaining dark panels (browse, ranking, guilds, promo cards) --- */
        ${A} :is([class*="bg-[#1f1a2e]" i], [class*="bg-[#1a1721]" i], [class*="bg-[#2b2931]" i], [class*="bg-[#24212B]" i], [class*="bg-[#2a1f3d]" i],
                 [class*="bg-gradient-to-"][class*="from-[#1" i], [class*="bg-gradient-to-"][class*="from-[#2" i], .podium-card, .leaderboard-list):not(.asura-site-header):not([class*="absolute"]):not([class*="inset-0"]) {
            background: var(--card) !important; background-image: none !important;
            border: var(--bw) solid var(--bd) !important; border-radius: var(--r) !important; box-shadow: var(--sh-sm) !important;
        }
        ${A} :is(.leaderboard-list, .podium-card) :is(div, a, span, p, h3)[class*="bg-"]:not([class*="bg-black"]):not([class*="rounded-full"]) { background-color: transparent !important; }
        ${A} [class*="absolute"][class*="inset-0"][class*="bg-gradient"]:is([class*="from-[#1" i], [class*="via-[#1" i], [class*="to-[#13111A" i]) { background: none !important; }
        ${A} .podium-card * { text-shadow: none !important; }
        ${A} .podium-card :is([class*="text-"], span, p, h3) { color: var(--ink); }
        ${A}[data-md-mode="comics"] :is(main, footer) a[href^="/novels/"], ${A}[data-md-mode="comics"] div:has(> a[href^="/novels/"]):not(:has(a[href^="/comics"])):not(:has(img)) { display: none !important; }
        ${A}[data-md-mode="comics"] .mt-4:has(> a.group[href^="/novels/"]) { display: none !important; }
        ${A} .profile-card { background: var(--card) !important; background-image: none !important; border: var(--bw) solid var(--bd) !important; box-shadow: var(--sh) !important; border-radius: 12px !important; }
        ${A} :is(.pc-ornament, .pc-banner-fade) { display: none !important; }
        ${AO} [data-md-select] a[href*="/chapter/"] { position: relative; padding-left: 46px !important; cursor: pointer; user-select: none; }
        ${AO} [data-md-select] a[href*="/chapter/"]::before {
            content: ""; position: absolute; left: 16px; top: 50%; width: 16px; height: 16px; margin-top: -8px; z-index: 1;
            background: var(--card); border: 2px solid var(--bd); border-radius: 3px; box-sizing: border-box;
        }
        ${AO} [data-md-select] a[href*="/chapter/"].md-sel { background: var(--yellow) !important; }
        ${AO} [data-md-select] a[href*="/chapter/"].md-sel::before { content: "\\2713"; background: var(--ink-bg); color: var(--on-ink); font: 900 12px/12px sans-serif; text-align: center; }
        ${AO} #cover-viewer { background: rgba(17,17,17,.9) !important; }

        /* --- reader --- */
        ${AC} .min-h-screen { background: transparent !important; }
        ${AC} div:has(> div[data-page]) {
            max-width: calc(var(--md-base) * var(--md-zoom)) !important; width: 100% !important; margin-inline: auto !important;
            border-inline: var(--bw) solid var(--rail);
        }
        ${AC} [data-page] img { display: block; width: 100%; min-height: 120px; background: var(--soft); }
        ${AC} div.fixed.bottom-0 { display: none !important; }
        ${AC} div.fixed.top-0 { background: var(--card) !important; border-bottom: 3px solid var(--bd) !important; }
        ${AC} #comments-section, ${AC} .max-w-\\[1285px\\] { max-width: min(900px, calc(100% - 24px)) !important; margin-inline: auto !important; }
        ${AC} #md-dock .md-lbl { display: inline; }
        ${A} #md-toast { bottom: 84px; }

        @media (max-width: 760px) {
            ${AC} div:has(> div[data-page]) { max-width: 100% !important; }
            #md-dock { gap: 3px; padding: 5px; bottom: calc(10px + env(safe-area-inset-bottom)); }
            #md-dock button { padding: 0 6px !important; }
            #md-dock .md-lbl { display: none !important; }
        }
        ` + sharedCss;
    const extraCss = `
        /* DemonicScans home ad banner + ad slots */
        html:not([data-md-site="asura"]) :is(.ds-ad-space, .main-width:has(> .ds-ad-space), ins[class^="eas"], ins[data-zoneid]) { display: none !important; }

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

        /* short comments */
        #cw-comments .cw-comment[data-mdx-hide] { display: none !important; }
        #cw-comments .cw-comment[data-mdx-main] > .comment-main { display: none !important; }

        /* reader: header auto-hide */
        html:is([data-md-page="chapter"], [data-md-page="nchapter"]) :is(body > nav, body > header, header.asura-site-header) { transition: transform .25s ease !important; }
        html:is([data-md-page="chapter"], [data-md-page="nchapter"])[data-md-navhide] :is(body > nav, body > header, header.asura-site-header) {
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
            --bg: #0f1722; --page-bg: #0f1722; --card: #162338; --cream: #1b2b44; --soft: #233450; --grid: rgba(255,255,255,.03);
            --yellow: #3a2f8c; --lime: #17766a; --blue: #1f5c86; --pink: #8f3050; --novel-ac: #3a2f8c;
        }
        html[data-md-theme="dark"][data-md-page="chapter"][data-md-bg="dark"] { --page-bg: #1b1430; --rail: #000; }
        html[data-md-theme="dark"] ::selection { background: #7c5cff; color: #fff; }
        html[data-md-theme="dark"] #cw-comments .cw-comment:is([data-viewer], [data-mine], [data-own], .mine, .own, .is-mine, .is-own, .is-me, .viewer, .md-mine) {
            background: #000 !important; --card: #000 !important; --panel: #000 !important;
        }
        html[data-md-theme="dark"] #cw-comments#cw-comments {
            --ink: #ece8ff !important; --muted: #a9a0d0 !important; --page: #241b3d !important; --panel: #241b3d !important;
            --raised: #2f2354 !important; --line: #000 !important; color-scheme: dark !important;
        }
        /* the wordmark PNG is white: only flip it black on light surfaces */
        html[data-md-theme="dark"] :is(nav, #menu, #footer-container) img[src*="title"] { filter: none !important; }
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
        html[data-md-site="asura"] a[href^="/browse?genres"] {
            display: inline-block; margin: 0 3px 3px 0; padding: 0 8px !important; line-height: 1.55 !important; font-size: 11px !important;
        }
        html[data-md-site="asura"] .pinned-glow { background: var(--cream) !important; background-image: none !important; box-shadow: none !important; }
        html[data-md-site="asura"] .pinned-glow::before, html[data-md-site="asura"] .pinned-glow::after { display: none !important; }
        html[data-md-site="asura"] a[class*="aspect-[500/680]"] :is(span, h3) { color: #fff !important; -webkit-text-fill-color: #fff !important; }
        html[data-md-site="asura"] a[class*="aspect-[500/680]"] b { color: #c4b5fd !important; }
        html[data-md-site="asura"] header.asura-site-header astro-island[component-url*="SearchBar"] button { height: 40px !important; }

        /* ===== dark mode switch (header, top right) ===== */
        #md-theme {
            position: relative; flex: 0 0 auto; display: inline-flex !important; align-items: center; justify-content: center;
            width: 40px; height: 40px; margin: 0 0 0 10px !important; padding: 0 !important; overflow: hidden;
            background: var(--card) !important; color: var(--ink) !important;
            border: var(--bw) solid var(--bd) !important; border-radius: 50% !important; box-shadow: var(--sh-sm) !important;
            cursor: pointer; transition: transform .1s, box-shadow .1s, background .15s !important;
        }
        #md-theme:hover { background: var(--yellow) !important; transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--bd) !important; }
        #md-theme svg { width: 20px; height: 20px; color: var(--ink) !important; }
        #md-theme .md-th-sun svg { color: var(--amber) !important; }
        #md-theme .md-th-moon svg { color: var(--violet) !important; }
        #md-theme :is(.md-th-i, .md-th-knob) { display: grid; place-items: center; }
        #md-theme :is(.md-th-i, .md-th-knob) > span { grid-area: 1 / 1; display: grid; place-items: center; transition: transform .3s ease, opacity .2s ease; }
        #md-theme .md-th-moon { opacity: 0; transform: rotate(-70deg) scale(.4); }
        html[data-md-theme="dark"] #md-theme .md-th-moon { opacity: 1; transform: none; }
        html[data-md-theme="dark"] #md-theme .md-th-sun { opacity: 0; transform: rotate(70deg) scale(.4); }
        #md-theme .md-th-sw { display: none; }
        body > #md-theme { position: fixed; top: 10px; right: 14px; z-index: 101; margin: 0 !important; }   /* only if no header was found */
        @media (max-width: 760px) {
            /* phones: a sliding pill switch instead of the round button */
            #md-theme { width: 58px; height: 32px; margin-left: 8px !important; border-radius: 999px !important; justify-content: flex-start; }
            #md-theme:hover { transform: none; }
            #md-theme .md-th-i { display: none; }
            #md-theme .md-th-sw { display: block; position: relative; width: 100%; height: 100%; background: var(--cream); }
            #md-theme .md-th-knob {
                position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; box-sizing: border-box; border-radius: 50%;
                background: var(--yellow); border: var(--bw) solid var(--bd);
                transition: transform .25s cubic-bezier(.3, 1.4, .5, 1), background .2s;
            }
            html[data-md-theme="dark"] #md-theme .md-th-knob { transform: translateX(26px); background: var(--blue); }
            #md-theme .md-th-knob svg { width: 12px; height: 12px; }
        }
    `;

    function injectStyles() {
        let style = document.getElementById('neobrutalism-asura-css');
        if (!style) {
            style = document.createElement('style');
            style.id = 'neobrutalism-asura-css';
            style.textContent = (cssAsura + extraCss).replace(/#cw-comments(?![\w-])/g, '#cw-comments#cw-comments');
            (document.head || root).appendChild(style);
        }
        const mine = document.getElementById('neobrutalism-asura-css');
        if (mine && mine.parentNode && mine.parentNode.lastElementChild !== mine) mine.parentNode.appendChild(mine);
    }

    const SEL_ASURA = {
        host: () => $('astro-island[component-url*="ChapterListReact"]'),
        links: host => $$('a[href*="/chapter/"]', host).filter(a => !a.hasAttribute('data-md-locked')),
        label: a => {
            const m = (a.getAttribute('href') || '').match(/\/chapter\/([\d.]+)/);
            return m ? 'Chapter ' + m[1] : a.textContent.replace(/\s+/g, ' ').trim();
        },
        series: doc => String((asuraReaderProps(doc) || {}).seriesName || ($('h1', doc) || {}).textContent || document.title).trim(),
        pages: (doc, url) => {
            const c = asuraChapterContext(doc, url);
            if (c && c.srcs.length) return c.srcs.map(u => new URL(u, url).href);
            return $$('img[data-page-index]', doc).map(i => i.getAttribute('src')).filter(Boolean).map(u => new URL(u, url).href);
        },
        framePages: doc => $$('img[data-page-index]', doc),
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
        let job = null, anchorHref = null, lastFail = '', curFmt = 'zip';

        const refresh = () => {
            const all = links(), n = all.filter(isSel).length;
            updateText(count, job ? '' : lastFail || n + ' of ' + all.length + ' selected');
            pdfBtn.disabled = !n || !!job;
            updateText(pdfBtn, n ? `Download ${n} .pdf` : 'Download .pdf');
            if (!job) {
                dl.disabled = !n;
                dl.dataset.state = '';
                dl.style.removeProperty('--p');
                updateText(dl, n ? `Download ${n} .zip` : 'Download .zip');
            }
        };
        const setMode = on => {
            tog.setAttribute('aria-pressed', String(on));
            tog.textContent = on ? 'Done' : 'Select';
            tools.hidden = !on;
            anchorHref = null;
            lastFail = '';
            if (on) list.setAttribute('data-md-select', ''); else { list.removeAttribute('data-md-select'); picked.clear(); sync(); }
            refresh();
        };

        bar.addEventListener('click', e => {
            const b = e.target.closest('button[data-s]');
            if (!b || b.disabled && b.dataset.s !== 'dl') return;
            const act = b.dataset.s;
            if (act === 'toggle') { if (job) return;  setMode(!list.hasAttribute('data-md-select')); }
            else if (act === 'all' || act === 'inv') {
                lastFail = '';
                links().forEach(a => setSel(a, act === 'all' || !isSel(a)));
                refresh();
            }
            else if (act === 'dl') {
                if (job) cancelDownload(job);
                else download('zip');
            }
            else if (act === 'pdf') { if (!job) download('pdf'); }

        });

        list.addEventListener('click', e => {
            if (!list.hasAttribute('data-md-select')) return;
            const a = e.target.closest('a');
            const all = links(), i = all.indexOf(a);
            if (i < 0) return;
            e.preventDefault(); e.stopPropagation();
            const anchor = e.shiftKey && anchorHref !== null ? all.findIndex(link => key(link) === anchorHref) : -1;
            if (anchor >= 0) {
                const [lo, hi] = [Math.min(i, anchor), Math.max(i, anchor)], on = !isSel(a);
                for (let k = lo; k <= hi; k++) setSel(all[k], on);
            } else setSel(a, !isSel(a));
            anchorHref = key(a);
            lastFail = '';
            refresh();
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
            const abort = () => ac.abort();
            ctl.aborts.add(abort);
            let doc;
            try {
                const r = await fetch(url, { credentials: 'include', signal: ac.signal });
                if (!r.ok) throw new Error('HTTP ' + r.status);
                doc = new DOMParser().parseFromString(await r.text(), 'text/html');
            } finally { ctl.aborts.delete(abort); }
            return buildCbz(ctxOf(a, doc, url, pagesOf(doc, url)), onProg, ctl, url);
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
        const imgOk = i => i.complete && i.naturalWidth > 0;
        const framePages = doc => A.framePages(doc);

        function openFrame(url, ctl) {
            return new Promise((resolve, reject) => {
                const f = document.createElement('iframe');
                f.name = 'md-bg-frame'; f.src = url; f.setAttribute('aria-hidden', 'true');
                const cleanup = () => { clearTimeout(to); ctl.aborts.delete(abort); };
                const fail = e => { cleanup(); f.remove(); reject(e); };
                const to = setTimeout(() => fail(new Error('page timeout')), 60000);
                const abort = () => fail(new Error('cancelled'));
                ctl.aborts.add(abort);
                f.addEventListener('load', async () => {
                    const t0 = Date.now();
                    try {
                        while (Date.now() - t0 < 25000 && !ctl.cancelled) {
                            const d = f.contentDocument;
                            if (d && framePages(d).length) { cleanup(); resolve(f); return; }
                            await sleep(300);
                        }
                    } catch (e) { return fail(new Error('frame blocked')); }
                    if (!ctl.cancelled) fail(new Error('no pages found'));
                }, { once: true });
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

        function chapterViaFrame(a, job, status, onFrac) {
            const url = new URL(a.getAttribute('href'), location.href).href;
            return withChapterDownload(job, url, async ctl => {
                status('opening page');
                const f = await openFrame(url, ctl);
                const jobs = [];
                let failure, finished = 0;
                try {
                    const win = f.contentWindow, doc = f.contentDocument;
                    const n = framePages(doc).length, datas = new Array(n), srcs = new Array(n);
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
                        if (ctl.cancelled) break;
                        srcs[i] = img.currentSrc || img.src;
                        status(`downloading · page ${i + 1}/${n}`);
                        // grab it while the next page is scrolled into view
                        jobs.push((async () => {
                            try { datas[i] = await fetchPage(srcs[i], ctl); }
                            catch (e) {
                                if (ctl.cancelled) return;
                                datas[i] = await canvasBytes(img);
                                if (!datas[i]) throw e;
                            }
                            if (!ctl.cancelled) onFrac(++finished / n);
                        })().catch(error => {
                            failure ??= error;
                            cancelDownload(ctl);
                        }));
                        if (jobs.length >= 4) await jobs.shift();
                        await sleep(120);
                    }
                    await Promise.all(jobs);
                    if (failure) throw failure;
                    if (ctl.cancelled) throw new Error('cancelled');
                    return packCbz(ctxOf(a, doc, url, srcs), datas, srcs);
                } finally {
                    cancelDownload(ctl);
                    f.remove();
                    await Promise.all(jobs);
                }
            });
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
            lastFail = '';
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
                    st.cancel.onclick = () => cancelDownload(ctl);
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
                    if (ctl.cancelled) { toast('Download cancelled'); return; }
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
        // stat rows with nothing in them (e.g. "Alternatives")
        $$('#manga-info-stats > div', box).forEach(row => {
            const val = row.children[1];
            if (!val) return;
            if (!val.textContent.replace(/[\s\u00a0]/g, '')) row.remove();
            else val.textContent = val.textContent.replace(/^[\s\u00a0]+/, '').trim();
        });
        if (CONFIG.hideAccountUi) $$('#bookmark, #rate-container, #rate-active', box).forEach(e => e.remove());
        try { setupShowMore(box); } catch (e) { console.warn('[MD] more', e); }
        try { setupSelect(box, SEL_DEMONIC); } catch (e) { console.warn('[MD] select', e); }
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
        sun: SVG('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
        moon: SVG('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
    };

    const reader = { zoom: 1, bg: 'paper', dock: null, dl: null };
    const BGS = ['paper', 'dark', 'black'];

    // Asura is an Astro site: component data (pages, series, neighbours) sits in the island's `props` attribute
    function astroProps(el) {
        try {
            const dec = v => {
                if (!Array.isArray(v)) return v;
                const [t, x] = v;
                if (t === 1) return x.map(dec);
                if (t === 0 && x && typeof x === 'object' && !Array.isArray(x)) { const o = {}; for (const k in x) o[k] = dec(x[k]); return o; }
                return x;
            };
            const raw = JSON.parse(el.getAttribute('props')), out = {};
            for (const k in raw) out[k] = dec(raw[k]);
            return out;
        } catch (e) { return null; }
    }
    const asuraReaderProps = (doc = document) => {
        const el = doc.querySelector('astro-island[component-url*="ChapterReader"]');
        return el ? astroProps(el) : null;
    };
    function asuraChapterContext(doc = document, url = location.href) {
        const p = asuraReaderProps(doc);
        if (!p) return null;
        const base = '/comics/' + p.seriesSlug + '/chapter/';
        return {
            series: String(p.seriesName || document.title), label: 'Chapter ' + p.chapterNumber, num: String(p.chapterNumber),
            prev: p.prevChapter ? base + p.prevChapter.number : null,
            next: p.nextChapter ? base + p.nextChapter.number : null,
            seriesUrl: '/comics/' + p.seriesSlug, url,
            srcs: (p.pages || []).map(x => x.url).filter(Boolean),
        };
    }

    function chapterContext() {
        if (IS_ASURA) {
            const c = asuraChapterContext();
            if (c && c.srcs.length) return c;
            return { series: document.title, label: '', num: '', prev: null, next: null, seriesUrl: '/', srcs: pageImages().map(i => i.currentSrc || i.src) };
        }
        const sel = $('.chapters-nav select');
        const opts = sel ? [...sel.options] : [];
        const i = Math.max(0, opts.findIndex(o => o.selected));
        const series = ($('.chapter-info h1 a') || $('.chapter-info h1') || {}).textContent || document.title;
        const label = ($('.chapter-info h2') || {}).textContent || (opts[i] ? opts[i].textContent : '');
        const num = ((label.match(/[\d]+(?:\.\d+)?/) || [])[0]) || '';
        return {
            series: series.trim(), label: label.trim(), num,
            prev: opts[i - 1] ? opts[i - 1].value : null,
            next: opts[i + 1] ? opts[i + 1].value : null,
            mangaId: new URLSearchParams(location.search).get('manga'),
        };
    }

    function pageImages() {
        return $$('img[data-page-index]');
        return $$('img.imgholder[alt]').filter(img => !/\/img\//.test(img.getAttribute('src') || ''));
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
        if (eff === 'paper' && !IS_ASURA && root.dataset.mdTheme === 'dark') eff = 'dark';
        if (eff === 'paper' && !IS_ASURA) delete root.dataset.mdBg; else root.dataset.mdBg = eff;
    }
    function applyBg(name) {
        reader.bg = BGS.includes(name) ? name : 'paper';
        store.set('bg', reader.bg);
        paintBg();
    }
    function cycleBg() {
        const dark = !IS_ASURA && root.dataset.mdTheme === 'dark';
        const list = dark ? ['dark', 'black'] : BGS;
        const cur = dark && reader.bg === 'paper' ? 'dark' : reader.bg;
        applyBg(list[(list.indexOf(cur) + 1) % list.length]);
        toast('Background: ' + reader.bg);
    }

    // images are served from two mirrors; swap every page to the other one
    const MIRRORS = [['demoniclibs.com', 'librarydm.com'], ['librarydm.com', 'demoniclibs.com']];
    const swapMirror = url => { for (const [a, b] of MIRRORS) if (url.includes(a)) return url.replace(a, b); return url; };
    function switchMirror() {
        pageImages().forEach(img => { img.src = swapMirror(img.src); });
        toast('Switched image mirror');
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
        const m = url.split('?')[0].match(/\.(webp|jpe?g|png|gif|avif)$/i);
        return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : 'webp';
    }

    const getGM = () =>
        typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
            : (typeof GM !== 'undefined' && GM.xmlHttpRequest ? GM.xmlHttpRequest.bind(GM) : null);

    function cancelDownload(ctl) {
        ctl.cancelled = true;
        ctl.aborts.forEach(abort => abort());
        ctl.aborts.clear();
    }

    async function withChapterDownload(job, referer, run) {
        if (job.cancelled) throw new Error('cancelled');
        const ctl = { cancelled: false, aborts: new Set(), referer };
        const abort = () => cancelDownload(ctl);
        job.aborts.add(abort);
        try { return await run(ctl); }
        finally { job.aborts.delete(abort); }
    }

    // GM_xmlhttpRequest is used because the image CDN does not send CORS headers
    function fetchBuf(url, ctl) {
        let abort;
        return new Promise((resolve, reject) => {
            if (ctl.cancelled) return reject(new Error('cancelled'));
            const gm = getGM();
            if (!gm) {
                const ac = new AbortController();
                abort = () => ac.abort();
                ctl.aborts.add(abort);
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
            if (typeof h?.catch === 'function') h.catch(reject);
            abort = () => {
                try { h?.abort?.(); }
                catch (_) { /* some userscript managers no longer have an active request */ }
                reject(new Error('cancelled'));
            };
            ctl.aborts.add(abort);
        }).finally(() => { if (abort) ctl.aborts.delete(abort); });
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
    async function toJpegPart(u8) {                      // -> { blob, w, h, gray } (blob keeps the bytes off the JS heap)
        const inf = jpegInfo(u8);
        if (inf && (inf.comps === 1 || inf.comps === 3) && inf.w && inf.h) return { blob: new Blob([u8]), w: inf.w, h: inf.h, gray: inf.comps === 1 };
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

    function buildCbz(ctx, onProgress, job, referer = job.referer) {
        return withChapterDownload(job, referer, async ctl => {
            const srcs = ctx.srcs || pageImages().map(i => i.currentSrc || i.src);
            if (!srcs.length) throw new Error('no pages found');
            const total = srcs.length, out = new Array(total);
            let next = 0, done = 0, failure;
            const worker = async () => {
                try {
                    while (next < total && !ctl.cancelled) {
                        const i = next++;
                        out[i] = await fetchPage(srcs[i], ctl);
                        if (!ctl.cancelled) onProgress(++done, total);
                    }
                } catch (error) {
                    failure ??= error;
                    cancelDownload(ctl);
                }
            };
            await Promise.all(Array.from({ length: Math.min(CONFIG.reader.concurrency, total) }, worker));
            if (failure) throw failure;
            if (ctl.cancelled) throw new Error('cancelled');
            return packCbz(ctx, out, srcs);
        });
    }

    function packCbz(ctx, out, srcs) {
        if (ctx.raw) return { raw: true, pages: out, srcs, label: ctx.label || 'Chapter ' + ctx.num, num: ctx.num, series: ctx.series };
        const total = srcs.length;
        const width = Math.max(3, String(total).length);
        const entries = out.map((data, i) => ({ name: String(i + 1).padStart(width, '0') + '.' + sniffExt(data, srcs[i]), data }));
        const info =
            '<?xml version="1.0" encoding="utf-8"?>\n<ComicInfo xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">\n' +
            `  <Title>${xmlEsc(ctx.label || 'Chapter ' + ctx.num)}</Title>\n  <Series>${xmlEsc(ctx.series)}</Series>\n` +
            (ctx.num ? `  <Number>${xmlEsc(ctx.num)}</Number>\n` : '') +
            `  <Web>${xmlEsc(ctx.url || location.href)}</Web>\n  <PageCount>${total}</PageCount>\n  <LanguageISO>en</LanguageISO>\n</ComicInfo>\n`;
        entries.push({ name: 'ComicInfo.xml', data: new TextEncoder().encode(info) });

        // "<Series> - Chapter 012.cbz": Mihon reads the chapter number from the name, and zero-padding keeps files sorted
        const [whole, frac] = (ctx.num || '0').split('.');
        const filename = `${safeName(ctx.series)} - Chapter ${whole.padStart(3, '0')}${frac ? '.' + frac : ''}.cbz`;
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
        if (reader.job) { cancelDownload(reader.job); return; }
        const ctx = chapterContext();
        const ctl = reader.job = { cancelled: false, aborts: new Set() };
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

    function buildDock(ctx) {
        if (reader.dock) return;
        const d = reader.dock = document.createElement('div');
        d.id = 'md-dock';
        const btn = (act, icon, title, label) =>
            `<button type="button" data-act="${act}" title="${title}" aria-label="${title}">${icon}${label ? `<span class="md-lbl">${label}</span>` : ''}</button>`;
        d.innerHTML =
            btn('prev', ICON.prev, 'Previous chapter (←)') + btn('next', ICON.next, 'Next chapter (→)') +
            '<span class="md-sep"></span>' +
            btn('zoom-out', ICON.minus, 'Zoom out (-)') +
            '<button type="button" class="md-zoom" data-act="zoom-reset" title="Reset zoom (0)" aria-label="Reset zoom">100%</button>' +
            btn('zoom-in', ICON.plus, 'Zoom in (+)') +
            '<span class="md-sep"></span>' +
            btn('bg', ICON.bg, 'Background colour (B)') +
            (IS_ASURA ? btn('series', ICON.list, 'Back to the series page') : btn('mirror', ICON.refresh, 'Images not loading? Switch mirror')) +
            '<button type="button" class="md-dl" data-act="download"></button>' +
            btn('top', ICON.up, 'Back to top');
        const srcSel = !IS_ASURA && $('.chapters-nav select');
        if (srcSel && srcSel.options.length > 1) {
            const cs = document.createElement('select');
            cs.className = 'md-chap'; cs.title = 'Jump to chapter'; cs.setAttribute('aria-label', 'Jump to chapter');
            cs.innerHTML = srcSel.innerHTML;
            cs.value = srcSel.value;
            cs.addEventListener('change', () => { if (cs.value) location.href = cs.value; });
            $('[data-act="next"]', d).after(cs);
        }
        document.body.appendChild(d);

        reader.dl = $('.md-dl', d);
        setDl('idle', 'CBZ');
        $('[data-act="prev"]', d).disabled = !ctx.prev;
        $('[data-act="next"]', d).disabled = !ctx.next;

        d.addEventListener('click', e => {
            const b = e.target.closest('button[data-act]');
            if (!b || b.disabled) return;
            switch (b.dataset.act) {
                case 'prev': location.href = ctx.prev; break;
                case 'next': location.href = ctx.next; break;
                case 'zoom-out': stepZoom(-1); break;
                case 'zoom-in': stepZoom(1); break;
                case 'zoom-reset': applyZoom(1); break;
                case 'bg': cycleBg(); break;
                case 'mirror': switchMirror(); break;
                case 'series': location.href = ctx.seriesUrl; break;
                case 'download': toggleDownload(); break;
                case 'top': scrollTo({ top: 0, behavior: 'smooth' }); break;
            }
        });

        // hidden until you tap the page (see readerChrome); stays open while a download is running
        readerChrome(d, () => !!reader.job);

        addEventListener('keydown', e => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const a = document.activeElement;
            if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
            if (e.key === 'ArrowLeft' && ctx.prev) location.href = ctx.prev;       // (DemonicScans already handles →)
            else if (e.key === 'ArrowRight' && IS_ASURA && ctx.next) location.href = ctx.next;
            else if (e.key === '-' || e.key === '_') stepZoom(-1);
            else if (e.key === '+' || e.key === '=') stepZoom(1);
            else if (e.key === '0') applyZoom(1);
            else if (e.key === 'b' || e.key === 'B') cycleBg();
        });
    }

    function setupReader() {
        const ctx = chapterContext();
        if (!reader.init) {
            reader.init = true;
            applyBg(store.get('bg', IS_ASURA ? 'black' : 'paper'));
            applyZoom(store.get('zoom', 1));
        }
        if (!IS_ASURA) navButtons(ctx);
        buildDock(ctx);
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
        b.href = toN ? (IS_ASURA ? '/novels' : '/lastnvupdates.php') : (IS_ASURA ? '/comics' : '/');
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
        if (IS_ASURA) {
            const el = $('astro-island[component-url*="NovelReader"]'), p = el && astroProps(el);
            if (p && p.novelSlug) {
                const nums = (p.chapters || []).map(c => +c.number).sort((a, b) => a - b), i = nums.indexOf(+p.chapterNumber);
                const base = '/novels/' + p.novelSlug + '/chapter/';
                return {
                    series: String(p.novelTitle || document.title), label: 'Chapter ' + p.chapterNumber, title: p.chapterTitle || '',
                    prev: i > 0 ? base + nums[i - 1] : null, next: i >= 0 && i < nums.length - 1 ? base + nums[i + 1] : null,
                    seriesUrl: '/novels/' + p.novelSlug,
                };
            }
            return { series: document.title, label: '', title: '', prev: null, next: null, seriesUrl: '/novels' };
        }
        const c = chapterContext(), a = $('.chapter-info h1 a');
        return { series: c.series, label: c.label, title: c.label, prev: c.prev, next: c.next, seriesUrl: a ? a.href : '/lastnvupdates.php' };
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
        NR_SLIDERS.forEach(([k, , , , , fmt]) => {
            const r = $(`[data-np-r="${k}"]`, p), o = $(`[data-np-o="${k}"]`, p);
            if (r && document.activeElement !== r) r.value = s[k];
            if (o) updateText(o, fmt(s[k]));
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
                case 'reset': nr.s = Object.assign({}, NR_DEF); store.set('nr', nr.s); nrApply(); break;
            }
        });
        document.addEventListener('pointerdown', e => {
            if (p.classList.contains('open') && !e.target.closest('#md-np, #md-dock')) p.classList.remove('open');
        }, true);
    }

    function nrCycleTheme() {
        const keys = Object.keys(NR_THEMES);
        nrSet({ theme: keys[(keys.indexOf(nr.s.theme) + 1) % keys.length] });
        toast('Theme: ' + NR_THEMES[nr.s.theme].name);
    }

    function setupNovelReader() {
        if (!document.body) return;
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
        const d = nr.dock = document.createElement('div');
        d.id = 'md-dock';
        const btn = (act, icon, title, label) => `<button type="button" data-act="${act}" title="${title}" aria-label="${title}">${icon}${label ? `<span class="md-lbl">${label}</span>` : ''}</button>`;
        d.innerHTML =
            btn('prev', ICON.prev, 'Previous chapter (←)') + btn('next', ICON.next, 'Next chapter (→)') + '<span class="md-sep"></span>' +
            btn('smaller', ICON.minus, 'Smaller text ([)') + btn('bigger', ICON.plus, 'Bigger text (])') + btn('panel', ICON.aa, 'Reading settings', 'Aa') +
            btn('theme', ICON.bg, 'Cycle theme (T)') + '<span class="md-sep"></span>' +
            btn('auto', ICON.play, 'Auto-scroll', 'Scroll') + btn('txt', ICON.down, 'Save this chapter as .txt', '.txt') +
            btn('series', ICON.list, 'Back to the series page') + btn('top', ICON.up, 'Back to top');
        document.body.appendChild(d);
        $('[data-act="prev"]', d).disabled = !ctx.prev;
        $('[data-act="next"]', d).disabled = !ctx.next;
        d.addEventListener('click', e => {
            const b = e.target.closest('button[data-act]');
            if (!b || b.disabled) return;
            switch (b.dataset.act) {
                case 'prev': location.href = ctx.prev; break;
                case 'next': location.href = ctx.next; break;
                case 'smaller': nrSet({ size: Math.max(13, nr.s.size - 1) }); break;
                case 'bigger': nrSet({ size: Math.min(36, nr.s.size + 1) }); break;
                case 'panel': nr.panel.classList.toggle('open'); break;
                case 'theme': nrCycleTheme(); break;
                case 'auto': nrToggleAuto(); break;
                case 'txt': nrDownloadTxt(); break;
                case 'series': location.href = ctx.seriesUrl; break;
                case 'top': scrollTo({ top: 0, behavior: 'smooth' }); break;
            }
        });
        // hidden until you tap the page (see readerChrome); stays open during auto-scroll or while the settings panel is open
        readerChrome(d, () => nr.auto || nr.panel.classList.contains('open'));
        ['wheel', 'touchstart'].forEach(t => addEventListener(t, () => { if (nr.auto) nrToggleAuto(false); }, { passive: true }));
        addEventListener('keydown', e => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const a = document.activeElement;
            if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
            if (nr.auto && /^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| )$/.test(e.key)) nrToggleAuto(false);
            if (e.key === 'ArrowLeft' && ctx.prev) location.href = ctx.prev;
            else if (e.key === 'ArrowRight' && ctx.next) location.href = ctx.next;
            else if (e.key === '[') nrSet({ size: Math.max(13, nr.s.size - 1) });
            else if (e.key === ']') nrSet({ size: Math.min(36, nr.s.size + 1) });
            else if (e.key === 't' || e.key === 'T') nrCycleTheme();
            else if (e.key === 'Escape') nr.panel.classList.remove('open');
        });
        nrToggleAuto(false);
        nrSyncPanel();
    }

    /* ====================================================================
     *  ASURA: early-access countdown on locked chapters, "download all", novel .epub
     * ==================================================================== */
    let LOCKS = {};
    const pad2 = n => String(n).padStart(2, '0');
    const fmtCd = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 3600) + ':' + pad2(Math.floor(s % 3600 / 60)) + ':' + pad2(s % 60); };
    const chapNum = a => ((a.getAttribute('href') || '').match(/\/chapter\/([\d.]+)/) || [])[1];

    const lockKey = a => PAGE() === 'overview' ? chapNum(a) : (a.pathname || '').replace(/\/+$/, '');
    const lockCache = new WeakMap();
    function lockMap(host, keyOf) {
        const raw = host.getAttribute('props') || '', hit = lockCache.get(host);
        if (hit && hit.raw === raw) return hit.map;
        const map = {}, p = astroProps(host);
        ((p && p.chapters) || []).forEach(c => { const t = Date.parse(c.early_access_until); if (t > 0) map[keyOf(c)] = t; });
        lockCache.set(host, { raw, map });
        return map;
    }
    function markLocks() {
        if (!IS_ASURA) return;
        const page = PAGE();
        if (page !== 'overview' && page !== 'list') return;
        const hosts = page === 'overview' ? [SEL_ASURA.host()].filter(Boolean) : $$('astro-island[component-url*="LatestUpdates"]');
        const keyOf = page === 'overview' ? c => String(c.number) : c => (c.comic_public_url || '') + '/chapter/' + c.number;
        LOCKS = {};
        hosts.forEach(h => { const m = lockMap(h, keyOf); for (const k in m) if (m[k] > Date.now() + 500) LOCKS[k] = m[k]; });
        hosts.forEach(host => $$('a[href*="/chapter/"]', host).forEach(a => {
            const until = LOCKS[lockKey(a)];
            let cd = a.querySelector(':scope > .md-cd');
            if (until) {
                a.dataset.mdLocked = until;
                if (!cd) { cd = document.createElement('span'); cd.className = 'md-cd'; cd.innerHTML = ICON.lock + '<b></b>'; a.appendChild(cd); }
                updateText($('b', cd), fmtCd(until - Date.now()));
            } else { a.removeAttribute('data-md-locked'); if (cd) cd.remove(); }
        }));
        if (!markLocks.timer) markLocks.timer = setInterval(tickLocks, 1000);
    }
    function tickLocks() {
        $$('a[data-md-locked]').forEach(a => {
            const left = +a.dataset.mdLocked - Date.now();
            if (left <= 0) { a.removeAttribute('data-md-locked'); const cd = a.querySelector(':scope > .md-cd'); if (cd) cd.remove(); delete LOCKS[lockKey(a)]; return; }
            const b = a.querySelector(':scope > .md-cd b'); if (b) updateText(b, fmtCd(left));
        });
        const m = $('#md-lock');
        if (m) {
            const left = +m.dataset.until - Date.now();
            if (left <= 0 && !m.dataset.open) {
                m.dataset.open = '1';
                $('.md-lock-card', m).innerHTML = `<div class="md-lock-ic">${ICON.check}</div><h3>Chapter ${m.dataset.num} is unlocked</h3><a class="md-lock-go" href="${m.dataset.href}">Open chapter</a><button type="button" data-lock="close">Close</button>`;
            } else if (left > 0) updateText($('.md-lock-t', m), fmtCd(left));
        }
    }
    function showLock(num, until, href) {
        const old = $('#md-lock'); if (old) old.remove();
        const m = document.createElement('div');
        m.id = 'md-lock'; m.dataset.until = until; m.dataset.num = num; m.dataset.href = href;
        m.innerHTML = `<div class="md-lock-card" role="dialog" aria-modal="true"><div class="md-lock-ic">${ICON.lock}</div><h3>Chapter ${xmlEsc(num)} is locked</h3>` +
            `<p>It opens up for everyone in</p><div class="md-lock-t">${fmtCd(until - Date.now())}</div><p class="md-lock-s">Keep this tab open: the chapter unlocks here by itself.</p><button type="button" data-lock="close">Got it</button></div>`;
        m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-lock="close"]')) m.remove(); });
        document.body.appendChild(m);
    }
    ['click', 'auxclick'].forEach(ev => document.addEventListener(ev, e => {
        if (!IS_ASURA || !e.target.closest) return;
        const pg = PAGE();
        if (pg === 'overview') {
            const dl = e.target.closest('[data-series-download]');
            if (dl) {
                e.preventDefault(); e.stopImmediatePropagation();
                const bar = $('#md-sel-bar'); if (bar && bar.__all) bar.__all();
                return;
            }
        }
        if (pg !== 'overview' && pg !== 'list') return;
        const a = e.target.closest('a[href*="/chapter/"]');
        const until = a && LOCKS[lockKey(a)];
        if (!until || until <= Date.now()) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (ev === 'click') showLock(chapNum(a), until, a.href);
    }, true));
    addEventListener('keydown', e => { if (e.key === 'Escape') { const m = $('#md-lock'); if (m) m.remove(); } });

    // the site puts the list comma inside each genre pill ("Action, ") - drop it, the pills are separated by spacing
    function tidyBadges() {
        $$('a[href^="/browse?genres"]').forEach(a => {
            const n = a.lastChild;
            if (n && n.nodeType === 3 && /,\s*$/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/,\s*$/, '');
        });
    }
    function tidyDownloadAll() {
        $$('[data-series-download] span.truncate').forEach(s => { if (s.textContent !== 'Read Offline (.pdf)') s.textContent = 'Read Offline (.pdf)'; });
    }

    /* ---- novel .epub (every unlocked chapter) ---- */
    function paraXhtml(html) {
        const doc = new DOMParser().parseFromString(String(html), 'text/html');
        const ps = $$('p', doc).map(p => p.textContent.replace(/\s+/g, ' ').trim()).filter(t => t && !/^=+$/.test(t));
        return ps.map(t => '<p>' + xmlEsc(t).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*\n]+)\*/g, '<em>$1</em>') + '</p>').join('\n');
    }
    async function coverJpeg(url, ctl) {
        try {
            const buf = new Uint8Array(await fetchBuf(url, ctl));
            const ext = sniffExt(buf, url);
            if (ext === 'jpg' || ext === 'png') return { data: buf, ext, mime: ext === 'jpg' ? 'image/jpeg' : 'image/png' };
            const bmp = await createImageBitmap(new Blob([buf]));
            const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
            c.getContext('2d').drawImage(bmp, 0, 0);
            const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .92));
            return { data: new Uint8Array(await blob.arrayBuffer()), ext: 'jpg', mime: 'image/jpeg' };
        } catch (e) { if (!ctl.cancelled) console.warn('[MD] cover', e); return null; }
    }
    function makeEpub(meta, chapters, cover) {
        const enc = s => new TextEncoder().encode(s);
        const id = 'urn:uuid:' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2));
        const X = '<?xml version="1.0" encoding="utf-8"?>\n';
        const files = [];
        const add = (name, text) => files.push({ name, data: typeof text === 'string' ? enc(text) : text });
        add('mimetype', 'application/epub+zip');
        add('META-INF/container.xml', X + '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
        add('OEBPS/style.css', 'body{font-family:serif;line-height:1.55;margin:0 4%}h1,h2{text-align:center;margin:1.2em 0 .8em}p{margin:0 0 .85em;text-align:left}.t{text-align:center;margin-top:20%}.t img{max-width:80%;max-height:70vh}');
        const xh = (title, body) => X + `<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en"><head><meta charset="utf-8"/><title>${xmlEsc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>${body}</body></html>`;
        add('OEBPS/title.xhtml', xh(meta.title, `<div class="t">${cover ? '<img src="cover.' + cover.ext + '" alt="Cover"/>' : ''}<h1>${xmlEsc(meta.title)}</h1><p style="text-align:center">${xmlEsc(meta.source)}</p></div>`));
        if (cover) add('OEBPS/cover.' + cover.ext, cover.data);
        const items = chapters.map((c, i) => ({ id: 'c' + i, href: 'c' + String(c.num).replace(/\D+/g, '_').padStart(4, '0') + '.xhtml', title: c.title, num: c.num, body: c.body }));
        items.forEach(c => add('OEBPS/' + c.href, xh(c.title, `<h2>${xmlEsc(c.title)}</h2>\n${c.body}`)));
        add('OEBPS/nav.xhtml', X + `<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en"><head><meta charset="utf-8"/><title>Contents</title></head><body><nav epub:type="toc"><h1>Contents</h1><ol>${items.map(c => `<li><a href="${c.href}">${xmlEsc(c.title)}</a></li>`).join('')}</ol></nav></body></html>`);
        add('OEBPS/toc.ncx', X + `<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${id}"/></head><docTitle><text>${xmlEsc(meta.title)}</text></docTitle><navMap>${items.map((c, i) => `<navPoint id="n${i}" playOrder="${i + 1}"><navLabel><text>${xmlEsc(c.title)}</text></navLabel><content src="${c.href}"/></navPoint>`).join('')}</navMap></ncx>`);
        add('OEBPS/content.opf', X + `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">${id}</dc:identifier><dc:title>${xmlEsc(meta.title)}</dc:title><dc:language>en</dc:language><dc:creator>${xmlEsc(meta.source)}</dc:creator>${meta.desc ? `<dc:description>${xmlEsc(meta.desc)}</dc:description>` : ''}<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>${cover ? '<meta name="cover" content="cover-img"/>' : ''}</metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/><item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>${cover ? `<item id="cover-img" href="cover.${cover.ext}" media-type="${cover.mime}" properties="cover-image"/>` : ''}${items.map(c => `<item id="${c.id}" href="${c.href}" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine toc="ncx"><itemref idref="title"/>${items.map(c => `<itemref idref="${c.id}"/>`).join('')}</spine></package>`);
        const blob = makeZip(files);
        return new Blob([blob], { type: 'application/epub+zip' });
    }

    function setupNovelOverview() {
        const host = $('astro-island[component-url*="NovelChapterList"]');
        if (!host || $('#md-epub-bar')) return;
        const props = astroProps(host) || {};
        const all = (props.chapters || []).slice().sort((a, b) => a.number - b.number);
        const free = all.filter(c => c.free);
        const bar = document.createElement('div');
        bar.id = 'md-epub-bar';
        bar.innerHTML = `<button type="button" id="md-epub"${free.length ? '' : ' disabled'}>Read Offline (.epub)</button><span class="md-epub-note">${free.length} unlocked chapter${free.length === 1 ? '' : 's'}${all.length > free.length ? ' · ' + (all.length - free.length) + ' locked (skipped)' : ''}</span>`;
        host.parentNode.insertBefore(bar, host);
        const btn = $('#md-epub', bar), note = $('.md-epub-note', bar);
        let job = null;
        btn.addEventListener('click', async () => {
            if (job) { cancelDownload(job); return; }
            if (!free.length) return;
            const ctl = job = { cancelled: false, aborts: new Set(), referer: location.href };
            const chapterRequests = new AbortController();
            ctl.aborts.add(() => chapterRequests.abort());
            btn.dataset.state = 'busy'; btn.style.setProperty('--p', '0%');
            const title = ($('h1') || {}).textContent ? $('h1').textContent.trim() : (props.novelSlug || 'Novel');
            const done = [], failed = [];
            let k = 0, finished = 0;
            const worker = async () => {
                while (k < free.length && !ctl.cancelled) {
                    const c = free[k++];
                    let ok = false;
                    for (let t = 1; t <= 3 && !ok && !ctl.cancelled; t++) {
                        try {
                            const r = await fetch(`/novels/${props.novelSlug}/chapter/${c.number}`, {
                                credentials: 'include', signal: chapterRequests.signal,
                            });
                            if (!r.ok) throw new Error('HTTP ' + r.status);
                            const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
                            const isl = doc.querySelector('astro-island[component-url*="NovelReader"]'), p = isl && astroProps(isl);
                            if (!p || p.isLocked) throw new Error('locked');
                            const body = paraXhtml([].concat(p.paragraphs || []).join('\n'));
                            if (!body) throw new Error('empty');
                            done.push({ num: c.number, title: 'Chapter ' + c.number + (c.title ? ' - ' + c.title : ''), body }); ok = true;
                        } catch (e) {
                            if (ctl.cancelled || e.message === 'locked') break;
                            if (t < 3) await new Promise(r => setTimeout(r, 800 * t));
                        }
                    }
                    if (ctl.cancelled) return;
                    if (!ok) failed.push(c.number);
                    finished++;
                    btn.style.setProperty('--p', Math.round(finished / free.length * 100) + '%');
                    btn.textContent = `Chapter ${finished}/${free.length} · Cancel`;
                }
            };
            try {
                note.textContent = '';
                await Promise.all(Array.from({ length: 4 }, worker));
                if (ctl.cancelled) { toast('Download cancelled'); return; }
                if (!done.length) { toast('Nothing could be fetched', 4500); return; }
                btn.textContent = 'Packing… · Cancel';
                done.sort((a, b) => a.num - b.num);
                const coverUrl = ($('img[src*="/covers/"]') || {}).src || '';
                const cover = coverUrl ? await coverJpeg(coverUrl, ctl) : null;
                if (ctl.cancelled) { toast('Download cancelled'); return; }
                const desc = (($('#description-text') || $('meta[name="description"]') || {}).textContent || ($('meta[name="description"]') || {}).content || '').trim();
                const blob = makeEpub({ title, source: 'Asura Scans', desc }, done, cover);
                saveBlob(blob, `${safeName(title)} (${done.length} chapters).epub`);
                toast(failed.length ? `Saved .epub; ${failed.length} chapter(s) failed: ${failed.slice(0, 8).join(', ')}` : 'Saved .epub', failed.length ? 6500 : 3500);
                if (failed.length) note.textContent = 'Failed: chapter ' + failed.join(', ') + ' - press again to retry';
            } catch (e) { console.warn('[MD] epub', e); toast('.epub failed: ' + e.message, 5000); }
            finally { job = null; btn.dataset.state = ''; btn.style.removeProperty('--p'); btn.textContent = 'Read Offline (.epub)'; }
        });
    }

    /* ====================================================================
     *  DEMONICSCANS: comments (Top + hide short), dark circle favicon
     * ==================================================================== */
    let cwSortDone = false, cwSortTries = 0;
    function commentsTweaks() {
        const cw = document.getElementById('cw-comments');
        if (!cw) return;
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
            const words = (t.textContent || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim().split(/\s+/).filter(Boolean).length;
            const spoiler = !!t.querySelector('.cw-spoiler');
            const image = !!t.querySelector('img');
            const short = words <= CONFIG.maxCommentWords && !spoiler && !(CONFIG.keepImageComments && image);
            const liveReplies = [...a.querySelectorAll('.cw-comment')].some(r => !r.hasAttribute('data-mdx-hide'));
            a.removeAttribute('data-mdx-hide');
            a.removeAttribute('data-mdx-main');
            // a short comment with longer replies only loses its own text, the replies stay
            if (short) a.setAttribute(liveReplies ? 'data-mdx-main' : 'data-mdx-hide', '1');
        }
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
        '#md-dock, #md-np, #md-mode, #md-toast, #md-lock, #md-scrim, #md-bg, #menu, #forced-Search, ' +
        '#cw-comments, #comments-section, nav, header';

    function headerAutoHide() {
        if (!CONFIG.readerHeaderAutoHide) return;
        let last = scrollY;
        addEventListener('scroll', () => {
            const y = scrollY, dy = y - last;
            if (Math.abs(dy) < 6) return;
            last = y;
            const nav = $('body > nav, body > header, header.asura-site-header');
            const busy = nav && (nav.contains(document.activeElement) || nav.querySelector('[aria-expanded="true"], details[open]'));
            if (busy || y < 80 || dy < 0) delete root.dataset.mdNavhide; else root.dataset.mdNavhide = '1';
        }, { passive: true });
    }

    function readerChrome(dock, busy) {
        const tapMode = CONFIG.readerDockOnTap;
        const isBusy = () => !!(busy && busy());
        const shown = () => !dock.classList.contains('hide');
        let openY = scrollY, last = scrollY;
        const show = on => { dock.classList.toggle('hide', !on); document.documentElement.classList.toggle('md-chrome-on', on); if (on) openY = scrollY; };

        if (tapMode) {
            dock.classList.add('hide');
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

    // where the switch lives: far right of the header (DemonicScans: next to the search box, Asura: next to its search button)
    function themeSlot() {
        if (IS_ASURA) {
            const d = $('header.asura-site-header .asura-desktop-block');       // right cluster: [search][switch][bookmarks]...
            if (d && d.parentElement) return { parent: d.parentElement, before: d.nextSibling };
            const s = $('header.asura-site-header astro-island[component-url*="SearchBar"]');
            if (s && s.parentElement) return { parent: s.parentElement, before: s.nextSibling };
            const h = $('header.asura-site-header');
            return h ? { parent: h, before: null } : null;
        }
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

    

    /* ====================================================================
     *  RUN LOOP
     * ==================================================================== */
    injectStyles();

    function run() {
        injectStyles();
        if (!document.body) return;
        root.dataset.mdPage = detectPage();
        try {
            const page = PAGE();
            if (page === 'overview') { markLocks(); tidyDownloadAll(); setupSelect(null, SEL_ASURA); }
            else if (page === 'list') markLocks();
            else if (page === 'noverview') setupNovelOverview();
            else if (page === 'chapter') setupReader();
            else if (page === 'nchapter') setupNovelReader();
            tidyBadges();
            root.dataset.mdMode = detectMode();
            $$('main h2').forEach(h => {
                if (root.dataset.mdMode === 'novels') return;
                if (!/^\s*(trending |latest |popular |new )?novels?\b/i.test(h.textContent)) return;
                const t = h.closest('astro-island') || h.closest('section');
                if (t) t.setAttribute('data-md-hide', '');
            });
            setupThemeToggle();
            addExtras(); setupModeToggle();
            const bar = $('#md-sel-bar');
            if (bar && bar.__sync) bar.__sync();
        } catch (e) { console.warn('[MD] asura', e); }
    }

    let timer = null;
    function schedule() {
        clearTimeout(timer);
        timer = setTimeout(run, 150);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', run, { once: true });
    } else {
        run();
    }
    window.addEventListener('load', run, { once: true });

    new MutationObserver(() => schedule()).observe(document.documentElement, {
        childList: true,
        subtree: true,
    });
})();

