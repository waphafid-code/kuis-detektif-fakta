/**
 * DIAGNOSTICS & MISCONCEPTION HEATMAP (DASBOR GURU)
 * Cakupan: Semua Materi, PH1-PH4 per materi, Tryout keseluruhan, sub-materi TO M1-M6.
 * Aturan hitung (sama untuk dasbor, chatbot guru, analitik butir):
 * - Satu rekaman per siswa per modul: PH = nilai terbaik (seri: terbaru),
 *   TO = percobaan sah terakhir (konsisten rekap_nilai.js).
 * - Akun KELAS DEMO tidak masuk agregat resmi (hanya tampil bila filter kelas = KELAS DEMO).
 * - Rekaman isCheated dan rekaman subset remedial (total != jumlah soal bank)
 *   tidak masuk penyebut butir karena pemetaan butirnya tidak utuh.
 * - Penyebut tiap butir = siswa unik yang rekaman terpilihnya menghadapi butir itu,
 *   bukan total attempt (bukan 381/1051/1055) dan bukan 216 terdaftar.
 */
const QUESTION_PEDAGOGICAL_MAP = [
    {
        topic: "Konsep Ekosistem Cek Fakta",
        concept: "Sinergi multi-pemangku kepentingan (media, platform, komunitas, individu).",
        misconception: "Mengira cek fakta hanyalah nama satu aplikasi atau tanggung jawab satu instansi tertentu.",
        remedialTip: "Tegaskan analogi 'ekosistem biologi': cek fakta butuh kerja sama semua elemen digital."
    },
    {
        topic: "Tujuan Literasi Verifikasi",
        concept: "Menjamin hak publik atas informasi terpercaya dan akuntabel.",
        misconception: "Menganggap tujuan utama cek fakta adalah menghapus akun atau membatasi kebebasan berpendapat.",
        remedialTip: "Ajak siswa membedakan antara 'sensor sepihak' vs 'klarifikasi berbasis bukti empiris'."
    },
    {
        topic: "Tugas Organisasi Periksa Fakta",
        concept: "Investigasi independen, perbandingan sumber silang, dan publikasi metodologis.",
        misconception: "Mengira organisasi cek fakta berwenang menangkap penyebar hoaks layaknya kepolisian.",
        remedialTip: "Jelaskan peran organisasi non-profit sebagai penyidik fakta, bukan aparat penegak hukum."
    },
    {
        topic: "Transparansi & Metodologi",
        concept: "Menjelaskan sumber data, alat verifikasi, dan alur penarikan kesimpulan kepada publik.",
        misconception: "Menganggap hasil akhir sudah cukup dipercaya tanpa perlu menampilkan cara memverifikasinya.",
        remedialTip: "Latih siswa memeriksa kolom 'Metodologi' pada situs cek fakta terverifikasi (IFCN)."
    },
    {
        topic: "Peran Platform Media Sosial",
        concept: "Pemberian label konten meragukan, filter moderasi, dan perujukan ke rujukan valid.",
        misconception: "Siswa terkecoh mengira algoritma media sosial otomatis membuat semua unggahan jadi benar atau menghapus semua postingan.",
        remedialTip: "Demonstrasikan fitur 'Fact-Check Label' di Instagram/Facebook/X dan bagaimana pengguna harus menyikapinya."
    },
    {
        topic: "Keterampilan Membaca Lateral",
        concept: "Membuka tab samping untuk mengecek kredibilitas sumber sebelum membaca isi klaim.",
        misconception: "Siswa membaca secara vertikal (hanya scroll ke bawah dalam satu situs yang berpotensi bias).",
        remedialTip: "Lakukan demonstrasi langsung: buka klaim lalu buka 3 tab media arus utama untuk konfirmasi silang."
    },
    {
        topic: "Manfaat Jaringan Kolaboratif (Multi-Select)",
        concept: "Efisiensi verifikasi klaim kompleks melalui pertukaran basis data dan kepakaran gabungan.",
        misconception: "Siswa gagal memilih seluruh opsi valid karena kurang teliti membaca stimulus butir ganda.",
        remedialTip: "Latih strategi menjawab soal pilihan ganda kompleks: evaluasi setiap opsi secara mandiri (True/False per opsi)."
    },
    {
        topic: "Hakikat Literasi Media",
        concept: "Kemampuan menalar kritis dan mendeteksi bias, bukan sekadar mahir mengoperasikan gawai.",
        misconception: "Mengira orang yang aktif membagikan berita di medsos sudah memiliki literasi media yang baik.",
        remedialTip: "Diskusikan paradoks: 'Pengguna aktif internet belum tentu pengguna yang kritis dan melek literasi'."
    },
    {
        topic: "Bahaya Bias Judul (Clickbait)",
        concept: "Judul bombastis kerap mendistorsi isi konteks berita yang sesungguhnya.",
        misconception: "Mengasumsikan membaca headline sudah cukup untuk menyimpulkan fakta.",
        remedialTip: "Beri contoh perbandingan 3 judul clickbait dengan isi beritanya yang ternyata bertolak belakang."
    },
    {
        topic: "Tindakan Kritis Komunitas",
        concept: "Saring sebelum sharing: periksa mandiri dan bagikan klarifikasi terverifikasi.",
        misconception: "Menganggap meneruskan pesan ke grup lain adalah cara cepat mengonfirmasi kebenaran.",
        remedialTip: "Tanamkan etika digital: jangan jadikan grup WhatsApp tempat uji coba kebenaran hoaks mentah."
    },
    {
        topic: "Bukti Aduan Konten Kominfo",
        concept: "Tangkapan layar (screenshot) dan URL tautan presisi sebagai bukti digital autentik.",
        misconception: "Mengira opini pribadi atau foto diri pelapor lebih diutamakan daripada jejak tautan URL.",
        remedialTip: "Tunjukkan contoh format laporan aduan digital yang lengkap dengan URL permalink dan metadata."
    },
    {
        topic: "Perlindungan Kerahasiaan Pelapor",
        concept: "Jaminan privasi pengadu untuk mencegah intimidasi dan meningkatkan partisipasi publik.",
        misconception: "Takut melapor karena khawatir data pribadi dan nomor telepon akan disebarluaskan ke publik.",
        remedialTip: "Edukasi jaminan hukum UU ITE dan SOP kerahasiaan kanal aduankonten.id."
    },
    {
        topic: "Kanal Resmi Email Kominfo",
        concept: "Alamat resmi berdomain pemerintah: aduankonten@mail.kominfo.go.id.",
        misconception: "Terkecoh dengan alamat email gratisan tiruan (gmail.com) atau domain non-pemerintah.",
        remedialTip: "Tegaskan kaidah domain resmi: Instansi pemerintah RI SELALU berakhiran .go.id, bukan @gmail.com!"
    },
    {
        topic: "Kanal Pelaporan Mafindo (TurnBackHoax)",
        concept: "Platform lapor hoaks komunitas Mafindo beralamat di turnbackhoax.id/lapor-hoax/.",
        misconception: "Siswa banyak tertukar antara situs pemblokiran TrustPositif, email kepolisian, atau situs aduan Kominfo.",
        remedialTip: "Buka langsung situs TurnBackHoax.id di proyektor kelas dan tunjukkan letak tombol 'Lapor Hoaks'."
    },
    {
        topic: "Pencegahan Konten Meragukan (Multi-Select)",
        concept: "Verifikasi sumber, pembandingan silang, dan pelaporan terarah.",
        misconception: "Memilih opsi reaktif seperti mengubah isi konten atau gegabah meneruskannya.",
        remedialTip: "Bahas 3 pilar aksi pencegahan: Cek Sumber -> Bandingkan -> Laporkan ke Kanal Resmi."
    },
    {
        topic: "Respon Moderasi Platform Digital",
        concept: "Pemberian label peringatan mitigasi dan rujukan tautan edukatif kepada pengguna.",
        misconception: "Mengira platform sebaiknya membiarkan konten demi trafik viral atau langsung menghapus seluruh akun pengguna.",
        remedialTip: "Diskusikan prinsip 'Inform-before-Ban': mendidik pengguna lebih efektif daripada sekadar sensor buta."
    },
    {
        topic: "Prinsip Akuntabilitas Transparansi",
        concept: "Transparansi mewajibkan publikasi proses, sumber wawancara, dan alat verifikasi.",
        misconception: "Menganggap cukup mempublikasikan stempel BENAR/SALAH tanpa menyajikan data penelusuran.",
        remedialTip: "Simulasikan bedah artikel cek fakta: tunjukkan bagian mana yang disebut bukti dan mana yang kesimpulan."
    },
    {
        topic: "Tanggung Jawab Digital (Multi-Select)",
        concept: "Membaca kritis, memeriksa produsen informasi, dan membandingkan rujukan independen.",
        misconception: "Siswa terkecoh memilih 'Menyebarkan berita karena sedang viral' sebagai bentuk tanggung jawab.",
        remedialTip: "Kupas tuntas jebakan viralitas: 'Banyak orang membagikan bukan berarti hal tersebut benar!' (Argumentum ad Populum)."
    },
    {
        topic: "Dukungan Ekosistem Sekolah",
        concept: "Penyediaan fasilitas, sarana literasi, dan perlindungan hukum bagi kegiatan periksa fakta siswa.",
        misconception: "Mengira sekolah cukup melarang internet secara total atau membiarkan siswa tanpa pendampingan.",
        remedialTip: "Bahas peran strategis sekolah sebagai inkubator agen muda Detektif Fakta yang berdaya."
    },
    {
        topic: "Alur Investigasi Fakta Komprehensif",
        concept: "SOP berurutan: Simpan Bukti -> Telusuri Sumber -> Komparasi Silang -> Ambil Tindakan/Lapor.",
        misconception: "Lompat langsung ke kesimpulan hanya dengan membaca sekilas judul di media sosial.",
        remedialTip: "Gunakan lembar kerja '4 Langkah Detektif Fakta' untuk memandu alur berpikir terstruktur siswa."
    }
];

