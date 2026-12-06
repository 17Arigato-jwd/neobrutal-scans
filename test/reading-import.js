'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { gzipSync } = require('node:zlib');
const { test } = require('node:test');

const source = name => fs.readFileSync(path.join(__dirname, '..', 'src', name + '.js'), 'utf8');
const { tachibk, readingImport, nativeReadingImport, readingBackup } = vm.runInNewContext(
    [source('tachibk'), source('reading-import'), source('reading-import-native'), source('reading-backup'),
        '({ tachibk, readingImport, nativeReadingImport, readingBackup })'].join('\n'),
    { TextDecoder, TextEncoder, DecompressionStream, CompressionStream, Uint8Array, URL, URLSearchParams, Blob, Response },
);

function varint(value) {
    let n = BigInt(value);
    const bytes = [];
    while (n >= 128n) {
        bytes.push(Number(n & 127n) | 128);
        n >>= 7n;
    }
    bytes.push(Number(n));
    return Buffer.from(bytes);
}
const number = (field, value) => Buffer.concat([varint(field * 8), varint(value)]);
const bytes = (field, value) => Buffer.concat([varint(field * 8 + 2), varint(Buffer.byteLength(value)), Buffer.from(value)]);
const message = (field, ...fields) => bytes(field, Buffer.concat(fields));
const backup = (...fields) => new Blob([gzipSync(Buffer.concat(fields))]);
const asuraId = 6247824327199706550n;
const comixId = 7537715367149829912n;
const origin = 'https://asurascans.com';
const manga = (id, url, ...fields) => message(1, number(1, id), bytes(2, url), bytes(3, 'Example'), ...fields);
const normalize = value => JSON.parse(JSON.stringify(value));

test('decodes 64-bit source IDs, packed categories, history, and extension memos', async () => {
    const decoded = await tachibk.read(backup(
        manga(asuraId, '/series/stable',
            message(16, bytes(1, '/series/stable/chapter/2.5'), bytes(2, 'Chapter 2.5'), number(4, 1), number(5, 1), number(6, 7)),
            bytes(17, varint(2)),
            message(104, bytes(1, '/series/stable/chapter/2.5'), number(2, 1700000000000), number(3, 180000)),
            bytes(112, '{"slug":"browser-slug"}'), bytes(777, 'unknown')),
        manga(comixId, '/abc-example'),
        message(2, bytes(1, 'Weekly'), number(2, 2)),
    ));
    assert.equal(decoded.manga[0].source, String(asuraId));
    const plan = normalize(readingImport.preview(decoded, 'asurascans', origin));
    assert.equal(plan.other, 1);
    assert.equal(plan.entries[0].url, '/comics/browser-slug');
    assert.deepEqual(plan.entries[0].categories, ['Weekly']);
    assert.deepEqual(plan.entries[0].chapters, [{
        url: '/comics/browser-slug/chapter/2.5', name: 'Chapter 2.5', scanlator: '',
        read: true, bookmark: true, page: 7, lastRead: 1700000000000, duration: 180000,
    }]);
});

test('isolates sources, retains distinct Comix releases, and skips cross-series chapter links', async () => {
    const decoded = await tachibk.read(backup(
        manga(comixId, '/abc-example', number(100, 0),
            message(16, bytes(1, 'title/abc-example/12-chapter-2.5'), number(5, 1)),
            message(16, bytes(1, '/title/abc-example/13-chapter-2.5'), number(4, 1)),
            message(16, bytes(1, '/title/unrelated/14-chapter-3'), number(4, 1)),
            message(16, bytes(1, 'https://evil.invalid/title/abc-example/15-chapter-4'), number(4, 1))),
        manga(asuraId, 'https://comix.ws/title/abc-example'),
        manga(33n, '/title/unattributed'),
    ));
    const plan = readingImport.preview(decoded, 'comix', 'https://comix.to');
    assert.equal(plan.other, 2);
    assert.equal(plan.unmatchedChapters, 2);
    assert.equal(plan.entries[0].favorite, false);
    assert.equal(plan.entries[0].chapters.length, 2);
});

