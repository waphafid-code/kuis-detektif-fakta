const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

console.log('=== VERIFIKASI QA KOMPREHENSIF: LANJUT QUIZ, UI/UX, FRONTEND & BACKEND ===');

function createBaseCtx() {
    const lsMap = new Map();
    const ssMap = new Map();
    const els = {};
    const getEl = (id) => {
        if (!els[id]) {
            els[id] = {
                id,
                value: '',
                textContent: '',
                innerHTML: '',
                style: {},
                classList: {
                    _set: new Set(),
                    add(c) { this._set.add(c); },
                    remove(c) { this._set.delete(c); },
                    contains(c) { return this._set.has(c); }
                },
                querySelector: () => ({ innerHTML: '', textContent: '' }),
                querySelectorAll: () => [],
                addEventListener: () => {},
                appendChild: () => {}
            };
        }
        return els[id];
    };
    const win = {
        innerWidth: 1024,
        innerHeight: 768,
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => {},
        location: { hostname: '' },
        scrollTo: () => {},
        history: { pushState: () => {} }
    };
    const ctx = vm.createContext({
        window: win,
        document: {
            getElementById: getEl,
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener: () => {},
            body: { appendChild: () => {}, style: {}, classList: { add: () => {}, remove: () => {}, contains: () => false } },
            documentElement: { scrollTop: 0, setAttribute: () => {} }
        },
        localStorage: {
            getItem: k => lsMap.has(k) ? lsMap.get(k) : null,
            setItem: (k, v) => lsMap.set(k, String(v)),
            removeItem: k => lsMap.delete(k)
        },
        sessionStorage: {
            getItem: k => ssMap.has(k) ? ssMap.get(k) : null,
            setItem: (k, v) => ssMap.set(k, String(v)),
            removeItem: k => ssMap.delete(k)
        },
        navigator: { onLine: true },
        AbortController: class AbortController { constructor() { this.signal = {}; } abort() {} },
        fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }),
        requestAnimationFrame: () => {},
        setTimeout: () => 1,
        clearTimeout: () => {},
        setInterval: () => 1,
        clearInterval: () => {},
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error, encodeURIComponent, decodeURIComponent
    });
    ctx.window.window = ctx.window;
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/firebase_sync.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/quiz_engine.js'), 'utf8'), ctx);
    return { ctx, getEl, lsMap, ssMap };
}

async function testRemedialSessionSaveAndRestorePreservesQuestionsAndProgress() {
    const { ctx, getEl } = createBaseCtx();
    const twentyQs = Array.from({ length: 20 }, (_, i) => ({
        id: 'q' + i, type: 'mcq', q: 'Soal ' + i, options: ['A', 'B'], answer: 0, points: 5, explanation: 'OK'
    }));
    ctx.QuizManager = {
        getActiveModuleId: () => 'modul_jaringan_keamanan',
        getActiveModule: () => ({ id: 'modul_jaringan_keamanan', title: 'Jaringan', kkm: 80 }),
        setActiveModuleId: () => {},
        loadQuestionsForModule: async () => twentyQs.map(q => ({ ...q }))
    };
    ctx.window.QuizManager = ctx.QuizManager;
    ctx.getCheatToleranceLimit = () => 5;
    ctx.initAudio = () => {};
    ctx.loadQuestion = () => {};
    ctx.broadcastExamTabLock = () => {};
    ctx.setExamPrivacyShield = () => {};
    ctx.startBGM = () => {};
    ctx.showToast = () => {};
    ctx.switchScreen = () => {};

    vm.runInContext(`
        screens.quiz.classList.add('active');
        studentName = 'HANIFA';
        studentClass = 'X E 4';
        currentActiveModule = { id: 'modul_jaringan_keamanan', title: 'Jaringan', kkm: 80 };
        isRemedialSession = true;
        remedialSourceRecord = { name: 'HANIFA', class: 'X E 4', moduleId: 'modul_jaringan_keamanan', score: 65, wrongQuestions: [2, 5, 9, 14] };
        quizData = [2, 5, 9, 14].map(i => ({ id: 'q' + i, type: 'mcq', q: 'Soal ' + i, options: ['A', 'B'], answer: 0, points: 5 }));
        shuffledQuizOrder = [3, 1, 0, 2];
        answeredCorrectly = [true, null, null, null];
        detailedAnswers = [null, null, null, { qIndex: 3, isCorrect: true, pointsEarned: 5, maxPoints: 5, selectedIndices: [0], correctIndices: [0] }];
        currentQ = 0;
        cheatStrikes = 4;
        earnedPointsTotal = 5;
        totalPossiblePoints = 20;
        saveCurrentQuizSession();
        // Reset RAM state like page reload
        quizData = [];
        answeredCorrectly = [];
        detailedAnswers = [];
        shuffledQuizOrder = [];
        cheatStrikes = 0;
    `, ctx);

    await ctx.restoreQuizSession();
    const restoredLen = vm.runInContext('quizData.length', ctx);
    const restoredStrikes = vm.runInContext('cheatStrikes', ctx);
    const restoredDetail = vm.runInContext('detailedAnswers[3] && detailedAnswers[3].isCorrect', ctx);
    const restoredQ = vm.runInContext('currentQ', ctx);
    assert.strictEqual(restoredLen, 4, 'Restored remedial session MUST load only the 4 remedial questions, not all 20!');
    assert.strictEqual(restoredDetail, true, 'Answered remedial progress MUST NOT be wiped on reload!');
    assert.strictEqual(restoredQ, 1, 'currentQ must advance past already-checked question 0 -> 1!');
    assert.strictEqual(restoredStrikes, 4, 'cheatStrikes must respect configured tolerance limit (5), not clamp down to 3!');
    console.log('✅ Test 1 PASS: Resume remedial mempertahankan tepat 4 soal, progres terjaga, & toleransi pelanggaran tidak turun.');
}

