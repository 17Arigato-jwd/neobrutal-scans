'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { test } = require('node:test');
const puppeteer = require('puppeteer-core');

const sites = [
    ['asurascans', 'asurascans.com', '/comics/sample', '/comics/sample/chapter/2',
        '<img data-page-index="0"><img data-page-index="1" id="target">'],
    ['comix', 'comix.to', '/title/sample', '/title/sample/11-chapter-2',
        '<div class="rpage-main"><div class="rpage-page" data-page="2" id="target"></div></div>'],
    ['mangaread', 'www.mangaread.org', '/manga/sample', '/manga/sample/chapter-2',
        '<div class="reading-content"><img class="wp-manga-chapter-img"><img class="wp-manga-chapter-img" id="target"></div>'],
    ['demonicscans', 'www.mangademon.org', '/manga/sample', '/title/sample/chapter/2/1',
        '<img class="imgholder"><img class="imgholder" id="target">'],
];

// All strings and nested messages in this fixture are shorter than 128 bytes.
function field(tag, value) {
    const bytes = Buffer.from(value);
    assert.ok(bytes.length < 128);
    return Buffer.concat([Buffer.of(tag, bytes.length), bytes]);
}

function fixture() {
    return gzipSync(Buffer.concat(sites.map(([, host, series, chapter]) => {
        const chapterField = Buffer.concat([Buffer.of(0x82, 0x01), field(0, Buffer.concat([
            field(10, chapter), field(18, 'Chapter 2'), Buffer.of(48, 1),
        ])).subarray(1)]);
        const historyField = Buffer.concat([Buffer.of(0xc2, 0x06), field(0, Buffer.concat([
            field(10, chapter), Buffer.of(16, 90),
        ])).subarray(1)]);
        return field(10, Buffer.concat([
            Buffer.of(8, 1), field(18, 'https://' + host + series), field(26, 'Sample'),
            chapterField, historyField,
        ]));
    })));
}