const MISCONCEPTION_MODULES = [
    { id: 'modul_detektif_fakta', scope: 'ph1', label: 'PH 1 · Ekosistem Periksa Fakta', bank: 'DEFAULT_BUILTIN_QUESTIONS' },
    { id: 'modul_jaringan_keamanan', scope: 'ph2', label: 'PH 2 · Jaringan Komputer & Keamanan', bank: 'NETWORK_SECURITY_BUILTIN_QUESTIONS' },
    { id: 'modul_hki_profesi_budaya', scope: 'ph3', label: 'PH 3 · HKI, Profesi & Budaya', bank: 'HKI_CULTURE_BUILTIN_QUESTIONS' },
    { id: 'modul_etika_privasi_keamanan', scope: 'ph4', label: 'PH 4 · Etika, Privasi & Keamanan', bank: 'ETIKA_PRIVASI_BUILTIN_QUESTIONS' },
    { id: 'modul_tryout_terpadu', scope: 'to', label: 'Tryout Terpadu (60 soal, M1-M6)', bank: 'TRYOUT_TERPADU_BUILTIN_QUESTIONS' }
];
const TO_SUBMATERI = {
    M1: 'M1 Ekosistem Periksa Fakta', M2: 'M2 Web Browser & Search Engine',
    M3: 'M3 Budaya, Profesi & HKI', M4: 'M4 Etika, Privasi & Keamanan',
    M5: 'M5 Jaringan & Keamanan Siber', M6: 'M6 MS Office (Word/Excel)'
};
const MISCONCEPTION_SCOPES = [
    { scope: 'all', label: 'Semua Materi (PH 1-4 + Tryout)' },
    ...MISCONCEPTION_MODULES.map(m => ({ scope: m.scope, label: m.label })),
    ...Object.keys(TO_SUBMATERI).map(c => ({ scope: 'to-' + c.toLowerCase(), label: 'Tryout · ' + TO_SUBMATERI[c] }))
];
function _diagBank(name) {
    const g = (typeof window !== 'undefined') ? window : globalThis;
    return Array.isArray(g[name]) ? g[name] : [];
}
function _diagModId(r) {
    if (typeof normalizeModuleId === 'function') return normalizeModuleId(r.moduleId, r.id, r.date);
    return r.moduleId || 'modul_detektif_fakta';
}
const _diagRosterCache = {};
function _diagCanonName(cls, name) {
    const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
    const n = norm(name);
    const g = (typeof window !== 'undefined') ? window : globalThis;
    const roster = g.STUDENT_ROSTER || {};
    const clsKey = Object.keys(roster).find(c => c.replace(/[^A-Z0-9]/gi, '').toUpperCase() ===
        String(cls || '').replace(/[^A-Z0-9]/gi, '').toUpperCase());
    if (!clsKey) return n;
    if (!_diagRosterCache[clsKey]) _diagRosterCache[clsKey] = roster[clsKey].map(x => norm(x));
    const list = _diagRosterCache[clsKey];
    if (list.includes(n)) return n;
    const flat = n.replace(/ /g, '');
    const byFlat = list.find(x => x.replace(/ /g, '') === flat);
    if (byFlat) return byFlat;
    // Nama terpotong/singkatan: token rekaman adalah awalan token absen (atau sebaliknya), unik saja.
    const toks = n.split(' ');
    const cands = list.filter(x => {
        const xt = x.split(' ');
        return toks.length >= 2 && toks.every((t, i) => xt[i] && (xt[i].startsWith(t) || t.startsWith(xt[i])));
    });
    return cands.length === 1 ? cands[0] : n;
}
function _diagKey(r) {
    return String(r.class || '').replace(/[^A-Z0-9]/gi, '').toUpperCase() + '|' +
        _diagCanonName(r.class, r.name);
}
function _diagPick(list, isTO) {
    const valid = list.filter(r => !r.isCheated);
    const src = valid.length ? valid : [];
    if (!src.length) return null;
    return [...src].sort((a, b) => isTO
        ? (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)
        : (Number(b.score) || 0) - (Number(a.score) || 0) || (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))[0];
}
// Rekaman terpilih per modul: {moduleId: [record...]} + statistik eksklusi
function selectMisconceptionRecords(allRecords, selectedClass) {
    const wantDemo = String(selectedClass || '').toUpperCase().includes('DEMO');
    const byMod = {}; MISCONCEPTION_MODULES.forEach(m => { byMod[m.id] = new Map(); });
    const excluded = { demo: 0, cheatedOnly: 0, subset: 0, unknownModule: 0, attempts: 0 };
    const grouped = {};
    (allRecords || []).forEach(r => {
        if (!r || !r.name) return;
        const cls = String(r.class || '').trim();
        if (selectedClass && selectedClass !== 'all' &&
            cls.replace(/[^A-Z0-9]/gi, '').toUpperCase() !== String(selectedClass).replace(/[^A-Z0-9]/gi, '').toUpperCase()) return;
        if (/DEMO/i.test(cls) && !wantDemo) { excluded.demo++; return; }
        const mod = _diagModId(r);
        if (!byMod[mod]) { excluded.unknownModule++; return; }
        excluded.attempts++;
        const k = mod + '|' + _diagKey(r);
        (grouped[k] = grouped[k] || []).push(r);
    });
    Object.entries(grouped).forEach(([k, list]) => {
        const mod = k.split('|')[0];
        const bankLen = _diagBank(MISCONCEPTION_MODULES.find(m => m.id === mod).bank).length;
        const full = list.filter(r => Array.isArray(r.wrongQuestions) &&
            (bankLen === 0 || !r.total || Number(r.total) === bankLen));
        excluded.subset += list.length - full.length;
        const pick = _diagPick(full, mod === 'modul_tryout_terpadu');
        if (pick) byMod[mod].set(_diagKey(pick), pick);
        else if (full.length) excluded.cheatedOnly++;
    });
    const out = {};
    Object.entries(byMod).forEach(([mod, map]) => { out[mod] = [...map.values()]; });
    return { byModule: out, excluded };
}
function _diagItem(mod, q, idx, recs) {
    const wrong = new Set();
    recs.forEach(r => { if (r.wrongQuestions.includes(idx)) wrong.add(_diagKey(r)); });
    const denom = recs.length;
    const wrongCount = wrong.size;
    const failureRate = denom ? Math.round((wrongCount / denom) * 1000) / 10 : 0;
    const ped = (mod.scope === 'ph1') ? QUESTION_PEDAGOGICAL_MAP[idx] : null;
    const topic = ped ? ped.topic : (q.topicName || q.topic || mod.label);
    return {
        index: idx, questionNumber: idx + 1, moduleId: mod.id, moduleLabel: mod.label,
        scope: mod.scope, topicCode: q.topicCode || null,
        subMateri: q.topicCode ? TO_SUBMATERI[q.topicCode] : null,
        questionData: q, topic,
        concept: ped ? ped.concept : (q.explanation || topic),
        misconception: ped ? ped.misconception : 'Lihat penjelasan kunci jawaban pada bedah butir soal.',
        remedialTip: ped ? ped.remedialTip : 'Bahas butir ini dengan contoh konkret 10 menit di awal pertemuan.',
        difficulty: q.difficulty || 'Medium', type: q.type || 'mcq',
        wrongCount, correctCount: denom - wrongCount, totalStudents: denom, denominator: denom,
        failureRate, masteryRate: Math.round((100 - failureRate) * 10) / 10,
        status: failureRate >= 50 ? 'critical' : (failureRate >= 25 ? 'warning' : 'mastered'),
        statusLabel: failureRate >= 50 ? 'Miskonsepsi Kritis' : (failureRate >= 25 ? 'Perlu Penguatan' : 'Tuntas Optimal'),
        statusBadgeClass: failureRate >= 50 ? 'badge-critical' : (failureRate >= 25 ? 'badge-warning' : 'badge-mastered')
    };
}
function calculateDiagnosticStats(selectedClass = 'all', scope = 'all', recordsOverride = null) {
    const allRecords = recordsOverride || ((typeof loadRecords === 'function') ? loadRecords() : ((typeof window !== 'undefined' && window.OFFICIAL_EXAM_RESULTS) || []));
    const { byModule, excluded } = selectMisconceptionRecords(allRecords, selectedClass);
    const scopeDef = MISCONCEPTION_SCOPES.find(s => s.scope === scope) || MISCONCEPTION_SCOPES[0];
    let mods = MISCONCEPTION_MODULES;
    let topicFilter = null;
    if (scope.startsWith('to-')) { mods = MISCONCEPTION_MODULES.filter(m => m.scope === 'to'); topicFilter = scope.slice(3).toUpperCase(); }
    else if (scope !== 'all') mods = MISCONCEPTION_MODULES.filter(m => m.scope === scope);
    const items = [];
    const perModule = {};
    const uniqueStudents = new Set();
    let recordsUsed = 0, scoreSum = 0, passed = 0;
    mods.forEach(mod => {
        const recs = byModule[mod.id] || [];
        const bank = _diagBank(mod.bank);
        perModule[mod.scope] = { label: mod.label, students: recs.length, questions: bank.length };
        recordsUsed += recs.length;
        recs.forEach(r => {
            uniqueStudents.add(_diagKey(r));
            scoreSum += Number(r.score) || 0;
            if ((Number(r.score) || 0) >= 80) passed++;
        });
        bank.forEach((q, idx) => {
            if (topicFilter && q.topicCode !== topicFilter) return;
            items.push(_diagItem(mod, q, idx, recs));
        });
    });
    const sorted = [...items].sort((a, b) => b.failureRate - a.failureRate || b.wrongCount - a.wrongCount);
    return {
        scope, scopeLabel: scopeDef.label, selectedClass,
        totalStudents: uniqueStudents.size, uniqueStudents: uniqueStudents.size,
        recordsUsed, excluded, perModule,
        averageScore: recordsUsed ? Math.round(scoreSum / recordsUsed) : 0,
        passRate: recordsUsed ? Math.round((passed / recordsUsed) * 100) : 0,
        criticalCount: items.filter(i => i.status === 'critical').length,
        warningCount: items.filter(i => i.status === 'warning').length,
        masteredCount: items.filter(i => i.status === 'mastered').length,
        questionCount: items.length, items, topCritical: sorted.slice(0, 3), sortedItems: sorted
    };
}
if (typeof window !== 'undefined') {
    window.calculateDiagnosticStats = calculateDiagnosticStats;
    window.MisconceptionEngine = { calculate: calculateDiagnosticStats, selectRecords: selectMisconceptionRecords, SCOPES: MISCONCEPTION_SCOPES, MODULES: MISCONCEPTION_MODULES, TO_SUBMATERI };
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { calculateDiagnosticStats, selectMisconceptionRecords, MISCONCEPTION_SCOPES, MISCONCEPTION_MODULES, TO_SUBMATERI, QUESTION_PEDAGOGICAL_MAP };
}