function testApprovedLockClearsOnUnfinishedCheckAndGoHomeStopsPollingHijack() {
    const { ctx, getEl } = createBaseCtx();
    const key = 'modul_jaringan_keamanan::X E 2::SISWA A';
    ctx.localStorage.setItem('quizmaster_cloud_teacher_approvals', JSON.stringify({
        [key]: { key, status: 'approved', approvedAt: Date.now(), approvedLockId: 'lk1' }
    }));
    ctx.localStorage.setItem('quizmaster_cloud_cheat_locks', JSON.stringify({
        [key]: { key, lockId: 'lk1', status: 'approved', lockedAt: Date.now() - 5000 }
    }));

    vm.runInContext(`
        screens.quiz.classList.add('active');
        studentName = 'SISWA A';
        studentClass = 'X E 2';
        currentActiveModule = { id: 'modul_jaringan_keamanan' };
        quizData = [{ id: 'q0', type: 'mcq', q: 'Q', options: ['A', 'B'], answer: 0, points: 5 }];
        shuffledQuizOrder = [0];
        answeredCorrectly = [null];
        detailedAnswers = [null];
        isLockedForTeacherApproval = true;
        saveCurrentQuizSession();
        isLockedForTeacherApproval = false;
        screens.quiz.classList.remove('active');
        screens.home.classList.add('active');
    `, ctx);

    // Reload when lock was ALREADY approved -> MUST open resume-modal, NEVER cheat-warning-modal!
    ctx.checkUnfinishedSession();
    assert.ok(!getEl('cheat-warning-modal').classList.contains('active'), 'Approved session MUST NOT open cheat-warning-modal on reload');
    assert.ok(getEl('resume-modal').classList.contains('active'), 'Approved session MUST offer resume-modal cleanly');

    // Exiting locked exam to home must clear pending polling hijack context
    vm.runInContext(`isLockedForTeacherApproval = true; _pendingApprovalContext = { key: '${key}', name: 'SISWA A', cls: 'X E 2', moduleId: 'modul_jaringan_keamanan' };`, ctx);
    ctx.exitLockedExamToHome();
    const lockFlag = vm.runInContext('isLockedForTeacherApproval', ctx);
    const pendCtx = vm.runInContext('_pendingApprovalContext', ctx);
    assert.strictEqual(lockFlag, false, 'exitLockedExamToHome MUST reset isLockedForTeacherApproval');
    assert.strictEqual(pendCtx, null, 'exitLockedExamToHome MUST clear _pendingApprovalContext so home is never hijacked');
    console.log('✅ Test 2 PASS: Reload setelah persetujuan guru membuka modal lanjut tanpa kunci palsu, dan kembali ke beranda aman.');
}