test('recognizes MangaRead and Demonic routes with same-site support', async () => {
    const decoded = await tachibk.read(backup(
        manga(23n, 'https://www.mangaread.org/manga/example/',
            message(104, bytes(1, '/manga/example/special/?style=list'), number(2, 1700000000000))),
        manga(84n, '/manga/example',
            message(16, bytes(1, '/title/example/chapter/11/1'), number(5, 1))),
        message(101, bytes(1, 'MangaDemon'), number(2, 84)),
    ));
    const mr = readingImport.preview(decoded, 'mangaread', 'https://www.mangaread.org');
    assert.equal(mr.entries[0].chapters[0].url, '/manga/example/special?style=list');
    const dm = readingImport.preview(decoded, 'demonicscans', 'https://www.mangademon.org');
    assert.equal(dm.entries[0].chapters[0].url, '/title/example/chapter/11/1');
});

test('reports unresolved Asura slugs and rejects corrupt, truncated and oversized files', async () => {
    const decoded = await tachibk.read(backup(manga(asuraId, '/series/stable')));
    assert.equal(readingImport.preview(decoded, 'asurascans', origin).unmatched, 1);
    await assert.rejects(tachibk.read(new Blob(['not gzip'])));
    await assert.rejects(tachibk.read(backup(Buffer.of(10, 100, 1))));
    await assert.rejects(tachibk.read(backup(bytes(104, 'not manga'))));
    await assert.rejects(tachibk.read(new Blob([Buffer.alloc(16 * 1024 * 1024 + 1)])), /under 16 MiB/);
});

test('preserves newer history and bookmarks, and importing twice does not change the result', async () => {
    const file = backup(manga(asuraId, '/comics/example',
        message(16, bytes(1, '/comics/example/chapter/5'), number(4, 1), number(6, 7)),
        message(104, bytes(1, '/comics/example/chapter/5'), number(2, 100), number(3, 400)),
    ));
    const { entries } = readingImport.preview(await tachibk.read(file), 'asurascans', origin);
    const old = normalize(entries);
    Object.assign(old[0].chapters[0], { lastRead: 200, duration: 600, page: 3, bookmark: true });
    const merged = readingImport.merge(old, entries);
    assert.equal(merged[0].chapters[0].lastRead, 200);
    assert.equal(merged[0].chapters[0].duration, 600);
    assert.equal(merged[0].chapters[0].bookmark, true);
    assert.equal(merged[0].chapters[0].page, 7);
    assert.deepEqual(normalize(readingImport.merge(merged, entries)), normalize(merged));
});

test('merges Comix history and categories while preserving newer history and existing saves', () => {
    const history = [{ seriesPath: '/title/abc-example', url: '/title/abc-example/12-chapter-1', updatedAt: 500 }];
    const storage = new Map([['nb-comix:history', JSON.stringify(history)]]);
    const chapter = { url: '/title/abc-example/13-chapter-2', name: 'Chapter 2', lastRead: 300, page: 4 };
    const entry = { key: 'abc-example', url: '/title/abc-example', title: 'Example', favorite: true,
        addedAt: 20, categories: ['Weekly'], chapters: [chapter] };
    const get = key => storage.get(key) ?? null;
    const first = nativeReadingImport.updates('comix', [entry], 'https://comix.to', get);
    const mergedHistory = first.get('md-comix-history');
    assert.deepEqual(normalize(mergedHistory.map(row => row.url)), [history[0].url, chapter.url]);
    assert.equal(mergedHistory[1].seriesPath, history[0].seriesPath);
    storage.set('md-comix-history', JSON.stringify(mergedHistory));
    assert.equal(first.get('md-comix-lists').lists.at(-1).items[0].path, entry.url);
    storage.set('md-comix-lists', JSON.stringify(first.get('md-comix-lists')));
    assert.equal(nativeReadingImport.updates('comix', [entry], 'https://comix.to', get).size, 0);
});