let currentDiagnosticClassFilter = 'all';
let currentDiagnosticScope = 'all';
function renderDiagnosticsDashboard(selectedClass = null, scope = null) {
    if (selectedClass !== null) currentDiagnosticClassFilter = selectedClass;
    if (scope !== null) currentDiagnosticScope = scope;
    const container = document.getElementById('teacher-tab-diagnostics');
    if (!container) return;
    const stats = calculateDiagnosticStats(currentDiagnosticClassFilter, currentDiagnosticScope);
    const classSelect = document.getElementById('diag-class-select');
    if (classSelect) {
        const classes = ['X E 1','X E 2','X E 3','X E 4','X E 5','X E 6','KELAS DEMO'];
        classSelect.innerHTML = `<option value="all" ${currentDiagnosticClassFilter === 'all' ? 'selected' : ''}>🌐 Semua Kelas Resmi (216 Siswa Terdaftar)</option>` +
            classes.map(c => `<option value="${c}" ${currentDiagnosticClassFilter === c ? 'selected' : ''}>${c === 'KELAS DEMO' ? '🧪 ' : '🏫 Kelas '}${c}</option>`).join('');
    }
    const scopeSelect = document.getElementById('diag-scope-select');
    if (scopeSelect) {
        scopeSelect.innerHTML = MISCONCEPTION_SCOPES.map(s =>
            `<option value="${s.scope}" ${currentDiagnosticScope === s.scope ? 'selected' : ''}>${s.label}</option>`).join('');
    }
    const subtitle = document.getElementById('diag-subtitle');
    if (subtitle) subtitle.textContent = `${stats.scopeLabel} · n=${stats.uniqueStudents} siswa unik, ${stats.recordsUsed} rekaman terpilih (1 per siswa per modul), penyebut tiap butir tertulis pada tabel.`;
    const heatTitle = document.getElementById('diag-heatmap-title');
    if (heatTitle) heatTitle.textContent = `📊 Matriks Heatmap Butir Soal — ${stats.scopeLabel} (${stats.questionCount} butir)`;
    const kpiEl = document.getElementById('diag-kpi-container');
    if (kpiEl) {
        const perModText = Object.values(stats.perModule).map(m => `${m.label.split('·')[0].trim()}: n=${m.students}`).join(' · ');
        kpiEl.innerHTML = `
            <div class="diag-kpi-card"><div class="diag-kpi-icon">👥</div><div class="diag-kpi-content">
                <div class="diag-kpi-val">${stats.uniqueStudents}</div><div class="diag-kpi-label">Siswa Unik Dianalisis</div>
                <div class="diag-kpi-sub">${stats.recordsUsed} rekaman terpilih · ${perModText}</div></div></div>
            <div class="diag-kpi-card"><div class="diag-kpi-icon">📈</div><div class="diag-kpi-content">
                <div class="diag-kpi-val ${stats.averageScore >= 80 ? 'text-success' : 'text-amber'}">${stats.averageScore}</div>
                <div class="diag-kpi-label">Rata-rata Skor Rekaman Terpilih</div>
                <div class="diag-kpi-sub">Ketuntasan KKM 80: ${stats.passRate}%</div></div></div>
            <div class="diag-kpi-card ${stats.criticalCount > 0 ? 'kpi-alert-card' : ''}"><div class="diag-kpi-icon">🔴</div><div class="diag-kpi-content">
                <div class="diag-kpi-val text-danger">${stats.criticalCount}</div><div class="diag-kpi-label">Soal Miskonsepsi Kritis</div>
                <div class="diag-kpi-sub">Tingkat salah ≥ 50% · Penguatan: ${stats.warningCount} soal</div></div></div>
            <div class="diag-kpi-card"><div class="diag-kpi-icon">🟢</div><div class="diag-kpi-content">
                <div class="diag-kpi-val text-success">${stats.masteredCount}</div><div class="diag-kpi-label">Soal Tuntas Optimal</div>
                <div class="diag-kpi-sub">${stats.questionCount ? Math.round((stats.masteredCount / stats.questionCount) * 100) : 0}% dari ${stats.questionCount} soal cakupan ini</div></div></div>`;
    }
    const actionPlanEl = document.getElementById('diag-action-plan-container');
    if (actionPlanEl) {
        const top = stats.topCritical.filter(i => i.failureRate > 0);
        const itemsHtml = top.length ? top.map((item, rank) => `
            <div class="action-plan-item">
                <div class="action-plan-badge"><span class="rank-num">#${rank + 1}</span><span class="fail-tag">${item.failureRate}% Salah</span></div>
                <div class="action-plan-body">
                    <div class="action-plan-header"><span class="q-num-tag">${escapeHtml(item.moduleLabel)} · Soal #${item.questionNumber}</span><span class="topic-tag">${escapeHtml(item.topic)}</span></div>
                    <p class="action-plan-text"><strong>🎯 Indikator:</strong> ${escapeHtml(item.concept)}</p>
                    <p class="action-plan-text"><strong>Penyebut:</strong> ${item.wrongCount} salah dari ${item.denominator} siswa unik pada modul ini.</p>
                    <div class="misconception-callout"><div class="callout-title">⚠️ Akar Miskonsepsi Siswa:</div><div class="callout-desc">${escapeHtml(item.misconception)}</div></div>
                    <div class="remedial-action-box"><div class="action-title">💡 Rencana Tindak Lanjut Guru (10 Menit Tatap Muka):</div><div class="action-desc">${escapeHtml(item.remedialTip)}</div></div>
                    <div style="margin-top:10px;"><button type="button" class="btn-micro-inspect" onclick="openQuestionDiagnosticModal('${item.moduleId}', ${item.index})">🔍 Bedah Butir Soal Ini</button></div>
                </div>
            </div>`).join('')
            : `<div class="diag-empty-plan"><h5>Belum ada data butir pada cakupan ini.</h5><p>Rekaman modul ini belum masuk atau belum ada siswa yang mengerjakan.</p></div>`;
        actionPlanEl.innerHTML = `
            <div class="action-plan-header-banner"><div style="display:flex;align-items:center;gap:12px;">
                <div class="action-banner-icon">📋</div><div>
                <h4 style="margin:0;font-size:1.05rem;font-weight:800;color:var(--text);">Rencana Aksi Intervensi Pedagogis Klasikal — ${escapeHtml(stats.scopeLabel)}</h4>
                <div style="font-size:0.82rem;color:var(--text-muted);">Tiga butir dengan tingkat kekeliruan tertinggi pada cakupan terpilih, penyebut per modul.</div>
                </div></div></div>
            <div class="action-plan-grid">${itemsHtml}</div>`;
    }
    const tableBodyEl = document.getElementById('diag-table-body');
    if (tableBodyEl) {
        tableBodyEl.innerHTML = stats.sortedItems.map(item => {
            const bar = item.failureRate >= 50 ? 'linear-gradient(90deg,#f43f5e,#e11d48)'
                : (item.failureRate >= 25 ? 'linear-gradient(90deg,#f59e0b,#d97706)' : 'linear-gradient(90deg,#10b981,#059669)');
            const snippet = item.questionData && item.questionData.q
                ? escapeHtml(item.questionData.q.length > 68 ? item.questionData.q.substring(0, 68) + '...' : item.questionData.q)
                : `Butir Soal #${item.questionNumber}`;
            const diff = { Easy: 'Mudah', Medium: 'Sedang', Hard: 'Sulit / HOTS' }[item.difficulty] || 'Umum';
            const type = { mcq: 'Pilihan Ganda', tf: 'Benar / Salah', checkbox: 'Pilihan Kompleks' }[item.type] || item.type;
            return `<tr class="diag-row diag-row-${item.status}">
                <td class="text-center font-bold" style="width:50px;">#${item.questionNumber}</td>
                <td><div style="font-weight:700;color:var(--text);margin-bottom:2px;">${snippet}</div>
                    <div style="font-size:0.78rem;color:var(--text-muted);display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                    <span class="diag-topic-pill">🏷️ ${escapeHtml(item.moduleLabel)}${item.subMateri ? ' · ' + escapeHtml(item.subMateri) : ''}</span><span>•</span><span>${escapeHtml(item.topic)}</span><span>•</span><span>${type}</span></div></td>
                <td class="text-center" style="width:100px;"><span class="diff-badge">${diff}</span></td>
                <td class="text-center" style="width:130px;"><span style="color:var(--rose-400);font-weight:700;">${item.wrongCount} salah</span>
                    <div style="font-size:0.76rem;color:var(--text-muted);">dari ${item.denominator} siswa unik</div></td>
                <td style="width:220px;"><div class="diag-heatbar-wrap"><div class="diag-heatbar-track">
                    <div class="diag-heatbar-fill" style="width:${item.failureRate}%;background:${bar};"></div></div>
                    <div class="diag-heatbar-label"><span class="heat-pct font-bold">${item.failureRate}%</span>
                    <span class="heat-mastery">Daya Serap ${item.masteryRate}%</span></div></div></td>
                <td class="text-center" style="width:130px;"><span class="diag-status-badge ${item.statusBadgeClass}">${item.statusLabel}</span></td>
                <td class="text-center" style="width:90px;"><button type="button" class="btn-table-action" onclick="openQuestionDiagnosticModal('${item.moduleId}', ${item.index})">🔍 Bedah</button></td>
            </tr>`;
        }).join('');
    }
}
function onDiagnosticClassChange(cls) { if (typeof sfxClick === 'function') sfxClick(); renderDiagnosticsDashboard(cls, null); }
function onDiagnosticScopeChange(scope) { if (typeof sfxClick === 'function') sfxClick(); renderDiagnosticsDashboard(null, scope); }
function openQuestionDiagnosticModal(moduleId, qIndex) {
    if (typeof sfxClick === 'function') sfxClick();
    if (typeof moduleId === 'number') { qIndex = moduleId; moduleId = 'modul_detektif_fakta'; }
    const mod = MISCONCEPTION_MODULES.find(m => m.id === moduleId) || MISCONCEPTION_MODULES[0];
    const q = _diagBank(mod.bank)[qIndex];
    if (!q) return;
    const stats = calculateDiagnosticStats(currentDiagnosticClassFilter, mod.scope);
    const item = stats.items[qIndex] || {};
    const modal = document.getElementById('modal-diag-question');
    if (!modal) return;
    document.getElementById('modal-diag-title').textContent = `Bedah ${mod.label} · Soal #${qIndex + 1}: ${item.topic || ''}`;
    document.getElementById('modal-diag-stats-summary').innerHTML = `
        <span class="diag-tag-chip">🏫 ${currentDiagnosticClassFilter === 'all' ? 'Semua Kelas Resmi' : 'Kelas ' + currentDiagnosticClassFilter}</span>
        <span class="diag-tag-chip">❌ Salah: ${item.failureRate || 0}% (${item.wrongCount || 0} dari ${item.denominator || 0} siswa unik)</span>
        <span class="diag-tag-chip chip-info">🎯 Daya Serap: ${item.masteryRate ?? 100}%</span>`;
    const optionsHtml = Array.isArray(q.options) ? q.options.map((opt, i) => {
        const ok = Array.isArray(q.answer) ? q.answer.includes(i) : q.answer === i;
        return `<div class="modal-diag-option ${ok ? 'option-correct' : 'option-standard'}">
            <span class="opt-indicator">${ok ? '✅' : '⚪'}</span><span class="opt-text">${escapeHtml(opt)}</span>
            ${ok ? '<span class="opt-correct-label">Kunci Jawaban</span>' : ''}</div>`;
    }).join('') : '';
    document.getElementById('modal-diag-qbody').innerHTML = `
        ${q.caseStudy ? `<div class="modal-diag-casestudy"><strong>📖 Kasus / Stimulus:</strong> ${escapeHtml(q.caseStudy)}</div>` : ''}
        <div class="modal-diag-qtext">${escapeHtml(q.q)}</div><div class="modal-diag-options-list">${optionsHtml}</div>`;
    document.getElementById('modal-diag-pillars').innerHTML = `
        <div class="tri-pillar-card" style="margin-top:14px;">
            <div class="pillar-box pillar-concept"><div class="pillar-header">🎯 Konsep Inti Pembelajaran</div>
            <div class="pillar-content">${escapeHtml(item.concept || q.explanation || '')}</div></div>
            <div class="pillar-box pillar-distractor"><div class="pillar-header">🔍 Analisis Pengecoh &amp; Miskonsepsi</div>
            <div class="pillar-content">${escapeHtml(item.misconception || '')}</div></div>
            <div class="pillar-box pillar-insight"><div class="pillar-header">💡 Tindak Lanjut Guru</div>
            <div class="pillar-content">${escapeHtml(item.remedialTip || '')}</div></div>
        </div>`;
    modal.style.display = 'flex'; modal.classList.add('active');
}
function closeQuestionDiagnosticModal() {
    const modal = document.getElementById('modal-diag-question');
    if (modal) { modal.style.display = 'none'; modal.classList.remove('active'); }
}
function printDiagnosticReport() { if (typeof sfxClick === 'function') sfxClick(); window.print(); }
if (typeof window !== 'undefined') {
    window.renderDiagnosticsDashboard = renderDiagnosticsDashboard;
    window.onDiagnosticClassChange = onDiagnosticClassChange;
    window.onDiagnosticScopeChange = onDiagnosticScopeChange;
    window.openQuestionDiagnosticModal = openQuestionDiagnosticModal;
    window.closeQuestionDiagnosticModal = closeQuestionDiagnosticModal;
    window.printDiagnosticReport = printDiagnosticReport;
}
