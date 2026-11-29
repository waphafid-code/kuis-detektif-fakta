const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

console.log('=== VERIFIKASI KEEPALIVE OUTBOX FLUSH & SUPABASE WEEKLY KEEPALIVE ===');

// 1. Uji perilaku flushPendingRecords({ fastKeepalive: true }) melewati GET duplicate check dan langsung mengirim POST dengan keepalive: true
(async () => {
    const store = new Map();
    const localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k)
    };
    const fetchCalls = [];
    const windowObj = { addEventListener: () => {} };
    windowObj.window = windowObj;

    const ctx = vm.createContext({
        window: windowObj,
        document: { getElementById: () => null, addEventListener: () => {} },
        localStorage,
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        navigator: { onLine: true },
        saveRecordToFirebase: async () => true,
        fetch: async (url, opts) => {
            fetchCalls.push({ url, opts: opts || {} });
            return { ok: true, status: 201, text: async () => '' };
        },
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error, setTimeout, clearTimeout
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), ctx);

    const rec = {
        name: 'DAFFA RAMADHAN',
        class: 'X E.1',
        score: 90,
        correct: 18,
        total: 20,
        moduleId: 'modul_jaringan_keamanan',
        submissionProofId: 'SMAN4-XE1-90-KEEPALIVE',
        submittedAt: Date.now(),
        timestamp: Date.now(),
        duration: '5m 10s',
        time: '09:00 WIB',
        date: '29/11/2026'
    };
    windowObj.queueRecordForSync(rec, { syncedFb: false, syncedSb: false });
    const flushed = await windowObj.flushPendingRecords({ fastKeepalive: true });

    assert.strictEqual(flushed, 1, 'Outbox fastKeepalive harus menyelesaikan sinkronisasi 1 record');
    assert.strictEqual(fetchCalls.length, 1, 'fastKeepalive harus langsung melakukan POST Supabase tanpa GET pre-check terlebih dahulu');
    assert.strictEqual(fetchCalls[0].opts.method, 'POST', 'Method harus POST ke Supabase REST');
    assert.strictEqual(fetchCalls[0].opts.keepalive, true, 'Request POST outbox harus menyertakan keepalive: true');
    console.log('✅ Test 1 PASS: flushPendingRecords({ fastKeepalive: true }) langsung mengirim POST dengan keepalive: true.');

    // 2. Cek pagehide & visibilitychange hook di quiz_engine.js
    const qe = fs.readFileSync(path.join(__dirname, 'js/quiz_engine.js'), 'utf8');
    assert.ok(qe.includes('function flushPendingOnExit()'), 'quiz_engine.js harus mendefinisikan flushPendingOnExit()');
    assert.ok(qe.includes("window.addEventListener('pagehide', flushPendingOnExit)"), 'Harus memasang listener pagehide untuk flush outbox');
    assert.ok(qe.includes("document.addEventListener('visibilitychange'") && qe.includes("document.visibilityState === 'hidden'"), 'Harus memasang listener visibilitychange hidden untuk flush outbox');
    console.log('✅ Test 2 PASS: pagehide & visibilitychange flush listeners terverifikasi.');

    // 3. Cek workflow .github/workflows/supabase-keepalive.yml
    const yml = fs.readFileSync(path.join(__dirname, '.github/workflows/supabase-keepalive.yml'), 'utf8');
    assert.ok(yml.includes("cron: '0 2 * * 1'"), 'Workflow keep-alive harus punya jadwal cron mingguan');
    assert.ok(yml.includes('DEFAULT_SUPABASE_URL') && yml.includes('/rest/v1/quiz_results?select=id&limit=1'), 'Workflow harus melakukan ping read-only ringan ke quiz_results');
    console.log('✅ Test 3 PASS: GitHub Actions supabase-keepalive.yml valid.');

    // 4. Uji dedup in-flight antara saveRecord() dan flushPendingRecords({ fastKeepalive: true })
    let releaseSlowFetch;
    const slowFetchGate = new Promise(r => { releaseSlowFetch = r; });
    const racePostCalls = [];
    const raceCtx = vm.createContext({
        window: Object.assign({ addEventListener: () => {}, location: { hostname: '' } }, {}),
        document: { getElementById: () => null, addEventListener: () => {} },
        localStorage: (() => {
            const m = new Map();
            return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
        })(),
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        navigator: { onLine: true },
        supabaseClient: null,
        saveRecordToFirebase: async () => true,
        fetch: async (url, opts) => {
            racePostCalls.push({ url, opts: opts || {} });
            await slowFetchGate;
            return { ok: true, status: 201, text: async () => '' };
        },
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error, setTimeout, clearTimeout,
        CustomEvent: function CustomEvent(name, cfg) { this.type = name; this.detail = cfg && cfg.detail; }
    });
    raceCtx.window.window = raceCtx.window;
    raceCtx.window.dispatchEvent = () => {};
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), raceCtx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), raceCtx);

    const savePromise = raceCtx.saveRecord({
        name: 'PUTRI NAJLA ANDRIKA',
        class: 'X E 2',
        score: 96,
        correct: 17,
        total: 20,
        moduleId: 'modul_jaringan_keamanan',
        duration: '12m 10s',
        time: '12:34 WIB',
        date: '29/11/2026'
    });
    // Tunggu sebentar agar saveRecord sampai ke fetch REST Supabase, lalu panggil flushPendingRecords({ fastKeepalive: true })
    await new Promise(r => setTimeout(r, 20));
    const concurrentFlushed = await raceCtx.window.flushPendingRecords({ fastKeepalive: true });
    assert.strictEqual(concurrentFlushed, 0, 'flushPendingRecords tidak boleh mengirim ulang item yang sedang in-flight di saveRecord()');
    assert.strictEqual(racePostCalls.length, 1, 'Total HTTP POST ke Supabase harus tepat 1 (bebas duplikasi mikrodetik)');
    releaseSlowFetch();
    await savePromise;
    console.log('✅ Test 4 PASS: Guard __inFlightCloudSyncKeys mencegah double-POST antara saveRecord dan flushPendingRecords.');

    // 5. Cek resume modal menampilkan nama modul secara eksplisit dan restoreQuizSession memanggil setActiveModuleId
    assert.ok(
        qe.includes('Modul: ${modTitle}') && qe.includes('QuizManager.setActiveModuleId(modId, false)'),
        'checkUnfinishedSession harus menampilkan nama modul pada #resume-student-info dan restoreQuizSession harus memanggil setActiveModuleId'
    );
    console.log('✅ Test 5 PASS: Modal resume menampilkan nama modul dengan jelas.');

    console.log('ALL KEEPALIVE & PAGEHIDE FLUSH REGRESSION TESTS PASSED!');
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
