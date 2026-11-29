const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

console.log('=== VERIFIKASI AUTO-DOWNLOAD RAPOR, SCROLL ATAS HASIL & LABEL MODUL TEBAL ===');

// 1. Verifikasi HTML memiliki elemen penanda modul tebal (#result-module-name) tepat di bawah .score-ring-container
for (const htmlFile of ['index.html', 'kuis_interaktif_dasbor_guru.html', 'src/index.html', 'src/kuis_interaktif_dasbor_guru.html']) {
    const html = fs.readFileSync(path.join(__dirname, htmlFile), 'utf8');
    const ringPos = html.indexOf('class="score-ring-container"');
    const modPos = html.indexOf('id="result-module-name"');
    const kkmPos = html.indexOf('id="kkm-status-banner"');
    assert.ok(ringPos > 0 && modPos > ringPos && kkmPos > modPos, `${htmlFile}: #result-module-name harus berada tepat di antara .score-ring-container dan #kkm-status-banner`);
    assert.ok(/<strong id="result-module-name"[^>]*font-weight:\s*900/.test(html), `${htmlFile}: #result-module-name harus menggunakan <strong> tebal (font-weight: 900)`);
    assert.ok(html.includes('id="result-auto-download-note"'), `${htmlFile}: catatan auto-download rapor harus ada`);
    assert.ok(/\?v=2026\d{4}-v30\d\d/.test(html), `${htmlFile}: cache-buster query tag harus ada dan valid`);
}
console.log('✅ Test 1 PASS: Markup #result-module-name tebal & posisi di bawah skor valid pada semua file HTML.');

// 2. Uji perilaku switchScreen('result') mereset scroll viewport ke puncak (0, 0) & mempertahankan skor langsung tampil
{
    let lastScroll = null;
    let scrollIntoViewCalled = false;
    const makeEl = (id) => ({
        id,
        classList: {
            _set: new Set(),
            add(c) { this._set.add(c); },
            remove(c) { this._set.delete(c); },
            contains(c) { return this._set.has(c); }
        },
        style: {},
        scrollTop: 540,
        scrollIntoView(arg) { scrollIntoViewCalled = arg; },
        innerHTML: '',
        textContent: ''
    });
    const elems = {
        'screen-home': makeEl('screen-home'),
        'screen-quiz': makeEl('screen-quiz'),
        'screen-result': makeEl('screen-result'),
        'screen-learn': makeEl('screen-learn'),
        'screen-games': makeEl('screen-games'),
        'screen-teacher': makeEl('screen-teacher')
    };
    const docEl = { scrollTop: 720 };
    const bodyEl = { scrollTop: 720, classList: { add() {}, remove() {} } };
    const appContainer = { scrollTop: 480 };
    const windowObj = {
        scrollTo: (x, y) => { lastScroll = [x, y]; },
        addEventListener: () => {}
    };
    windowObj.window = windowObj;

    const ctx = vm.createContext({
        window: windowObj,
        document: {
            getElementById: (id) => elems[id] || null,
            querySelector: (sel) => (sel === '.app-container' ? appContainer : null),
            querySelectorAll: () => [],
            addEventListener: () => {},
            activeElement: null,
            documentElement: docEl,
            body: bodyEl
        },
        currentStudent: { name: 'PUTRI NAJLA ANDRIKA', kelas: 'X E.2' },
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        navigator: { onLine: true },
        requestAnimationFrame: (cb) => cb(),
        setTimeout: () => {},
        clearTimeout: () => {},
        console, JSON, Date, Math, Array, Object, String, Number, Boolean, Promise, Set, Map, Error
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    windowObj.switchScreen('result');

    assert.deepStrictEqual(lastScroll, [0, 0], 'switchScreen("result") wajib scroll window ke (0, 0)');
    assert.strictEqual(docEl.scrollTop, 0, 'documentElement.scrollTop wajib di-reset ke 0');
    assert.strictEqual(bodyEl.scrollTop, 0, 'document.body.scrollTop wajib di-reset ke 0');
    assert.strictEqual(appContainer.scrollTop, 0, '.app-container.scrollTop wajib di-reset ke 0');
    assert.strictEqual(elems['screen-result'].scrollTop, 0, '#screen-result.scrollTop wajib di-reset ke 0');
    assert.ok(scrollIntoViewCalled && scrollIntoViewCalled.block === 'start', '#screen-result wajib scrollIntoView block: start');
    console.log('✅ Test 2 PASS: switchScreen("result") mereset scroll ke paling atas otomatis.');
}

// 3. Verifikasi logic auto-download rapor PDF/HTML fallback & penanda modul tebal di quiz_engine.js & dashboard.js
{
    const qe = fs.readFileSync(path.join(__dirname, 'js/quiz_engine.js'), 'utf8');
    const dash = fs.readFileSync(path.join(__dirname, 'js/dashboard.js'), 'utf8');

    assert.ok(qe.includes("if (resModuleNameEl) resModuleNameEl.textContent = activeModTitle;"), 'finishQuiz harus mengisi #result-module-name');
    assert.ok(qe.includes("exportStudentPDF({ isAutoDownload: true })"), 'finishQuiz harus memicu auto-download rapor saat kuis selesai');
    assert.ok(qe.includes("window._lastAutoDownloadedProofId !== proofCode"), 'Auto-download harus menjaga idempotensi per proofCode');
    assert.ok(qe.includes("scoreText.textContent = displayScore;"), 'Angka nilai akhir harus langsung tampil seketika tanpa delay counter dari 0');
    assert.ok(qe.includes("ensureResultTopVisible"), 'finishQuiz harus menjaga scroll tetap di puncak setelah exitExamFullscreen');

    assert.ok(dash.includes('function downloadFallbackHtmlProof(snap)'), 'dashboard.js harus menyediakan fallback bukti HTML offline jika jsPDF belum termuat');
    assert.ok(dash.includes('Bukti_Ujian_${safeModSlug}_'), 'Nama file bukti PDF harus mencantumkan nama modul');
    assert.ok(dash.includes('Rapor_Kuis_${safeModSlug}_'), 'Nama file rapor PDF harus mencantumkan nama modul');
    console.log('✅ Test 3 PASS: Auto-download rapor, tampilan skor instan, dan nama file bermodul terverifikasi.');
}

console.log('ALL RESULT SCREEN & AUTO-DOWNLOAD TESTS PASSED!');
