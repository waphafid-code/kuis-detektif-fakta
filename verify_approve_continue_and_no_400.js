const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

console.log('=== VERIFIKASI IZIN LANJUT GURU, ANTI-400 SUPABASE & MERGE INTEGRITY ===');

const VALID_SB_COLS = new Set([
    'student_name', 'student_class', 'score', 'correct_count', 'total_questions',
    'wrong_questions', 'duration', 'time_str', 'quiz_date'
]);

function makeStorageAndAudioCtx(extra = {}) {
    const lsMap = new Map();
    const ssMap = new Map();
    const win = {
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => {},
        location: { hostname: '' },
        ...(extra.window || {})
    };
    const ctx = vm.createContext({
        window: win,
        document: {
            addEventListener: () => {},
            getElementById: () => null,
            querySelector: () => null,
            querySelectorAll: () => [],
            ...(extra.document || {})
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
        fetch: extra.fetch || (async () => ({ ok: true, status: 200, json: async () => [] })),
        setTimeout: extra.setTimeout || (() => 1),
        clearTimeout: () => {},
        setInterval: () => 1,
        clearInterval: () => {},
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error, encodeURIComponent, decodeURIComponent
    });
    ctx.window.window = ctx.window;
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), ctx);
    return ctx;
}

async function testUploadAllUsesValidSupabaseColumns() {
    const insertedRows = [];
    const ctx = makeStorageAndAudioCtx();
    const mockSb = {
        from: () => ({
            insert: async (rows) => {
                insertedRows.push(...rows);
                for (const row of rows) {
                    const bad = Object.keys(row).filter(k => !VALID_SB_COLS.has(k));
                    if (bad.length > 0) {
                        return { error: { code: '400', message: 'Could not find columns: ' + bad.join(',') } };
                    }
                }
                return { error: null };
            }
        })
    };
    ctx.__mockSb = mockSb;
    vm.runInContext('supabaseClient = __mockSb; window.supabaseClient = __mockSb;', ctx);
    ctx.showToast = () => {};
    ctx.sfxClick = () => {};
    ctx.sfxCorrect = () => {};
    ctx.syncWithBackend = async () => true;
    ctx.loadRecords = () => [{
        name: 'SISWA UJI',
        class: 'X E 2',
        moduleId: 'modul_jaringan_keamanan',
        moduleTitle: 'Penilaian Harian: Jaringan',
        score: 88,
        correct: 18,
        total: 20,
        wrongQuestions: [1, 2],
        detailedAnswers: [{ qIndex: 0, isCorrect: true, pointsEarned: 5, maxPoints: 5 }],
        submissionProofId: 'SMAN4-XE2-88-TEST',
        duration: '7m 10s',
        time: '09:10 WIB',
        date: '29/11/2026',
        tabSwitchCount: 1,
        isCheated: false
    }];

    await ctx.uploadAllLocalRecordsToSupabase();
    assert.strictEqual(insertedRows.length, 1, 'Expected 1 inserted row');
    const badCols = Object.keys(insertedRows[0]).filter(k => !VALID_SB_COLS.has(k));
    assert.deepStrictEqual(badCols, [], 'uploadAllLocalRecordsToSupabase MUST NOT send non-existent Supabase columns: ' + badCols.join(','));
    assert.strictEqual(insertedRows[0].wrong_questions.proofId, 'SMAN4-XE2-88-TEST', 'Must preserve proofId inside wrong_questions JSONB');
    console.log('✅ Test 1 PASS: uploadAllLocalRecordsToSupabase 100% bebas kolom invalid / HTTP 400.');
}

