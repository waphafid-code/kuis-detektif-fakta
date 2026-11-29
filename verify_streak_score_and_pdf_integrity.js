const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

console.log('=== VERIFIKASI INTEGRITAS STREAK, SKOR KANONIKAL & BUKTI PDF ===');

// 1. Reproduksi kasus nyata Putri Najla:
//    20 soal modul_jaringan_keamanan (14 full correct @5=70, 3 partial @3=9, 3 wrong @0=0 => 79/100)
//    bahkan jika earnedPointsTotal = 96 dan maxStreak = 21 korup sebelum finishQuiz() atau restoreQuizSession(),
//    finishQuiz() wajib menghitung ulang skor = 79 dan maxStreak <= 20 (tepat sesuai urutan jawaban)!
async function testCanonicalScoreAndStreakNeverExceedsQuestionCount() {
    let savedRecord = null;
    const fakeEls = {
        'score-ring': { style: {} },
        'score-ring-text': { textContent: '', style: {} },
        'score-progress-circle': { style: { setProperty: () => {} } },
        'result-module-name': { textContent: '' },
        'result-student-identity': { textContent: '' },
        'result-auto-download-note': { style: { display: 'none' } },
        'proof-id-code': { textContent: '' },
        'proof-status-pill': { innerHTML: '', style: {}, onclick: null },
        'proof-timestamp-badge': { textContent: '' },
        'proof-details-text': { innerHTML: '' },
        'proof-title-text': { textContent: '' },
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
        'screen-result': { classList: { contains: () => false } }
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
        navigator: { onLine: true },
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
    ctx.saveRecord = async (rec) => {
        savedRecord = rec;
        return { success: true, savedToFirebase: true, savedToSupabase: true, proofId: rec.submissionProofId };
    };

    // Setup 20 soal: 14 benar penuh (@5=70), 3 sebagian (@3=9), 3 salah (@0=0) -> total kanonikal = 79
    // Urutan play: 0..19, salah di 0,12,14; sebagian di 5,9,17 -> maxStreak beruntun kanonikal = 4 (indeks 1,2,3,4)!
    // Sengaja set earnedPointsTotal = 96 dan maxStreak = 21 (simulasi state korup)!
    vm.runInContext(`
        studentName = 'PUTRI NAJLA ANDRIKA';
        studentClass = 'X E 2';
        currentActiveModule = { id: 'modul_jaringan_keamanan', title: 'Penilaian Harian: Infrastruktur Jaringan & Keamanan Digital', kkm: 80 };
        quizData = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, type: 'mcq', q: 'Q' + i, options: ['A','B','C','D'], answer: 0, points: 5 }));
        shuffledQuizOrder = Array.from({ length: 20 }, (_, i) => i);
        const partialIdx = new Set([5, 9, 17]);
        const wrongIdx = new Set([0, 12, 14]);
        answeredCorrectly = quizData.map((_, i) => !wrongIdx.has(i));
        detailedAnswers = quizData.map((_, i) => {
            if (wrongIdx.has(i)) return { qIndex: i, isCorrect: false, isPartial: false, pointsEarned: 0, maxPoints: 5, selectedIndices: [3], correctIndices: [0] };
            if (partialIdx.has(i)) return { qIndex: i, isCorrect: false, isPartial: true, pointsEarned: 3, maxPoints: 5, selectedIndices: [0], correctIndices: [0,1] };
            return { qIndex: i, isCorrect: true, isPartial: false, pointsEarned: 5, maxPoints: 5, selectedIndices: [0], correctIndices: [0] };
        });
        quizStartTime = Date.now() - 600000;
        totalPossiblePoints = 100;
        earnedPointsTotal = 96; // KORUP: seharusnya 79!
        streak = 21;            // KORUP: lebih dari 20 soal!
        maxStreak = 21;         // KORUP: mustahil pada 20 soal!
    `, ctx);

    ctx.finishQuiz();
    await new Promise(r => setImmediate(r));

    assert.ok(savedRecord, 'Record hasil kuis harus dikirim ke saveRecord');
    assert.strictEqual(savedRecord.score, 79, `Skor akhir wajib dihitung kanonikal dari detailedAnswers (79), bukan state mutabel korup (${savedRecord.score})`);
    assert.ok(ctx.window.lastQuizResult.maxStreak <= 20, `maxStreak (${ctx.window.lastQuizResult.maxStreak}) TIDAK PERNAH boleh melebihi jumlah soal (20)!`);
    assert.strictEqual(ctx.window.lastQuizResult.maxStreak, 4, `maxStreak kanonikal untuk 4 benar beruntun harus 4 (bukan ${ctx.window.lastQuizResult.maxStreak})`);
    console.log('✅ Test 1 PASS: Skor & maxStreak selalu dihitung kanonikal dari detailedAnswers (mustahil streak 21 pada 20 soal).');
}

// 2. Uji kejujuran & kebersihan karakter PDF bukti submit di dashboard.js:
//    - Tidak boleh memanggil emoji rusak (Ø=Ý) atau '≥' di Helvetica jsPDF
//    - Tidak boleh berbohong 'Terverifikasi Aman di Peladen Sekolah (Supabase)' jika status pengiriman belum terkonfirmasi!
function testPdfReceiptHonestyAndCleanFont() {
    const textsPrinted = [];
    const mockDoc = {
        internal: { getNumberOfPages: () => 1 },
        setFillColor: () => {},
        rect: () => {},
        setDrawColor: () => {},
        roundedRect: () => {},
        setTextColor: () => {},
        setFont: () => {},
        setFontSize: () => {},
        text: (txt) => { textsPrinted.push(String(txt)); },
        autoTable: () => {},
        setPage: () => {},
        save: () => {}
    };
    const win = {
        addEventListener: () => {},
        dispatchEvent: () => {},
        location: { hostname: '' },
        jspdf: { jsPDF: function() { return mockDoc; } },
        _isCloudSaveInFlight: true,
        lastCloudDeliveryStatus: { proofId: 'SMAN4-XE2-85-TESTPDF', savedToFirebase: false, savedToSupabase: false },
        RaporExcel: {
            buildSnapshot: () => ({
                score: 85, name: 'PUTRI NAJLA ANDRIKA', cls: 'X E 2',
                isPassed: true, kkm: 80, maxStreak: 5, isRemedial: false,
                moduleId: 'modul_jaringan_keamanan', moduleTitle: 'Penilaian Harian: Jaringan',
                proofId: 'SMAN4-XE2-85-TESTPDF', rows: []
            })
        }
    };
    win.window = win;

    const ctx = vm.createContext({
        window: win,
        document: { getElementById: () => null, addEventListener: () => {} },
        localStorage: { getItem: (k) => k === 'quizmaster_review_release_mode' ? 'delayed' : null, setItem: () => {}, removeItem: () => {} },
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        navigator: { onLine: false },
        sfxSuccess: () => {},
        sfxCorrect: () => {},
        sfxWrong: () => {},
        showToast: () => {},
        isReviewPostponed: () => true,
        getPendingRecords: () => [{ record: { submissionProofId: 'SMAN4-XE2-85-TESTPDF' }, syncedFb: false, syncedSb: false }],
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error, setTimeout, clearTimeout
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/dashboard.js'), 'utf8'), ctx);

    const ok = ctx.exportStudentPDF({ isAutoDownload: true });
    assert.strictEqual(ok, true, 'PDF receipt harus tetap berhasil digenerate');
    const joined = textsPrinted.join('\n');
    assert.ok(!joined.includes('🔒'), 'PDF Helvetica tidak boleh mencetak emoji UTF-16 🔒 yang berubah jadi Ø=Ý');
    assert.ok(!joined.includes('≥'), 'Badge status PDF tidak boleh memakai ≥ yang rawan terpotong di WinAnsi');
    assert.ok(!joined.includes('Terverifikasi Aman di Peladen Sekolah (Supabase)'), 'PDF tidak boleh berbohong bahwa nilai sudah masuk Supabase saat status masih belum terkirim!');
    console.log('✅ Test 2 PASS: PDF bersih dari karakter Ø=Ý/≥ dan jujur soal status pengiriman cloud.');
}

(async () => {
    await testCanonicalScoreAndStreakNeverExceedsQuestionCount();
    testPdfReceiptHonestyAndCleanFont();
    console.log('ALL STREAK, SCORE & PDF INTEGRITY TESTS PASSED!');
})().catch(err => {
    console.error('❌ FAIL:', err);
    process.exit(1);
});
