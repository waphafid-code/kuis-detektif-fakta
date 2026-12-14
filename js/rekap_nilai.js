// ============================================================
// 📚 REKAP NILAI FINAL PER KELAS — Excel (.xlsx), PDF, CSV, HTML
// ------------------------------------------------------------
// • Urutan siswa mengikuti DAFTAR ABSEN (STUDENT_ROSTER, urut abjad) — siswa yang belum
//   mengerjakan tetap tampil dengan sel kosong (tidak dikarang nilainya).
// • Quiz  = 4 Penilaian Harian (nilai terbaik per modul, remedial sudah termasuk, maks 80).
// • TO    = Try Out Terpadu: nilai per materi M1–M6 + nilai total (percobaan terakhir yang sah).
// • FINAL = rata-rata berbobot (default Quiz 50% : TO 50%). Bila salah satu komponen belum
//           ada, bobot dihitung ulang dari komponen yang ada dan diberi keterangan.
// • Excel memakai RUMUS hidup (rata-rata & nilai final) dengan bobot yang bisa diubah di
//   sheet "Ringkasan"; ditulis lewat penulis OOXML bergaya milik rapor_excel.js (tanpa pustaka baru).
// ============================================================
(function (global) {
    'use strict';

    const QUIZ_MODS = [
        { id: 'modul_detektif_fakta', short: 'Detektif Fakta', pdf: 'Fakta', title: 'PH: Detektif Fakta' },
        { id: 'modul_jaringan_keamanan', short: 'Jaringan & Keamanan', pdf: 'Jaringan', title: 'PH: Jaringan & Keamanan Digital' },
        { id: 'modul_hki_profesi_budaya', short: 'HKI, Profesi & Budaya', pdf: 'HKI', title: 'PH: HKI, Profesi & Budaya' },
        { id: 'modul_etika_privasi_keamanan', short: 'Etika & Privasi', pdf: 'Etika', title: 'PH: Etika, Privasi & Keamanan' }
    ];
    const TO_MOD = 'modul_tryout_terpadu';
    const TOPICS = [
        { code: 'M1', short: 'M1 Ekosistem Periksa Fakta', pdf: 'M1 Fakta' },
        { code: 'M2', short: 'M2 Web Browser & Search Engine', pdf: 'M2 Browser' },
        { code: 'M3', short: 'M3 Budaya, Profesi & HKI', pdf: 'M3 HKI' },
        { code: 'M4', short: 'M4 Etika, Privasi & Keamanan', pdf: 'M4 Etika' },
        { code: 'M5', short: 'M5 Jaringan & Keamanan Siber', pdf: 'M5 Jaringan' },
        { code: 'M6', short: 'M6 MS Office (Word/Excel)', pdf: 'M6 Office' }
    ];
    const KKM = 80;

    // ───────────── util ─────────────
    const normName = s => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
    const normClass = s => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const num = v => { const n = Number(v); return isFinite(n) ? n : null; };
    const round1 = v => Math.round(v * 10) / 10;
    const avg = arr => { const a = arr.filter(x => x !== null && x !== undefined && isFinite(x)); return a.length ? round1(a.reduce((p, c) => p + c, 0) / a.length) : null; };
    const fmt = v => (v === null || v === undefined || v === '') ? '' : String(v);
    function esc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function csvSafe(v) {
        let s = v === null || v === undefined ? '' : String(v);
        if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
        return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    const modOf = r => (typeof global.normalizeModuleId === 'function')
        ? global.normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || 'modul_detektif_fakta');

    function bestOf(list) {
        if (!list.length) return null;
        return [...list].sort((a, b) => (num(b.score) || 0) - (num(a.score) || 0) || (num(b.timestamp) || 0) - (num(a.timestamp) || 0))[0];
    }
    function latestOf(list) {
        const valid = list.filter(r => !r.isCheated);
        const src = valid.length ? valid : list;
        if (!src.length) return null;
        return [...src].sort((a, b) => (num(b.timestamp) || 0) - (num(a.timestamp) || 0))[0];
    }
    function topicScores(rec) {
        const out = {};
        TOPICS.forEach(t => { out[t.code] = null; });
        if (!rec) return out;
        let tb = rec.topicBreakdown;
        if ((!tb || !Object.keys(tb).length) && typeof global.computeTopicBreakdownFromRecord === 'function') {
            try { tb = global.computeTopicBreakdownFromRecord(rec); } catch (e) { tb = null; }
        }
        if (tb) TOPICS.forEach(t => { if (tb[t.code] && num(tb[t.code].score) !== null) out[t.code] = num(tb[t.code].score); });
        return out;
    }

    function computeFinal(quizAvg, toScore, wQ, wT) {
        const parts = [];
        if (quizAvg !== null && wQ > 0) parts.push([quizAvg, wQ]);
        if (toScore !== null && wT > 0) parts.push([toScore, wT]);
        if (!parts.length) return null;
        const sw = parts.reduce((p, c) => p + c[1], 0);
        return round1(parts.reduce((p, c) => p + c[0] * c[1], 0) / sw);
    }

    // ───────────── Model data ─────────────
    // opts: { classes:[...]|null (semua), wQuiz, wTO, missingAsZero }
    function buildRekapData(records, roster, opts) {
        opts = opts || {};
        const wQ = opts.wQuiz !== undefined ? Number(opts.wQuiz) : 50;
        const wT = opts.wTO !== undefined ? Number(opts.wTO) : 50;
        const zero = !!opts.missingAsZero;
        const classNames = (opts.classes && opts.classes.length ? opts.classes : Object.keys(roster))
            .filter(c => !/DEMO/i.test(c) && roster[c]);

        const byClass = {};
        (records || []).forEach(r => {
            if (!r || !r.name) return;
            const ck = normClass(r.class);
            (byClass[ck] = byClass[ck] || []).push(r);
        });

        const classes = classNames.map(cls => {
            const recs = byClass[normClass(cls)] || [];
            const byName = {};
            recs.forEach(r => { (byName[normName(r.name)] = byName[normName(r.name)] || []).push(r); });
            const rosterKeys = new Set(roster[cls].map(normName));

            const makeRow = (name, no) => {
                const mine = byName[normName(name)] || [];
                const quiz = QUIZ_MODS.map(m => {
                    const b = bestOf(mine.filter(r => modOf(r) === m.id));
                    return b ? num(b.score) : null;
                });
                const quizFilled = quiz.filter(v => v !== null).length;
                const quizVals = zero ? quiz.map(v => v === null ? 0 : v) : quiz;
                const quizAvg = (quizFilled > 0 || zero) ? avg(quizVals) : null;
                const toRec = latestOf(mine.filter(r => modOf(r) === TO_MOD));
                const topics = topicScores(toRec);
                const toScore = toRec ? num(toRec.score) : (zero ? 0 : null);
                const topicAvg = toRec ? avg(TOPICS.map(t => topics[t.code])) : null;
                const final = computeFinal(quizAvg, toScore, wQ, wT);
                const notes = [];
                if (final === null) notes.push('Belum mengerjakan');
                else {
                    if (quizFilled < QUIZ_MODS.length) notes.push(`Quiz ${quizFilled}/${QUIZ_MODS.length}`);
                    if (!toRec) notes.push('TO belum');
                    if (quizAvg === null || toScore === null) notes.push('Final dari komponen tersedia');
                }
                return { no, name, quiz, quizFilled, quizAvg, topics, topicAvg, toScore, final, notes: notes.join('; '),
                    status: final === null ? '' : (final >= KKM ? 'TUNTAS' : 'BELUM TUNTAS') };
            };

            const rows = roster[cls].map((n, i) => makeRow(n, i + 1));
            // Nama pada data nilai yang tidak ada di daftar absen → ditampilkan di bawah, bukan dibuang
            const extras = Object.keys(byName).filter(k => !rosterKeys.has(k));
            extras.forEach(k => { const r = makeRow(byName[k][0].name, null); r.notes = ('Di luar daftar absen' + (r.notes ? '; ' + r.notes : '')); rows.push(r); });

            const col = (f) => rows.map(f).filter(v => v !== null && v !== undefined);
            const stats = {
                count: roster[cls].length,
                quizAvg: QUIZ_MODS.map((m, i) => avg(col(r => r.quiz[i]))),
                quizAvgAll: avg(col(r => r.quizAvg)),
                topicAvg: TOPICS.map(t => avg(col(r => r.topics[t.code]))),
                topicAvgAll: avg(col(r => r.topicAvg)),
                toAvg: avg(col(r => r.toScore)),
                finalAvg: avg(col(r => r.final)),
                finalMax: col(r => r.final).length ? Math.max.apply(null, col(r => r.final)) : null,
                finalMin: col(r => r.final).length ? Math.min.apply(null, col(r => r.final)) : null,
                tuntas: rows.filter(r => r.status === 'TUNTAS').length,
                noTO: rows.filter(r => r.toScore === null).length
            };
            return { cls, rows, stats };
        });
        return { classes, wQuiz: wQ, wTO: wT, missingAsZero: zero, kkm: KKM, generatedAt: new Date() };
    }

    function getRecordsAndRoster() {
        const recs = (typeof global.loadRecords === 'function') ? (global.loadRecords() || []) : [];
        const roster = (typeof global.STUDENT_ROSTER !== 'undefined') ? global.STUDENT_ROSTER : (global.STUDENT_ROSTER || {});
        return { recs, roster };
    }

    // ───────────── Excel ─────────────
    const COL = { NO: 1, NAMA: 2, Q1: 3, QN: 6, QCOUNT: 7, QAVG: 8, M1: 9, M6: 14, TOPAVG: 15, TO: 16, FINAL: 17, STATUS: 18, NOTE: 19 };

    async function buildExcelBlob(data) {
        const I = global.RaporExcel && global.RaporExcel._internal;
        if (!I) throw new Error('Penulis Excel belum siap');
        const colL = I.colL;
        const sb = new I.StyleBook();
        const st = {
            title: sb.add({ b: 1, sz: 15, color: 'FFFFFF', fill: '1E3A8A', h: 'left', indent: 1 }),
            sub: sb.add({ sz: 10, color: '334155', fill: 'EFF6FF', h: 'left', indent: 1 }),
            gQuiz: sb.add({ b: 1, color: 'FFFFFF', fill: '2563EB', h: 'center', border: 1, bc: '1E40AF' }),
            gTO: sb.add({ b: 1, color: 'FFFFFF', fill: '7C3AED', h: 'center', border: 1, bc: '5B21B6' }),
            gFin: sb.add({ b: 1, color: 'FFFFFF', fill: '059669', h: 'center', border: 1, bc: '047857' }),
            gId: sb.add({ b: 1, color: 'FFFFFF', fill: '475569', h: 'center', border: 1, bc: '334155' }),
            head: sb.add({ b: 1, sz: 10, color: '0F172A', fill: 'DBEAFE', h: 'center', wrap: 1, border: 1 }),
            headTO: sb.add({ b: 1, sz: 10, color: '0F172A', fill: 'EDE9FE', h: 'center', wrap: 1, border: 1 }),
            headFin: sb.add({ b: 1, sz: 10, color: '0F172A', fill: 'D1FAE5', h: 'center', wrap: 1, border: 1 }),
            no: sb.add({ h: 'center', border: 1 }),
            noAlt: sb.add({ h: 'center', border: 1, fill: 'F8FAFC' }),
            name: sb.add({ h: 'left', border: 1, indent: 1 }),
            nameAlt: sb.add({ h: 'left', border: 1, indent: 1, fill: 'F8FAFC' }),
            val: sb.add({ h: 'center', border: 1 }),
            valAlt: sb.add({ h: 'center', border: 1, fill: 'F8FAFC' }),
            low: sb.add({ h: 'center', border: 1, color: 'B91C1C', fill: 'FEE2E2' }),
            ok: sb.add({ h: 'center', border: 1, color: '047857', fill: 'D1FAE5' }),
            avgCell: sb.add({ b: 1, h: 'center', border: 1, fill: 'FEF3C7' }),
            fin: sb.add({ b: 1, h: 'center', border: 1, fill: 'ECFDF5' }),
            finLow: sb.add({ b: 1, h: 'center', border: 1, color: 'B91C1C', fill: 'FEE2E2' }),
            finOk: sb.add({ b: 1, h: 'center', border: 1, color: '047857', fill: 'D1FAE5' }),
            note: sb.add({ sz: 9, color: '64748B', h: 'left', border: 1, wrap: 1 }),
            foot: sb.add({ b: 1, h: 'right', border: 1, fill: 'FEF3C7', indent: 1 }),
            footVal: sb.add({ b: 1, h: 'center', border: 1, fill: 'FEF3C7' }),
            label: sb.add({ b: 1, h: 'left', border: 1, fill: 'F1F5F9', indent: 1 }),
            input: sb.add({ b: 1, h: 'center', border: 1, fill: 'FEF9C3', color: '92400E' }),
            plain: sb.add({ h: 'left', border: 1, indent: 1 }),
            hint: sb.add({ i: 1, sz: 9, color: '64748B', h: 'left', indent: 1 })
        };
        const scoreStyle = (v, alt) => v === null ? (alt ? st.valAlt : st.val) : (v < KKM ? st.low : st.ok);
        const dateStr = data.generatedAt.toLocaleString('id-ID');
        const guru = 'MUHAMMAD HAFIDH PUTRA ROSHADI, S.Pd.';

        // ── Sheet Ringkasan ──
        const sum = new I.Sheet('Ringkasan');
        sum.landscape = true;
        sum.footer = 'Rekap Nilai Final — SMAN 4 Padang';
        sum.cols = [4, 30, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16];
        sum.merge(1, 1, 1, 13, 'SMAN 4 PADANG — REKAP NILAI FINAL INFORMATIKA (QUIZ + TRY OUT TERPADU)', st.title);
        sum.rowH[1] = 30;
        sum.merge(2, 1, 2, 13, `Guru: ${guru} | Diunduh: ${dateStr} | Urutan siswa mengikuti daftar absen`, st.sub);
        sum.set(4, 2, 'PARAMETER (ubah sel kuning, Nilai Final di semua sheet ikut berubah)', st.hint);
        sum.set(5, 2, 'Bobot Quiz (%)', st.label); sum.set(5, 3, data.wQuiz, st.input);
        sum.set(6, 2, 'Bobot Try Out (%)', st.label); sum.set(6, 3, data.wTO, st.input);
        sum.set(7, 2, 'KKM', st.label); sum.set(7, 3, data.kkm, st.input);
        sum.set(8, 2, 'Quiz yang belum dikerjakan', st.label);
        sum.merge(8, 3, 8, 6, data.missingAsZero ? 'Dihitung 0' : 'Dikosongkan (tidak dihitung)', st.plain);
        const WQ = '$C$5', WT = '$C$6', KK = '$C$7';

        // tabel per kelas
        let r = 10;
        const heads = ['No', 'Kelas', 'Jumlah Siswa', 'Rata-rata Quiz', 'Rata-rata Try Out', 'Rata-rata FINAL', 'Tertinggi', 'Terendah', 'Tuntas', 'Belum TO'];
        heads.forEach((h, i) => sum.set(r, i + 1, h, st.head));
        sum.rowH[r] = 32;
        data.classes.forEach((c, i) => {
            r++;
            const s = c.stats;
            const rowSt = (v) => v === null ? st.val : (v < KKM ? st.low : st.ok);
            sum.set(r, 1, i + 1, st.no); sum.set(r, 2, c.cls, st.name);
            sum.set(r, 3, s.count, st.val);
            // Rumus mengacu ke sheet kelas agar ikut berubah saat bobot/KKM diubah
            const q = "'" + c.cls + "'!";
            const f1 = c.rows.length + 5 + 1; // baris RATA-RATA KELAS pada sheet kelas
            const lastR = c.rows.length + 5;
            sum.set(r, 4, s.quizAvgAll, rowSt(s.quizAvgAll), `${q}${colL(COL.QAVG)}${f1}`);
            sum.set(r, 5, s.toAvg, rowSt(s.toAvg), `${q}${colL(COL.TO)}${f1}`);
            sum.set(r, 6, s.finalAvg, s.finalAvg === null ? st.val : (s.finalAvg < KKM ? st.finLow : st.finOk), `${q}${colL(COL.FINAL)}${f1}`);
            sum.set(r, 7, s.finalMax, st.val, `${q}${colL(COL.FINAL)}${f1 + 1}`); sum.set(r, 8, s.finalMin, st.val, `${q}${colL(COL.FINAL)}${f1 + 2}`);
            sum.set(r, 9, s.tuntas, st.val, `COUNTIF(${q}${colL(COL.STATUS)}6:${colL(COL.STATUS)}${lastR},"TUNTAS")`);
            sum.set(r, 10, s.noTO, st.val, `COUNTBLANK(${q}${colL(COL.TO)}6:${colL(COL.TO)}${lastR})`);
        });
        // rata-rata TO per materi
        r += 2;
        sum.merge(r, 1, r, 13, 'RATA-RATA TRY OUT PER MATERI (per kelas)', st.gTO);
        r++;
        sum.set(r, 1, 'No', st.headTO); sum.set(r, 2, 'Kelas', st.headTO);
        TOPICS.forEach((t, i) => sum.set(r, 3 + i, t.short, st.headTO));
        sum.set(r, 9, 'Rata-rata Materi', st.headTO);
        sum.rowH[r] = 46;
        data.classes.forEach((c, i) => {
            r++;
            sum.set(r, 1, i + 1, st.no); sum.set(r, 2, c.cls, st.name);
            c.stats.topicAvg.forEach((v, k) => sum.set(r, 3 + k, v, scoreStyle(v, false)));
            sum.set(r, 9, c.stats.topicAvgAll, scoreStyle(c.stats.topicAvgAll, false));
        });
        r += 2;
        sum.merge(r, 1, r, 13, 'RATA-RATA QUIZ PER MODUL (per kelas)', st.gQuiz);
        r++;
        sum.set(r, 1, 'No', st.head); sum.set(r, 2, 'Kelas', st.head);
        QUIZ_MODS.forEach((m, i) => sum.set(r, 3 + i, m.short, st.head));
        sum.set(r, 7, 'Rata-rata Quiz', st.head);
        sum.rowH[r] = 32;
        data.classes.forEach((c, i) => {
            r++;
            sum.set(r, 1, i + 1, st.no); sum.set(r, 2, c.cls, st.name);
            c.stats.quizAvg.forEach((v, k) => sum.set(r, 3 + k, v, scoreStyle(v, false)));
            sum.set(r, 7, c.stats.quizAvgAll, scoreStyle(c.stats.quizAvgAll, false));
        });
        r += 2;
        sum.merge(r, 1, r, 13, 'Rumus: Nilai Final = (Rata-rata Quiz × Bobot Quiz + Nilai TO × Bobot TO) ÷ jumlah bobot komponen yang tersedia. Nilai Quiz = nilai terbaik per modul (remedial sudah dipatok maks 80). Nilai TO = percobaan Try Out terakhir yang sah.', st.hint);
        sum.rowH[r] = 30;

        const sheets = [sum];

        // ── Sheet per kelas ──
        data.classes.forEach(c => {
            const sh = new I.Sheet(c.cls);
            sh.landscape = true;
            sh.footer = 'Rekap Nilai Final ' + c.cls + ' — SMAN 4 Padang';
            sh.cols = [6, 34, 11, 11, 11, 11, 10, 11, 11, 11, 11, 11, 11, 11, 11, 11, 12, 15, 44];
            sh.merge(1, 1, 1, COL.NOTE, `REKAP NILAI FINAL INFORMATIKA — KELAS ${c.cls} (QUIZ + TRY OUT TERPADU)`, st.title);
            sh.rowH[1] = 30;
            sh.merge(2, 1, 2, COL.NOTE, `SMAN 4 Padang | Guru: ${guru} | Diunduh: ${dateStr} | KKM ${data.kkm} | Bobot Quiz ${data.wQuiz}% : TO ${data.wTO}%`, st.sub);
            // pita grup
            sh.merge(4, COL.NO, 4, COL.NAMA, 'IDENTITAS', st.gId);
            sh.merge(4, COL.Q1, 4, COL.QAVG, 'QUIZ (PENILAIAN HARIAN)', st.gQuiz);
            sh.merge(4, COL.M1, 4, COL.TO, 'TRY OUT TERPADU — NILAI PER MATERI', st.gTO);
            sh.merge(4, COL.FINAL, 4, COL.NOTE, 'NILAI AKHIR', st.gFin);
            const HR = 5;
            sh.set(HR, COL.NO, 'No Absen', st.head); sh.set(HR, COL.NAMA, 'Nama Siswa', st.head);
            QUIZ_MODS.forEach((m, i) => sh.set(HR, COL.Q1 + i, m.short, st.head));
            sh.set(HR, COL.QCOUNT, 'Quiz Dikerjakan', st.head); sh.set(HR, COL.QAVG, 'Rata-rata Quiz', st.head);
            TOPICS.forEach((t, i) => sh.set(HR, COL.M1 + i, t.short, st.headTO));
            sh.set(HR, COL.TOPAVG, 'Rata-rata Materi TO', st.headTO); sh.set(HR, COL.TO, 'Nilai Try Out (Total)', st.headTO);
            sh.set(HR, COL.FINAL, 'NILAI FINAL', st.headFin); sh.set(HR, COL.STATUS, 'Status', st.headFin); sh.set(HR, COL.NOTE, 'Keterangan', st.headFin);
            sh.rowH[HR] = 62;
            sh.freezeRow = HR;
            sh.printTitleRow = HR;

            let rr = HR;
            c.rows.forEach((row, idx) => {
                rr++;
                const alt = idx % 2 === 1;
                sh.set(rr, COL.NO, row.no === null ? '-' : row.no, alt ? st.noAlt : st.no);
                sh.set(rr, COL.NAMA, row.name, alt ? st.nameAlt : st.name);
                row.quiz.forEach((v, i) => {
                    const val = (v === null && data.missingAsZero) ? 0 : v;
                    sh.set(rr, COL.Q1 + i, val, scoreStyle(val, alt));
                });
                const q1 = colL(COL.Q1), qn = colL(COL.QN);
                sh.set(rr, COL.QCOUNT, row.quizFilled, alt ? st.valAlt : st.val, `COUNT(${q1}${rr}:${qn}${rr})`);
                sh.set(rr, COL.QAVG, row.quizAvg, row.quizAvg === null ? st.avgCell : st.avgCell,
                    `IF(COUNT(${q1}${rr}:${qn}${rr})=0,"",ROUND(AVERAGE(${q1}${rr}:${qn}${rr}),1))`);
                TOPICS.forEach((t, i) => sh.set(rr, COL.M1 + i, row.topics[t.code], scoreStyle(row.topics[t.code], alt)));
                const m1 = colL(COL.M1), m6 = colL(COL.M6);
                sh.set(rr, COL.TOPAVG, row.topicAvg, st.avgCell, `IF(COUNT(${m1}${rr}:${m6}${rr})=0,"",ROUND(AVERAGE(${m1}${rr}:${m6}${rr}),1))`);
                sh.set(rr, COL.TO, row.toScore, row.toScore === null ? (alt ? st.valAlt : st.val) : (row.toScore < KKM ? st.low : st.ok));
                const qa = colL(COL.QAVG) + rr, to = colL(COL.TO) + rr;
                const fFinal = `IF(AND(${qa}="",${to}=""),"",ROUND((IF(${qa}="",0,${qa}*Ringkasan!${WQ})+IF(${to}="",0,${to}*Ringkasan!${WT}))/(IF(${qa}="",0,Ringkasan!${WQ})+IF(${to}="",0,Ringkasan!${WT})),1))`;
                sh.set(rr, COL.FINAL, row.final, row.final === null ? st.fin : (row.final < KKM ? st.finLow : st.finOk), fFinal);
                const fc = colL(COL.FINAL) + rr;
                sh.set(rr, COL.STATUS, row.status, row.status === '' ? st.fin : (row.status === 'TUNTAS' ? st.finOk : st.finLow),
                    `IF(${fc}="","",IF(${fc}>=Ringkasan!${KK},"TUNTAS","BELUM TUNTAS"))`);
                sh.set(rr, COL.NOTE, row.notes, st.note);
            });
            const first = HR + 1, last = rr;
            // baris statistik kelas
            const stat = (label, fn, key) => {
                rr++;
                sh.merge(rr, COL.NO, rr, COL.NAMA, label, st.foot);
                for (let col = COL.Q1; col <= COL.FINAL; col++) {
                    if (col === COL.QCOUNT) { sh.set(rr, col, null, st.footVal); continue; }
                    const L = colL(col);
                    let v = null;
                    const colVals = c.rows.map(x => {
                        if (col >= COL.Q1 && col <= COL.QN) return data.missingAsZero && x.quiz[col - COL.Q1] === null ? 0 : x.quiz[col - COL.Q1];
                        if (col === COL.QAVG) return x.quizAvg;
                        if (col >= COL.M1 && col <= COL.M6) return x.topics[TOPICS[col - COL.M1].code];
                        if (col === COL.TOPAVG) return x.topicAvg;
                        if (col === COL.TO) return x.toScore;
                        if (col === COL.FINAL) return x.final;
                        return null;
                    }).filter(z => z !== null && z !== undefined);
                    if (colVals.length) v = key === 'avg' ? round1(colVals.reduce((p, q) => p + q, 0) / colVals.length) : (key === 'max' ? Math.max.apply(null, colVals) : Math.min.apply(null, colVals));
                    sh.set(rr, col, v, st.footVal, `IF(COUNT(${L}${first}:${L}${last})=0,"",${fn}(${L}${first}:${L}${last}))`.replace('${fn}', fn));
                }
            };
            // fungsi dengan pembulatan untuk rata-rata
            stat('RATA-RATA KELAS', 'AVERAGE', 'avg');
            stat('NILAI TERTINGGI', 'MAX', 'max');
            stat('NILAI TERENDAH', 'MIN', 'min');
            // Rata-rata dibulatkan 1 desimal agar konsisten dengan nilai cache
            const avgRow = last + 1;
            for (let col = COL.Q1; col <= COL.FINAL; col++) {
                if (col === COL.QCOUNT) continue;
                const L = colL(col);
                const cell = sh.cells[avgRow + ',' + col];
                cell.f = `IF(COUNT(${L}${first}:${L}${last})=0,"",ROUND(AVERAGE(${L}${first}:${L}${last}),1))`;
            }
            sh.filter = `A${HR}:${colL(COL.NOTE)}${last}`;
            sheets.push(sh);
        });

        return global.RaporExcel.buildXlsxBlob(null, { sb, sheets }, 'Rekap Nilai Final Informatika SMAN 4 Padang');
    }

    // ───────────── CSV ─────────────
    function buildCsv(data) {
        const head = ['Kelas', 'No Absen', 'Nama Siswa']
            .concat(QUIZ_MODS.map(m => 'Quiz ' + m.short))
            .concat(['Quiz Dikerjakan', 'Rata-rata Quiz'])
            .concat(TOPICS.map(t => 'TO ' + t.short))
            .concat(['Rata-rata Materi TO', 'Nilai Try Out', 'Nilai Final', 'Status', 'Keterangan']);
        const lines = [head.map(csvSafe).join(',')];
        data.classes.forEach(c => {
            c.rows.forEach(r => {
                lines.push([c.cls, r.no === null ? '-' : r.no, r.name]
                    .concat(r.quiz.map(v => (v === null && data.missingAsZero) ? 0 : fmt(v)))
                    .concat([r.quizFilled, fmt(r.quizAvg)])
                    .concat(TOPICS.map(t => fmt(r.topics[t.code])))
                    .concat([fmt(r.topicAvg), fmt(r.toScore), fmt(r.final), r.status, r.notes])
                    .map(csvSafe).join(','));
            });
            lines.push([c.cls, '', 'RATA-RATA KELAS'].concat(c.stats.quizAvg.map(fmt)).concat(['', fmt(c.stats.quizAvgAll)])
                .concat(c.stats.topicAvg.map(fmt)).concat([fmt(c.stats.topicAvgAll), fmt(c.stats.toAvg), fmt(c.stats.finalAvg), '', '']).map(csvSafe).join(','));
        });
        return '﻿' + lines.join('\r\n');
    }

    // ───────────── HTML ─────────────
    function buildHtml(data) {
        const cell = (v) => v === null || v === undefined ? '<td class="e">–</td>' : `<td class="${v < KKM ? 'lo' : 'ok'}">${v}</td>`;
        const nav = data.classes.map(c => `<a href="#k-${esc(normClass(c.cls))}">${esc(c.cls)}</a>`).join('');
        const sumRows = data.classes.map(c => `<tr><td>${esc(c.cls)}</td><td>${c.stats.count}</td>${cell(c.stats.quizAvgAll)}${cell(c.stats.toAvg)}${cell(c.stats.finalAvg)}<td>${fmt(c.stats.finalMax)}</td><td>${fmt(c.stats.finalMin)}</td><td>${c.stats.tuntas}</td><td>${c.stats.noTO}</td></tr>`).join('');
        const sections = data.classes.map(c => {
            const body = c.rows.map(r => `<tr><td>${r.no === null ? '–' : r.no}</td><td class="nm">${esc(r.name)}</td>${r.quiz.map(v => cell((v === null && data.missingAsZero) ? 0 : v)).join('')}<td>${r.quizFilled}</td><td class="av">${fmt(r.quizAvg) || '–'}</td>${TOPICS.map(t => cell(r.topics[t.code])).join('')}<td class="av">${fmt(r.topicAvg) || '–'}</td>${cell(r.toScore)}<td class="fin ${r.final === null ? '' : (r.final < KKM ? 'lo' : 'ok')}">${r.final === null ? '–' : r.final}</td><td class="st ${r.status === 'TUNTAS' ? 'ok' : (r.status ? 'lo' : '')}">${esc(r.status)}</td><td class="nt">${esc(r.notes)}</td></tr>`).join('');
            const s = c.stats;
            const foot = `<tr class="ft"><td colspan="2">RATA-RATA KELAS</td>${s.quizAvg.map(v => `<td>${fmt(v) || '–'}</td>`).join('')}<td></td><td>${fmt(s.quizAvgAll) || '–'}</td>${s.topicAvg.map(v => `<td>${fmt(v) || '–'}</td>`).join('')}<td>${fmt(s.topicAvgAll) || '–'}</td><td>${fmt(s.toAvg) || '–'}</td><td>${fmt(s.finalAvg) || '–'}</td><td colspan="2">Tuntas ${s.tuntas}/${s.count}</td></tr>`;
            return `<section id="k-${esc(normClass(c.cls))}"><h2>Kelas ${esc(c.cls)}</h2><div class="sc"><table><thead><tr class="g"><th colspan="2">IDENTITAS</th><th colspan="6" class="q">QUIZ (PENILAIAN HARIAN)</th><th colspan="8" class="t">TRY OUT TERPADU — PER MATERI</th><th colspan="3" class="f">NILAI AKHIR</th></tr><tr><th>No</th><th>Nama Siswa</th>${QUIZ_MODS.map(m => `<th>${esc(m.short)}</th>`).join('')}<th>Dikerjakan</th><th>Rata-rata Quiz</th>${TOPICS.map(t => `<th>${esc(t.short)}</th>`).join('')}<th>Rata-rata Materi</th><th>Nilai TO</th><th>FINAL</th><th>Status</th><th>Keterangan</th></tr></thead><tbody>${body}${foot}</tbody></table></div></section>`;
        }).join('');
        return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rekap Nilai Final Informatika — SMAN 4 Padang</title><style>
:root{--bg:#f8fafc;--card:#fff;--tx:#0f172a;--mu:#64748b;--bd:#cbd5e1;--ok:#047857;--okb:#d1fae5;--lo:#b91c1c;--lob:#fee2e2}
@media(prefers-color-scheme:dark){:root{--bg:#0b1220;--card:#111a2e;--tx:#e2e8f0;--mu:#94a3b8;--bd:#334155;--ok:#6ee7b7;--okb:#064e3b;--lo:#fca5a5;--lob:#7f1d1d}}
body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--tx);padding:16px}
header{background:linear-gradient(135deg,#1e3a8a,#7c3aed);color:#fff;border-radius:14px;padding:18px 20px;margin-bottom:14px}
header h1{margin:0 0 4px;font-size:1.25rem}header p{margin:0;font-size:.85rem;opacity:.9}
nav{position:sticky;top:0;background:var(--bg);padding:8px 0;display:flex;gap:6px;flex-wrap:wrap;z-index:2}
nav a{background:var(--card);border:1px solid var(--bd);border-radius:999px;padding:5px 12px;color:var(--tx);text-decoration:none;font-size:.85rem;font-weight:600}
section,.box{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:14px;margin:14px 0}
h2{margin:0 0 10px;font-size:1.05rem}.sc{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:.8rem}th,td{border:1px solid var(--bd);padding:5px 7px;text-align:center}
th{background:#dbeafe;color:#0f172a;font-size:.72rem}tr.g th{color:#fff}tr.g th:first-child{background:#475569}tr.g .q{background:#2563eb}tr.g .t{background:#7c3aed}tr.g .f{background:#059669}
td.nm{text-align:left;white-space:nowrap}td.nt{text-align:left;font-size:.7rem;color:var(--mu);min-width:160px}
tbody tr:nth-child(even){background:rgba(100,116,139,.07)}
td.ok{color:var(--ok);background:var(--okb)}td.lo{color:var(--lo);background:var(--lob)}td.e{color:var(--mu)}td.av{background:#fef3c7;color:#78350f;font-weight:700}td.fin{font-weight:800}td.st{font-weight:700;font-size:.7rem}
tr.ft td{background:#fef3c7;color:#78350f;font-weight:700}
.note{font-size:.78rem;color:var(--mu);margin:6px 0 0}
@media print{body{padding:0;background:#fff;color:#000}nav{display:none}section{break-before:page;border:none}section:first-of-type{break-before:auto}@page{size:A4 landscape;margin:10mm}}
</style></head><body><header><h1>Rekap Nilai Final Informatika — Quiz + Try Out Terpadu</h1><p>SMAN 4 Padang · Guru: Muhammad Hafidh Putra Roshadi, S.Pd. · Diunduh ${esc(data.generatedAt.toLocaleString('id-ID'))} · KKM ${data.kkm} · Bobot Quiz ${data.wQuiz}% : TO ${data.wTO}%</p></header>
<nav>${nav}</nav>
<div class="box"><h2>Ringkasan Per Kelas</h2><div class="sc"><table><thead><tr><th>Kelas</th><th>Siswa</th><th>Rata-rata Quiz</th><th>Rata-rata TO</th><th>Rata-rata FINAL</th><th>Tertinggi</th><th>Terendah</th><th>Tuntas</th><th>Belum TO</th></tr></thead><tbody>${sumRows}</tbody></table></div>
<p class="note">Nilai Final = (Rata-rata Quiz × bobot Quiz + Nilai TO × bobot TO) ÷ jumlah bobot komponen yang tersedia. Quiz = nilai terbaik per modul (remedial maks 80). TO = percobaan terakhir yang sah. Urutan siswa mengikuti daftar absen; sel “–” berarti belum mengerjakan.</p></div>
${sections}</body></html>`;
    }

    // ───────────── PDF ─────────────
    function buildPdf(data) {
        if (!global.jspdf || !global.jspdf.jsPDF) throw new Error('Pustaka PDF belum siap');
        const doc = new global.jspdf.jsPDF('l', 'mm', 'a4');
        const W = doc.internal.pageSize.getWidth();
        const dateStr = data.generatedAt.toLocaleString('id-ID');
        const hdr = (title, sub) => {
            doc.setFillColor(30, 58, 138); doc.rect(0, 0, W, 16, 'F');
            doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
            doc.text(title, 10, 8);
            doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
            doc.text(sub, 10, 13);
            doc.setTextColor(0);
        };
        const sub = `SMAN 4 Padang | Guru: Muhammad Hafidh Putra Roshadi, S.Pd. | KKM ${data.kkm} | Bobot Quiz ${data.wQuiz}% : TO ${data.wTO}% | ${dateStr}`;
        const colorCell = (hook) => {
            if (hook.section !== 'body') return;
            const raw = hook.cell.raw;
            const n = Number(raw);
            if (raw === '' || raw === '–' || !isFinite(n)) return;
            if (hook.column.index >= 2 && hook.column.index !== 7 && hook.column.index !== 14) {
                hook.cell.styles.textColor = n < KKM ? [185, 28, 28] : [4, 120, 87];
            }
        };

        // Ringkasan
        hdr('REKAP NILAI FINAL INFORMATIKA — RINGKASAN PER KELAS', sub);
        doc.autoTable({
            startY: 20,
            head: [['Kelas', 'Siswa', 'Rata Quiz', 'Rata TO', 'Rata FINAL', 'Tertinggi', 'Terendah', 'Tuntas', 'Belum TO']],
            body: data.classes.map(c => [c.cls, c.stats.count, fmt(c.stats.quizAvgAll) || '–', fmt(c.stats.toAvg) || '–', fmt(c.stats.finalAvg) || '–', fmt(c.stats.finalMax) || '–', fmt(c.stats.finalMin) || '–', c.stats.tuntas, c.stats.noTO]),
            styles: { fontSize: 9, halign: 'center' }, headStyles: { fillColor: [37, 99, 235] }, theme: 'grid'
        });
        const y2 = doc.lastAutoTable.finalY + 8;
        doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.text('Rata-rata Try Out per Materi', 10, y2);
        doc.autoTable({
            startY: y2 + 3,
            head: [['Kelas'].concat(TOPICS.map(t => t.short)).concat(['Rata Materi'])],
            body: data.classes.map(c => [c.cls].concat(c.stats.topicAvg.map(v => fmt(v) || '–')).concat([fmt(c.stats.topicAvgAll) || '–'])),
            styles: { fontSize: 8, halign: 'center' }, headStyles: { fillColor: [124, 58, 237] }, theme: 'grid'
        });
        const y3 = doc.lastAutoTable.finalY + 6;
        doc.setFontSize(8); doc.setFont('helvetica', 'normal');
        doc.text('Nilai Final = (Rata Quiz x bobot Quiz + Nilai TO x bobot TO) / jumlah bobot komponen tersedia. Quiz = nilai terbaik per modul (remedial maks 80). TO = percobaan terakhir yang sah.', 10, y3);

        data.classes.forEach(c => {
            doc.addPage();
            hdr(`REKAP NILAI FINAL — KELAS ${c.cls}`, sub);
            const head = [['No', 'Nama Siswa'].concat(QUIZ_MODS.map(m => m.pdf)).concat(['Rata Quiz'])
                .concat(TOPICS.map(t => t.pdf)).concat(['Rata Materi', 'Nilai TO', 'FINAL', 'Status'])];
            const body = c.rows.map(r => [r.no === null ? '–' : r.no, r.name]
                .concat(r.quiz.map(v => (v === null && data.missingAsZero) ? 0 : (fmt(v) || '–')))
                .concat([fmt(r.quizAvg) || '–'])
                .concat(TOPICS.map(t => fmt(r.topics[t.code]) || '–'))
                .concat([fmt(r.topicAvg) || '–', fmt(r.toScore) || '–', fmt(r.final) || '–', r.status === 'TUNTAS' ? 'Tuntas' : (r.status ? 'Belum' : '–')]));
            const s = c.stats;
            body.push(['', 'RATA-RATA KELAS'].concat(s.quizAvg.map(v => fmt(v) || '–')).concat([fmt(s.quizAvgAll) || '–'])
                .concat(s.topicAvg.map(v => fmt(v) || '–')).concat([fmt(s.topicAvgAll) || '–', fmt(s.toAvg) || '–', fmt(s.finalAvg) || '–', `${s.tuntas}/${s.count}`]));
            doc.autoTable({
                startY: 20, head, body, theme: 'grid',
                styles: { fontSize: 7, cellPadding: 1.2, halign: 'center', valign: 'middle' },
                headStyles: { fillColor: [37, 99, 235], fontSize: 6.5 },
                columnStyles: { 0: { cellWidth: 8 }, 1: { halign: 'left', cellWidth: 52 } },
                didParseCell: (h) => {
                    colorCell(h);
                    if (h.section === 'body' && h.row.index === body.length - 1) { h.cell.styles.fillColor = [254, 243, 199]; h.cell.styles.fontStyle = 'bold'; }
                    if (h.section === 'body' && h.column.index === 16) h.cell.styles.fontStyle = 'bold';
                    if (h.section === 'head' && h.column.index >= 8 && h.column.index <= 15) h.cell.styles.fillColor = [124, 58, 237];
                    if (h.section === 'head' && h.column.index >= 16) h.cell.styles.fillColor = [5, 150, 105];
                }
            });
        });
        const pages = doc.internal.getNumberOfPages();
        for (let i = 1; i <= pages; i++) {
            doc.setPage(i); doc.setFontSize(7); doc.setTextColor(100);
            doc.text(`Halaman ${i} dari ${pages}`, W - 10, doc.internal.pageSize.getHeight() - 5, { align: 'right' });
        }
        return doc;
    }

    // ───────────── Aksi & UI ─────────────
    function download(blob, name) {
        if (global.RaporExcel && global.RaporExcel.downloadBlob) return global.RaporExcel.downloadBlob(blob, name);
        const url = URL.createObjectURL(blob); const a = document.createElement('a');
        a.href = url; a.download = name; document.body.appendChild(a); a.click();
        setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
    }
    function readOpts() {
        const g = id => document.getElementById(id);
        const cls = g('rekap-class') ? g('rekap-class').value : 'all';
        let wQ = g('rekap-wq') ? Number(g('rekap-wq').value) : 50;
        let wT = g('rekap-wt') ? Number(g('rekap-wt').value) : 50;
        if (!isFinite(wQ) || wQ < 0) wQ = 50;
        if (!isFinite(wT) || wT < 0) wT = 50;
        if (wQ + wT === 0) { wQ = 50; wT = 50; }
        return { classes: cls === 'all' ? null : [cls], wQuiz: wQ, wTO: wT, missingAsZero: !!(g('rekap-zero') && g('rekap-zero').checked), scope: cls };
    }
    function stamp() { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; }
    function fileBase(o) { return `Rekap_Nilai_Final_${o.scope === 'all' ? 'Semua_Kelas' : o.scope.replace(/\s+/g, '_')}_${stamp()}`; }
    function toast(m, i) { if (typeof global.showToast === 'function') global.showToast(m, i || 'ℹ️'); }

    async function exportRekap(kind) {
        const o = readOpts();
        const { recs, roster } = getRecordsAndRoster();
        const data = buildRekapData(recs, roster, o);
        if (!data.classes.length) { toast('Tidak ada kelas untuk diekspor.', '⚠️'); return; }
        try {
            if (kind === 'xlsx') download(await buildExcelBlob(data), fileBase(o) + '.xlsx');
            else if (kind === 'csv') download(new Blob([buildCsv(data)], { type: 'text/csv;charset=utf-8' }), fileBase(o) + '.csv');
            else if (kind === 'html') download(new Blob([buildHtml(data)], { type: 'text/html;charset=utf-8' }), fileBase(o) + '.html');
            else if (kind === 'pdf') buildPdf(data).save(fileBase(o) + '.pdf');
            toast(`Rekap nilai (${kind.toUpperCase()}) berhasil diunduh: ${data.classes.length} kelas`, '✅');
        } catch (e) {
            console.error('Rekap nilai gagal', e);
            toast('Gagal membuat rekap: ' + (e && e.message ? e.message : e), '❌');
        }
    }

    function closeRekapModal() { const m = document.getElementById('rekap-modal'); if (m) m.remove(); }
    function openRekapModal() {
        closeRekapModal();
        const { roster } = getRecordsAndRoster();
        const classes = Object.keys(roster).filter(c => !/DEMO/i.test(c));
        const m = document.createElement('div');
        m.id = 'rekap-modal';
        m.setAttribute('role', 'dialog');
        m.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,.6);display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto;';
        const inp = 'padding:8px 10px;border-radius:8px;border:1px solid var(--glass-border,#cbd5e1);background:var(--bg-surface-low,#f1f5f9);color:var(--text,#0f172a);font-size:.9rem;';
        const btn = (k, label, bg) => `<button type="button" data-k="${k}" style="flex:1 1 45%;padding:12px;border:none;border-radius:10px;color:#fff;font-weight:800;cursor:pointer;background:${bg};">${label}</button>`;
        m.innerHTML = `<div style="background:var(--bg-card,#fff);color:var(--text,#0f172a);border-radius:16px;max-width:520px;width:100%;padding:20px;box-shadow:0 20px 50px rgba(0,0,0,.35);">
  <h3 style="margin:0 0 4px;">📚 Rekap Nilai Final per Kelas</h3>
  <p style="margin:0 0 14px;font-size:.82rem;opacity:.75;">Quiz (4 penilaian harian) + Try Out Terpadu per materi (M1–M6), urut sesuai absen. Excel: 1 file, 1 sheet per kelas + Ringkasan.</p>
  <label style="font-weight:700;font-size:.85rem;">Kelas</label>
  <select id="rekap-class" style="${inp}width:100%;margin:4px 0 12px;"><option value="all">Semua Kelas (X E 1 – X E 6)</option>${classes.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
  <div style="display:flex;gap:10px;margin-bottom:10px;">
    <div style="flex:1"><label style="font-weight:700;font-size:.85rem;">Bobot Quiz (%)</label><input id="rekap-wq" type="number" min="0" max="100" value="50" style="${inp}width:100%;margin-top:4px;"></div>
    <div style="flex:1"><label style="font-weight:700;font-size:.85rem;">Bobot Try Out (%)</label><input id="rekap-wt" type="number" min="0" max="100" value="50" style="${inp}width:100%;margin-top:4px;"></div>
  </div>
  <label style="display:flex;gap:8px;align-items:flex-start;font-size:.82rem;margin-bottom:14px;"><input id="rekap-zero" type="checkbox" style="margin-top:3px;"><span>Hitung quiz/TO yang <b>belum dikerjakan</b> sebagai 0 (bila tidak dicentang: dikosongkan dan tidak masuk rata-rata)</span></label>
  <div style="display:flex;gap:8px;flex-wrap:wrap;">
    ${btn('xlsx', '📊 Excel (.xlsx)', 'linear-gradient(135deg,#059669,#10b981)')}
    ${btn('pdf', '📑 PDF', 'linear-gradient(135deg,#ec4899,#8b5cf6)')}
    ${btn('csv', '📥 CSV', 'linear-gradient(135deg,#d97706,#f59e0b)')}
    ${btn('html', '🌐 Web (HTML)', 'linear-gradient(135deg,#0284c7,#2563eb)')}
  </div>
  <button type="button" id="rekap-close" style="margin-top:12px;width:100%;padding:10px;border-radius:10px;border:1px solid var(--glass-border,#cbd5e1);background:transparent;color:inherit;cursor:pointer;">Tutup</button></div>`;
        document.body.appendChild(m);
        m.addEventListener('click', e => {
            if (e.target === m || e.target.id === 'rekap-close') return closeRekapModal();
            const k = e.target && e.target.getAttribute && e.target.getAttribute('data-k');
            if (k) exportRekap(k);
        });
    }

    global.RekapNilai = { buildRekapData, buildCsv, buildHtml, buildPdf, buildExcelBlob, exportRekap, QUIZ_MODS, TOPICS };
    global.openRekapModal = openRekapModal;
    global.closeRekapModal = closeRekapModal;
})(typeof window !== 'undefined' ? window : globalThis);