function testMergeCleanScoreAlwaysBeatsCheatZero() {
    const ctx = makeStorageAndAudioCtx();
    const cheatZero = {
        name: 'PUTRI NAJLA ANDRIKA',
        class: 'X E 2',
        moduleId: 'modul_jaringan_keamanan',
        score: 0,
        correct: 0,
        total: 20,
        isCheated: true,
        cheatReason: 'Keluar Tab',
        statusNote: '🚨 DISKUALIFIKASI',
        duration: 'Diskualifikasi',
        time: '09:00 WIB',
        date: '29/11/2026',
        timestamp: 1000,
        submissionProofId: 'SMAN4-CHEAT-0'
    };
    const cleanRetake = {
        name: 'PUTRI NAJLA ANDRIKA',
        class: 'X E 2',
        moduleId: 'modul_jaringan_keamanan',
        score: 88,
        correct: 18,
        total: 20,
        isCheated: false,
        cheatReason: null,
        statusNote: null,
        duration: '8m 15s',
        time: '09:15 WIB',
        date: '29/11/2026',
        timestamp: 2000,
        submissionProofId: 'SMAN4-CLEAN-88'
    };

    const m1 = ctx.mergeRecordsList([cleanRetake], [cheatZero]);
    const m2 = ctx.mergeRecordsList([cheatZero], [cleanRetake]);
    const cheatWithTabs = { ...cheatZero, tabSwitchCount: 4 };
    const cleanMissingTabs = { ...cleanRetake };
    delete cleanMissingTabs.tabSwitchCount;
    const m3 = ctx.mergeRecordsList([cleanMissingTabs], [cheatWithTabs]);
    for (const m of [m1, m2, m3]) {
        assert.strictEqual(m.length, 1);
        assert.strictEqual(m[0].score, 88, 'Merged score must remain 88');
        assert.strictEqual(m[0].isCheated, false, 'Clean approved retake MUST NOT be overwritten with isCheated: true!');
        assert.strictEqual(m[0].duration, '8m 15s', 'Duration MUST NOT be overwritten with Diskualifikasi!');
        assert.strictEqual(m[0].statusNote, null, 'Clean retake MUST NOT keep DISKUALIFIKASI statusNote!');
    }
    assert.strictEqual(m3[0].tabSwitchCount, 0, 'tabSwitchCount from cheatZero MUST NOT leak onto clean record!');
    console.log('✅ Test 2 PASS: mergeRecordsList menjaga nilai sah tidak tertimpa isCheated/Diskualifikasi/tabSwitchCount lama.');
}