test('MangaRead imports history-only records without creating library membership', () => {
    const entries = [{ key: 'Example', url: '/manga/Example', title: 'Example', favorite: false, categories: [],
        chapters: [{ url: '/manga/Example/chapter-2', name: 'Chapter 2', lastRead: 300, page: 4 }] }];
    const changes = nativeReadingImport.updates('mangaread', entries, 'https://www.mangaread.org', () => null);
    assert.equal(changes.has('md-library'), false);
    assert.equal(changes.get('md-history')[0].chapterUrl, 'https://www.mangaread.org/manga/Example/chapter-2');
    assert.equal(changes.get('md-history')[0].pct, 0);
});

test('rolls back a partial import when the next storage write exceeds quota', () => {
    const data = new Map([['lists', 'previous']]);
    const storage = {
        getItem: key => data.get(key) ?? null,
        setItem(key, value) {
            if (key === 'history') throw new Error('quota exceeded');
            data.set(key, value);
        },
        removeItem: key => data.delete(key),
    };
    assert.throws(() => nativeReadingImport.save(storage, new Map([['lists', {}], ['new', []], ['history', []]])), /quota/);
    assert.deepEqual([...data], [['lists', 'previous']]);
});

test('imports legacy Manga Demon query routes from the verified extension source', async () => {
    const legacyId = 2900023289777642714n;
    const chapter = '/chaptered.php?manga=188&chapter=8.5';
    const decoded = await tachibk.read(backup(
        manga(legacyId, '/manga/Example',
            message(16, bytes(1, chapter), number(5, 1)),
            message(104, bytes(1, chapter), number(2, 123)),
            message(16, bytes(1, '/chaptered.php?manga=188&chapter=8&chapter=9'), number(5, 1))),
        manga(9n, 'https://www.mangademon.org/manga/Other',
            message(16, bytes(1, chapter), number(5, 1))),
        message(101, bytes(1, 'Manga Demon'), number(2, legacyId)),
    ));
    const plan = readingImport.preview(decoded, 'demonicscans', 'https://www.mangademon.org');
    assert.equal(plan.entries.length, 2);
    assert.equal(plan.entries[0].chapters[0]?.url, chapter);
    assert.equal(plan.entries[0].chapters[0].lastRead, 123);
    assert.equal(plan.entries[1].chapters.length, 0);
    assert.equal(plan.unmatchedChapters, 2);
});

test('recovers a legacy Asura slug from a unique current site link', async () => {
    const original = '/series/surviving-the-game-as-a-barbarian';
    const slug = 'surviving-the-game-as-a-barbarian-7de80a82';
    const decoded = await tachibk.read(backup(manga(asuraId, original,
        message(16, bytes(1, original + '/chapter/152'), number(4, 1)))));
    const links = [origin + '/comics/' + slug, origin + '/comics/' + slug + '/chapter/152'];
    const plan = readingImport.preview(decoded, 'asurascans', origin, links);
    assert.equal(plan.entries[0]?.url, '/comics/' + slug);
    assert.equal(plan.entries[0].chapters[0].url, '/comics/' + slug + '/chapter/152');
    for (const candidates of [
        ['https://other.invalid/comics/' + slug],
        [...links, origin + '/comics/surviving-the-game-as-a-barbarian-deadbeef'],
        [origin + '/comics/surviving-the-game-as-a-barbarian-side-story-7de80a82'],
    ]) {
        assert.equal(readingImport.preview(decoded, 'asurascans', origin, candidates).unmatched, 1);
    }
});

test('retains reading data alongside current TachiyomiSY and Komikku fork fields', async () => {
    // These tags come from TachiyomiSY 1.13.2 and Komikku 1.14.1.
    const series = '/series/example';
    const chapter = series + '/chapter/1';
    const decoded = await tachibk.read(backup(
        manga(asuraId, series,
            message(16, bytes(1, chapter), bytes(2, 'Chapter 1'),
                number(5, 1), number(6, 2), number(11, 125), number(12, 2),
                bytes(13, '{"mangaSlug":"example-browser"}')),
            number(17, 3), bytes(112, '{"slug":"example-browser"}'),
            message(104, bytes(1, chapter), number(2, 150)),
            bytes(800, 'Custom title')),
        message(2, bytes(1, 'Weekly'), number(2, 3), number(601, 1), number(900, 1)),
        message(600, bytes(1, 'Saved search')),
        message(610, bytes(1, 'Feed')),
    ));
    const { entries } = readingImport.preview(decoded, 'asurascans', origin);
    assert.deepEqual(normalize(entries[0].categories), ['Weekly']);
    assert.equal(entries[0].chapters[0].url, '/comics/example-browser/chapter/1');
    assert.equal(entries[0].chapters[0].bookmark, true);
    assert.equal(entries[0].chapters[0].page, 2);
    assert.equal(entries[0].chapters[0].lastRead, 150);
});

