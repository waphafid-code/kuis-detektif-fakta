const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function hasUnsafeNonAscii(str) {
    return /[^\x20-\x7E\r\n]/.test(String(str == null ? '' : str));
}

function makePdfMockHarness({ records = [], roster = null, filterClass = 'X E 1', filterModule = 'all', snap = null, postponed = false, cloudOk = true } = {}) {
    const calls = {
        texts: [],
        roundedRects: [],
        autoTables: [],
        saves: [],
        addPages: 0
    };

    function createDoc() {
        let pageCount = 1;
        let curFontSize = 10;
        let curFontStyle = 'normal';
        const doc = {
            internal: {
                getNumberOfPages: () => pageCount,
                pageSize: { getWidth: () => 210, getHeight: () => 297 }
            },
            setFillColor: () => {},
            setDrawColor: () => {},
            setLineWidth: () => {},
            line: () => {},
            rect: () => {},
            roundedRect: (x, y, w, h) => { calls.roundedRects.push({ x, y, w, h }); },
            setTextColor: () => {},
            setFont: (_fam, style) => { curFontStyle = style || 'normal'; },
            setFontSize: (sz) => { curFontSize = sz; },
            getTextWidth: (txt) => String(txt || '').length * curFontSize * (curFontStyle === 'bold' ? 0.23 : 0.205),
            splitTextToSize: (txt, maxW) => {
                const s = String(txt == null ? '' : txt);
                const approxChars = Math.max(8, Math.floor((maxW || 180) / (curFontSize * 0.21)));
                if (s.length <= approxChars) return [s];
                const words = s.split(/\s+/);
                const out = [];
                let line = '';
                words.forEach(w => {
                    const cand = line ? line + ' ' + w : w;
                    if (cand.length > approxChars && line) {
                        out.push(line);
                        line = w;
                    } else {
                        line = cand;
                    }
                });
                if (line) out.push(line);
                return out.length ? out : [s];
            },
            text: (txt, x, y, opts) => {
                calls.texts.push({
                    text: String(txt == null ? '' : txt),
                    x,
                    y,
                    fontSize: curFontSize,
                    opts: opts || {},
                    page: pageCount
                });
            },
            autoTable: (cfg) => {
                calls.autoTables.push(cfg);
                doc.lastAutoTable = { finalY: cfg && cfg._forceFinalY != null ? cfg._forceFinalY : 258 };
            },
            addPage: () => {
                pageCount++;
                calls.addPages++;
            },
            setPage: () => {},
            save: (fn) => { calls.saves.push(fn); }
        };
        return doc;
    }

    const lsStore = new Map([
        ['detektif_fakta_records_v2', JSON.stringify(records)],
        ['quizmaster_review_release_mode', postponed ? 'delayed' : 'open']
    ]);

    const els = {
        'filter-class': { value: filterClass },
        'filter-module': { value: filterModule }
    };

    const win = {
        addEventListener: () => {},
        dispatchEvent: () => {},
        location: { hostname: '' },
        jspdf: { jsPDF: function () { return createDoc(); } },
        _isCloudSaveInFlight: false,
        lastCloudDeliveryStatus: cloudOk
            ? { proofId: snap ? snap.proofId : 'SMAN4-TEST', savedToFirebase: true, savedToSupabase: true }
            : { proofId: snap ? snap.proofId : 'SMAN4-TEST', savedToFirebase: false, savedToSupabase: false },
        RaporExcel: {
            buildSnapshot: () => snap
        }
    };
    win.window = win;

    const ctx = vm.createContext({
        window: win,
        document: {
            addEventListener: () => {},
            getElementById: (id) => els[id] || null,
            querySelector: () => null,
            querySelectorAll: () => [],
            createElement: () => ({ style: {}, click: () => {} }),
            body: { appendChild: () => {}, removeChild: () => {} }
        },
        localStorage: {
            getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
            setItem: (k, v) => lsStore.set(k, String(v)),
            removeItem: (k) => lsStore.delete(k)
        },
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        navigator: { onLine: true },
        STUDENT_ROSTER: roster || { 'X E 1': ['BIANSAVA', 'NAJLA PUTRI ARUNI'] },
        sfxClick: () => {},
        sfxCorrect: () => {},
        sfxSuccess: () => {},
        sfxWrong: () => {},
        showToast: () => {},
        isReviewPostponed: () => postponed,
        getPendingRecords: () => [],
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Error, setTimeout, clearTimeout
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js', 'storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js', 'audio.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js', 'dashboard.js'), 'utf8'), ctx);

    return { ctx, calls };
}

// 1. Test exportStudentPDF (Postponed receipt): pure ASCII/WinAnsi, badge fit, long name/module safety, footer present
{
    const { ctx, calls } = makePdfMockHarness({
        postponed: true,
        cloudOk: true,
        snap: {
            score: 98,
            name: 'MUHAMMAD DZIKRI ALFARIZI PUTRA PRATAMA',
            cls: 'X E 4',
            isPassed: true,
            kkm: 80,
            maxStreak: 49,
            isRemedial: false,
            moduleId: 'modul_hki_profesi_budaya',
            moduleTitle: 'Penilaian Harian: Teknologi Digital, Profesi Informatika, Budaya & HKI (20 Soal)',
            proofId: 'SMAN4-XE4-98-MX05TYP7',
            rows: []
        }
    });

    const ok = ctx.exportStudentPDF({ isAutoDownload: false });
    assert.strictEqual(ok, true, 'exportStudentPDF postponed wajib berhasil');

    const badTexts = calls.texts.filter(t => hasUnsafeNonAscii(t.text));
    assert.strictEqual(
        badTexts.length,
        0,
        'exportStudentPDF postponed tidak boleh mencetak karakter non-ASCII/WinAnsi rusak: ' + JSON.stringify(badTexts.map(b => b.text))
    );

    const hasFooter = calls.texts.some(t => t.text.includes('Sistem Evaluasi Informatika SMAN 4 Padang'));
    assert.ok(hasFooter, 'Bukti PDF postponed harus menyertakan footer resmi SMAN 4 Padang');

    // Score badge box should not cram (>=80) overflowing right border: status label inside badge <= 24 chars per line
    const badgeStatusTexts = calls.texts.filter(t => t.x >= 134 && t.y >= 44 && t.y <= 70 && /STATUS:|REMEDIAL:/i.test(t.text));
    assert.ok(badgeStatusTexts.length >= 1, 'Badge status kelulusan wajib tercetak di kotak kanan');
    badgeStatusTexts.forEach(bt => {
        assert.ok(bt.text.length <= 24, `Teks status badge terlalu panjang/mepet tepi kotak (${bt.text.length} char): "${bt.text}"`);
    });

    // Long student name must be split/clamped before badge x=134
    const nameTexts = calls.texts.filter(t => t.x === 55 && t.y >= 46 && t.y <= 54);
    assert.ok(nameTexts.length >= 1, 'Nama siswa wajib tercetak');
    nameTexts.forEach(nt => {
        assert.ok(nt.text.length <= 36, `Baris nama siswa terlalu panjang & berisiko menabrak kotak skor: "${nt.text}"`);
    });
}

// 2. Test exportStudentPDF (Open/Tryout with Unicode symbols in question rows + footer margin)
{
    const { ctx, calls } = makePdfMockHarness({
        postponed: false,
        cloudOk: true,
        snap: {
            score: 98,
            name: 'BIANSAVA',
            cls: 'X E 4',
            isPassed: true,
            kkm: 80,
            maxStreak: 49,
            isRemedial: false,
            moduleId: 'modul_tryout_terpadu',
            moduleTitle: 'Tryout Terpadu Informatika Kelas X (60 Soal \u2022 6 Materi Inti)',
            proofId: 'SMAN4-XE4-98-MX05TYP7',
            rows: [
                {
                    no: 1,
                    difficulty: 'Sedang',
                    question: 'Jika nilai \u2265 80 maka siswa lulus \u2192 cek rumus Excel! \uD83D\uDD12',
                    result: 'BENAR',
                    points: 100,
                    maxPoints: 100,
                    key: '=IF(A1\u226580;"LULUS";"REMEDIAL") \u2014 Benar',
                    explanation: 'Gunakan operator \u2265 atau >= pada fungsi IF \u2022 bukan \u2264.'
                }
            ]
        }
    });

    const ok = ctx.exportStudentPDF({ isAutoDownload: false });
    assert.strictEqual(ok, true, 'exportStudentPDF terbuka wajib berhasil');

    const badTexts = calls.texts.filter(t => hasUnsafeNonAscii(t.text));
    assert.strictEqual(
        badTexts.length,
        0,
        'exportStudentPDF terbuka tidak boleh mencetak simbol non-ASCII (seperti bullet/em-dash/\u2265): ' + JSON.stringify(badTexts.map(b => b.text))
    );

    assert.strictEqual(calls.autoTables.length, 1, 'Tabel soal wajib dibuat saat review terbuka');
    const tbl = calls.autoTables[0];
    assert.ok(tbl.margin && tbl.margin.bottom >= 20, 'Margin bawah autoTable minimal 20mm agar tidak bertabrakan dengan footer');
    tbl.body.forEach((row, idx) => {
        row.forEach((cell, cIdx) => {
            assert.strictEqual(
                hasUnsafeNonAscii(cell),
                false,
                `Sel autoTable baris ${idx} kolom ${cIdx} masih mengandung karakter non-ASCII rawan rusak di PDF: "${cell}"`
            );
        });
    });
}

// 3. Test exportTeacherPDF for non-Jaringan/non-Fakta modules (e.g. modul_tryout_terpadu) & ASCII safety
{
    const records = [
        {
            name: 'BIANSAVA',
            class: 'X E 4',
            score: 98,
            correct: 59,
            total: 60,
            duration: '12m 10s',
            time: '15.41.37',
            date: '28/11/2026',
            moduleId: 'modul_tryout_terpadu'
        },
        {
            name: 'MUHAMMAD DZIKRI',
            class: 'X E 5',
            score: 80,
            correct: 48,
            total: 60,
            isRemedial: true,
            originalScore: 72,
            remedialScore: 80,
            duration: '14m 02s',
            time: '18.42.00',
            date: '29/11/2026',
            moduleId: 'modul_tryout_terpadu'
        },
        {
            name: 'OTHER FAKTA STUDENT',
            class: 'X E 4',
            score: 85,
            moduleId: 'modul_detektif_fakta'
        }
    ];

    const { ctx, calls } = makePdfMockHarness({
        records,
        filterClass: 'X E 4',
        filterModule: 'modul_tryout_terpadu'
    });

    ctx.exportTeacherPDF();

    const joined = calls.texts.map(t => t.text).join('\n');
    assert.ok(!joined.includes('MISI DETEKTIF FAKTA'), 'Filter Tryout tidak boleh tercetak sebagai MISI DETEKTIF FAKTA');
    assert.ok(/TRY\s*OUT TERPADU|TRYOUT TERPADU/i.test(joined), 'Header PDF filter Tryout wajib menyebut Tryout Terpadu');

    const badTexts = calls.texts.filter(t => hasUnsafeNonAscii(t.text));
    assert.strictEqual(
        badTexts.length,
        0,
        'exportTeacherPDF tidak boleh mencetak karakter non-ASCII (\u2265 / em-dash): ' + JSON.stringify(badTexts.map(b => b.text))
    );

    const tbl = calls.autoTables[0];
    assert.ok(tbl, 'exportTeacherPDF harus membuat autoTable');
    assert.strictEqual(tbl.body.length, 1, 'Filter X E 4 + Tryout harus hanya memuat 1 siswa Tryout X E 4');
    assert.strictEqual(tbl.body[0][1], 'BIANSAVA', 'Siswa Tryout X E 4 harus BIANSAVA, bukan siswa Detektif Fakta');

    assert.ok(calls.saves[0] && /Tryout_Terpadu/i.test(calls.saves[0]), `Nama file PDF guru harus mencerminkan modul Tryout Terpadu, bukan ${calls.saves[0]}`);
}

// 4. Test exportTeacherPDF comparative mode ('all') + remedial arrow ASCII + no broken hourglass emoji
{
    const records = [
        { name: 'BIANSAVA', class: 'X E 1', score: 98, moduleId: 'modul_tryout_terpadu' },
        { name: 'NAJLA PUTRI ARUNI', class: 'X E 1', score: 91, isRemedial: true, originalScore: 70, remedialScore: 95, moduleId: 'modul_etika_privasi_keamanan' }
    ];
    const { ctx, calls } = makePdfMockHarness({
        records,
        roster: { 'X E 1': ['BIANSAVA', 'NAJLA PUTRI ARUNI'] },
        filterClass: 'X E 1',
        filterModule: 'all'
    });

    ctx.exportTeacherPDF();

    const badTexts = calls.texts.filter(t => hasUnsafeNonAscii(t.text));
    assert.strictEqual(badTexts.length, 0, 'exportTeacherPDF mode all tidak boleh ada teks non-ASCII: ' + JSON.stringify(badTexts.map(b => b.text)));

    const tbl = calls.autoTables[0];
    assert.ok(tbl, 'exportTeacherPDF mode all wajib membuat autoTable');
    tbl.body.forEach((row, rIdx) => {
        row.forEach((cell, cIdx) => {
            assert.strictEqual(
                hasUnsafeNonAscii(cell),
                false,
                `Mode all sel (${rIdx},${cIdx}) masih punya karakter non-ASCII rusak: "${cell}"`
            );
        });
    });

    // Signature must still be rendered even when autoTable finalY is near bottom (258 > 250)!
    const hasSig = calls.texts.some(t => t.text.includes('MUHAMMAD HAFIDH PUTRA ROSHADI'));
    assert.ok(hasSig, 'Tanda tangan guru wajib tetap tercetak di halaman baru saat tabel berakhir di bawah halaman');
}

console.log('✅ ALL PDF LAYOUT & ASCII SAFETY TESTS PASSED!');