async function testClockSkewApprovalAndRelockSecurity() {
    const ctx = makeStorageAndAudioCtx();
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/quiz_engine.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/dashboard.js'), 'utf8'), ctx);

    ctx.isTeacherAuthValid = () => true;
    ctx.renderTeacherApprovalQueue = () => {};
    ctx.renderDashboard = () => {};
    ctx.showToast = () => {};
    ctx.sfxCorrect = () => {};
    ctx.saveCloudSharedState = async () => true;

    const teacherNow = Date.now();
    const skewedAheadTs = teacherNow + 180000;
    const key = 'modul_jaringan_keamanan::X E 2::RAFIIF FAIRUZ';
    const lock1Id = 'lock_' + skewedAheadTs + '_abc12';

    ctx.localStorage.setItem('quizmaster_cloud_cheat_locks', JSON.stringify({
        [key]: {
            key,
            lockId: lock1Id,
            name: 'RAFIIF FAIRUZ',
            class: 'X E 2',
            moduleId: 'modul_jaringan_keamanan',
            status: 'pending',
            lockedAt: skewedAheadTs
        }
    }));

    // Teacher approves lock #1
    await ctx.approveStudentContinueQuiz(key, 'RAFIIF FAIRUZ', 'X E 2', 'modul_jaringan_keamanan');
    const state1 = ctx.getStudentLockState('RAFIIF FAIRUZ', 'X E 2', 'modul_jaringan_keamanan');
    assert.strictEqual(state1.status, 'approved', 'Lock #1 must unlock immediately even with student clock ahead');
    assert.strictEqual(state1.locked, false);

    // Student later cheats AGAIN with reverse clock skew (student clock < teacher approval timestamp!) -> MUST re-lock cleanly!
    const earlierClockTs = teacherNow - 60000;
    const lock2Id = 'lock_' + earlierClockTs + '_xyz99';
    ctx.localStorage.setItem('quizmaster_cloud_cheat_locks', JSON.stringify({
        [key]: {
            key,
            lockId: lock2Id,
            name: 'RAFIIF FAIRUZ',
            class: 'X E 2',
            moduleId: 'modul_jaringan_keamanan',
            status: 'pending',
            lockedAt: earlierClockTs
        }
    }));
    const stateRelock = ctx.getStudentLockState('RAFIIF FAIRUZ', 'X E 2', 'modul_jaringan_keamanan');
    assert.strictEqual(stateRelock.status, 'pending', 'New lockId #2 MUST NOT inherit old approval under reverse clock skew!');
    assert.strictEqual(stateRelock.locked, true);

    // Teacher queue MUST show lock #2!
    const pendingItems = ctx.getPendingCheatApprovalItems();
    assert.ok(pendingItems.some(x => x.lockId === lock2Id), 'Teacher queue MUST surface new re-lock lockId #2!');

    // Async race: applyCloudSharedStateToLocal receives stale cloud 'approved' for lock #1 while local has pending lock #2 -> MUST preserve pending lock #2!
    ctx.applyCloudSharedStateToLocal({
        cheatLockRequests: {
            [key]: { key, lockId: lock1Id, name: 'RAFIIF FAIRUZ', class: 'X E 2', moduleId: 'modul_jaringan_keamanan', status: 'approved', resolvedAt: teacherNow }
        }
    });
    const stateAfterRace = ctx.getStudentLockState('RAFIIF FAIRUZ', 'X E 2', 'modul_jaringan_keamanan');
    assert.strictEqual(stateAfterRace.status, 'pending', 'Stale cloud lock #1 approval MUST NOT overwrite newer local pending lock #2!');

    // Old score-0 cheat attempt from before approval must be hidden by filterDeletedRecords, while clean new attempt stays visible
    const filtered = ctx.filterDeletedRecords([
        {
            name: 'RAFIIF FAIRUZ',
            class: 'X E 2',
            moduleId: 'modul_jaringan_keamanan',
            score: 0,
            isCheated: true,
            duration: 'Diskualifikasi',
            timestamp: skewedAheadTs
        },
        {
            name: 'RAFIIF FAIRUZ',
            class: 'X E 2',
            moduleId: 'modul_jaringan_keamanan',
            score: 85,
            isCheated: false,
            duration: '6m 00s',
            timestamp: skewedAheadTs + 5000
        }
    ]);
    assert.strictEqual(filtered.length, 1, 'Pre-approval score-0 cheat record should be hidden while post-approval score 85 stays visible');
    assert.strictEqual(filtered[0].score, 85);
    console.log('✅ Test 3 PASS: Persetujuan Guru kebal clock-skew kedua arah, aman dari race, dan re-lock aktif bila curang lagi.');
}

