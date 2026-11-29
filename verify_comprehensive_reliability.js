const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

console.log('=== VERIFIKASI RELIABILITAS END-TO-END (TDD SLICES) ===');

async function runSlice1KeepalivePrimary() {
    // Seam: initSupabaseClient() membekali Supabase SDK dengan global.fetch keepalive: true untuk POST < 55KB,
    // dan jika SDK gagal/timeout maka Direct REST fallback tetap mengirim POST dengan keepalive: true!
    let sdkInsertCalled = 0;
    const fetchCalls = [];
    const localMap = new Map();
    const win = {
        addEventListener: () => {},
        dispatchEvent: () => {},
        location: { hostname: '' },
        supabase: {
            createClient: (url, key, clientOpts) => ({
                from: (tbl) => ({
                    insert: async (rows) => {
                        sdkInsertCalled++;
                        if (clientOpts && clientOpts.global && typeof clientOpts.global.fetch === 'function') {
                            const r = await clientOpts.global.fetch(`${url}/rest/v1/${tbl}`, {
                                method: 'POST',
                                body: JSON.stringify(rows[0])
                            });
                            return { error: r.ok ? null : new Error('SDK fetch error') };
                        }
                        return { error: null };
                    }
                })
            })
        }
    };
    win.window = win;

    const ctx = vm.createContext({
        window: win,
        document: { getElementById: () => null, addEventListener: () => {} },
        localStorage: {
            getItem: k => localMap.has(k) ? localMap.get(k) : null,
            setItem: (k, v) => localMap.set(k, String(v)),
            removeItem: k => localMap.delete(k)
        },
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        navigator: { onLine: true },
        saveRecordToFirebase: async () => true,
        fetch: async (url, opts) => {
            fetchCalls.push({ url, opts: opts || {} });
            return { ok: true, status: 201, text: async () => '' };
        },
        CustomEvent: function CustomEvent(t, c) { this.type = t; this.detail = c && c.detail; },
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error, setTimeout, clearTimeout
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), ctx);
    if (typeof ctx.initSupabaseClient === 'function') ctx.initSupabaseClient();

    const res = await ctx.saveRecord({
        name: 'PUTRI NAJLA ANDRIKA',
        class: 'X E 2',
        score: 92,
        correct: 55,
        total: 60,
        moduleId: 'modul_tryout_terpadu',
        duration: '24m 10s',
        time: '12:55 WIB',
        date: '29/11/2026'
    });

    assert.strictEqual(res.savedToSupabase, true, 'Supabase save harus sukses');
    assert.strictEqual(sdkInsertCalled, 1, 'SDK insert tetap berjalan saat tersedia');
    assert.strictEqual(fetchCalls.length, 1, 'SDK harus memanggil global.fetch yang dikonfigurasi initSupabaseClient');
    assert.strictEqual(fetchCalls[0].opts.keepalive, true, 'POST < 55KB melalui SDK wajib menerima keepalive: true dari wrapper initSupabaseClient');
    console.log('✅ Slice 1 PASS: initSupabaseClient menyuntikkan keepalive: true ke semua POST < 55KB baik jalur SDK maupun REST fallback.');
}

