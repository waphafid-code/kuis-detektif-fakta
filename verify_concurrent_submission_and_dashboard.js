const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

console.log('=== VERIFIKASI KONKURENSI MASSAL, PROOF-ID, DELTA CURSOR & COOLDOWN DASHBOARD ===');

// 1. Concurrent Supabase 429/503 burst -> saveRecord() wajib retry dengan jitter hingga sukses,
//    serta mempertahankan record.submissionProofId dari finishQuiz() agar cocok 100% dengan PDF/layar siswa!
async function testConcurrentSupabaseRetryAndProofConsistency() {
    const sbUrlsHit = [];
    const postedBodies = [];
    let attemptNum = 0;
    const win = {
        addEventListener: () => {},
        dispatchEvent: () => {},
        location: { hostname: '' }
    };
    win.window = win;

    const ctx = vm.createContext({
        window: win,
        document: { getElementById: () => null, addEventListener: () => {} },
        localStorage: (() => {
            const m = new Map();
            return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
        })(),
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        navigator: { onLine: true },
        saveRecordToFirebase: async () => true,
        fetch: async (url, opts) => {
            sbUrlsHit.push(String(url));
            attemptNum++;
            if (attemptNum <= 2) {
                return { ok: false, status: attemptNum === 1 ? 429 : 503, text: async () => 'Busy concurrent spike' };
            }
            postedBodies.push(JSON.parse(opts.body));
            return { ok: true, status: 201, text: async () => '' };
        },
        CustomEvent: function CustomEvent(t, c) { this.type = t; this.detail = c && c.detail; },
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error, setTimeout, clearTimeout
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), ctx);

    const fixedProof = 'SMAN4-XE2-95-FIXEDPROOF123';
    const res = await ctx.saveRecord({
        name: 'PUTRI NAJLA ANDRIKA',
        class: 'X E 2',
        score: 95,
        correct: 57,
        total: 60,
        moduleId: 'modul_tryout_terpadu',
        submissionProofId: fixedProof,
        duration: '20m 00s',
        time: '13:00 WIB',
        date: '29/11/2026'
    });

    assert.strictEqual(res.savedToSupabase, true, 'Setelah lonjakan 429/503 sementara saat pengumpulan massal, Supabase wajib retry dan berhasil');
    assert.strictEqual(attemptNum, 3, 'Harus melakukan percobaan ulang hingga percobaan ke-3 berhasil');
    assert.strictEqual(res.proofId, fixedProof, 'saveRecord TIDAK BOLEH menimpa submissionProofId yang sudah dicetak ke PDF/layar siswa');
    assert.strictEqual(postedBodies[0].wrong_questions.proofId, fixedProof, 'Proof ID di Supabase harus identik 100% dengan Proof ID di PDF/layar');
    console.log('✅ Test 1 PASS: Retry 429/503 konkuen berhasil & Proof ID konsisten dengan PDF/layar.');
}