async function testFirebaseTombstoneRespectsNewerSubmission() {
    const { ctx } = createBaseCtx();
    const oldTombstoneTs = Date.now() - 600000;
    const newAttemptTs = Date.now() - 10000;
    ctx.localStorage.setItem('detektif_fakta_records_v2', JSON.stringify([{
        name: 'BUDI', class: 'X E 1', moduleId: 'modul_jaringan_keamanan', score: 85, timestamp: newAttemptTs, submittedAt: newAttemptTs
    }]));
    let shallowCalls = 0, tombCalls = 0;
    ctx.fetch = async (u) => {
        if (String(u).includes('shallow=true')) {
            shallowCalls++;
            return { ok: true, json: async () => ({ 'del_budi_XE1_modul_jaringan_keamanan': true }) };
        }
        if (String(u).includes('del_budi')) {
            tombCalls++;
            return {
                ok: true,
                json: async () => ({
                    student_name: '__TOMBSTONE__',
                    wrong_questions: { tombstone: true, deletedName: 'BUDI', deletedClass: 'X E 1', deletedModule: 'modul_jaringan_keamanan', timestamp: oldTombstoneTs }
                })
            };
        }
        return { ok: true, json: async () => null };
    };
    const purged = await ctx.verifyAndPurgeIfDeletedByTeacher('BUDI', 'X E 1', 'modul_jaringan_keamanan');
    assert.strictEqual(shallowCalls, 1, 'Expected shallow tombstone scan call');
    assert.ok(tombCalls >= 1, 'Expected tombstone entry fetch');
    assert.strictEqual(purged, false, 'Old Firebase tombstone MUST NOT purge a newer local/cloud submission (prevents infinite retakes!)');
    console.log('✅ Test 3 PASS: Tombstone Firebase lama tidak lagi memicu pengerjaan ulang tanpa batas.');
}

function testUiUxHtmlCssApostropheAndServerFixes() {
    const indexHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    assert.ok(indexHtml.includes('id="pin-error-msg"') && indexHtml.includes('id="pin-error-text"'), 'index.html must include #pin-error-msg and #pin-error-text');
    assert.ok(!/^\s*text-security:/m.test(indexHtml) && !indexHtml.includes('; text-security:'), 'index.html must not contain unknown CSS property text-security');
    const toastMatch = indexHtml.match(/id="toast-msg"[^>]*z-index:\s*(\d+)/);
    assert.ok(toastMatch && Number(toastMatch[1]) > 100000, '#toast-msg z-index in index.html must sit above .modal-overlay (100000)');

    const guruHtml = fs.readFileSync(path.join(__dirname, 'kuis_interaktif_dasbor_guru.html'), 'utf8');
    const guruToastMatch = guruHtml.match(/id="toast-msg"[^>]*z-index:\s*(\d+)/);
    assert.ok(guruToastMatch && Number(guruToastMatch[1]) > 100000, '#toast-msg z-index in kuis_interaktif_dasbor_guru.html must sit above .modal-overlay (100000)');

    // Check dashboard.js has ZERO raw single-quoted '${escapeHtml(item.name)}' onclick traps
    const dashJs = fs.readFileSync(path.join(__dirname, 'js/dashboard.js'), 'utf8');
    assert.ok(!dashJs.includes("onclick=\"openDeleteStudentModuleModal('${escapeHtml(item.name)}'"), 'dashboard.js must use encodeURIComponent/decodeURIComponent instead of raw escapeHtml in single-quoted onclick');
    assert.ok(!dashJs.includes("onclick=\"remindStudent('${escapeHtml(item.name)}'"), 'remindStudent onclick must be apostrophe-safe');

    // Check confirmClearData protects __SYSTEM_CONFIG__ and __MODULE_DATA__
    assert.ok(dashJs.includes("neq('student_class', '__SYSTEM_CONFIG__')"), 'confirmClearData must never delete __SYSTEM_CONFIG__ rows');

    // Check server.js supports x-admin-token hash + moduleId filter on DELETE
    const srv = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
    assert.ok(srv.includes('x-admin-token'), 'server.js must validate x-admin-token from dashboard');
    assert.ok(srv.includes('moduleId'), 'server.js DELETE /api/scores must respect moduleId');

    // Check flushPendingRecords selects duration
    const stJs = fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8');
    assert.ok(stJs.includes('select=id,duration,wrong_questions'), 'flushPendingRecords dedup select must include duration');
    console.log('✅ Test 4 PASS: UI/UX PIN error, toast z-index, apostrophe safety, clearData protection & server.js fixes verified.');
}

(async () => {
    await testRemedialSessionSaveAndRestorePreservesQuestionsAndProgress();
    testApprovedLockClearsOnUnfinishedCheckAndGoHomeStopsPollingHijack();
    await testFirebaseTombstoneRespectsNewerSubmission();
    testUiUxHtmlCssApostropheAndServerFixes();
    console.log('ALL CONTINUE-QUIZ, UI/UX & BACKEND QA TESTS PASSED!');
})().catch(err => {
    console.error('❌ FAIL:', err);
    process.exit(1);
});