async function runSlice2StaleAndCompletedSessionGuard() {
    // Seam: checkUnfinishedSession() & restoreQuizSession() di quiz_engine.js
    // 1. Sesi usang dari kemarin (> 6 jam, bahkan jika isLockedForTeacherApproval: true) TIDAK BOLEH munculkan resume modal / mengunci beranda.
    // 2. Sesi backup lokal untuk modul yang SUDAH selesai/remedial oleh siswa di loadRecords() TIDAK BOLEH dipulihkan lewat restoreQuizSession().
    const localMap = new Map();
    const sessMap = new Map();
    const resumeCls = new Set();
    let approvalLockShown = 0;
    let homeSwitched = 0;
    let quizSwitched = 0;
    const fakeEls = {
        'resume-modal': { classList: { add: c => resumeCls.add(c), remove: c => resumeCls.delete(c), contains: c => resumeCls.has(c) } },
        'resume-student-name': { textContent: '' },
        'resume-student-info': { textContent: '' },
        'cheat-warning-modal': { classList: { add: () => {}, remove: () => {}, contains: () => false } }
    };

    const storageCode = fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8');
    const audioCode = fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8');
    const qeCode = fs.readFileSync(path.join(__dirname, 'js/quiz_engine.js'), 'utf8');

    const win = { addEventListener: () => {}, dispatchEvent: () => {}, location: { hostname: '' }, setTimeout, clearTimeout };
    win.window = win;
    const mockRecords = [{
        name: 'PUTRI NAJLA ANDRIKA',
        class: 'X E 2',
        score: 80,
        moduleId: 'modul_jaringan_keamanan',
        isRemedial: true,
        date: '27/11/2026',
        timestamp: Date.now() - 48 * 3600 * 1000
    }];

    const ctx = vm.createContext({
        window: win,
        document: {
            getElementById: id => fakeEls[id] || null,
            addEventListener: () => {},
            querySelectorAll: () => [],
            querySelector: () => null
        },
        localStorage: {
            getItem: k => localMap.has(k) ? localMap.get(k) : null,
            setItem: (k, v) => localMap.set(k, String(v)),
            removeItem: k => localMap.delete(k)
        },
        sessionStorage: {
            getItem: k => sessMap.has(k) ? sessMap.get(k) : null,
            setItem: (k, v) => sessMap.set(k, String(v)),
            removeItem: k => sessMap.delete(k)
        },
        navigator: { onLine: true },
        QuizManager: {
            getActiveModuleId: () => 'modul_jaringan_keamanan',
            setActiveModuleId: () => {},
            getActiveModule: () => ({ id: 'modul_jaringan_keamanan', title: 'Jaringan' }),
            getAllModules: async () => [{ id: 'modul_jaringan_keamanan', title: 'Jaringan' }],
            loadQuestionsForModule: async () => Array.from({ length: 20 }, (_, i) => ({ id: i + 1, type: 'mcq', q: `Q${i}`, options: ['A', 'B'], answer: 0 }))
        },
        showTeacherApprovalWaitModal: () => { approvalLockShown++; },
        showToast: () => {},
        sfxClick: () => {},
        switchScreen: (s) => { if (s === 'home') homeSwitched++; if (s === 'quiz') quizSwitched++; },
        loadQuestion: () => {},
        startTimer: () => {},
        initAudio: () => {},
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error, setTimeout, clearTimeout,
        CustomEvent: function CustomEvent(t, c) { this.type = t; this.detail = c && c.detail; }
    });

    vm.runInContext(storageCode, ctx);
    vm.runInContext(audioCode, ctx);
    vm.runInContext(qeCode, ctx);

    // Override helpers inside ctx after load
    ctx.loadRecords = () => mockRecords;
    ctx.window.loadRecords = () => mockRecords;
    ctx.showTeacherApprovalWaitModal = () => { approvalLockShown++; };
    ctx.switchScreen = (s) => { if (s === 'home') homeSwitched++; if (s === 'quiz') quizSwitched++; };
    localMap.set('quizmaster_remedial_enabled', 'enabled');
    localMap.set('quizmaster_submission_policy', 'allow_remedy');

    // Case 2A: Backup sesi dari 24 jam yang lalu dengan lock aktif di localStorage
    const oldSession = {
        studentName: 'PUTRI NAJLA ANDRIKA',
        studentClass: 'X E 2',
        moduleId: 'modul_jaringan_keamanan',
        currentQ: 5,
        score: 4,
        shuffledQuizOrder: Array.from({ length: 20 }, (_, i) => i),
        answeredCorrectly: new Array(20).fill(null),
        detailedAnswers: new Array(20).fill(null),
        quizStartTime: Date.now() - 25 * 3600 * 1000,
        savedAt: Date.now() - 24 * 3600 * 1000,
        isRemedialSession: false,
        cheatStrikes: 3,
        isLockedForTeacherApproval: true,
        lockReason: 'Pindah Tab'
    };
    oldSession._sig = ctx.computeSessionChecksum(oldSession);
    localMap.set('quizmaster_active_exam_session_backup', JSON.stringify(oldSession));

    ctx.checkUnfinishedSession();
    assert.strictEqual(approvalLockShown, 0, 'Sesi usang 24 jam lalu tidak boleh memicu modal kunci anti-cheat saat siswa membuka web hari ini');
    assert.strictEqual(resumeCls.has('active'), false, 'Sesi usang 24 jam lalu tidak boleh memunculkan modal Lanjutkan Kuis');
    assert.strictEqual(localMap.get('quizmaster_active_exam_session_backup') || null, null, 'Sesi usang harus dibersihkan dari localStorage');

    // Case 2B: Sesi baru (< 1 jam) namun modul modul_jaringan_keamanan SUDAH dituntaskan oleh PUTRI (remedial 80) -> restoreQuizSession harus MENOLAK
    const recentAlreadyDone = {
        studentName: 'PUTRI NAJLA ANDRIKA',
        studentClass: 'X E 2',
        moduleId: 'modul_jaringan_keamanan',
        currentQ: 19,
        score: 18,
        shuffledQuizOrder: Array.from({ length: 20 }, (_, i) => i),
        answeredCorrectly: new Array(20).fill(true),
        detailedAnswers: new Array(20).fill(null),
        quizStartTime: Date.now() - 10 * 60 * 1000,
        savedAt: Date.now() - 5 * 60 * 1000,
        isRemedialSession: false,
        cheatStrikes: 0,
        isLockedForTeacherApproval: false
    };
    recentAlreadyDone._sig = ctx.computeSessionChecksum(recentAlreadyDone);
    localMap.set('quizmaster_active_exam_session_backup', JSON.stringify(recentAlreadyDone));

    await ctx.restoreQuizSession();
    assert.strictEqual(quizSwitched, 0, 'restoreQuizSession tidak boleh masuk ke layar kuis jika modul sudah diselesaikan siswa');
    assert.strictEqual(localMap.get('quizmaster_active_exam_session_backup') || null, null, 'Backup modul yang sudah tuntas harus dihapus saat restore ditolak');
    console.log('✅ Slice 2 PASS: Sesi usang (>6 jam / beda hari) & sesi modul yang sudah diselesaikan ditolak & dibersihkan aman.');
}

