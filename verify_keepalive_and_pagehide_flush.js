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

    console.log('ALL KEEPALIVE & PAGEHIDE FLUSH REGRESSION TESTS PASSED!');
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