test('maps Suwayomi MangaRead paths and checks the Comix series ID independently of its slug', async () => {
    const mangaReadId = 2681651342533848540n;
    const comixChapter = 'title/abc-example/765-chapter-2.5';
    const decoded = await tachibk.read(backup(
        manga(mangaReadId, '1122',
            bytes(112, '{"path":"/manga/example/"}'),
            message(16, bytes(1, 'chapter-2-5'), number(5, 1)),
            message(104, bytes(1, 'chapter-2-5'), number(2, 123))),
        manga(comixId, '/abc',
            message(16, bytes(1, comixChapter), number(4, 1)),
            message(16, bytes(1, 'title/abcd-example/766-chapter-2.5'), number(4, 1))),
    ));
    const mangaRead = readingImport.preview(decoded, 'mangaread', 'https://www.mangaread.org');
    assert.equal(mangaRead.entries[0]?.chapters[0]?.url, '/manga/example/chapter-2-5');
    assert.equal(mangaRead.entries[0].chapters[0].lastRead, 123);
    const comix = readingImport.preview(decoded, 'comix', 'https://comix.to');
    assert.equal(comix.entries[0]?.chapters[0]?.url, '/' + comixChapter);
    assert.equal(comix.entries[0].chapters.length, 1);
    assert.equal(comix.unmatchedChapters, 1);
});

test('literal absolute legacy Asura links use listing fallback when memo is invalid', () => {
    const input = { manga: [{ source: String(asuraId), url: origin + '/series/example',
        memo: { slug: 'invalid slug' }, chapters: [{ url: '/series/example/chapter/1', read: true }] }] };
    const result = readingImport.preview(input, 'asurascans', origin, [origin + '/comics/example-deadbeef']);
    assert.equal(result.entries[0].chapters[0].url, '/comics/example-deadbeef/chapter/1');
});

test('MangaRead retains a suffix query and percentage-only progress', () => {
    const input = { manga: [{ source: '2681651342533848540', url: '/manga/example',
        chapters: [{ url: 'chapter-2/?style=list', pct: 24 }, { url: '../?style=list', pct: 24 }] }] };
    const result = readingImport.preview(input, 'mangaread', 'https://www.mangaread.org');
    assert.equal(result.entries[0].chapters[0].url, '/manga/example/chapter-2?style=list');
    assert.equal(result.entries[0].chapters[0].pct, 24);
    assert.equal(result.unmatchedChapters, 1);
});

test('rollback preserves a concurrent writer', () => {
    const values = new Map();
    const storage = { getItem: key => values.get(key) ?? null, removeItem: key => values.delete(key),
        setItem(key, value) {
            if (key === 'fail') { values.set('new', 'concurrent'); throw Error('quota'); }
            values.set(key, value);
        } };
    assert.throws(() => nativeReadingImport.save(storage, new Map([['new', []], ['fail', []]])));
    assert.equal(values.get('new'), 'concurrent');
});

test('rejects merging one Demonic slug across numeric series IDs', () => {
    const record = id => ({ key: 'sample', categories: [], chapters: [{ url: '/chaptered.php?manga=' + id + '&chapter=1' }] });
    assert.throws(() => readingImport.merge([record(188)], [record(189)]), /Conflicting/);
});

test('caps mixed packed and unpacked category IDs and rejects a split varint', async () => {
    const data = await tachibk.read(backup(manga(asuraId, '/comics/sample',
        number(17, 2), bytes(17, Buffer.alloc(10001, 1)), number(17, 3))));
    assert.equal(data.manga[0].categories.length, 10000);
    assert.equal(data.manga[0].categories[0], '2');
    await assert.rejects(tachibk.read(backup(manga(asuraId, '/comics/sample', bytes(17, Buffer.from([128])), number(17, 1)))));
});