async function runSlice3OrderAndDualBackendRetry() {
    // Seam: finishQuiz() wajib memulai saveRecord(record) SEBELUM exportStudentPDF (auto-download),
    // serta menjalankan startDeliveryRetry jika salah satu backend (mis. Supabase) gagal walaupun Firebase sukses!
    const callOrder = [];
    let retryStartedCount = 0;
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
        'remedial-card': { style: { display: 'none' } },
        'btn-start-remedial': { style: { display: 'none' } },
        'res-correct': { textContent: '' },
        'res-wrong': { textContent: '' },
        'res-streak': { textContent: '' },
        'review-list': { innerHTML: '' },
        'screen-result': { classList: { contains: () => true } }
    };
    const win = {
        addEventListener: () => {},
        dispatchEvent: () => {},
        location: { hostname: '' },
        scrollTo: () => {},
        QuizManager: {
            getActiveModuleId: () => 'modul_tryout_terpadu',
            getActiveModule: () => ({ id: 'modul_tryout_terpadu', title: 'Tryout Terpadu 60 Soal' })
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
        switchScreen: () => {},
        stopTimer: () => {},
        stopBGM: () => {},
        exitExamFullscreen: () => {},
        releaseExamTabLock: () => {},
        setExamPrivacyShield: () => {},
        removeExamWatermark: () => {},
        releaseExamWakeLock: () => {},
        loadRecords: () => [],
        loadSubmissionPolicy: () => 'single_only',
        loadRemedialSetting: () => 'disabled',
        isReviewPostponed: () => false,
        sfxVictory: () => {},
        shootConfetti: () => {},
        spawnRandomEmojis: () => {},
        sfxCorrect: () => {},
        sfxWrong: () => {},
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

    // Stub global runtime state & collaborators at the finishQuiz seam
    vm.runInContext(`
        studentName = 'PUTRI NAJLA ANDRIKA';
        studentClass = 'X E 2';
        quizData = [{ q: 'Q1', options: ['A', 'B'], answer: 0, points: 5, topicCode: 'M1' }];
        shuffledQuizOrder = [0];
        answeredCorrectly = [true];
        detailedAnswers = [{ qIndex: 0, selectedIndices: [0], correctIndices: [0], isCorrect: true, pointsEarned: 5, maxPoints: 5, topicCode: 'M1' }];
        quizStartTime = Date.now() - 60000;
        earnedPointsTotal = 5;
        totalPossiblePoints = 5;
        currentActiveModule = { id: 'modul_tryout_terpadu', title: 'Tryout Terpadu 60 Soal' };
    `, ctx);

    ctx.switchScreen = () => {};
    ctx.shootConfetti = () => {};
    ctx.spawnRandomEmojis = () => {};
    ctx.sfxVictory = () => {};
    ctx.saveRecord = async (rec) => {
        callOrder.push('saveRecord');
        // Simulasi skenario kritis: Firebase sukses, tetapi Supabase gagal sesaat!
        return { success: true, savedToFirebase: true, savedToSupabase: false, proofId: rec.submissionProofId };
    };
    ctx.exportStudentPDF = () => {
        callOrder.push('exportStudentPDF');
        return true;
    };
    ctx.startDeliveryRetry = () => {
        retryStartedCount++;
    };

    ctx.finishQuiz();
    await new Promise(r => setImmediate(r));
    await new Promise(r => setImmediate(r));

    assert.strictEqual(callOrder[0], 'saveRecord', 'saveRecord() wajib dimulai SEBELUM exportStudentPDF() agar pengiriman cloud tetap berjalan meski download PDF mengalihkan fokus tab');
    assert.strictEqual(retryStartedCount, 1, 'Jika Supabase gagal walau Firebase sukses, startDeliveryRetry() wajib dipicu agar tidak hilang dari Dasbor Guru');
    console.log('✅ Slice 3 PASS: finishQuiz mengirim saveRecord sebelum auto-download PDF & memicu retry saat salah satu backend gagal.');
}

async function runSlice4CloudPollPreservesStudentModule() {
    // Seam: applyCloudSharedStateToLocal() saat mode === 'all' TIDAK BOLEH mereset pilihan modul siswa
    // (mis. modul_tryout_terpadu di #input-module / sessionStorage) kembali ke modul_jaringan_keamanan!
    let activeMod = 'modul_tryout_terpadu';
    const localMap = new Map();
    const sessMap = new Map();
    sessMap.set('user_chosen_module_id', 'modul_tryout_terpadu');
    const homeSel = { value: 'modul_tryout_terpadu' };

    const win = {
        addEventListener: () => {},
        dispatchEvent: () => {},
        location: { hostname: '' },
        QuizManager: {
            getActiveModuleId: () => activeMod,
            setActiveModuleId: (id) => { activeMod = id; }
        }
    };
    win.window = win;

    const ctx = vm.createContext({
        window: win,
        document: {
            getElementById: id => (id === 'input-module' ? homeSel : null),
            addEventListener: () => {}
        },
        localStorage: {
            getItem: k => localMap.has(k) ? localMap.get(k) : null,
            setItem: (k, v) => localMap.set(k, String(v)),
            removeItem: k => localMap.delete(k)
        },
        sessionStorage: {
            getItem: k => sessMap.has(k) ? sessMap.get(k) : null,
            setItem: (k, v) => sessMap.set(k, String(v)),
            removeItem: k => sessMap.delete(k)
        },
        navigator: { onLine: true },
        QuizManager: win.QuizManager,
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error, setTimeout, clearTimeout
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), ctx);

    ctx.applyCloudSharedStateToLocal({
        activeExamModuleMode: 'all',
        activeModuleId: 'modul_etika_privasi_keamanan',
        updatedAt: Date.now()
    });

    assert.strictEqual(activeMod, 'modul_tryout_terpadu', 'Background cloud poll tidak boleh menimpa pilihan modul_tryout_terpadu siswa');
    assert.strictEqual(homeSel.value, 'modul_tryout_terpadu', 'Dropdown #input-module wajib tetap bertahan pada Tryout');
    console.log('✅ Slice 4 PASS: Background cloud poll mempertahankan pilihan modul siswa (Tryout).');
}

(async () => {
    await runSlice1KeepalivePrimary();
    await runSlice2StaleAndCompletedSessionGuard();
    await runSlice3OrderAndDualBackendRetry();
    await runSlice4CloudPollPreservesStudentModule();
    console.log('ALL SLICES SO FAR PASSED!');
})().catch(err => {
    console.error('❌ FAIL:', err);
    process.exit(1);
});
