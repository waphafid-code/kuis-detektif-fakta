const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

console.log('=== VERIFIKASI KEBIJAKAN 1X REMEDIAL, ANTI FALSE-POSITIVE & INTEGRITAS HTML ===');

// 1. Verifikasi HTML bersih dari duplicate ID (#pin-input) dan properti CSS invalid (text-security: disc)
for (const htmlFile of ['index.html', 'kuis_interaktif_dasbor_guru.html', 'src/index.html', 'src/kuis_interaktif_dasbor_guru.html']) {
    const html = fs.readFileSync(path.join(__dirname, htmlFile), 'utf8');
    const counts = new Map();
    for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
        counts.set(m[1], (counts.get(m[1]) || 0) + 1);
    }
    const dups = [...counts.entries()].filter(([, n]) => n > 1);
    assert.deepStrictEqual(dups, [], `${htmlFile}: tidak boleh ada ID HTML duplikat (${JSON.stringify(dups)})`);
    assert.ok(!/(?:^|[;\s])text-security\s*:/.test(html), `${htmlFile}: tidak boleh ada properti CSS non-standar text-security (gunakan -webkit-text-security saja)`);
    assert.ok(html.includes('id="dup-modal-title"') && html.includes('id="dup-modal-rule-note"'), `${htmlFile}: modal dup harus mendukung judul & catatan aturan remedial dinamis`);
}
console.log('✅ Test 1 PASS: Nol duplicate IDs dan nol CSS text-security warning pada semua HTML.');

