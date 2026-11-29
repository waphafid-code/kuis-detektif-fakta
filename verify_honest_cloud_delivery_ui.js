const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

console.log('=== VERIFIKASI KEJUJURAN UI STATUS PENGIRIMAN DATABASE (ZERO FALSE SAFETY) ===');

async function testNoFalseSafetyClaimsWhenCloudFailsOrPending() {
    let releaseCloud;
    const postponedDescEl = { innerHTML: '' };
    const fakeEls = {
        'score-ring': { style: {} },
        'score-ring-text': { textContent: '', style: {} },
        'score-progress-circle': { style: { setProperty: () => {} } },
        'result-module-name': { textContent: '' },
        'result-student-identity': { textContent: '' },
        'result-auto-download-note': { style: { display: 'none' } },
        'proof-id-code': { textContent: '' },
        'submission-proof-banner': { style: {} },
        'proof-status-pill': { innerHTML: '', style: {}, onclick: null },
        'proof-timestamp-badge': { textContent: '' },
        'proof-details-text': { innerHTML: '' },
        'proof-title-text': { textContent: '', style: {} },
        'proof-remedial-badge': { style: { display: 'none' }, textContent: '' },
        'kkm-status-banner': { className: '', innerHTML: '' },
        'result-title': { textContent: '', style: {} },
        'result-desc': { textContent: '' },
        'tryout-topic-summary-card': { style: { display: 'none' }, innerHTML: '' },
        'remedial-card': { style: { display: 'none' }, querySelector: () => null },
        'btn-start-remedial': { style: { display: 'none' } },
        'res-correct': { textContent: '' },
        'res-wrong': { textContent: '' },
        'res-streak': { textContent: '' },
        'review-list': { innerHTML: '' },
        'review-postponed-card': { style: { display: 'none' }, querySelector: () => postponedDescEl },
        'review-postponed-badge': { innerHTML: '', textContent: '' },
        'screen-result': { classList: { contains: () => true } }
    };

    const win = {
        addEventListener: () => {},
        dispatchEvent: () => {},
        location: { hostname: '' },
        scrollTo: () => {},
        QuizManager: {
            getActiveModuleId: () => 'modul_jaringan_keamanan',
            getActiveModule: () => ({ id: 'modul_jaringan_keamanan', title: 'Penilaian Harian: Jaringan', kkm: 80 })
        }
    };
    win.window = win;

    const ctx = vm.createContext({
        window: win,
        document: {
            getElementById: id => fakeEls[id] || null,
            addEventListener: () => {},
            querySelector: () => null,
            querySelectorAll: () => [],
            documentElement: { scrollTop: 0 },
            body: { scrollTop: 0 }
        },
        localStorage: (() => {
            const m = new Map();
            return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
        })(),
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        navigator: { onLine: false },
        QuizManager: win.QuizManager,
        loadRecords: () => [],
        loadSubmissionPolicy: () => 'single_only',
        loadRemedialSetting: () => 'disabled',
        isReviewPostponed: () => true,
        requestAnimationFrame: () => {},
        setTimeout: () => 1,
        clearTimeout: () => {},
        setInterval: () => 1,
        clearInterval: () => {},
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/quiz_engine.js'), 'utf8'), ctx);

    ctx.switchScreen = () => {};
    ctx.shootConfetti = () => {};
    ctx.spawnRandomEmojis = () => {};
    ctx.sfxVictory = () => {};
    ctx.sfxCorrect = () => {};
    ctx.sfxWrong = () => {};
    ctx.exportStudentPDF = () => false;
    ctx.saveRecord = (rec) => new Promise(res => {
        releaseCloud = () => res({ success: true, savedToFirebase: false, savedToSupabase: false, proofId: rec.submissionProofId });
    });

    vm.runInContext(`
        studentName = 'RAFIIF FAIRUZ';
        studentClass = 'X E 4';
        currentActiveModule = { id: 'modul_jaringan_keamanan', title: 'Penilaian Harian: Jaringan', kkm: 80 };
        quizData = [{ id: 1, type: 'mcq', q: 'Q1', options: ['A', 'B'], answer: 0, points: 100 }];
        shuffledQuizOrder = [0];
        answeredCorrectly = [true];
        detailedAnswers = [{ qIndex: 0, isCorrect: true, isPartial: false, pointsEarned: 100, maxPoints: 100, selectedIndices: [0], correctIndices: [0] }];
        quizStartTime = Date.now() - 60000;
        totalPossiblePoints = 100;
        earnedPointsTotal = 100;
    `, ctx);

    ctx.finishQuiz();

    // Fase 1: Cloud BELUM merespons -> DILARANG mengklaim "telah terkirim / tersimpan resmi" di result-desc, proofDetail, maupun postponedCard!
    assert.ok(!fakeEls['result-desc'].textContent.includes('Nilai telah tersimpan dan terkirim'), 'result-desc DILARANG mengklaim sudah terkirim saat server belum membalas!');
    assert.ok(!postponedDescEl.innerHTML.includes('berhasil dikumpulkan &amp; tersimpan resmi') && !postponedDescEl.innerHTML.includes('berhasil dikumpulkan & tersimpan resmi'), 'postponedCard DILARANG mengklaim tersimpan resmi di Dasbor Guru saat server belum membalas!');

    // Fase 2: Kedua backend GAGAL (offline / jaringan putus)
    releaseCloud();
    await new Promise(r => setImmediate(r));
    await new Promise(r => setImmediate(r));

    assert.ok(!fakeEls['proof-details-text'].innerHTML.includes('Tersimpan aman'), 'Saat gagal kirim ke server, DILARANG keras menampilkan kata "Tersimpan aman"!');
    assert.ok(!fakeEls['proof-title-text'].textContent.includes('BUKTI RESMI: HASIL UJIAN TERVERIFIKASI'), 'Saat gagal kirim ke server, #proof-title-text DILARANG menampilkan "BUKTI RESMI: HASIL UJIAN TERVERIFIKASI"!');
    assert.ok(fakeEls['proof-title-text'].textContent.includes('BELUM TERKIRIM'), 'Saat gagal kirim ke server, #proof-title-text harus memperingatkan BELUM TERKIRIM!');
    assert.ok(fakeEls['proof-status-pill'].style.background === '#ef4444' || fakeEls['proof-status-pill'].innerHTML.includes('GAGAL'), 'Saat gagal total, pill status harus merah/peringatan keras bahwa nilai BELUM masuk database!');
    assert.ok(!fakeEls['result-desc'].textContent.includes('Nilai telah tersimpan dan terkirim'), 'Saat gagal kirim ke server, result-desc harus memperingatkan bahwa nilai BELUM tercatat di Dasbor Guru!');
    console.log('✅ Test 1 PASS: UI hasil tidak pernah berbohong saat cloud pending ataupun gagal.');
}

function testStaticSourcesContainZeroFalseSafetyWording() {
    const files = [
        'index.html',
        'kuis_interaktif_dasbor_guru.html',
        'js/quiz_engine.js',
        'js/dashboard.js'
    ];
    const forbidden = [
        'Terkirim Aman ke Server Guru',
        'TERSIMPAN AMAN DI PERANGKAT',
        'Jawaban berhasil diamankan di perangkat & terhubung ke Dasbor Guru',
        'Tenang! Jawaban tersimpan aman di HP',
        'Sedang Mengirim / Tersimpan Aman di Perangkat',
        'Tersimpan aman di Memori Lokal',
        'Tersimpan di Cloud Database &amp; Dasbor Guru',
        'Nilai Anda sudah tersimpan resmi di buku nilai'
    ];
    for (const f of files) {
        const text = fs.readFileSync(path.join(__dirname, f), 'utf8');
        for (const phrase of forbidden) {
            assert.ok(!text.includes(phrase), `${f} masih mengandung kalimat menyesatkan: "${phrase}"`);
        }
    }
    console.log('✅ Test 2 PASS: Nol kalimat "aman/terkirim" menyesatkan di seluruh HTML & JS utama.');
}

function testHtmlFallbackAndTryoutPdfIncludeCloudStatus() {
    let capturedHtml = '';
    const pdfTexts = [];
    const ctx = vm.createContext({
        window: {
            addEventListener: () => {},
            removeEventListener: () => {},
            _isCloudSaveInFlight: false,
            lastCloudDeliveryStatus: { proofId: 'SMAN4-TEST-1', savedToFirebase: false, savedToSupabase: false },
            RaporExcel: {
                buildSnapshot: () => ({
                    score: 85,
                    name: 'HABIBI RIDHO',
                    cls: 'X E 4',
                    isPassed: true,
                    kkm: 80,
                    maxStreak: 12,
                    moduleId: 'modul_jaringan_keamanan',
                    moduleTitle: 'Penilaian Harian: Jaringan',
                    proofId: 'SMAN4-TEST-1',
                    isRemedial: false,
                    rows: [{ no: 1, difficulty: 'Mudah', question: 'Q1', result: 'BENAR', points: 100, maxPoints: 100, key: 'A', explanation: 'Ok' }]
                })
            },
            jspdf: {
                jsPDF: function () {
                    return {
                        setFillColor: () => {},
                        rect: () => {},
                        setTextColor: () => {},
                        setFont: () => {},
                        setFontSize: () => {},
                        setDrawColor: () => {},
                        roundedRect: () => {},
                        text: (t) => pdfTexts.push(String(t)),
                        autoTable: () => {},
                        internal: { getNumberOfPages: () => 1 },
                        setPage: () => {},
                        save: () => {}
                    };
                }
            }
        },
        document: {
            addEventListener: () => {},
            getElementById: () => null,
            querySelector: () => null,
            querySelectorAll: () => [],
            createElement: () => ({ style: {}, click: () => {} }),
            body: { appendChild: () => {}, removeChild: () => {} }
        },
        Blob: function (parts) { capturedHtml = parts.join(''); },
        URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
        localStorage: { getItem: () => null },
        getPendingRecords: () => [],
        isReviewPostponed: () => true,
        sfxClick: () => {},
        sfxCorrect: () => {},
        sfxSuccess: () => {},
        sfxWrong: () => {},
        showToast: () => {},
        setTimeout: () => 1,
        console, Date, Math, JSON, String, Number, Boolean, Array, Object
    });
    ctx.window.window = ctx.window;
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/dashboard.js'), 'utf8'), ctx);

    // 3A. Failed cloud -> postponed PDF & HTML fallback MUST NOT claim "BUKTI TANDA TERIMA" / "BUKTI RESMI" / "dikumpulkan oleh sistem ujian resmi"
    const okHtml = ctx.downloadFallbackHtmlProof(ctx.window.RaporExcel.buildSnapshot());
    assert.strictEqual(okHtml, true);
    assert.ok(capturedHtml.includes('BELUM TERKIRIM') || capturedHtml.includes('BELUM TERKONFIRMASI'), 'Fallback HTML proof must warn when cloud delivery failed');
    assert.ok(capturedHtml.includes('CATATAN SKOR LOKAL - BELUM MASUK SERVER GURU!'), 'Fallback HTML proof heading must warn when cloud failed');
    assert.ok(capturedHtml.includes('BUKAN BUKTI RESMI'), 'Fallback HTML proof must explicitly state BUKAN BUKTI RESMI when cloud failed');

    ctx.exportStudentPDF({ isAutoDownload: true });
    assert.ok(!pdfTexts.some(t => t.includes('BUKTI TANDA TERIMA PENGUMPULAN UJIAN RESMI')), 'Postponed PDF MUST NOT print official receipt title when cloud failed!');
    assert.ok(!pdfTexts.some(t => t.includes('telah dikumpulkan oleh sistem ujian resmi')), 'Postponed PDF MUST NOT claim submitted to official exam system when cloud failed!');
    assert.ok(pdfTexts.some(t => t.includes('BELUM TERKIRIM KE SERVER GURU') || t.includes('BELUM TERCATAT DI DASBOR GURU')), 'Postponed PDF must warn strongly when cloud failed');

    // 3B. In-flight cloud (during synchronous auto-download) -> honest SLIP SEMENTARA
    ctx.window._isCloudSaveInFlight = true;
    pdfTexts.length = 0;
    ctx.exportStudentPDF({ isAutoDownload: true });
    assert.ok(pdfTexts.some(t => t.includes('SLIP SKOR SEMENTARA')), 'In-flight auto-downloaded PDF must label itself SLIP SKOR SEMENTARA');
    assert.ok(!pdfTexts.some(t => t.includes('BUKTI TANDA TERIMA PENGUMPULAN UJIAN RESMI')), 'In-flight PDF must NOT falsely claim final official receipt');
    ctx.window._isCloudSaveInFlight = false;

    // 3C. Tryout / Open-review PDF (!isPostponed) -> failed cloud still warns on top of PDF, full cloud prints Terkirim Penuh
    ctx.isReviewPostponed = () => false;
    ctx.window.RaporExcel.buildSnapshot = () => ({
        score: 85, name: 'HABIBI RIDHO', cls: 'X E 4', isPassed: true, kkm: 80, maxStreak: 12,
        moduleId: 'modul_tryout_terpadu', moduleTitle: 'Tryout Terpadu Informatika', proofId: 'SMAN4-TEST-1', isRemedial: false,
        rows: [{ no: 1, difficulty: 'Mudah', question: 'Q1', result: 'BENAR', points: 100, maxPoints: 100, key: 'A', explanation: 'Ok' }]
    });
    pdfTexts.length = 0;
    ctx.exportStudentPDF({ isAutoDownload: true });
    assert.ok(pdfTexts.some(t => t.includes('Status Cloud') && t.includes('BELUM TERKIRIM KE SERVER GURU')), 'Tryout/Open PDF must warn when cloud failed');

    // 3D. Full cloud (both Firebase & Supabase) -> Official receipt allowed!
    ctx.isReviewPostponed = () => true;
    ctx.window.lastCloudDeliveryStatus = { proofId: 'SMAN4-TEST-1', savedToFirebase: true, savedToSupabase: true };
    pdfTexts.length = 0;
    capturedHtml = '';
    ctx.downloadFallbackHtmlProof(ctx.window.RaporExcel.buildSnapshot());
    assert.ok(capturedHtml.includes('Terkirim Penuh ke Cloud Guru'), 'Fallback HTML proof must confirm full cloud delivery once both backends succeed');
    ctx.exportStudentPDF({ isAutoDownload: true });
    assert.ok(pdfTexts.some(t => t.includes('Status Cloud') && t.includes('Terkirim Penuh ke Cloud Guru')), 'Postponed PDF must show Terkirim Penuh once both backends succeed');
    console.log('✅ Test 3 PASS: PDF & HTML fallback 100% jujur di kondisi gagal, menunggu, dan terkirim penuh.');
}

(async () => {
    await testNoFalseSafetyClaimsWhenCloudFailsOrPending();
    testStaticSourcesContainZeroFalseSafetyWording();
    testHtmlFallbackAndTryoutPdfIncludeCloudStatus();
    console.log('ALL HONEST CLOUD DELIVERY UI TESTS PASSED!');
})().catch(err => {
    console.error('❌ FAIL:', err);
    process.exit(1);
});
