// Verifikasi Rekap Nilai Final per kelas (urutan absen, Quiz + TO per materi, nilai final, CSV/HTML).
const fs = require('fs'); const vm = require('vm');
let pass = 0, total = 0;
const t = (n, ok, x) => { total++; if (ok) pass++; console.log(`  ${ok ? '✓ [PASS]' : '✗ [FAIL]'} ${n}${ok ? '' : ' -> ' + x}`); };
const ctx = { console, Date, JSON, Math, Blob: class { }, URL: { createObjectURL() { } } };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('js/storage.js', 'utf8').split('\n').slice(0, 0).join('\n'), ctx);
vm.runInContext("function normalizeModuleId(m){return m||'modul_detektif_fakta'}", ctx);
vm.runInContext(fs.readFileSync('js/rekap_nilai.js', 'utf8'), ctx);
const R = ctx.RekapNilai;
const roster = { 'X E 1': ['ANI', 'BUDI', 'CICI'], 'X E 2': ['DODI'], 'KELAS DEMO': ['DEMO'] };
const tb = a => { const o = {}; a.forEach((v, i) => o['M' + (i + 1)] = { score: v }); return o; };
const rec = (n, mod, sc, ex) => Object.assign({ name: n, class: 'X E 1', moduleId: mod, score: sc, timestamp: 1 }, ex || {});
const recs = [
    rec('ANI', 'modul_detektif_fakta', 90), rec('ANI', 'modul_jaringan_keamanan', 70), rec('ANI', 'modul_jaringan_keamanan', 80, { isRemedial: true, timestamp: 2 }),
    rec('ANI', 'modul_hki_profesi_budaya', 85), rec('ANI', 'modul_etika_privasi_keamanan', 64),
    rec('ANI', 'modul_tryout_terpadu', 72, { topicBreakdown: tb([80, 60, 70, 75, 65, 82]) }),
    rec('CICI', 'modul_detektif_fakta', 100, { class: 'X E.1' }),
    rec('=EVIL', 'modul_detektif_fakta', 50),
    rec('DEMO', 'modul_detektif_fakta', 99, { class: 'KELAS DEMO' })
];
const d = R.buildRekapData(recs, roster, {});
console.log('📚 VERIFIKASI REKAP NILAI FINAL');
t('Kelas Demo tidak ikut', d.classes.map(c => c.cls).join() === 'X E 1,X E 2');
const c1 = d.classes[0];
t('Urutan baris = urutan absen (ANI, BUDI, CICI) lalu nama di luar absen', c1.rows.map(r => r.name).join() === 'ANI,BUDI,CICI,=EVIL' && c1.rows[0].no === 1 && c1.rows[3].no === null);
const a = c1.rows[0];
t('Nilai quiz terbaik per modul (remedial 80 dipakai)', a.quiz.join() === '90,80,85,64');
t('Rata-rata quiz = 79.8', a.quizAvg === 79.8);
t('Nilai TO per materi M1–M6', ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'].map(k => a.topics[k]).join() === '80,60,70,75,65,82' && a.toScore === 72 && a.topicAvg === 72);
t('Nilai final = (79.8+72)/2 = 75.9, BELUM TUNTAS', a.final === 75.9 && a.status === 'BELUM TUNTAS');
const b = c1.rows[1];
t('Siswa belum mengerjakan: sel kosong, bukan 0', b.final === null && b.quizAvg === null && b.quiz.every(v => v === null) && b.notes === 'Belum mengerjakan');
const c = c1.rows[2];
t('Kelas ditulis beda ("X E.1") tetap cocok; TO belum → final dari quiz saja + keterangan', c.final === 100 && /TO belum/.test(c.notes));
t('Bobot 70:30 menghitung ulang final', R.buildRekapData(recs, roster, { wQuiz: 70, wTO: 30 }).classes[0].rows[0].final === Math.round((79.8 * 0.7 + 72 * 0.3) * 10) / 10);
const z = R.buildRekapData(recs, roster, { missingAsZero: true }).classes[0].rows[1];
t('Opsi "belum dikerjakan = 0"', z.quizAvg === 0 && z.final === 0);
t('Statistik kelas: rata-rata TO & jumlah belum TO', c1.stats.toAvg === 72 && c1.stats.noTO === 3);
const csv = R.buildCsv(d);
t('CSV berBOM, 1 baris per siswa + baris rata-rata, rumus berbahaya dinetralkan', csv.charCodeAt(0) === 0xFEFF && /'=EVIL/.test(csv) && /RATA-RATA KELAS/.test(csv));
const html = R.buildHtml(d);
t('HTML berisi tiap kelas, tanpa script, nama di-escape', /Kelas X E 1/.test(html) && /Kelas X E 2/.test(html) && !/<script/i.test(html) && /&#39;|=EVIL/.test(html));
const xss = R.buildHtml(R.buildRekapData([rec('<img src=x onerror=1>', 'modul_detektif_fakta', 50)], roster, {}));
t('HTML meng-escape nama berbahaya', !/<img src=x/.test(xss) && /&lt;img/.test(xss));
for (const f of ['index.html', 'kuis_interaktif_dasbor_guru.html', 'src/index.html', 'src/kuis_interaktif_dasbor_guru.html']) {
    const h = fs.readFileSync(f, 'utf8');
    t(`${f}: tombol & skrip terpasang`, h.includes('openRekapModal()') && h.includes('js/rekap_nilai.js'));
}
for (const f of ['rekap_nilai', 'rapor_excel']) t(`js/${f}.js identik dengan src/js`, fs.readFileSync(`js/${f}.js`, 'utf8') === fs.readFileSync(`src/js/${f}.js`, 'utf8'));
console.log(`\n📊 FINAL RESULT: ${pass} / ${total} TESTS PASSED`);
process.exit(pass === total ? 0 : 1);
