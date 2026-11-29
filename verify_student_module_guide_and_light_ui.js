const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

console.log('════════════════════════════════════════════════════════════════');
console.log('🧪 VERIFYING STUDENT MODULE GUIDE NOTICE & LIGHT-MODE UI FIXES');
console.log('════════════════════════════════════════════════════════════════\n');

let passed = 0;
let failed = 0;
function test(name, fn) {
    try {
        fn();
        console.log(`  ✓ [PASS] ${name}`);
        passed++;
    } catch (e) {
        console.error(`  ✗ [FAIL] ${name}\n    -> ${e.message}`);
        failed++;
    }
}

async function run() {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    const srcHtml = fs.readFileSync(path.join(__dirname, 'src', 'index.html'), 'utf8');
    const guruHtml = fs.readFileSync(path.join(__dirname, 'kuis_interaktif_dasbor_guru.html'), 'utf8');
    const srcGuruHtml = fs.readFileSync(path.join(__dirname, 'src', 'kuis_interaktif_dasbor_guru.html'), 'utf8');
    const css = fs.readFileSync(path.join(__dirname, 'css', 'style.css'), 'utf8');
    const srcCss = fs.readFileSync(path.join(__dirname, 'src', 'css', 'style.css'), 'utf8');
    const qe = fs.readFileSync(path.join(__dirname, 'js', 'quiz_engine.js'), 'utf8');
    const ai = fs.readFileSync(path.join(__dirname, 'js', 'ai_studio.js'), 'utf8');
    const st = fs.readFileSync(path.join(__dirname, 'js', 'storage.js'), 'utf8');

    test('Test 1: index.html and kuis_interaktif_dasbor_guru.html include #home-student-module-notice & clean .btn-warning', () => {
        for (const [label, docHtml] of [['index.html', html], ['kuis_interaktif_dasbor_guru.html', guruHtml]]) {
            assert(docHtml.includes('id="home-student-module-notice"'), `${label} must include #home-student-module-notice`);
            const remCardMatch = docHtml.match(/id="remedial-card"[\s\S]*?<\/div>\s*<div class="result-stats">/);
            assert(remCardMatch, `${label} must contain #remedial-card section`);
            assert(!remCardMatch[0].includes('color:#fff'), `${label} #remedial-card CTA must not force inline white text over yellow btn-warning`);
        }
        assert.strictEqual(html, srcHtml, 'index.html and src/index.html must match');
        assert.strictEqual(guruHtml, srcGuruHtml, 'kuis_interaktif_dasbor_guru.html and src mirror must match');
    });

    test('Test 2: Tryout topic summary card uses semantic light-safe CSS classes & mobile padding is not stacked 4x', () => {
        assert(qe.includes('tryout-summary-shell'), 'quiz_engine.js must render .tryout-summary-shell instead of hardcoded dark navy inline container');
        assert(!qe.includes('rgba(15, 23, 42, 0.75)'), 'quiz_engine.js must not inject hardcoded dark navy rgba(15, 23, 42, 0.75)');
        assert(css.includes('[data-theme="light"] .tryout-summary-shell'), 'css/style.css must define light theme override for .tryout-summary-shell');
        assert(css.includes('[data-theme="light"] .tryout-summary-title'), 'css/style.css must define light theme override for .tryout-summary-title');
        assert(css.includes('.exam-lock-review-pill'), 'css/style.css / quiz_engine.js should use .exam-lock-review-pill for readable locked review banner');
        assert(!css.includes('.app-container,\n    .screen,\n    .home-screen,\n    .glass-card {\n        padding-bottom: 120px') && !css.includes('.app-container,\r\n    .screen,\r\n    .home-screen,\r\n    .glass-card {\r\n        padding-bottom: 120px'), 'Mobile 120px padding-bottom must not stack on 4 nested containers');
        assert.strictEqual(css, srcCss, 'css/style.css and src/css/style.css must match');
    });

    test('Test 3: Class switch & goHome reset stale student display cleanly', () => {
        assert(qe.includes('updateHomeStudentDisplay()') && qe.indexOf('updateHomeStudentDisplay()') !== -1, 'onHomeClassChanged should call updateHomeStudentDisplay');
        assert(st.includes('nameInp.disabled = true'), 'goHome() must re-disable #input-name when class resets');
    });

    // Runtime sandbox test for #home-student-module-notice & #input-module annotations
    const mockEls = {};
    const makeEl = (id, tag = 'div') => {
        if (!mockEls[id]) {
            mockEls[id] = {
                id,
                tagName: tag.toUpperCase(),
                value: '',
                textContent: '',
                innerHTML: '',
                disabled: false,
                selectedIndex: 0,
                style: {},
                children: [],
                options: [],
                classList: {
                    _s: new Set(),
                    add(c) { this._s.add(c); },
                    remove(c) { this._s.delete(c); },
                    toggle(c, f) { if (f === undefined) { if (this._s.has(c)) this._s.delete(c); else this._s.add(c); } else if (f) this._s.add(c); else this._s.delete(c); },
                    contains(c) { return this._s.has(c); }
                },
                appendChild(ch) {
                    this.children.push(ch);
                    if (this.tagName === 'SELECT') this.options.push(ch);
                }
            };
            if (tag.toUpperCase() === 'SELECT') {
                Object.defineProperty(mockEls[id], 'innerHTML', {
                    get() { return this._html || ''; },
                    set(v) {
                        this._html = String(v || '');
                        if (this._html === '') {
                            this.children = [];
                            this.options = [];
                        }
                    }
                });
            }
        }
        return mockEls[id];
    };

    const records = [
        { name: 'BUDI SANTOSO', class: 'X E 1', moduleId: 'modul_detektif_fakta', score: 90, date: '22/11/2026' },
        { name: 'BUDI SANTOSO', class: 'X E 1', moduleId: 'modul_jaringan_keamanan', score: 65, isRemedial: false, date: '23/11/2026' },
        { name: 'BUDI SANTOSO', class: 'X E 1', moduleId: 'modul_hki_profesi_budaya', score: 74, isRemedial: true, remedialAttempt: true, originalScore: 60, remedialScore: 74, date: '24/11/2026' }
        // modul_etika_privasi_keamanan & modul_tryout_terpadu: BELUM DIKERJAKAN
    ];
    const store = {
        'quizmaster_active_exam_module_v1': 'all',
        'quizmaster_remedial_enabled': 'enabled',
        'quizmaster_submission_policy': 'single_only',
        'detektif_fakta_records_v2': JSON.stringify(records)
    };

    const sb = {
        console: { log() {}, warn() {}, error() {} },
        Date, Math, JSON, Array, Object, String, Number, Boolean, Set, Map, Promise, encodeURIComponent, decodeURIComponent, setTimeout, clearTimeout,
        navigator: {},
        localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
        sessionStorage: { _s: {}, getItem: k => sb.sessionStorage._s[k] || null, setItem: (k, v) => { sb.sessionStorage._s[k] = String(v); }, removeItem: k => { delete sb.sessionStorage._s[k]; } },
        document: {
            activeElement: null,
            getElementById: id => makeEl(id, (id === 'input-module' || id === 'input-class' || id === 'input-name') ? 'select' : 'div'),
            createElement: tag => ({ tagName: tag.toUpperCase(), value: '', textContent: '', selected: false, dataset: {} }),
            addEventListener: () => {}
        },
        addEventListener: () => {},
        loadRecords: () => records,
        QuizManager: {
            DEFAULT_MODULE: { id: 'modul_detektif_fakta', title: 'Misi Detektif Fakta: Uji Validitas Data', icon: '🕵️', questionCount: 20, kkm: 80, description: 'Uji Validitas' },
            NETWORK_SECURITY_MODULE: { id: 'modul_jaringan_keamanan', title: 'Penilaian Harian: Infrastruktur Jaringan & Keamanan Digital', icon: '🛡️', questionCount: 20, kkm: 80, description: 'Jaringan' },
            HKI_CULTURE_MODULE: { id: 'modul_hki_profesi_budaya', title: 'Penilaian Harian: Teknologi Digital, Profesi Informatika, Budaya & HKI', icon: '⚖️', questionCount: 20, kkm: 80, description: 'HKI' },
            ETIKA_PRIVASI_MODULE: { id: 'modul_etika_privasi_keamanan', title: 'Penilaian Harian: Etika, Privasi, dan Keamanan Digital', icon: '🔒', questionCount: 20, kkm: 80, description: 'Etika' },
            TRYOUT_TERPADU_MODULE: { id: 'modul_tryout_terpadu', title: 'Tryout Terpadu Informatika Kelas X (60 Soal • 6 Materi Inti)', icon: '🎯', questionCount: 60, kkm: 80, description: 'Tryout' },
            _active: 'modul_jaringan_keamanan',
            getActiveModuleId() { return this._active; },
            setActiveModuleId(id) { this._active = id; },
            async getAllModules() {
                return [this.NETWORK_SECURITY_MODULE, this.DEFAULT_MODULE, this.HKI_CULTURE_MODULE, this.ETIKA_PRIVASI_MODULE, this.TRYOUT_TERPADU_MODULE];
            }
        }
    };
    sb.window = sb;
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js', 'student_roster.js'), 'utf8'), sb);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js', 'storage.js'), 'utf8'), sb);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js', 'audio.js'), 'utf8'), sb);
    vm.runInContext(ai, sb);

    await sb.initModulesCatalog();
    makeEl('input-class', 'select').value = 'X E 1';
    makeEl('input-name', 'select').value = 'BUDI SANTOSO';

    test('Test 4: refreshHomeStudentModuleGuide shows exact "ANDA BELUM MENGERJAKAN INI" & "ANDA BELUM REMEDIAL INI" alerts + option tags', () => {
        assert.strictEqual(typeof sb.refreshHomeStudentModuleGuide, 'function', 'ai_studio.js must export refreshHomeStudentModuleGuide');
        sb.refreshHomeStudentModuleGuide({ skipCloud: true });

        const box = makeEl('home-student-module-notice');
        assert.notStrictEqual(box.style.display, 'none', 'Notice box must be visible when student class+name selected');
        assert(box.innerHTML.includes('ANDA BELUM MENGERJAKAN INI'), 'Must explicitly show ANDA BELUM MENGERJAKAN INI');
        assert(box.innerHTML.includes('Etika, Privasi'), 'Must list modul_etika_privasi_keamanan as belum dikerjakan');
        assert(box.innerHTML.includes('Tryout Terpadu'), 'Must list modul_tryout_terpadu as belum dikerjakan');

        assert(box.innerHTML.includes('ANDA BELUM REMEDIAL INI'), 'Must explicitly show ANDA BELUM REMEDIAL INI');
        assert(box.innerHTML.includes('Infrastruktur Jaringan'), 'Must list modul_jaringan_keamanan (65) under belum remedial');
        assert(!box.innerHTML.split('ANDA BELUM REMEDIAL INI')[1].includes('Budaya &amp; HKI') && !box.innerHTML.split('ANDA BELUM REMEDIAL INI')[1].includes('Budaya & HKI'), 'Already-exhausted remedial (HKI 74) must NOT appear under ANDA BELUM REMEDIAL INI');

        const opts = makeEl('input-module', 'select').options;
        const optJaringan = opts.find(o => o.value === 'modul_jaringan_keamanan');
        const optEtika = opts.find(o => o.value === 'modul_etika_privasi_keamanan');
        const optDetektif = opts.find(o => o.value === 'modul_detektif_fakta');
        const optHki = opts.find(o => o.value === 'modul_hki_profesi_budaya');
        assert(optEtika.textContent.includes('BELUM DIKERJAKAN'), 'Dropdown option for unsubmitted module must display BELUM DIKERJAKAN');
        assert(optJaringan.textContent.includes('BELUM REMEDIAL'), 'Dropdown option for <80 non-remedial module must display BELUM REMEDIAL');
        assert(optDetektif.textContent.includes('SUDAH LULUS'), 'Dropdown option for >=80 module must display SUDAH LULUS');
        assert(optHki.textContent.includes('SUDAH REMEDIAL'), 'Dropdown option for exhausted remedial must display SUDAH REMEDIAL');

        // Verify deleted records & wildcard cloud records behave accurately
        assert(ai.includes('filterDeletedRecords(rawMerged)'), 'Merged guide records must pass through filterDeletedRecords');
        const audioSrc = fs.readFileSync(path.join(__dirname, 'js', 'audio.js'), 'utf8');
        assert(audioSrc.includes("targetModId === '*'"), 'checkCloudStudentSubmission must support * wildcard for multi-module guide check');
    });

    console.log('\n════════════════════════════════════════════════════════════════');
    console.log(`📊 RESULT: ${passed} PASSED, ${failed} FAILED`);
    if (failed > 0) process.exit(1);
}

run().catch(err => {
    console.error(err);
    process.exit(1);
});