test('preview, cancellation, import, reload and saved-page links in all four userscripts', async t => {
    assert.ok(process.env.CHROME_BIN, 'Set CHROME_BIN to a Chrome or Chrome Headless Shell executable.');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'neobrutal-import-'));
    t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
    const file = path.join(temp, 'reading.tachibk');
    fs.writeFileSync(file, fixture());
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, pipe: true,
        env: { ...process.env, XDG_CONFIG_HOME: temp }, args: ['--no-sandbox'] });
    t.after(() => browser.close());

    for (const [site, host, series, chapter, markup] of sites) {
        await t.test(site, async () => {
            const page = await browser.newPage();
            try {
                page.setDefaultTimeout(5000);
                await page.setRequestInterception(true);
                page.on('request', request => request.respond({
                    contentType: 'text/html',
                    body: '<!doctype html><html><body>' + (request.url().includes(chapter) ? markup : '<main>Home</main>') + '</body></html>',
                }));
                await page.evaluateOnNewDocument(() => {
                    const attach = Element.prototype.attachShadow;
                    Element.prototype.attachShadow = function (options) {
                        const root = attach.call(this, options);
                        if (options.mode === 'closed') window.backupPanel = root;
                        return root;
                    };
                    Element.prototype.scrollIntoView = function () { window.resumeTarget = this.id; };
                });
                const native = site === 'comix' || site === 'mangaread';
                const source = fs.readFileSync(path.join(__dirname, '..', site + '.user.js'), 'utf8');
                const script = native
                    ? source.replace(/\}\)\(\);\s*$/, 'window.openTestLibrary = openLibraryModal;\n})();')
                    : source;
                const open = () => page.evaluate(() => {
                    window.openTestLibrary?.();
                    if (window.openTestLibrary) document.querySelector('[data-md-reading-backups]').click();
                    else {
                        document.querySelector('button[data-md-library]')?.click();
                        [...window.backupPanel.querySelectorAll('button')].find(button => button.textContent === 'Backups').click();
                    }
                });
                const status = () => page.evaluate(() => window.backupPanel.querySelector('[role=status]').textContent);
                const preview = async () => {
                    await open();
                    const input = await page.evaluateHandle(() => window.backupPanel.querySelector('input'));
                    await input.uploadFile(file);
                    await input.dispose();
                    await page.waitForFunction(() => window.backupPanel.querySelector('h2').textContent.includes('1 title ready'));
                };
                const storageKey = 'neobrutal-scans:imported-reading:v1';
                await page.goto('https://' + host + (site === 'asurascans' ? '/?neobrutal-library' : '/'));
                await page.addScriptTag({ content: script });
                await preview();
                assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), null);
                await page.evaluate(() => [...window.backupPanel.querySelectorAll('button')].find(button => button.textContent === 'Cancel').click());
                await preview();
                await page.evaluate(() => [...window.backupPanel.querySelectorAll('button')]
                    .find(button => button.textContent === 'Import 1 title').click());
                assert.match(await page.evaluate(() => document.querySelector('#md-lib-modal [role=status]')?.textContent || window.backupPanel.querySelector('[role=status]').textContent), /Import complete/);
                if (site === 'mangaread') assert.equal(await page.evaluate(() => document.activeElement.hasAttribute('data-md-reading-backups')), true);
                if (site === 'comix' || site === 'mangaread') {
                    const comix = site === 'comix';
                    const key = comix ? 'md-comix-history' : 'md-history';
                    const libraryKey = comix ? 'md-comix-lists' : 'md-library';
                    const data = await page.evaluate(([history, library]) => ({
                        history: JSON.parse(localStorage.getItem(history)),
                        library: JSON.parse(localStorage.getItem(library)),
                    }), [key, libraryKey]);
                    const saved = comix
                        ? data.library.lists.find(list => list.id === 'plan').items[0]
                        : data.library['Plan to Read'][0];
                    assert.equal(saved.title, 'Sample');
                    assert.equal(new URL(data.history[0].url ?? data.history[0].chapterUrl, 'https://' + host).pathname, chapter);
                }
                await open();
                const contents = await page.evaluate(async () => {
                    const create = URL.createObjectURL;
                    let file;
                    URL.createObjectURL = blob => { file = blob; return create(blob); };
                    const click = HTMLAnchorElement.prototype.click;
                    HTMLAnchorElement.prototype.click = function () {
                        if (!this.download) click.call(this);
                    };
                    try {
                        [...window.backupPanel.querySelectorAll('button')]
                            .find(button => button.textContent === 'Download JSON').click();
                        return file.text();
                    } finally {
                        URL.createObjectURL = create;
                        HTMLAnchorElement.prototype.click = click;
                    }
                });
                const exported = JSON.parse(contents);
                assert.equal(exported.site, site);
                assert.equal(exported.entries[0].chapters[0].url, chapter);
                const json = path.join(temp, site + '.json');
                fs.writeFileSync(json, contents);
                await page.evaluate(key => localStorage.removeItem(key), storageKey);
                const upload = await page.evaluateHandle(() => window.backupPanel.querySelector('input'));
                await upload.uploadFile(json);
                await upload.dispose();
                await page.waitForFunction(() => window.backupPanel.querySelector('button:not([hidden])') &&
                    window.backupPanel.querySelector('h2').textContent.includes('1 title ready'));
                await page.evaluate(() => [...window.backupPanel.querySelectorAll('button')]
                    .find(button => button.textContent === 'Import 1 title').click());
                assert.match(await page.evaluate(() => document.querySelector('#md-lib-modal [role=status]')?.textContent || window.backupPanel.querySelector('[role=status]').textContent), /Import complete/);
                await page.reload();
                await page.addScriptTag({ content: script });
                const href = await page.evaluate(([key, path]) => {
                    const chapter = JSON.parse(localStorage.getItem(key))[0].chapters.find(item => item.url === path);
                    return location.origin + chapter.url + '#neobrutal-page=' + chapter.page;
                }, [storageKey, chapter]);
                assert.equal(href, 'https://' + host + chapter + '#neobrutal-page=1');
                await page.goto(href);
                await page.addScriptTag({ content: script });
                assert.equal(await page.evaluate(() => window.resumeTarget), 'target');
                assert.equal(new URL(page.url()).hash, '');
                if (!native) {
                    await page.goto('https://' + host + series);
                    await page.evaluate(key => localStorage.removeItem(key), storageKey);
                    await page.addScriptTag({ content: script });
                    await page.evaluate(() => {
                        const list = document.querySelector('[aria-label="Save to reading list"]');
                        list.value = 'Plan to Read';
                        [...document.querySelectorAll('button')].find(button => button.textContent === 'Save to library').click();
                    });
                    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
                    assert.deepEqual(saved[0].categories, ['Plan to Read']);
                    if (site === 'asurascans') {
                        await page.click('a[data-md-library]');
                        await page.addScriptTag({ content: script });
                        assert.ok(new URL(page.url()).searchParams.has('neobrutal-library'));
                    } else {
                        await page.evaluate(() => { document.cookie = 'md_cr=' + encodeURIComponent(JSON.stringify([{
                            title:'Legacy series', seriesUrl:'/manga/legacy', lastReadUrl:'/chaptered.php?manga=188&chapter=8.5', lastReadLbl:'Chapter 2', ts:1234,
                        }])) + ';path=/'; });
                        await page.reload();
                        await page.addScriptTag({ content: script });
                        await page.click('button[data-md-library]');
                        assert.ok(await page.evaluate(() => window.backupPanel.querySelector('dialog').open));
                        assert.ok(await page.evaluate(() => window.backupPanel.textContent.includes('Legacy series')));
                    }
                    assert.ok(await page.evaluate(() => window.backupPanel.querySelector('.books').textContent.includes('Plan to Read')));
                    await page.evaluate(key => localStorage.setItem(key, '[null]'), storageKey);
                    await page.reload();
                    await page.addScriptTag({ content: script });
                    if (site === 'demonicscans') await page.evaluate(() => document.querySelector('button[data-md-library]').click());
                    assert.match(await status(), /Could not read/);
                    assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), '[null]');

                }

            } finally {
                await page.close();
            }
        });
    }
});