function testValidateSessionRestoreEligibilityAndRemedialCap() {
    const ctx = makeStorageAndAudioCtx();
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/quiz_engine.js'), 'utf8'), ctx);
    ctx.loadSubmissionPolicy = () => 'single_only';
    ctx.loadRemedialSetting = () => false;
    ctx.loadRecords = () => [{
        name: 'RAFIIF FAIRUZ',
        class: 'X E 2',
        moduleId: 'modul_jaringan_keamanan',
        score: 85,
        isCheated: false,
        date: '29/11/2026',
        timestamp: Date.now() - 10000
    }];
    const res = ctx.validateSessionRestoreEligibility({
        studentName: 'RAFIIF FAIRUZ',
        studentClass: 'X E 2',
        moduleId: 'modul_jaringan_keamanan',
        isRemedialSession: false,
        savedAt: Date.now() - 5000
    }, false);
    assert.strictEqual(res.ok, false, 'Session restore MUST block already-completed single_only module');
    assert.strictEqual(res.reason, 'already_completed');

    // Remedial open & score 60: must block stale non-remedial session so student cannot bypass KKM 80 cap!
    ctx.loadRemedialSetting = () => true;
    ctx.loadRecords = () => [{
        name: 'RAFIIF FAIRUZ',
        class: 'X E 2',
        moduleId: 'modul_jaringan_keamanan',
        score: 60,
        isCheated: false,
        date: '29/11/2026',
        timestamp: Date.now() - 10000
    }];
    const bypassCheck = ctx.validateSessionRestoreEligibility({
        studentName: 'RAFIIF FAIRUZ',
        studentClass: 'X E 2',
        moduleId: 'modul_keamanan_jaringan', // legacy alias!
        isRemedialSession: false,
        savedAt: Date.now() - 5000
    }, false);
    assert.strictEqual(bypassCheck.ok, false, 'Stale non-remedial session MUST NOT restore when score < 80 & remedial enabled (would bypass KKM 80 cap)');
    console.log('✅ Test 4 PASS: validateSessionRestoreEligibility normalisasi modul & blokir bypass KKM 80 remedial.');
}

function testBuildPayloadAndFirebaseTimestampAndLegitZeroFlush() {
    const ctx = makeStorageAndAudioCtx();
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/firebase_sync.js'), 'utf8'), ctx);
    const tsOld = 1795900000000;
    const payloadSb = ctx.buildCloudRowPayload({
        name: 'TES', class: 'X E 1', moduleId: 'modul_jaringan_keamanan',
        score: 88.6, correct: 18, total: 20, duration: '5m', time: '09:00', date: '29/11/2026',
        submittedAt: tsOld, timestamp: tsOld
    }, 'PROOF-1');
    assert.deepStrictEqual(Object.keys(payloadSb).filter(k => !VALID_SB_COLS.has(k)), [], 'buildCloudRowPayload for Supabase must only contain valid columns');
    assert.strictEqual(payloadSb.score, 89, 'Integer score rounded cleanly for Supabase integer column');

    const payloadFb = ctx.buildCloudRowPayload({
        name: 'TES', class: 'X E 1', moduleId: 'modul_jaringan_keamanan',
        score: 0, isCheated: true, submittedAt: tsOld, timestamp: tsOld
    }, 'PROOF-2', { forFirebase: true });
    assert.strictEqual(payloadFb.submitted_at, tsOld, 'buildCloudRowPayload for Firebase must preserve original submittedAt instead of Date.now()');

    const fbMapped = ctx.mapFirebaseRows({
        k1: { student_name: 'A', student_class: 'X E 1', score: 0, duration: 'Diskualifikasi', submitted_at: tsOld, wrong_questions: { moduleId: 'modul_jaringan_keamanan', timestamp: tsOld } }
    });
    assert.strictEqual(fbMapped[0].timestamp, tsOld, 'mapFirebaseRows must preserve timestamp');
    assert.strictEqual(fbMapped[0].isCheated, true, 'mapFirebaseRows must flag score=0 Diskualifikasi as isCheated');
    console.log('✅ Test 5 PASS: Payload Supabase integer-safe, submitted_at Firebase preserved, mapFirebaseRows lengkap.');
}

(async () => {
    await testUploadAllUsesValidSupabaseColumns();
    testMergeCleanScoreAlwaysBeatsCheatZero();
    await testClockSkewApprovalAndRelockSecurity();
    testValidateSessionRestoreEligibilityAndRemedialCap();
    testBuildPayloadAndFirebaseTimestampAndLegitZeroFlush();
    console.log('ALL APPROVE-CONTINUE & ZERO-HTTP-400 QA TESTS PASSED!');
})().catch(err => {
    console.error('❌ FAIL:', err);
    process.exit(1);
});