// 2. Uji Deep Domain Helper di audio.js + storage.js (Matt Pocock state boundary tests)
{
    const w = { addEventListener: () => {} };
    w.window = w;
    const store = new Map();
    const ctx = vm.createContext({
        window: w,
        document: { getElementById: () => null, addEventListener: () => {} },
        localStorage: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        navigator: { onLine: true },
        fetch: async () => ({ ok: false, json: async () => null }),
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error, setTimeout, clearTimeout
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), ctx);

    // 2a. Siswa hanya pernah ikut 1x ujian reguler (skor 60, bukan remedial) -> HARUS boleh remedial
    const resEligible = w.evaluateRemedialEligibility({
        attempts: [{ name: 'ANDI', class: 'X E 1', score: 60, isRemedial: false, date: '29/11/2026' }],
        policy: 'single_only',
        isRemedialConfigEnabled: true,
        isDemo: false
    });
    assert.strictEqual(resEligible.status, 'eligible');
    assert.strictEqual(resEligible.canProceed, true);
    assert.strictEqual(resEligible.hasUsedRemedial, false);

    // 2b. Siswa punya record adjustedByTeacher / pre-fix 20/11/2026 tapi belum pernah remedial pasca-perbaikan -> TIDAK BOLEH dianggap sudah remedial!
    const mergedPreFixAndFresh = w.mergeRecordsList(
        [{ name: 'BUDI', class: 'X E 2', moduleId: 'modul_detektif_fakta', score: 70, isRemedial: true, adjustedByTeacher: true, adjustedScore: 70, date: '20/11/2026', timestamp: Date.UTC(2026, 10, 20) }],
        [{ name: 'BUDI', class: 'X E 2', moduleId: 'modul_detektif_fakta', score: 65, isRemedial: false, date: '29/11/2026', timestamp: Date.UTC(2026, 10, 29) }]
    );
    assert.strictEqual(w.isGenuineStudentRemedial(mergedPreFixAndFresh[0]), false, 'Penyesuaian guru / pre-fix 20/11 tidak boleh menjadi isGenuineStudentRemedial meski digabung dengan tanggal baru');

    // 2c. Policy 'allow_remedy' otomatis membuka remedial meski toggle tambahan lupa dinyalakan
    const resPolicyOpen = w.evaluateRemedialEligibility({
        attempts: [{ name: 'CICI', class: 'X E 3', score: 55, isRemedial: false, date: '29/11/2026' }],
        policy: 'allow_remedy',
        isRemedialConfigEnabled: false,
        isDemo: false
    });
    assert.strictEqual(resPolicyOpen.status, 'eligible', 'Policy allow_remedy wajib membuat siswa < 80 langsung eligible remedial');
    assert.strictEqual(resPolicyOpen.canProceed, true);

    // 2d. Siswa SUDAH pernah remedial pasca 21/11 tapi nilainya masih < KKM (mis. awal 50 -> remedial 65) -> WAJIB diblokir dengan pesan remedial cuma 1x (baik di single_only maupun allow_remedy!)
    for (const pol of ['single_only', 'allow_remedy']) {
        const resExhausted = w.evaluateRemedialEligibility({
            attempts: [{
                name: 'DODI',
                class: 'X E 4',
                score: 65,
                originalScore: 50,
                remedialScore: 65,
                isRemedial: true,
                remedialDate: '29/11/2026',
                date: '29/11/2026'
            }],
            policy: pol,
            isRemedialConfigEnabled: true,
            isDemo: false
        });
        assert.strictEqual(resExhausted.status, 'exhausted', `Policy ${pol}: siswa yang sudah remedial tetap < 80 wajib berstatus exhausted`);
        assert.strictEqual(resExhausted.canProceed, false, `Policy ${pol}: siswa yang sudah remedial 1x tidak boleh mengulang lagi`);
        assert.strictEqual(resExhausted.hasUsedRemedial, true);
        assert.ok(resExhausted.blockTitle.includes('Maksimal 1 Kali'), 'Judul blokir harus menjelaskan remedial maksimal 1 kali');
        assert.ok(resExhausted.blockMessage.includes('remedial hanya bisa dilakukan 1 kali') || resExhausted.blockMessage.includes('1 kali'), 'Pesan blokir harus menjelaskan aturan remedial cuma 1 kali');
    }

    // 2e. Penggabungan mergeRecordsList record remedial + non-remedial tetap menjaga remedialDate asli
    const mergedWithPreFixRem = w.mergeRecordsList(
        [{ name: 'EKA', class: 'X E 5', moduleId: 'modul_jaringan_keamanan', score: 75, originalScore: 60, remedialScore: 75, isRemedial: true, date: '20/11/2026' }],
        [{ name: 'EKA', class: 'X E 5', moduleId: 'modul_jaringan_keamanan', score: 65, isRemedial: false, date: '29/11/2026' }]
    );
    assert.strictEqual(mergedWithPreFixRem[0].remedialDate, '20/11/2026', 'remedialDate asli dari percobaan remedial harus dipertahankan saat merge');
    assert.strictEqual(w.isGenuineStudentRemedial(mergedWithPreFixRem[0]), false, 'Remedial pre-fix 20/11 tidak boleh berubah jadi post-fix saat merge dengan tanggal baru');

    console.log('✅ Test 2 PASS: Seluruh kasus batas eligible, exhausted (<80), adjustedByTeacher & pre-fix merge lulus 100%.');
}

// 3. Verifikasi layar hasil & reset state di quiz_engine.js
{
    const qe = fs.readFileSync(path.join(__dirname, 'js/quiz_engine.js'), 'utf8');
    assert.ok(qe.includes('Kesempatan Remedial Sudah Terpakai (Maksimal 1 Kali)'), 'Layar hasil harus menampilkan pesan jelas saat selesai remedial tapi masih < KKM');
    assert.ok(qe.includes('remedialDate: isRemedialSession ? now.toLocaleDateString(\'id-ID\') : null'), 'finishQuiz wajib mencatat remedialDate saat remedial');
    console.log('✅ Test 3 PASS: Pesan layar hasil sesudah remedial gagal KKM terverifikasi.');
}

console.log('ALL REMEDIAL 1X & FULL HTML/STATE AUDIT TESTS PASSED!');