// 2. Dashboard Delta Cursor Overlap & Trailing Cooldown Sync:
//    - Saat ratusan siswa submit bersamaan, commit Postgres out-of-order (id lebih kecil masuk belakangan) tetap terbaca karena sinceId overlap.
//    - Saat syncWithBackend(false) terkena cooldown < 4s akibat burst event realtime, wajib ada trailing sync terjadwal (tidak hilang permanen!).
async function testDashboardDeltaOverlapAndTrailingCooldown() {
    const requestedUrls = [];
    let renderCount = 0;
    const localMap = new Map();
    let timerCounter = 1;
    const scheduledTimers = [];

    const win = {
        addEventListener: () => {},
        dispatchEvent: () => {},
        location: { hostname: '' },
        _lastSupabaseMaxId: 50000,
        __quizRecordsMemCache: [{ id: 50000, name: 'SISWA A', class: 'X E 1', score: 90, moduleId: 'modul_tryout_terpadu' }]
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
        screens: { teacher: { classList: { contains: () => true } } },
        isTeacherAuthValid: () => true,
        fetchFirebaseRecords: async () => [],
        fetchCloudSharedState: async () => null,
        renderDashboard: () => { renderCount++; },
        fetch: async (url) => {
            requestedUrls.push(String(url));
            return {
                ok: true,
                status: 200,
                json: async () => [{
                    id: 50001,
                    student_name: 'PUTRI NAJLA ANDRIKA',
                    student_class: 'X E 2',
                    score: 94,
                    correct_count: 56,
                    total_questions: 60,
                    wrong_questions: { moduleId: 'modul_tryout_terpadu', proofId: 'SMAN4-XE2-94-TEST' },
                    duration: '18m 00s',
                    time_str: '13:05 WIB',
                    quiz_date: '29/11/2026',
                    created_at: new Date().toISOString()
                }]
            };
        },
        setTimeout: (fn, ms) => {
            const id = timerCounter++;
            scheduledTimers.push({ id, ms, fn });
            return id;
        },
        clearTimeout: () => {},
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), ctx);

    // Sync pertama pada mode background delta
    await ctx.syncWithBackend(false);
    const firstQuery = requestedUrls.find(u => u.includes('student_class=neq.__SYSTEM_CONFIG__')) || '';
    const matchSince = firstQuery.match(/id=gt\.(\d+)/);
    assert.ok(matchSince, 'Delta poll harus memakai filter id=gt');
    const queriedSinceId = Number(matchSince[1]);
    assert.ok(queriedSinceId < 50000, `Delta cursor harus mundur overlap (<50000, bukan ${queriedSinceId}) agar commit out-of-order saat submit bersamaan tidak terlewat`);

    // Panggil syncWithBackend(false) lagi segera (< 4s) sebagai simulasi event realtime kedua dalam burst yang sama
    scheduledTimers.length = 0;
    await ctx.syncWithBackend(false);
    const trailing = scheduledTimers.find(t => t.ms >= 500 && t.ms <= 5000);
    assert.ok(trailing, 'Jika syncWithBackend(false) terkena cooldown <4s saat burst submission, wajib menjadwalkan trailing sync agar data siswa berikutnya tidak tertinggal');
    console.log('✅ Test 2 PASS: Delta cursor overlap (<maxId) & trailing sync pasca-cooldown terverifikasi.');
}

// 3. mergeRecordsList class normalization: 'X E.2' vs 'X E 2' tidak boleh pecah jadi 2 record terpisah
function testMergeRecordsClassNormalization() {
    const win = { addEventListener: () => {}, dispatchEvent: () => {}, location: { hostname: '' } };
    win.window = win;
    const ctx = vm.createContext({
        window: win,
        document: { getElementById: () => null, addEventListener: () => {} },
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        navigator: { onLine: true },
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), ctx);

    const merged = ctx.mergeRecordsList(
        [{ name: 'PUTRI NAJLA ANDRIKA', class: 'X E.2', score: 70, moduleId: 'modul_tryout_terpadu' }],
        [{ name: 'PUTRI NAJLA ANDRIKA', class: 'X E 2', score: 94, moduleId: 'modul_tryout_terpadu' }]
    );
    assert.strictEqual(merged.length, 1, 'Variasi titik pada nama kelas (X E.2 vs X E 2) tidak boleh memecah record siswa yang sama');
    assert.strictEqual(merged[0].score, 94);
    console.log('✅ Test 3 PASS: Normalisasi kelas mergeRecordsList mencegah duplikasi/fragmentasi record.');
}

async function testTeacherSyncRescuesLocalEmergencyBackup() {
    let rescuedCalled = 0;
    const win = { addEventListener: () => {}, dispatchEvent: () => {}, location: { hostname: '' } };
    win.window = win;
    const ctx = vm.createContext({
        window: win,
        document: { getElementById: () => null, addEventListener: () => {} },
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        navigator: { onLine: true },
        fetchFirebaseRecords: async () => [],
        fetchCloudSharedState: async () => null,
        fetch: async () => ({ ok: true, status: 200, json: async () => [] }),
        setTimeout: () => 1,
        clearTimeout: () => {},
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), ctx);
    ctx.isTeacherSyncContext = () => true;
    ctx.rescueLocalUnsyncedRecords = async () => { rescuedCalled++; return 0; };
    await ctx.syncWithBackend(true);
    assert.strictEqual(rescuedCalled, 1, 'syncWithBackend pada Dasbor Guru wajib memanggil rescueLocalUnsyncedRecords untuk menyelamatkan data lokal yang tertinggal di HP Guru');
    console.log('✅ Test 4 PASS: syncWithBackend otomatis menyelamatkan emergency backup lokal dari perangkat guru.');
}

(async () => {
    await testConcurrentSupabaseRetryAndProofConsistency();
    await testDashboardDeltaOverlapAndTrailingCooldown();
    testMergeRecordsClassNormalization();
    await testTeacherSyncRescuesLocalEmergencyBackup();
    console.log('ALL CONCURRENT & DASHBOARD REALTIME TESTS PASSED!');
})().catch(err => {
    console.error('❌ FAIL:', err);
    process.exit(1);
});