test('exports current MangaRead membership and keeps imported chapter detail for saved series', async () => {
    const imported = ['kept', 'removed'].map(key => ({ key, url: '/manga/' + key, title: key, favorite: true,
        categories: ['Old list'], chapters: [{ url: '/manga/' + key + '/chapter-2', pct: 23 }] }));
    const library = { Weekly: [{ slug: 'kept', url: '/manga/kept/', title: 'kept' }] };
    const backup = readingBackup.create('mangaread', imported, 'https://www.mangaread.org',
        key => key === 'md-library' ? JSON.stringify(library) : null);
    const { entries } = JSON.parse(await backup.text());
    assert.equal(entries.length, 1);
    assert.deepEqual(entries[0].categories, ['Weekly']);
    assert.equal(entries[0].chapters[0].pct, 23);
});

test('exports Demonic Scans and MangaRead library and history into a compressed .tachibk backup', async () => {
    const imported = [{
        key: 'example-series', url: '/manga/example-series', title: 'Example Title', favorite: true,
        categories: ['Currently Reading'], chapters: [{ url: '/title/example-series/chapter/1', name: 'Chapter 1', read: true, lastRead: 1700000000000 }],
    }];
    const library = { 'Currently Reading': [{ slug: 'example-series', url: '/manga/example-series', title: 'Example Title' }] };
    const tachibkFile = await readingBackup.createTachibk('demonicscans', imported, 'https://demonicscans.org',
        key => key === 'md-library' ? JSON.stringify(library) : null);
    assert.equal(tachibkFile.type, 'application/octet-stream');
    const decoded = await tachibk.read(tachibkFile);
    assert.equal(decoded.manga.length, 1);
    assert.equal(decoded.manga[0].title, 'Example Title');
    assert.equal(decoded.manga[0].url, '/manga/example-series');
    assert.equal(decoded.categories[0].name, 'Currently Reading');
});

test('roundtrips Demonic Scans chapter bookmarks and starred comments via JSON backups', async () => {
    const storage = new Map([
        ['md-chap-bookmarks', JSON.stringify({
            '/title/example-series/chapter/5': {
                key: '/title/example-series/chapter/5',
                url: 'https://demonicscans.org/title/example-series/chapter/5',
                seriesSlug: 'example-series',
                seriesTitle: 'Example Title',
                seriesUrl: 'https://demonicscans.org/manga/example-series',
                chapLabel: 'Chapter 5',
                savedAt: 1700000500000,
            },
        })],
        ['md-starred-comments', JSON.stringify({
            '/title/example-series/chapter/5': {
                c42: { id: 'c42', author: 'Reader', text: 'Great chapter', starredAt: 1700000600000 },
            },
        })],
    ]);
    const get = key => storage.get(key) ?? null;
    const collected = nativeReadingImport.collect('demonicscans', 'https://demonicscans.org', get);
    assert.equal(collected[0]?.chapters[0]?.bookmark, true);

    const backupFile = readingBackup.create('demonicscans', [], 'https://demonicscans.org', get);
    const parsedPreview = await readingBackup.read(backupFile, 'demonicscans', 'https://demonicscans.org', []);
    assert.equal(parsedPreview.chapterBookmarks['/title/example-series/chapter/5'].chapLabel, 'Chapter 5');
    assert.equal(parsedPreview.starredComments['/title/example-series/chapter/5'].c42.text, 'Great chapter');

    const dest = new Map();
    const changes = nativeReadingImport.updates('demonicscans', parsedPreview.entries, 'https://demonicscans.org',
        key => dest.get(key) ?? null,
        { chapterBookmarks: parsedPreview.chapterBookmarks, starredComments: parsedPreview.starredComments });
    assert.equal(changes.get('md-chap-bookmarks')['/title/example-series/chapter/5'].seriesSlug, 'example-series');
    assert.equal(changes.get('md-starred-comments')['/title/example-series/chapter/5'].c42.author, 'Reader');
});
