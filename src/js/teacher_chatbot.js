/**
 * ============================================================
 * 🤖 ASISTEN CERDAS GEMINI AI (DUAL-MODE: GURU & SISWA)
 * ============================================================
 * Sistem asisten cerdas berorientasi peran (Role-Aware Contextual AI):
 * 
 * 1. 🎓 MODE SISWA (Default di Dasbor Siswa / Ruang Belajar / Umum):
 *    - DIBATASI KETAT: AI TIDAK memiliki akses atau membagikan rekapitulasi nilai,
 *      peringkat kelas, siapa yang terendah/tertinggi, maupun status pengerjaan kuis.
 *    - Siswa HANYA BISA BERTANYA seputar materi pelajaran dan konsep Informatika Fase E
 *      (Literasi Digital, Verifikasi Fakta, Deteksi Hoax, Keamanan Jaringan, JKI,
 *       dan Berpikir Komputasional).
 *    - Jika siswa menanyakan nilai/skor/peringkat/siapa terendah, AI menolak secara
 *      santun demi melindungi privasi dan kerahasiaan data seluruh siswa.
 * 
 * 2. 👩‍🏫 MODE GURU (Hanya Aktif di Dasbor Guru Terotentikasi PIN Resmi):
 *    - DIBERIKAN KEBEBASAN PENUH: AI memiliki kebebasan menganalisis data empiris
 *      216 siswa di kelas X E 1 s.d X E 6 secara komprehensif.
 *    - Mengetahui nilai tertinggi & terendah (per kelas maupun keseluruhan).
 *    - Mengetahui siswa yang belum mengerjakan kuis kedua atau kedua kuis sama sekali.
 *    - Mengetahui peta miskonsepsi & butir soal tersulit untuk tindakan remedial guru.
 * ============================================================
 */

(function () {
    'use strict';

    // 🔒 1. PENGECEKAN ROLE AKTIF (MODE GURU vs MODE SISWA)
    function isTeacherMode() {
        const isAuth = (typeof isTeacherAuthValid === 'function') ? isTeacherAuthValid() : false;
        const teacherScreen = document.getElementById('screen-teacher');
        const isTeacherScreenActive = teacherScreen && teacherScreen.classList.contains('active');
        return Boolean(isAuth && isTeacherScreenActive);
    }
    window.isTeacherMode = isTeacherMode;

    // 📚 KONFIGURASI 5 MODUL RESMI (4 PENILAIAN HARIAN + TRYOUT TERPADU)
    const TEACHER_MODULES = [
        { id: 'modul_detektif_fakta', key: 'Fakta', shortLabel: 'PH 1 (Detektif Fakta)', emoji: '🕵️' },
        { id: 'modul_jaringan_keamanan', key: 'Jaringan', shortLabel: 'PH 2 (Keamanan Jaringan)', emoji: '🛡️' },
        { id: 'modul_hki_profesi_budaya', key: 'Panduan', shortLabel: 'PH 3 (Teknologi, Profesi & HKI)', emoji: '⚖️' },
        { id: 'modul_etika_privasi_keamanan', key: 'Privasi', shortLabel: 'PH 4 (Etika & Privasi Digital)', emoji: '🔒' },
        { id: 'modul_tryout_terpadu', key: 'Tryout', shortLabel: 'Tryout Terpadu (60 Soal)', emoji: '🎯' }
    ];

    // 🧠 2. ENGINE EKSTRAKSI DATA KONTEKS REAL-TIME (KHUSUS MODE GURU — SEMUA 5 MODUL)
    function getLiveTeacherContext() {
        const allRecords = (typeof loadRecords === 'function') ? loadRecords() : [];
        const classes = ['X E 1', 'X E 2', 'X E 3', 'X E 4', 'X E 5', 'X E 6'];
        const roster = (typeof STUDENT_ROSTER !== 'undefined') ? STUDENT_ROSTER : {};

        const modFaktaId = 'modul_detektif_fakta';
        const modJaringanId = 'modul_jaringan_keamanan';
        const byScoreDesc = (a, b) => (Number(b.score) - Number(a.score)) || ((Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));

        // Filter records per modul untuk semua 5 modul
        const recordsByMod = {};
        TEACHER_MODULES.forEach(m => { recordsByMod[m.id] = []; });
        allRecords.forEach(r => {
            if (!r) return;
            const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || modFaktaId);
            if (recordsByMod[mod]) recordsByMod[mod].push(r);
        });
        const recordsFakta = recordsByMod[modFaktaId];
        const recordsJaringan = recordsByMod[modJaringanId];

        // Kumpulkan data per siswa secara komparatif untuk 5 modul
        const studentProfiles = [];
        let totalEnrolled = 0;

        classes.forEach(cls => {
            const list = roster[cls] || [];
            totalEnrolled += list.length;

            list.forEach(name => {
                const cleanName = name.trim().toLowerCase();
                const nameMatches = (typeof isNameEquivalent === 'function')
                    ? (recName) => isNameEquivalent(recName, name)
                    : (recName) => (recName || '').trim().toLowerCase() === cleanName;
                const classMatches = (typeof isClassEquivalent === 'function')
                    ? (recClass) => isClassEquivalent(recClass, cls)
                    : (recClass) => (recClass || '').replace(/\s+/g, '').toUpperCase() === cls.replace(/\s+/g, '').toUpperCase();

                const profile = { name, class: cls, modules: {} };
                const validScores = [];
                let doneCount = 0;

                TEACHER_MODULES.forEach(m => {
                    const attempts = recordsByMod[m.id].filter(r => nameMatches(r.name) && classMatches(r.class)).sort(byScoreDesc);
                    const best = attempts[0] || null;
                    const has = !!best;
                    const score = best ? Number(best.score) : null;
                    if (has) {
                        doneCount++;
                        if (Number.isFinite(score)) validScores.push(score);
                    }
                    profile[`has${m.key}`] = has;
                    profile[`rec${m.key}`] = best;
                    profile[`score${m.key}`] = score;
                    profile.modules[m.id] = { has, rec: best, score };
                });

                let completionStatus = 'none';
                if (profile.hasFakta && profile.hasJaringan) completionStatus = 'both';
                else if (profile.hasFakta) completionStatus = 'only_fakta';
                else if (profile.hasJaringan) completionStatus = 'only_jaringan';

                profile.completionStatus = completionStatus;
                profile.doneCount = doneCount;
                profile.avgScore = validScores.length ? Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length) : null;

                studentProfiles.push(profile);
            });
        });

        // Agregasi status pengerjaan (2 modul lama + 5 modul lengkap)
        const finishedBoth = studentProfiles.filter(s => s.completionStatus === 'both');
        const onlyFakta = studentProfiles.filter(s => s.completionStatus === 'only_fakta');
        const onlyJaringan = studentProfiles.filter(s => s.completionStatus === 'only_jaringan');
        const finishedOneOnly = studentProfiles.filter(s => s.completionStatus === 'only_fakta' || s.completionStatus === 'only_jaringan');
        const finishedNone = studentProfiles.filter(s => s.completionStatus === 'none');

        const finishedAll5 = studentProfiles.filter(s => s.doneCount === TEACHER_MODULES.length);
        const finishedPartial5 = studentProfiles.filter(s => s.doneCount > 0 && s.doneCount < TEACHER_MODULES.length);
        const finishedNone5 = studentProfiles.filter(s => s.doneCount === 0);

        // Agregasi statistik per modul secara keseluruhan
        const moduleStats = {};
        TEACHER_MODULES.forEach(m => {
            const doneList = studentProfiles.filter(s => s.modules[m.id].has);
            const tuntasList = doneList.filter(s => s.modules[m.id].score >= 80);
            const remedialList = doneList.filter(s => s.modules[m.id].score < 80);
            const missingList = studentProfiles.filter(s => !s.modules[m.id].has);
            const scores = doneList.map(s => s.modules[m.id].score);
            const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
            moduleStats[m.id] = { ...m, doneList, tuntasList, remedialList, missingList, avg };
        });

        // Agregasi per kelas untuk seluruh 5 modul
        const classStats = {};
        classes.forEach(cls => {
            const inClass = studentProfiles.filter(s => s.class === cls);
            const doneBothInClass = inClass.filter(s => s.completionStatus === 'both');
            const doneFaktaInClass = inClass.filter(s => s.hasFakta);
            const doneJaringanInClass = inClass.filter(s => s.hasJaringan);
            const doneNoneInClass = inClass.filter(s => s.completionStatus === 'none');
            const missingOneInClass = inClass.filter(s => s.completionStatus === 'only_fakta' || s.completionStatus === 'only_jaringan');

            const doneAll5InClass = inClass.filter(s => s.doneCount === TEACHER_MODULES.length);
            const donePartial5InClass = inClass.filter(s => s.doneCount > 0 && s.doneCount < TEACHER_MODULES.length);
            const doneNone5InClass = inClass.filter(s => s.doneCount === 0);

            const perMod = {};
            TEACHER_MODULES.forEach(m => {
                const doneM = inClass.filter(s => s.modules[m.id].has);
                const scoresM = doneM.map(s => s.modules[m.id].score);
                const hi = scoresM.length ? Math.max(...scoresM) : null;
                const lo = scoresM.length ? Math.min(...scoresM) : null;
                perMod[m.id] = {
                    done: doneM,
                    highest: hi,
                    lowest: lo,
                    topStudents: doneM.filter(s => s.modules[m.id].score === hi),
                    bottomStudents: doneM.filter(s => s.modules[m.id].score === lo),
                    remedial: doneM.filter(s => s.modules[m.id].score < 80)
                };
            });

            const validAvgs = inClass.filter(s => s.avgScore !== null).map(s => s.avgScore);
            const highestAvg = validAvgs.length ? Math.max(...validAvgs) : null;
            const lowestAvg = validAvgs.length ? Math.min(...validAvgs) : null;

            classStats[cls] = {
                className: cls,
                totalStudents: inClass.length,
                doneBoth: doneBothInClass,
                doneFakta: doneFaktaInClass,
                doneJaringan: doneJaringanInClass,
                doneNone: doneNoneInClass,
                missingOne: missingOneInClass,
                doneAll5: doneAll5InClass,
                donePartial5: donePartial5InClass,
                doneNone5: doneNone5InClass,
                perMod,
                highestFakta: perMod[modFaktaId].highest,
                lowestFakta: perMod[modFaktaId].lowest,
                topStudentsFakta: perMod[modFaktaId].topStudents,
                bottomStudentsFakta: perMod[modFaktaId].bottomStudents,
                highestJaringan: perMod[modJaringanId].highest,
                lowestJaringan: perMod[modJaringanId].lowest,
                topStudentsJaringan: perMod[modJaringanId].topStudents,
                bottomStudentsJaringan: perMod[modJaringanId].bottomStudents,
                highestAvg, lowestAvg,
                topStudentsOverall: inClass.filter(s => s.avgScore === highestAvg),
                bottomStudentsOverall: inClass.filter(s => s.avgScore === lowestAvg)
            };
        });

        // Analisis Miskonsepsi & Butir Soal Tersulit
        const computeWorst = (recs, totalQ) => {
            const errs = Array(totalQ).fill(0);
            recs.forEach(r => {
                if (Array.isArray(r.wrongQuestions)) {
                    r.wrongQuestions.forEach(qIdx => {
                        if (qIdx >= 0 && qIdx < totalQ) errs[qIdx]++;
                    });
                }
            });
            return errs.map((errCount, idx) => ({
                qNumber: idx + 1,
                qIndex: idx,
                errorCount: errCount,
                errorPct: recs.length > 0 ? Math.round((errCount / recs.length) * 100) : 0
            })).sort((a, b) => b.errorCount - a.errorCount);
        };

        return {
            totalEnrolled,
            modules: TEACHER_MODULES,
            moduleStats,
            studentProfiles,
            recordsFaktaCount: recordsFakta.length,
            recordsJaringanCount: recordsJaringan.length,
            finishedBoth,
            onlyFakta,
            onlyJaringan,
            finishedOneOnly,
            finishedNone,
            finishedAll5,
            finishedPartial5,
            finishedNone5,
            classStats,
            classes,
            worstFaktaQuestions: computeWorst(recordsFakta, 20),
            worstJaringanQuestions: computeWorst(recordsJaringan, 20)
        };
    }

    // 🔍 3. NORMALISASI KELAS (Dukungan untuk input "10E6", "10e3", "X E 6", "di E1", "E1", dll)
    function parseClassFromQuery(query) {
        if (!query) return null;
        const raw = query.toUpperCase();
        
        // 1. Pola dengan awalan X, 10, KELAS, DI, atau berdiri sendiri (misal: "X E 1", "10 E 1", "KELAS E 1", "DI E1", "E1")
        const match = raw.match(/(?:KELAS|DI|X|10)?\s*E[\s\.\-_]*([1-6])\b/i) ||
                      raw.match(/\bKELAS\s*([1-6])\b/i) ||
                      raw.match(/\b10[\s\.\-_]*([1-6])\b/i);
        if (match && match[1]) {
            const num = match[1];
            if (num >= '1' && num <= '6') return `X E ${num}`;
        }

        // 2. Fallback pencarian substring tanpa spasi
        const q = raw.replace(/\s+/g, '');
        for (let i = 1; i <= 6; i++) {
            if (q.includes(`10E${i}`) || q.includes(`XE${i}`) || q.includes(`X-E-${i}`) || q.includes(`E${i}`) || q.includes(`KELAS${i}`)) {
                return `X E ${i}`;
            }
        }
        return null;
    }

    // 🛡️ 4. DETEKTOR PERTANYAAN REKAP & NILAI (UNTUK MEMBATASI SISWA)
    function isGradeOrResultQuery(query) {
        const q = query.toLowerCase().trim();

        // 1. Pengecualian Positif: Jika pertanyaan murni konsep teknis/edukatif rumus spreadsheet
        // Contoh: "rumus nilai tertinggi di excel", "fungsi min untuk nilai terendah", "apa itu nilai cell"
        const isTechnicalOrFormulaInquiry = 
            (q.includes('excel') || q.includes('spreadsheet') || q.includes('rumus') || q.includes('formula') || q.includes('sintaks') || q.includes('fungsi') || q.includes('office') || q.includes('word') || q.includes('powerpoint')) &&
            (q.includes('cara') || q.includes('bagaimana') || q.includes('apa') || q.includes('contoh') || q.includes('max') || q.includes('min') || q.includes('average') || q.includes('sum') || q.includes('count') || q.includes('vlookup') || q.includes('if'));
        
        // Jika murni pertanyaan teknis rumus spreadsheet tanpa menanyakan siswa/kelas tertentu, loloskan ke materi
        const mentionsStudentOrClass = /\b(siswa|anak|teman|siapa|kelas|10e|xe|roster|absen|peringkat\s+kelas|juara\s+kelas|rekap|rapor|raport)\b/i.test(q);
        if (isTechnicalOrFormulaInquiry && !mentionsStudentOrClass) {
            return false;
        }

        // 2. Pola kata kunci rahasia yang tidak boleh dijawab di mode siswa (Kerahasiaan Data Siswa & Ujian)
        const forbiddenPatterns = [
            /\b(rekap|rekapitulasi|daftar\s+nilai|transkrip|hasil\s+kuis|hasil\s+ujian|rapor|raport)\b/i,
            /\b(siapa\s+yang|siapa\s+saja\s+yang|siapa\s+siswa|siapa\s+anak|siapa\s+teman)\b/i,
            /\b(ranking|peringkat|peringkat\s+ke|urutan\s+juara)\b/i,
            /\b(siapa.*(terendah|tertinggi|juara|rekor|lulus|remedial|belum|sudah))/i,
            /\b(nilai|skor|score).*(terendah|paling\s+rendah|terkecil|jelek|buruk|anjlok|tertinggi|paling\s+tinggi|terbesar)/i,
            /\b(terendah|tertinggi).*(nilai|skor|score|kuis|ujian)/i,
            /\b(belum|sudah)\s+(mengerjakan|ujian|kuis|selesai|tuntas|ikut)/i,
            /\b(bocoran\s+nilai|intip\s+nilai|lihat\s+nilai\s+teman|kunci\s+jawaban\s+kuis)/i
        ];

        for (const regex of forbiddenPatterns) {
            if (regex.test(q)) return true;
        }

        // Cek jika query menyebut nama siswa spesifik dari roster resmi disertai pertanyaan nilai/status
        const roster = (typeof STUDENT_ROSTER !== 'undefined') ? STUDENT_ROSTER : {};
        for (const cls in roster) {
            const names = roster[cls] || [];
            for (const name of names) {
                const cleanName = name.toLowerCase().trim();
                if (cleanName.length >= 5 && q.includes(cleanName)) {
                    if (/\b(nilai|skor|lulus|ikut|kuis|ujian|remedial|hasil)\b/i.test(q)) {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    // 🚫 4B. GUARDRAIL KETAT: TIDAK UNTUK MENGERJAKAN / MENULISKAN KODING LANGSUNG
    function isCodingTaskRequest(query) {
        const q = query.toLowerCase().trim();

        // 1. Pengecualian konsep teoritis, sejarah & pengertian (boleh dijawab secara edukatif)
        const isTheoreticalConcept = 
            /^(apa\s+itu|apa\s+maksud|definisi|pengertian|sejarah|mengapa|apa\s+perbedaan|jelaskan\s+perbedaan)\s+(koding|coding|pemrograman|programming|bahasa\s+pemrograman|source\s+code|compiler|interpreter|ide)/i.test(q);
        if (isTheoreticalConcept) {
            return false;
        }

        // 2. Pengecualian rumus spreadsheet Excel/Office (bukan koding skrip, melainkan materi TIK perkantoran)
        if ((q.includes('excel') || q.includes('spreadsheet') || q.includes('rumus') || q.includes('formula')) && !q.includes('python') && !q.includes('c++') && !q.includes('javascript') && !q.includes('html')) {
            return false;
        }

        // 3. Deteksi aksi meminta dibuatkan / dituliskan kodingan
        const actionPatterns = /\b(buatkan|buat|bikinkan|bikin|tuliskan|tulis|ketikkan|ketik|kerjakan|generate|solve|selesaikan|kodingkan|codingkan|susunkan\s+kode|minta\s+kode|berikan\s+kode)\b/i;
        const codeNounPatterns = /\b(kode|koding|coding|kodingan|codingan|skrip|script|source\s*code|program|sintaks\s+kode|syntax\s+kode|fungsi\s+koding)\b/i;
        const progLanguages = /\b(python|c\+\+|cpp|c#|java|javascript|php|html|css|pascal|kotlin|swift|ruby|dart|go|golang|sql\s+query)\b/i;

        if (actionPatterns.test(q) && (codeNounPatterns.test(q) || progLanguages.test(q))) {
            return true;
        }

        if (/\b(bikin\s+program|buat\s+program|tulis\s+program|tugas\s+koding|tugas\s+coding|kodingan\s+tugas|codingan\s+tugas|kerjakan\s+proyek\s+koding)\b/i.test(q)) {
            return true;
        }

        if (/\b(source\s+code\s+lengkap|kode\s+lengkap|full\s+code|koding\s+lengkap)\b/i.test(q)) {
            return true;
        }

        return false;
    }
    window.isCodingTaskRequest = isCodingTaskRequest;

    // 🎓 5. ENGINE RESPON ASISTEN BELAJAR SISWA (HANYA MATERI & KONSEP)
    function generateStudentLearningResponse(userPrompt) {
        const p = userPrompt.toLowerCase().trim();
        const hasWord = (text, word) => new RegExp('(^|[^a-z0-9])' + word + '([^a-z0-9]|$)', 'i').test(text);

        // 🔒 BLOKIR PERTANYAAN REKAP NILAI, TERENDAH, TERTINGGI, DAN PERINGKAT DI MODE SISWA
        if (isGradeOrResultQuery(p)) {
            return `### 🔒 Akses Terbatas: Privasi & Kerahasiaan Nilai Siswa\n\n` +
                   `Mohon maaf, informasi mengenai **rekapitulasi nilai, peringkat kelas, siapa nilai terendah atau tertinggi, serta status kelulusan/pengerjaan kuis siswa** bersifat **rahasia** dan tidak dapat diakses oleh siswa.\n\n` +
                   `Kerahasiaan nilai dilindungi agar setiap siswa dapat fokus pada peningkatan kompetensinya masing-masing tanpa merasa terbebani komparasi nilai antar teman.\n\n` +
                   `🔑 **Akses Analisis Nilai:**\n` +
                   `Fitur rekapitulasi nilai dan analitik performa hanya dapat dibuka secara resmi oleh **Bapak Guru (Bpk. Muhammad Hafidh Putra Roshadi, S.Pd.)** melalui Dasbor Guru terverifikasi PIN.\n\n` +
                   `---\n` +
                   `💡 **Sebagai Asisten Belajar Siswa, saya siap membantumu memahami seluruh materi pelajaran!**\n` +
                   `Silakan tanyakan materi atau konsep pembelajaran Informatika, misalnya:\n` +
                   `- 📊 *"Apa itu Microsoft Office dan fungsi aplikasi di dalamnya?"*\n` +
                   `- 📈 *"Bagaimana rumus IF bertingkat dan VLOOKUP di Excel?"*\n` +
                   `- ⚖️ *"Apa saja pelanggaran hukum dalam UU ITE dan etika digital?"*\n` +
                   `- 🤖 *"Bagaimana cara kerja LLM dan Generative AI?"*\n` +
                   `- 🌐 *"Apa perbedaan fungsi Switch dan Hub dalam jaringan komputer?"*\n` +
                   `- 🛡️ *"Apa saja ciri-ciri pesan phishing atau modus file APK berbahaya di WhatsApp?"*`;
        }

        // 🚫 GUARDRAIL KETAT: TIDAK UNTUK MENGERJAKAN / MENULISKAN KODING LANGSUNG
        if (isCodingTaskRequest(p)) {
            return `### ⚠️ Prinsip Belajar Mandiri: Asisten Tidak Menyediakan Koding Instan (No Direct Coding)\n\n` +
                   `Halo! Sesuai prinsip pembelajaran **Kurikulum Merdeka di SMAN 4 Padang**, asisten cerdas ini dirancang untuk **tidak menuliskan baris kode program (*script code*) jadi atau mengerjakan tugas koding secara langsung** untukmu.\n\n` +
                   `Kebijakan ini bertujuan agar kamu dapat melatih **nalar kritis, logika berpikir komputasional, dan kemampuan pemecahan masalah (*Problem Solving*) secara mandiri**! 🚀\n\n` +
                   `---\n\n` +
                   `### 💡 Alternatif Edukatif: Mari Pahami Alur Logika & Algoritmanya!\n` +
                   `Meskipun tidak memberikan kode jadi, saya siap membantumu merancang arsitektur solusinya:\n\n` +
                   `1. 🧩 **Logika & Tahapan Masalah (Problem Solving Steps):**\n` +
                   `   - **Input Data:** Tentukan data apa saja yang perlu dimasukkan oleh pengguna (*user*).\n` +
                   `   - **Validasi & Kondisi:** Periksa apakah ada kondisi khusus (menggunakan percabangan \`IF-ELSE\`).\n` +
                   `   - **Proses Inti:** Jalankan perhitungan matematis atau manipulasi data yang diperlukan.\n` +
                   `   - **Output:** Sajikan hasil akhir ke layar monitor secara informatif.\n\n` +
                   `2. 📊 **Bagan Alir (Flowchart):**\n` +
                   `   - Simbol **Oval (Terminator):** Titik Mulai (*Start*) & Selesai (*End*).\n` +
                   `   - Simbol **Jajar Genjang (Input/Output):** Membaca data masukan atau mencetak hasil.\n` +
                   `   - Simbol **Persegi Panjang (Process):** Operasi hitungan atau penugasan variabel.\n` +
                   `   - Simbol **Belah Ketupat (Decision):** Pengambilan keputusan (kondisi bernilai Benar/Salah).\n\n` +
                   `3. 📝 **Pseudocode (Teks Algoritma Terstruktur):**\n` +
                   `   Berikut rancangan algoritma bahasa alami yang dapat kamu jadikan acuan untuk menulis kodemu sendiri:\n\n` +
                   `\`\`\`text\n` +
                   `ALGORITMA RancanganSolusiMandiri\n` +
                   `DEKLARASI:\n` +
                   `    variabel_masukan : TipeData\n` +
                   `    variabel_hasil   : TipeData\n` +
                   `DESKRIPSI:\n` +
                   `    MULAI\n` +
                   `        BACA (variabel_masukan)\n` +
                   `        JIKA (kondisi_validasi) MAKA\n` +
                   `            variabel_hasil <- proses_perhitungan\n` +
                   `        SELAIN_ITU\n` +
                   `            variabel_hasil <- proses_alternatif\n` +
                   `        AKHIR_JIKA\n` +
                   `        TAMPILKAN (variabel_hasil)\n` +
                   `    SELESAI\n` +
                   `\`\`\`\n\n` +
                   `---\n\n` +
                   `🎯 **Tantangan Untukmu:**\n` +
                   `*Cobalah ketik dan susun baris kodinganmu sendiri di teks editor atau compiler (misal Python IDLE, VS Code, atau C++) di komputermu sendiri. Jika kamu bingung tentang konsep variabel, error logika, atau cara kerja perulangan, tanyakan konsepnya ke saya! Kamu pasti bisa!* 🌟`;
        }

        // 📊 MATERI 1: MICROSOFT OFFICE & APLIKASI PERKANTORAN (TIK)
        if (p.includes('office') || p.includes('ms office') || p.includes('ms.office') || p.includes('microsoft office') || p.includes('perkantoran') || p.includes('aplikasi kantor') || p.includes('aplikasi perkantoran') || p.includes('paket office')) {
            let reply = `### 📊 Mengenal Microsoft Office & Aplikasi Perkantoran (TIK)\n\n`;
            reply += `**Microsoft Office** adalah paket perangkat lunak aplikasi perkantoran (*Office Suite*) paling populer di dunia yang dikembangkan oleh Microsoft Corporation untuk membantu pengolahan dokumen, analisis lembar kerja, presentasi, pengelolaan basis data, dan komunikasi.\n\n`;
            reply += `Materi ini terintegrasi penuh pada **Ruang Belajar Topik 5: Jurus Sakti Aplikasi Perkantoran & Rumus Excel**.\n\n`;
            reply += `**3 Aplikasi Inti Microsoft Office dalam Pembelajaran Informatika:**\n\n`;
            reply += `1. **📝 Microsoft Word (Pengolah Kata / Word Processing):**\n`;
            reply += `   Digunakan untuk membuat surat resmi, proposal, makalah, modul, laporan, dan piagam sertifikat. Memiliki fitur otomatisasi canggih seperti **Mail Merge (Surat Massal)**, daftar isi otomatis (*Table of Contents*), dan *Page Break*.\n\n`;
            reply += `2. **📈 Microsoft Excel (Pengolah Lembar Kerja / Spreadsheet):**\n`;
            reply += `   Digunakan untuk mengolah data angka, pembukuan keuangan, analisis statistik, dan pembuatan grafik (*Charts*). Memanfaatkan rumus logika (\`IF\`, \`AND\`, \`OR\`), rumus pencarian (\`VLOOKUP\`, \`XLOOKUP\`), dan fungsi agregasi (\`SUM\`, \`AVERAGE\`, \`COUNTIF\`).\n\n`;
            reply += `3. **📽️ Microsoft PowerPoint (Presentasi Visual):**\n`;
            reply += `   Digunakan untuk menyusun materi tayang dalam bentuk slide interaktif. Dilengkapi fitur *Slide Master*, efek animasi (*Entrance, Exit*), transisi slide, serta penyematan media video/audio.\n\n`;
            reply += `**Aplikasi Pendukung Lainnya:**\n`;
            reply += `- **Microsoft Access:** Pengelola basis data relasional (*RDBMS*).\n`;
            reply += `- **Microsoft Outlook:** Pengelola surel (*email*), kalender kerja, dan jadwal rapat.\n`;
            reply += `- **Microsoft OneNote:** Buku catatan digital kolaboratif.\n\n`;
            reply += `💡 **Konsep Integrasi OLE (Object Linking and Embedding):**\n`;
            reply += `Dalam TIK Kurikulum Merdeka, kamu diajarkan bahwa aplikasi perkantoran saling terhubung! Contoh: Tabel dan grafik yang dihitung di Excel dapat disematkan (*linked*) langsung ke dalam laporan Word atau slide PowerPoint sehingga angka selalu sinkron otomatis saat data Excel diperbarui.\n\n`;
            reply += `*Alternatif Aplikasi Perkantoran Lain:* Google Workspace (Docs, Sheets, Slides), LibreOffice, WPS Office, dan Canva.`;
            return reply;
        }

        // 📝 MATERI 2: MICROSOFT WORD & OTOMASI MAIL MERGE
        if (p.includes('word') || p.includes('ms word') || p.includes('microsoft word') || p.includes('pengolah kata') || p.includes('mail merge') || p.includes('surat massal') || p.includes('daftar isi') || p.includes('table of content')) {
            let reply = `### 📝 Microsoft Word & Otomasi Dokumen (Mail Merge)\n\n`;
            reply += `**Microsoft Word** adalah aplikasi pengolah kata (*word processor*) standar industri untuk menyusun dokumen formal dengan tata letak profesional.\n\n`;
            reply += `**Jurus Sakti: Mail Merge (Surat & Piagam Massal dalam 2 Menit):**\n`;
            reply += `Fitur untuk membuat ratusan surat, piagam, atau kartu ujian dengan format yang sama tetapi data penerima berbeda secara otomatis.\n\n`;
            reply += `1. **Dokumen Master (Word):** Buat template surat atau sertifikat dengan field kosong penampung: \`<<Nama_Siswa>>\` dan \`<<Predikat>>\`.\n`;
            reply += `2. **Sumber Data (Excel):** Buat tabel spreadsheet berisi kolom No, Nama, dan Nilai/Predikat.\n`;
            reply += `3. **Integrasikan:** Klik tab *Mailings* -> *Select Recipients* -> *Use an Existing List* (pilih file Excel).\n`;
            reply += `4. **Finish & Merge:** Cetak atau ekspor ke PDF secara massal tanpa risiko salah ketik!\n\n`;
            reply += `**Shortcut Penting Microsoft Word:**\n`;
            reply += `- \`Ctrl + S\` : Menyimpan (*Save*) | \`Ctrl + P\` : Mencetak (*Print*)\n`;
            reply += `- \`Ctrl + B\` : Huruf Tebal (*Bold*) | \`Ctrl + I\` : Huruf Miring (*Italic*)\n`;
            reply += `- \`Ctrl + J\` : Rata Kanan-Kiri (*Justify*) | \`Ctrl + Enter\` : Ganti Halaman Baru (*Page Break*)`;
            return reply;
        }

        // 📈 MATERI 3: MICROSOFT EXCEL & FORMULA SPREADSHEET
        if (p.includes('excel') || p.includes('ms excel') || p.includes('microsoft excel') || p.includes('spreadsheet') || p.includes('lembar kerja') || p.includes('pengolah angka') || p.includes('rumus excel') || p.includes('formula excel') || p.includes('vlookup') || p.includes('hlookup') || p.includes('xlookup') || p.includes('nested if') || p.includes('sumif') || p.includes('countif') || p.includes('if bertingkat') || p.includes('cell') || p.includes('range')) {
            let reply = `### 📈 Microsoft Excel: Rumus Logika & Pengolahan Data Spreadsheet\n\n`;
            reply += `**Microsoft Excel** mengorganisasikan data dalam bentuk sel (*Cell*, misal \`A1\`), baris (*Row* bernomor), kolom (*Column* berhuruf), dan rentang (*Range*, misal \`A1:C10\`). Setiap rumus wajib diawali tanda sama dengan (**\`=\`**).\n\n`;
            reply += `**Kamus Rumus Excel Esensial (Kurikulum TIK):**\n\n`;
            reply += `1. **Fungsi Statistik Dasar:**\n`;
            reply += `   - \`=SUM(A1:A10)\` : Menjumlahkan total angka.\n`;
            reply += `   - \`=AVERAGE(A1:A10)\` : Menghitung nilai rata-rata.\n`;
            reply += `   - \`=MAX(A1:A10)\` : Mencari nilai tertinggi.\n`;
            reply += `   - \`=MIN(A1:A10)\` : Mencari nilai terendah.\n`;
            reply += `   - \`=COUNT(A1:A10)\` : Menghitung banyaknya sel yang berisi angka.\n\n`;
            reply += `2. **Fungsi Logika Percabangan (IF & Nested IF):**\n`;
            reply += `   - **IF Tunggal:** \`=IF(B2>=80, "LULUS", "REMEDIAL")\`\n`;
            reply += `   - **Nested IF (Bertingkat):** \`=IF(B2>=90, "A", IF(B2>=80, "B", "C"))\`\n`;
            reply += `   - **Kombinasi AND/OR:** \`=IF(AND(B2>=80, C2>=75), "Tuntas", "Belum Tuntas")\`\n\n`;
            reply += `3. **Pencarian Data (VLOOKUP vs XLOOKUP):**\n`;
            reply += `   - \`=VLOOKUP(nilai_kunci, tabel_referensi, nomor_kolom, FALSE)\` : Mencari data pada kolom vertikal secara presisi.\n`;
            reply += `   - \`=XLOOKUP(nilai_kunci, kolom_pencarian, kolom_hasil)\` : Rumus modern yang lebih fleksibel tanpa batasan kolom kiri/kanan.\n\n`;
            reply += `4. **Agregasi Bersyarat:**\n`;
            reply += `   - \`=COUNTIF(C2:C50, "LULUS")\` : Menghitung berapa siswa yang lulus.\n`;
            reply += `   - \`=SUMIF(B2:B50, "X E 1", D2:D50)\` : Menjumlahkan nilai khusus kelas X E 1.`;
            return reply;
        }

        // 📽️ MATERI 4: MICROSOFT POWERPOINT & TEKNIK PRESENTASI
        if (p.includes('powerpoint') || p.includes('power point') || hasWord(p, 'ppt') || p.includes('presentasi') || p.includes('slide') || p.includes('slide master') || p.includes('transisi') || p.includes('animasi ppt')) {
            let reply = `### 📽️ Microsoft PowerPoint & Seni Presentasi Digital yang Memikat\n\n`;
            reply += `**Microsoft PowerPoint** adalah aplikasi presentasi grafis untuk menyampaikan ide, laporan, atau bahan ajar secara visual dan komunikatif.\n\n`;
            reply += `**Fitur Unggulan PowerPoint:**\n`;
            reply += `1. **Slide Master:** Mengatur template keseragaman warna, logo sekolah/instansi, dan font pada seluruh slide sekaligus tanpa perlu mengedit per halaman.\n`;
            reply += `2. **Transition vs Animation:**\n`;
            reply += `   - **Transition:** Efek perpindahan antar-lembar slide (contoh: *Fade, Push, Morph*).\n`;
            reply += `   - **Animation:** Efek gerak pada teks atau gambar di dalam slide (*Entrance* = muncul, *Emphasis* = sorotan, *Exit* = menghilang).\n`;
            reply += `3. **Hyperlink & Action Button:** Membuat slide interaktif seperti game kuis atau navigasi menu beranda.\n\n`;
            reply += `**Prinsip Desain Presentasi Efektif (Kaidah Visual):**\n`;
            reply += `- **Kaidah 10-20-30 (Guy Kawasaki):** 10 Slide, 20 Menit durasi, font minimal ukuran 30pt agar terbaca jelas dari belakang ruangan.\n`;
            reply += `- **Kontras Kuat:** Teks gelap di atas latar terang, atau teks terang di atas latar gelap.\n`;
            reply += `- **Gunakan Diagram & Poin Singkat:** Hindari menempelkan paragraf panjang (*Wall of Text*) pada slide!`;
            return reply;
        }

        // 🖥️ MATERI 5: SISTEM KOMPUTER (HARDWARE, SOFTWARE, BRAINWARE)
        if (p.includes('sistem komputer') || p.includes('hardware') || p.includes('perangkat keras') || p.includes('software') || p.includes('perangkat lunak') || p.includes('brainware') || hasWord(p, 'cpu') || p.includes('processor') || p.includes('prosesor') || hasWord(p, 'ram') || hasWord(p, 'rom') || hasWord(p, 'ssd') || hasWord(p, 'hdd') || p.includes('harddisk') || hasWord(p, 'gpu') || p.includes('motherboard') || p.includes('input device') || p.includes('output device') || p.includes('chipset')) {
            let reply = `### 🖥️ Sistem Komputer: Triad Hardware, Software, & Brainware\n\n`;
            reply += `Komputer tidak dapat beroperasi jika salah satu dari 3 komponen utama ini hilang:\n\n`;
            reply += `1. **Hardware (Perangkat Keras):** Komponen fisik yang dapat dilihat dan disentuh:\n`;
            reply += `   - **Pemroses (Processing):** **CPU** (*Central Processing Unit*) sebagai otak komputer. Terdiri dari **ALU** (*Arithmetic Logic Unit* untuk hitungan) dan **CU** (*Control Unit* untuk pengatur lalu lintas data).\n`;
            reply += `   - **Memori Utama:** **RAM** (*Random Access Memory*) bersifat *volatil* (data hilang saat listrik mati) untuk menampung aplikasi yang sedang berjalan. **ROM** (*Read Only Memory*) bersifat *non-volatil* menyimpan program booting awal (BIOS/UEFI).\n`;
            reply += `   - **Media Penyimpanan Sekunder:** **SSD** (kecepatan kilat chip flash) vs **HDD** (piringan magnetik mekanik).\n`;
            reply += `   - **I/O Device:** Input (Keyboard, Mouse, Scanner, Mic) -> Output (Monitor, Printer, Speaker).\n\n`;
            reply += `2. **Software (Perangkat Lunak):** Program instruksi data:\n`;
            reply += `   - **Sistem Operasi (OS):** Jembatan hardware dan user (Windows, Linux, macOS, Android).\n`;
            reply += `   - **Perangkat Lunak Aplikasi:** Software penunjang tugas (Ms Office, Browser Chrome, Photoshop).\n`;
            reply += `   - **Utilitas & Driver:** Antivirus, pembersih disk, dan driver penghubung perangkat.\n\n`;
            reply += `3. **Brainware (Manusia):** Pengguna yang mengoperasikan (User, Programmer, Administrator, Analis).\n\n`;
            reply += `💡 **Siklus Pengolahan Data:** \`Input\` ➔ \`Proses (CPU & RAM)\` ➔ \`Output\` (dengan penyimpanan di \`Storage\`).`;
            return reply;
        }

        // ⚙️ MATERI 6: SISTEM OPERASI (OS)
        if (p.includes('sistem operasi') || p.includes('operating system') || hasWord(p, 'os') || p.includes('windows') || p.includes('linux') || p.includes('macos') || p.includes('android') || hasWord(p, 'gui') || hasWord(p, 'cli') || p.includes('kernel') || p.includes('file system')) {
            let reply = `### ⚙️ Sistem Operasi (Operating System / OS)\n\n`;
            reply += `**Sistem Operasi** adalah perangkat lunak sistem tingkat dasar yang mengelola seluruh sumber daya perangkat keras (*hardware*), manajemen memori, penjadwalan prosesor, sistem berkas (*file system*), dan antarmuka pengguna.\n\n`;
            reply += `**Fungsi Kunci Sistem Operasi:**\n`;
            reply += `1. **Manajemen Prosesor:** Mengatur giliran eksekusi program di CPU (*multitasking*).\n`;
            reply += `2. **Manajemen Memori:** Mengalokasikan ruang RAM untuk tiap aplikasi yang dibuka.\n`;
            reply += `3. **Manajemen Berkas (File System):** Mengatur penyimpanan dokumen dalam struktur folder direktori (misal: format NTFS, FAT32, ext4).\n`;
            reply += `4. **Antarmuka Pengguna (User Interface):**\n`;
            reply += `   - **GUI (Graphical User Interface):** Interaksi menggunakan ikon visual, jendela, dan kursor mouse (mudah bagi pemula, contoh: Windows 11, macOS, Android).\n`;
            reply += `   - **CLI (Command Line Interface):** Interaksi menggunakan baris perintah teks terminal (ringan, cepat, standar server dan hacker profesional, contoh: Terminal Linux, CMD, PowerShell).\n\n`;
            reply += `💡 **Sistem Operasi Terpopuler:** Microsoft Windows (PC umum), Linux (Server & IoT - *Open Source*), macOS/iOS (Apple), dan Android (Smartphone berbasis kernel Linux).`;
            return reply;
        }

        // 🕵️ MATERI 7: LITERASI DIGITAL, DETEKSI HOAX & VALIDITAS DATA
        if (p.includes('hoax') || p.includes('hoaks') || p.includes('fakta') || p.includes('cek fakta') || p.includes('palsu') || p.includes('bohong') || p.includes('verifikasi') || p.includes('clickbait') || p.includes('domain') || p.includes('go.id') || p.includes('reverse image') || p.includes('lens')) {
            let reply = `### 🕵️ Panduan Detektif Fakta: Verifikasi Informasi & Deteksi Hoaks\n\n`;
            reply += `Dalam literasi digital Informatika Fase E, kamu dilatih untuk berpikir kritis sebelum mempercayai dan membagikan informasi di media sosial.\n\n`;
            reply += `**4 Langkah Emas Deteksi Hoaks (C-E-K-S):**\n\n`;
            reply += `1. **C — Cermati Judul & Bahasa:**\n`;
            reply += `   Berita hoaks kerap memakai judul sensasional, huruf kapital berlebih, tanda seru berganda, serta nada provokatif yang memicu rasa panik (*fear*) atau urgensi mendesak (*"Bagi sekarang sebelum dihapus!"*).\n\n`;
            reply += `2. **E — Evaluasi Alamat Domain (URL):**\n`;
            reply += `   - **Resmi Pemerintah RI:** Wajib berakhiran **\`.go.id\`** (contoh: \`kemdikbud.go.id\`, \`kominfo.go.id\`).\n`;
            reply += `   - **Resmi Pendidikan:** Wajib **\`.sch.id\`** (sekolah) atau **\`.ac.id\`** (kampus).\n`;
            reply += `   - ⚠️ Waspadai situs palsu bertopeng domain gratisan/komersial seperti \`.xyz\`, \`.top\`, \`.free\`, atau blogspot tidak resmi!\n\n`;
            reply += `3. **K — Klarifikasi Melalui Platform Cek Fakta Independen:**\n`;
            reply += `   Periksa kebenaran klaim melalui lembaga pemeriksa fakta kredibel:\n`;
            reply += `   - *TurnBackHoax.id* (Masyarakat Anti Fitnah Indonesia - MAFINDO)\n`;
            reply += `   - *Cekfakta.com*\n`;
            reply += `   - Kanal Aduan Konten Kominfo (*s.id/cekhoaks*)\n`;
            reply += `   - *Google Fact Check Explorer*\n\n`;
            reply += `4. **S — Search Gambar Terbalik (Reverse Image Search):**\n`;
            reply += `   Gunakan **Google Lens** atau **Yandex Images** untuk memeriksa foto yang viral. Hoaks sering menggunakan foto peristiwa masa lalu di tempat lain yang dinarasikan ulang secara salah.\n\n`;
            reply += `💡 *Ingat Semboyan Digital:* **Saring Sebelum Sharing!**`;
            return reply;
        }

        // 🛡️ MATERI 8: PHISHING & SOCIAL ENGINEERING
        if (p.includes('phishing') || p.includes('scam') || p.includes('penipuan') || p.includes('apk') || p.includes('undangan') || p.includes('social engineering') || p.includes('curi akun') || p.includes('otp')) {
            let reply = `### 🛡️ Waspada Serangan Phishing & Rekayasa Sosial\n\n`;
            reply += `**Apa itu Phishing?**\n`;
            reply += `Phishing adalah teknik penipuan siber dengan memancing korban agar memberikan data sensitif (seperti kata sandi, kode OTP, PIN perbankan, dan data pribadi) dengan menyamar sebagai pihak tepercaya (bank, ekspedisi paket, atau pihak sekolah).\n\n`;
            reply += `**Modus Phishing Paling Berbahaya Saat Ini:**\n`;
            reply += `1. **Modus File APK di WhatsApp:**\n`;
            reply += `   Penipu mengirim file berekstensi \`.apk\` yang disamarkan dengan nama berkas seperti *"Surat Undangan Pernikahan.apk"*, *"Foto Paket JNT.apk"*, atau *"Surat Tilang ETLE.apk"*. Jika diinstal, aplikasi jahat ini akan menyadap SMS dan mencuri kode OTP perbankan!\n\n`;
            reply += `2. **Website Tiruan (Spoofed Website):**\n`;
            reply += `   Halaman login media sosial atau bank palsu dengan tampilan 99% mirip aslinya, namun alamat domainnya berbeda (misal: \`instagram-verify-badge.top\`).\n\n`;
            reply += `**Tips Pencegahan Mutlak:**\n`;
            reply += `- ❌ **JANGAN PERNAH** menginstal file \`.apk\` dari kiriman pesan WhatsApp atau sumber tidak resmi.\n`;
            reply += `- 🔒 **JANGAN PERNAH** memberikan kode OTP atau kata sandi kepada siapa pun, termasuk pihak yang mengaku petugas resmi.\n`;
            reply += `- ✅ Selalu pasang aplikasi resmi hanya dari Google Play Store atau Apple App Store.`;
            return reply;
        }

        // 🌐 MATERI 9: PERANGKAT JARINGAN (HUB vs SWITCH vs ROUTER vs MODEM)
        if (hasWord(p, 'hub') || p.includes('switch') || p.includes('router') || p.includes('modem') || p.includes('perangkat jaringan') || p.includes('beda hub') || p.includes('beda switch') || p.includes('mac address') || p.includes('collision')) {
            let reply = `### 🌐 Perbedaan Mendasar Hub vs Switch vs Router vs Modem\n\n`;
            reply += `Dalam infrastruktur jaringan komputer, keempat perangkat ini memiliki peran dan cara kerja yang berbeda:\n\n`;
            reply += `| Fitur | 📦 HUB | ⚡ SWITCH | 🚀 ROUTER |\n`;
            reply += `| :--- | :--- | :--- | :--- |\n`;
            reply += `| **Layer OSI** | Layer 1 (Physical) | Layer 2 (Data Link) | Layer 3 (Network) |\n`;
            reply += `| **Cara Kirim Data** | **Broadcast** (Kirim ke seluruh port membabi buta) | **Unicast / Multicast** (Kirim spesifik ke port tujuan) | **Routing Paket** (Mencari rute terbaik antarjaringan) |\n`;
            reply += `| **Alamat Digunakan** | Tidak memahami alamat | Menggunakan **MAC Address** | Menggunakan **IP Address** |\n`;
            reply += `| **Efisiensi & Kecepatan** | Rendah (banyak tabrakan data / *collision*) | Sangat Tinggi (jalur terisolasi per port) | Sangat Tinggi untuk antarkota/dunia |\n`;
            reply += `| **Fungsi Utama** | Menggabungkan kabel LAN sederhana | Menghubungkan banyak PC dalam satu jaringan LAN sekolah | Menghubungkan LAN lokal ke jaringan global **Internet** |\n\n`;
            reply += `💡 **Peran Modem:** Mengubah sinyal analog dari ISP (penyedia internet) menjadi sinyal digital yang dipahami komputer (*Modulator Demodulator*).`;
            return reply;
        }

        // 🔒 MATERI 10: KEAMANAN WI-FI PUBLIK, SNIFFING & MITM
        if (p.includes('wifi') || p.includes('wi-fi') || p.includes('publik') || p.includes('sniffing') || p.includes('mitm') || p.includes('man in the middle') || p.includes('hotspot') || p.includes('sadap')) {
            let reply = `### 🔒 Mengapa Jaringan Wi-Fi Publik Berbahaya?\n\n`;
            reply += `Jaringan Wi-Fi publik gratis (di kafe, bandara, atau taman kota) sering kali merupakan jaringan terbuka (*Open Network*) tanpa enkripsi lalu lintas data.\n\n`;
            reply += `**Potensi Ancaman di Wi-Fi Publik:**\n`;
            reply += `1. **Packet Sniffing (Penyadapan Paket):**\n`;
            reply += `   Peretas di ruangan yang sama dapat menggunakan aplikasi sniffer (seperti Wireshark) untuk merekam semua paket data yang melayang di udara dari gawai kamu.\n\n`;
            reply += `2. **Man-in-the-Middle (MITM):**\n`;
            reply += `   Peretas menyusup di antara perangkat kamu dan router internet, sehingga dapat membaca dan bahkan mengubah data yang kamu kirimkan.\n\n`;
            reply += `3. **Hotspot Palsu (Evil Twin):**\n`;
            reply += `   Peretas membuat Wi-Fi tiruan dengan nama mirip (misal: *"Free_Cafe_Wifi"*). Saat kamu tersambung, seluruh aktivitas internetmu langsung dipantau oleh peretas.\n\n`;
            reply += `💡 **Miskonsepsi Siswa:**\n`;
            reply += `Mengunci gawai dengan sensor sidik jari (*fingerprint*) atau PIN layar **TIDAK melindungi data** yang sedang melintas di jaringan Wi-Fi publik!\n\n`;
            reply += `🛡️ **Cara Aman Menggunakan Wi-Fi Publik:**\n`;
            reply += `- Selalu aktifkan **VPN (Virtual Private Network)** terpercaya untuk mengenkripsi terowongan data.\n`;
            reply += `- Pastikan alamat web menggunakan protokol gembok hijau aman **\`https://\`** (bukan \`http://\`).\n`;
            reply += `- Hindari membuka aplikasi perbankan atau berbelanja online saat terhubung ke Wi-Fi publik terbuka.`;
            return reply;
        }

        // 🧱 MATERI 11: FIREWALL & KEAMANAN JARINGAN
        if (p.includes('firewall') || p.includes('dinding api') || p.includes('filter paket') || p.includes('penyaring')) {
            let reply = `### 🧱 Apa Fungsi Firewall dalam Keamanan Komputer?\n\n`;
            reply += `**Firewall** adalah sistem keamanan jaringan yang bertindak sebagai dinding pertahanan antara jaringan internal tepercaya (komputermu/jaringan sekolah) dan jaringan luar yang tidak tepercaya (internet publik).\n\n`;
            reply += `**Cara Kerja Firewall:**\n`;
            reply += `Firewall memeriksa setiap paket data yang masuk (*inbound*) dan keluar (*outbound*) berdasarkan aturan keamanan (*security rules*):\n`;
            reply += `1. **Penyaringan Berdasarkan Port:** Membuka port layanan yang sah (misal port 80 untuk HTTP, port 443 untuk HTTPS) dan menutup port berisiko tinggi.\n`;
            reply += `2. **Penyaringan Berdasarkan Alamat IP:** Memblokir alamat IP yang dikenal sebagai sumber serangan siber atau spam.\n`;
            reply += `3. **Mencegah Akses Tak Diizinkan:** Menolak upaya peretas luar yang ingin memindai (*scanning*) atau menyusup ke dalam komputermu.\n\n`;
            reply += `💡 *Firewall dapat berupa perangkat lunak (seperti Windows Defender Firewall) maupun perangkat keras khusus di ruang server.*`;
            return reply;
        }

        // 💻 MATERI 12: MALWARE (VIRUS, TROJAN, RANSOMWARE, SPYWARE, WORM)
        if (p.includes('malware') || p.includes('virus') || p.includes('trojan') || p.includes('ransomware') || p.includes('spyware') || p.includes('worm') || p.includes('keylogger')) {
            let reply = `### 💻 Mengenal Jenis-Jenis Malware (Perangkat Lunak Berbahaya)\n\n`;
            reply += `**Malware** singkatan dari *Malicious Software*, yaitu semua program komputer yang sengaja diciptakan untuk merusak, mengganggu, atau menyusup ke sistem digital.\n\n`;
            reply += `**4 Jenis Malware Paling Berbahaya:**\n\n`;
            reply += `1. **Ransomware:**\n`;
            reply += `   Malware yang mengunci dan mengenkripsi seluruh file penting di komputer korban. Korban tidak bisa membuka dokumen mereka kecuali membayar sejumlah uang tebusan (*ransom*) kepada penjahat siber.\n\n`;
            reply += `2. **Trojan Horse (Kuda Troya):**\n`;
            reply += `   Malware yang menyamar sebagai aplikasi bermanfaat (game gratis, software bajakan, atau file undangan), namun diam-diam membuka jalan belakang (*backdoor*) untuk kendali peretas.\n\n`;
            reply += `3. **Spyware & Keylogger:**\n`;
            reply += `   Program mata-mata yang merekam ketikan keyboard pengguna (termasuk kata sandi akun dan nomor kartu) dan mengirimkannya diam-diam ke server peretas.\n\n`;
            reply += `4. **Worm (Cacing Komputer):**\n`;
            reply += `   Malware mandiri yang mampu menggandakan dirinya sendiri dan menyebar secara otomatis melalui jaringan tanpa memerlukan bantuan klik dari pengguna.`;
            return reply;
        }

        // 🔑 MATERI 13: TIPS PASSWORD KUAT & 2FA
        if (p.includes('password') || p.includes('kata sandi') || p.includes('sandi') || hasWord(p, '2fa') || hasWord(p, 'mfa') || p.includes('autentikasi') || p.includes('brute force')) {
            let reply = `### 🔑 Tips Membuat Kata Sandi (Password) Kuat & Aman\n\n`;
            reply += `Kata sandi adalah kunci pintu gerbang identitas digitalmu. Hindari serangan *Brute-Force* dan *Dictionary Attack* dengan tips berikut:\n\n`;
            reply += `**Standar Kata Sandi Kuat:**\n`;
            reply += `1. **Panjang Minimal 12-16 Karakter:** Semakin panjang kata sandi, semakin mustahil dipecahkan oleh komputer super penyerang.\n`;
            reply += `2. **Kombinasi 4 Elemen:** Huruf Besar (A-Z), Huruf Kecil (a-z), Angka (0-9), dan Simbol Unik (\`! @ # $ % ^ & *\`).\n`;
            reply += `3. **Gunakan Metode Passphrase:** Gabungkan beberapa kata acak yang mudah diingat kamu tetapi mustahil ditebak orang lain. Contoh: \`Kucing4OrenSukaM4kanDonat!\`\n`;
            reply += `4. ❌ **Hindari Data Pribadi:** Jangan pakai tanggal lahir, nama sendiri, nama pacar, nama hewan peliharaan, atau urutan keyboard (\`123456\`, \`qwerty\`).\n\n`;
            reply += `🛡️ **Wajib Aktifkan 2FA (Two-Factor Authentication):**\n`;
            reply += `2FA menambahkan lapisan keamanan kedua. Sekalipun kata sandimu bocor, akunmu tetap aman karena penyerang tidak memiliki kode autentikasi dari ponselmu!`;
            return reply;
        }

        // ⚖️ MATERI 14: PRINSIP KEAMANAN INFORMASI (CIA-A TRIAD)
        if (hasWord(p, 'cia') || p.includes('triad') || p.includes('confidentiality') || p.includes('integrity') || p.includes('availability') || p.includes('kerahasiaan') || p.includes('keutuhan') || p.includes('ketersediaan')) {
            let reply = `### ⚖️ Fondasi Keamanan Informasi: Prinsip CIA Triad\n\n`;
            reply += `Dalam standar keamanan siber internasional, keamanan data diukur dari tiga pilar utama (*CIA Triad*):\n\n`;
            reply += `1. **C — Confidentiality (Kerahasiaan):**\n`;
            reply += `   Menjamin bahwa data dan informasi hanya dapat diakses oleh pihak yang sah dan berwenang. Diimplementasikan melalui enkripsi data (seperti HTTPS dan SSL/TLS) serta pembatasan hak akses (*Access Control*).\n\n`;
            reply += `2. **I — Integrity (Keutuhan):**\n`;
            reply += `   Menjamin bahwa data tetap asli, akurat, dan tidak diubah, dimanipulasi, atau disisipi data palsu saat disimpan maupun ditransmisikan. Diimplementasikan melalui fungsi *Checksum* dan *Hash Cryptography*.\n\n`;
            reply += `3. **A — Availability (Ketersediaan):**\n`;
            reply += `   Menjamin bahwa sistem, jaringan, dan data selalu siap diakses kapan pun dibutuhkan oleh pengguna yang berhak. Diimplementasikan melalui redundansi server, cadangan daya (UPS), dan mitigasi serangan DDoS.\n\n`;
            reply += `💡 *Ditambah pilar ke-4:* **Authentication** (memastikan keaslian identitas pengguna melalui password, PIN, atau biometrik).`;
            return reply;
        }

        // 🖧 MATERI 15: TOPOLOGI JARINGAN & MEDIA TRANSMISI
        if (p.includes('topologi') || p.includes('star') || p.includes('bintang') || hasWord(p, 'bus') || hasWord(p, 'ring') || hasWord(p, 'mesh') || p.includes('kabel utp') || p.includes('fiber optic') || p.includes('serat optik') || p.includes('media transmisi')) {
            let reply = `### 🖧 Topologi Jaringan & Media Transmisi Komputer\n\n`;
            reply += `**Topologi Jaringan Terpopuler:**\n`;
            reply += `1. **Topologi Star (Bintang):**\n`;
            reply += `   Semua komputer terhubung langsung ke satu perangkat pusat (**Switch**). Kelebihan: Jika satu kabel komputer putus, komputer lain tetap berjalan normal. Ini topologi standar di lab komputer sekolah.\n\n`;
            reply += `2. **Topologi Bus:**\n`;
            reply += `   Menggunakan satu kabel utama (*backbone*). Kekurangan: Jika kabel utama putus, seluruh jaringan langsung mati total.\n\n`;
            reply += `3. **Topologi Mesh:**\n`;
            reply += `   Setiap perangkat terhubung ke setiap perangkat lainnya. Sangat redundan dan aman, tetapi membutuhkan biaya kabel yang sangat mahal.\n\n`;
            reply += `**Media Transmisi Data:**\n`;
            reply += `- **Kabel UTP (Unshielded Twisted Pair):** Menggunakan tembaga dengan konektor RJ-45. Jarak maksimal 100 meter, murah dan mudah dipasang di ruangan.\n`;
            reply += `- **Fiber Optic (Serat Optik):** Mengirimkan data berupa denyut **cahaya** melalui serat kaca bening. Kecepatan sangat tinggi, jangkauan puluhan kilometer, dan kebal dari sambaran petir serta interferensi elektromagnetik.`;
            return reply;
        }

        // 🧠 MATERI 16: BERPIKIR KOMPUTASIONAL & STRUKTUR DATA
        if (p.includes('komputasional') || p.includes('dekomposisi') || p.includes('abstraksi') || p.includes('pengenalan pola') || p.includes('struktur data') || p.includes('stack') || p.includes('queue') || p.includes('tree') || p.includes('graph')) {
            let reply = `### 🧠 Berpikir Komputasional (Computational Thinking)\n\n`;
            reply += `Berpikir komputasional adalah metode memecahkan masalah kompleks secara logis dan terstruktur:\n\n`;
            reply += `**4 Fondasi Utama:**\n`;
            reply += `1. **Dekomposisi:** Memecah masalah besar menjadi bagian-bagian kecil yang lebih mudah dikelola.\n`;
            reply += `2. **Pengenalan Pola (Pattern Recognition):** Menemukan kesamaan atau pola berulang dari masalah sebelumnya.\n`;
            reply += `3. **Abstraksi:** Memilah informasi penting dan mengabaikan detail-detail yang tidak relevan.\n`;
            reply += `4. **Perancangan Algoritma:** Menyusun instruksi langkah demi langkah yang logis untuk menyelesaikan masalah.\n\n`;
            reply += `**Struktur Data Dasar:**\n`;
            reply += `- **Stack (Tumpukan - LIFO):** *Last In, First Out* — elemen terakhir yang masuk adalah yang pertama keluar (seperti fitur *Undo* di Word atau tumpukan piring).\n`;
            reply += `- **Queue (Antrian - FIFO):** *First In, First Out* — elemen pertama yang datang adalah yang pertama dilayani (seperti antrian loket tiket).\n`;
            reply += `- **Tree (Pohon):** Struktur hierarki bercabang dari Root (akar) ke daun (seperti struktur folder direktori di Windows Explorer).\n`;
            reply += `- **Graph (Graf):** Kumpulan simpul (*node*) yang dihubungkan oleh jalur (*edge*), seperti peta rute Google Maps dan jaringan pertemanan media sosial.`;
            return reply;
        }

        // 🔄 MATERI 17: ALGORITMA SORTING & SEARCHING
        if (p.includes('sorting') || p.includes('searching') || p.includes('pengurutan') || p.includes('pencarian') || p.includes('bubble sort') || p.includes('selection sort') || p.includes('insertion sort') || p.includes('linear search') || p.includes('binary search')) {
            let reply = `### 🔄 Algoritma Pengurutan (Sorting) & Pencarian (Searching)\n\n`;
            reply += `Materi ini dipelajari mendalam di **Ruang Belajar Topik 3: Algoritma Sorting & Searching**.\n\n`;
            reply += `**1. Algoritma Pencarian (Searching):**\n`;
            reply += `- **Linear Search (Pencarian Berurutan):** Memeriksa data satu per satu dari awal sampai akhir. Bekerja pada data acak/tidak terurut, namun lambat untuk jutaan data.\n`;
            reply += `- **Binary Search (Pencarian Biner / Bagi Dua):** Mencari data dengan membagi rentang menjadi dua bagian secara berulang. **Syarat Mutlak:** Data wajib sudah terurut (*sorted*) terlebih dahulu! Jauh lebih efisien.\n\n`;
            reply += `**2. Algoritma Pengurutan (Sorting):**\n`;
            reply += `- **Bubble Sort (Gelembung):** Membandingkan dua elemen yang bersebelahan dan menukarnya (*swap*) jika urutannya salah, hingga angka terbesar 'mengapung' ke posisi akhir.\n`;
            reply += `- **Selection Sort:** Mencari elemen terkecil dalam array dan menempatkannya di posisi pertama, diulang untuk sisa array.\n`;
            reply += `- **Insertion Sort:** Menyisipkan elemen satu per satu ke posisi yang tepat seperti menyusun kartu remi di tangan.`;
            return reply;
        }

        // 💻 MATERI 18: PEMROGRAMAN, FLOWCHART & PSEUDOCODE
        if (p.includes('pemrograman') || p.includes('coding') || p.includes('pseudocode') || p.includes('flowchart') || p.includes('diagram alir') || p.includes('variabel') || p.includes('tipe data') || p.includes('percabangan') || p.includes('perulangan') || p.includes('looping') || p.includes('python') || p.includes('scratch')) {
            let reply = `### 💻 Algoritma, Flowchart & Dasar Pemrograman (AP)\n\n`;
            reply += `**Cara Menyajikan Algoritma:**\n`;
            reply += `1. **Flowchart (Diagram Alir):** Simbol grafis alur kerja:\n`;
            reply += `   - **Oval:** Terminator (Mulai/Selesai)\n`;
            reply += `   - **Persegi Panjang:** Proses (Hitungan / Deklarasi)\n`;
            reply += `   - **Belah Ketupat:** Keputusan / Kondisi Logika (*Decision*)\n`;
            reply += `   - **Jajar Genjang:** Input data dari keyboard atau Output data ke layar\n\n`;
            reply += `2. **Pseudocode (Kode Semu):** Teks instruksi terstruktur menyerupai bahasa pemrograman (\`INPUT\`, \`IF\`, \`ELSE\`, \`FOR\`, \`PRINT\`).\n\n`;
            reply += `**Konsep Kunci Pemrograman:**\n`;
            reply += `- **Variabel:** Wadah penyimpanan nilai di memori yang isinya dapat berubah.\n`;
            reply += `- **Tipe Data:** \`Integer\` (angka bulat), \`Float\` (angka desimal), \`String\` (teks), \`Boolean\` (True/False).\n`;
            reply += `- **Struktur Kontrol:** Percabangan (\`IF-ELSE\`) dan Perulangan (\`FOR\`, \`WHILE\`).`;
            return reply;
        }

        // ⚖️ MATERI 19: ETIKA DIGITAL, UU ITE, UU PDP, NETIKET & INTEGRITAS AKADEMIK
        if (p.includes('dsi') || p.includes('etika') || p.includes('netiket') || p.includes('uu ite') || p.includes('ite') || p.includes('pdp') || p.includes('data pribadi') || p.includes('jejak digital') || p.includes('digital footprint') || p.includes('cyberbullying') || p.includes('doxing') || p.includes('hate speech') || p.includes('ujaran kebencian') || p.includes('hak cipta') || p.includes('haki') || p.includes('lisensi') || p.includes('deepfake') || p.includes('plagiarisme') || p.includes('integritas') || p.includes('saring sebelum sharing')) {
            let reply = `### ⚖️ Etika Digital, Hukum Siber (UU ITE & UU PDP) & Integritas Akademik\n\n`;
            reply += `Informatika tidak hanya mempelajari perangkat teknis, melainkan norma perilaku, hukum digital, dan tanggung jawab moral di ruang siber.\n\n`;
            reply += `**Pilar Utama Etika Digital & Hukum Informatika:**\n\n`;
            reply += `1. **📜 Regulasi Hukum Siber di Indonesia:**\n`;
            reply += `   - **UU ITE (UU No. 11/2008 & Revisi UU No. 1/2024):** Melarang penyebaran berita bohong/hoaks (Pasal 28), pencemaran nama baik & penghinaan (Pasal 27 ayat 3), serta akses ilegal/peretasan akun orang lain (Pasal 30). Pelanggaran dapat dikenakan hukuman penjara dan denda miliaran rupiah.\n`;
            reply += `   - **UU Pelindungan Data Pribadi (UU PDP No. 27/2022):** Menjamin hak privasi setiap warga negara. Membedakan **Data Pribadi Umum** (nama lengkap, jenis kelamin, kewarganegaraan) dan **Data Pribadi Spesifik** (data kesehatan, biometrik sidik jari/wajah, catatan keuangan). Dilarang menyebarkan data pribadi orang lain tanpa izin (*Anti-Doxing*)!\n\n`;
            reply += `2. **👣 Jejak Digital (Digital Footprint):**\n`;
            reply += `   - **Jejak Aktif:** Postingan status, komentar di media sosial, foto/video yang diunggah, dan pesan di forum online.\n`;
            reply += `   - **Jejak Pasif:** Riwayat pencarian Google, data *cookies* peramban, log alamat IP, dan lokasi GPS yang terekam otomatis.\n`;
            reply += `   - *Ingat:* Jejak digital bersifat abadi (*permanent*) dan kerap diperiksa dalam seleksi beasiswa kuliah serta rekrutmen dunia kerja di masa depan!\n\n`;
            reply += `3. **🤝 Netiket & Etika Berinteraksi Daring:**\n`;
            reply += `   - Gunakan bahasa yang santun saat berkomunikasi dengan guru atau rekan di grup WhatsApp dan email resmi.\n`;
            reply += `   - Hindari penggunaan HURUF KAPITAL SEMUA karena diartikan sebagai berteriak/membentak (*shouting*).\n`;
            reply += `   - Tolak perilaku *Cyberbullying*, provokasi (*flaming*), dan penyebaran konten kebencian.\n\n`;
            reply += `4. **🎓 Etika Pemanfaatan AI & Integritas Akademik:**\n`;
            reply += `   - AI (seperti Gemini, ChatGPT, Claude) harus digunakan sebagai **mitra belajar dan partner diskusi konsep**, BUKAN untuk menyalin tugas sekolah secara mentah-mentah (*copy-paste plagiarism*).\n`;
            reply += `   - Selalu lakukan verifikasi kebenaran fakta terhadap jawaban AI (*check for hallucinations*) dan cantumkan atribusi referensi secara jujur.\n\n`;
            reply += `5. **🛡️ Hak Cipta & Lisensi Perangkat Lunak:**\n`;
            reply += `   - **Open Source (GPL, MIT, Apache):** Kode sumber terbuka, bebas dipelajari, dimodifikasi, dan didistribusikan ulang (contoh: Linux, Python, Blender).\n`;
            reply += `   - **Proprietary/Komersial:** Memiliki hak cipta ketat dan memerlukan pembelian lisensi resmi (contoh: Windows OS, Adobe Creative Suite). Dilarang membajak software!\n`;
            reply += `   - **Creative Commons (CC):** Standar lisensi konten digital (teks/gambar/musik) yang memberi izin penggunaan wajar dengan mencantumkan atribusi pembuat karya.`;
            return reply;
        }

        // ☁️ MATERI 20: CLOUD COMPUTING (KOMPUTASI AWAN)
        if (p.includes('cloud') || p.includes('komputasi awan') || p.includes('google drive') || p.includes('onedrive') || hasWord(p, 'saas') || hasWord(p, 'iaas') || hasWord(p, 'paas') || hasWord(p, 'aws') || p.includes('azure')) {
            let reply = `### ☁️ Cloud Computing (Komputasi Awan)\n\n`;
            reply += `**Cloud Computing** adalah penyediaan sumber daya komputasi (server, media penyimpanan file, basis data, jaringan, dan software) yang diakses melalui jaringan **Internet** secara fleksibel sesuai kebutuhan (*on-demand*).\n\n`;
            reply += `**3 Model Layanan Cloud Computing:**\n`;
            reply += `1. **SaaS (Software as a Service):** Pengguna langsung memakai aplikasi siap saji melalui peramban tanpa perlu instalasi. Contoh: Google Docs, Microsoft Office 365, Canva, Gmail.\n`;
            reply += `2. **PaaS (Platform as a Service):** Menyediakan lingkungan terpadu untuk pengembang membangun dan menguji aplikasi. Contoh: Google App Engine, Firebase, Heroku.\n`;
            reply += `3. **IaaS (Infrastructure as a Service):** Menyediakan infrastruktur dasar seperti server virtual, kapasitas penyimpanan, dan jaringan. Contoh: Amazon Web Services (AWS), Google Cloud Platform (GCP), Microsoft Azure.\n\n`;
            reply += `**Manfaat Nyata bagi Siswa & Sekolah:**\n`;
            reply += `- **Kolaborasi Real-Time:** Mengetik tugas kelompok bersamaan dalam satu dokumen tanpa konflik versi.\n`;
            reply += `- **Penyimpanan Terpusat:** File tersimpan aman di cloud (Google Drive / OneDrive) dan dapat dibuka dari ponsel maupun laptop mana pun.\n`;
            reply += `- **Pencadangan Otomatis (Auto-Backup):** Data terlindungi dari risiko flashdisk hilang atau harddisk laptop rusak.`;
            return reply;
        }

        // 🤖 MATERI 21: KECERDASAN BUATAN (AI), MACHINE LEARNING, LLM & PROMPT ENGINEERING
        if (hasWord(p, 'ai') || p.includes('kecerdasan buatan') || p.includes('artificial intelligence') || p.includes('machine learning') || p.includes('deep learning') || p.includes('neural network') || hasWord(p, 'llm') || p.includes('large language model') || p.includes('chatgpt') || p.includes('gemini') || p.includes('nemotron') || p.includes('claude') || p.includes('generative ai') || p.includes('gen ai') || p.includes('computer vision') || hasWord(p, 'nlp') || p.includes('prompt')) {
            let reply = `### 🤖 Kecerdasan Buatan (Artificial Intelligence / AI) & Pembelajaran Mesin\n\n`;
            reply += `**Kecerdasan Buatan (AI)** adalah cabang ilmu komputer yang merancang sistem dan mesin agar mampu meniru kemampuan kognitif manusia, seperti belajar (*learning*), bernalar (*reasoning*), memecahkan masalah (*problem solving*), dan memahami bahasa manusia (*NLP*).\n\n`;
            reply += `**1. Tingkatan Klasifikasi AI:**\n`;
            reply += `- **Narrow AI (ANI / AI Lemah):** AI spesifik yang dirancang untuk satu tugas tertentu. Contoh: AI pengenal wajah, algoritma rekomendasi YouTube, ChatGPT, dan asisten kuis ini. Seluruh AI saat ini berada di tahap ini!\n`;
            reply += `- **General AI (AGI / AI Kuat):** AI hipotesis di masa depan yang memiliki kecerdasan setara dengan akal budi manusia di segala bidang intelektual.\n`;
            reply += `- **Super AI (ASI):** AI yang kecerdasannya jauh melampaui seluruh kapasitas gabungan otak manusia terbaik di bumi.\n\n`;
            reply += `**2. Cabang Utama: Machine Learning & Deep Learning:**\n`;
            reply += `- **Supervised Learning (Terbimbing):** Model dilatih menggunakan data berlabel (*input + jawaban benar*). Contoh: Membedakan email spam vs bukan spam, diagnosis medis.\n`;
            reply += `- **Unsupervised Learning (Mandiri):** Model mencari pola tersembunyi sendiri dari data mentah tanpa label. Contoh: Pengelompokan selera pelanggan (*clustering*).\n`;
            reply += `- **Reinforcement Learning (Penguatan):** Model belajar melalui uji coba (*trial and error*) berdasarkan sistem hadiah (*reward*) dan penalti (*penalty*). Contoh: AI bermain catur (AlphaZero), mobil otonom.\n`;
            reply += `- **Deep Learning & Jaringan Saraf Tiruan (Neural Networks):** Terinspirasi oleh susunan neuron otak manusia dengan lapisan *Input Layer*, *Hidden Layers*, dan *Output Layer* untuk memproses data berdimensi tinggi seperti foto, video, dan suara.\n\n`;
            reply += `**3. Generative AI & Large Language Models (LLM):**\n`;
            reply += `- LLM (seperti Google Gemini, ChatGPT, Nemotron, Llama) dilatih pada triliunan kata untuk memprediksi token/kata berikutnya yang paling masuk akal secara probabilistik (*next-token prediction*).\n`;
            reply += `- Mampu merangkum teks, menerjemahkan bahasa, menganalisis data, dan berdialog secara kontekstual.\n\n`;
            reply += `**4. Seni Prompt Engineering untuk Pelajar:**\n`;
            reply += `Agar AI memberikan jawaban yang akurat dan berkualitas tinggi, gunakan rumus **R-C-T-C-O**:\n`;
            reply += `- **Role (Peran):** *"Bertindaklah sebagai guru Informatika SMA yang ramah..."*\n`;
            reply += `- **Context (Konteks):** *"Saya sedang belajar konsep topologi jaringan komputer Fase E..."*\n`;
            reply += `- **Task (Tugas):** *"Jelaskan perbedaan mendasar antara Switch dan Hub..."*\n`;
            reply += `- **Constraint (Batasan):** *"Gunakan bahasa sederhana dan berikan 2 analogi kehidupan nyata..."*\n`;
            reply += `- **Output (Format):** *"Sajikan dalam bentuk tabel perbandingan ringkas."*`;
            return reply;
        }

        // 🌐 MATERI 22: TEKNOLOGI TERKINI (IOT, 5G/6G, STARLINK, KUANTUM & KEAMANAN MODERN)
        if (hasWord(p, 'iot') || p.includes('internet of things') || p.includes('smart home') || p.includes('smart city') || p.includes('sensor') || p.includes('arduino') || p.includes('raspberry') || hasWord(p, '5g') || hasWord(p, '6g') || p.includes('starlink') || p.includes('satelit') || p.includes('quantum') || p.includes('kuantum') || p.includes('edge computing') || hasWord(p, 'gpu') || hasWord(p, 'npu') || hasWord(p, 'nosql') || p.includes('big data')) {
            let reply = `### 🌐 Eksplorasi Teknologi Terkini & Masa Depan Digital\n\n`;
            reply += `Dunia teknologi berkembang pesat melampaui komputer personal konvensional. Berikut inovasi mutakhir yang membentuk peradaban modern:\n\n`;
            reply += `1. **🏠 Internet of Things (IoT):**\n`;
            reply += `   Jaringan benda-benda fisik yang ditanami sensor, mikrokontroler (seperti Arduino atau ESP32), aktuator, dan konektivitas internet agar dapat mengumpulkan serta bertukar data secara otomatis.\n`;
            reply += `   - *Contoh Nyata:* Rumah pintar (*Smart Home* lampu otomatis nyala dari HP), pertanian cerdas (*Smart Farming* sensor kelembapan tanah menyiram tanaman sendiri), dan pemantau lalu lintas kota (*Smart City*).\n\n`;
            reply += `2. **🚀 Konektivitas Generasi Baru (5G, 6G & Satelit Starlink):**\n`;
            reply += `   - **5G / 6G:** Memberikan kecepatan gigabit per detik dengan latensi ultra rendah (*ultra-low latency* < 1 ms), memungkinkan operasi bedah jarak jauh dan mobil tanpa sopir (*autonomous vehicles*).\n`;
            reply += `   - **Satelit Orbit Rendah (LEO - Starlink):** Menghubungkan internet pita lebar berkecepatan tinggi ke daerah pelosok dan kepulauan terpencil tanpa memerlukan kabel darat.\n\n`;
            reply += `3. **⚛️ Komputasi Kuantum (Quantum Computing):**\n`;
            reply += `   Jika komputer klasik menggunakan **Bit** (bernilai 0 atau 1), komputer kuantum memanfaatkan **Qubit (Quantum Bit)** yang berkat fenomena *superposisi* dan *entanglement* dapat bernilai 0 dan 1 secara bersamaan. Mampu memecahkan simulasi molekul obat baru dan kalkulasi kriptografi super rumit dalam hitungan detik!\n\n`;
            reply += `4. **⚡ Hardware Akselerator AI (GPU & NPU):**\n`;
            reply += `   - **CPU:** Ahli menjalankan instruksi serial berurutan yang bervariasi.\n`;
            reply += `   - **GPU (Graphics Processing Unit):** Memiliki ribuan inti untuk memproses komputasi matriks paralel secara masif (grafis game 3D dan pelatihan AI).\n`;
            reply += `   - **NPU (Neural Processing Unit):** Chip khusus pada smartphone dan laptop modern yang dirancang murni untuk menjalankan tugas inferensi kecerdasan buatan dengan konsumsi baterai sangat hemat.\n\n`;
            reply += `5. **📊 Big Data & Basis Data Modern (SQL vs NoSQL):**\n`;
            reply += `   - **SQL (Relasional):** Tabel dengan skema terstruktur, baris, dan kolom (PostgreSQL, MySQL). Bagus untuk data keuangan dan akademik.\n`;
            reply += `   - **NoSQL (Non-Relasional):** Dokumen JSON atau pasangan key-value yang fleksibel tanpa skema kaku (MongoDB, Firebase). Bagus untuk data chat real-time dan media sosial berkapasitas raksasa (*Volume, Velocity, Variety*).`;
            return reply;
        }

        // 💡 MATERI 23: SMART GENERAL TECH & INFORMATICS SYNTHESIZER
        const itGeneralKeywords = [
            'komputer', 'laptop', 'pc', 'aplikasi', 'software', 'program', 'internet', 'file', 'berkas', 
            'folder', 'data', 'teknologi', 'memori', 'layar', 'mouse', 'keyboard', 'printer', 'flashdisk',
            'bit', 'byte', 'server', 'database', 'basis data', 'coding', 'algoritma', 'jaringan', 'siber', 
            'digital', 'gadget', 'gawai', 'kecepatan', 'bandwidth', 'kuota', 'hosting', 'domain', 'web', 'situs',
            'informasi', 'informatika', 'tik', 'elektronik', 'chipset', 'prosesor', 'processor', 'baterai',
            'kamera', 'bluetooth', 'port', 'usb', 'display', 'amoled', 'oled', 'lcd', 'robot', 'otomasi',
            'antarmuka', 'interface', 'koneksi', 'protokol', 'arsitektur', 'operating system', 'os', 'telekomunikasi'
        ];

        const matchesGeneralIt = itGeneralKeywords.some(k => p.includes(k));
        if (matchesGeneralIt) {
            let reply = `### 💡 Eksplorasi Konsep Informatika & Sains Teknologi Digital\n\n`;
            reply += `Pertanyaanmu mengenai **"${escapeHtml(userPrompt)}"** adalah topik yang sangat menarik dan beririsan langsung dengan disiplin ilmu **Informatika dan Teknologi Digital**!\n\n`;
            reply += `**Tinjauan Konseptual (Kurikulum Informatika Fase E SMAN 4 Padang):**\n\n`;
            reply += `1. **Peran & Relevansi Teknologi:**\n`;
            reply += `   Setiap perangkat, protokol, atau sistem digital dirancang untuk memecahkan masalah efisiensi manusia: memproses input data secara cepat, menyimpannya secara andal, dan mendistribusikan informasi secara aman melalui jaringan.\n\n`;
            reply += `2. **Keterkaitan dengan Elemen Informatika:**\n`;
            reply += `   - **Sistem Komputer (SK):** Bagaimana interaksi perangkat keras (*hardware*), sirkuit mikro, dan instruksi mesin mengeksekusi tugas tersebut.\n`;
            reply += `   - **Jaringan Komputer & Internet (JKI):** Jalur transmisi komunikasi, protokol pertukaran data, dan perlindungan enkripsinya.\n`;
            reply += `   - **Teknologi Informasi & Komunikasi (TIK):** Integrasi fungsional ke dalam aplikasi produktivitas dan antarmuka pengguna (*UI/UX*).\n`;
            reply += `   - **Dampak Sosial Informatika (DSI):** Aspek etika, hukum perlindungan data (*UU PDP*), dan jejak digital yang dihasilkan.\n\n`;
            reply += `💡 **Ingin Memperdalam Aspek Tertentu?**\n`;
            reply += `Kamu dapat menanyakan aspek lebih spesifik (misalnya: *"Bagaimana cara kerja teknologi ini di balik layar?"*, *"Apa kelebihan dan kekurangannya?"*, atau *"Bagaimana keterkaitannya dengan materi kuis?"*). Tetap semangat menggali ilmu pengetahuan! 🌟🚀`;
            return reply;
        }

        // 👋 SAPAAN RAMAH / PERKENALAN
        if (p.includes('halo') || p.includes('hai') || p.includes('pagi') || p.includes('siang') || p.includes('sore') || p.includes('malam') || p.includes('assalam') || p.includes('bisa apa') || p.includes('bantuan') || p.includes('menu')) {
            return `Halo! Saya **Asisten Belajar Siswa** untuk mata pelajaran Informatika Fase E SMAN 4 Padang 🎓✨\n\n` +
                   `Saya siap membantumu memahami materi pembelajaran kuis dan persiapan asesmen:\n` +
                   `- 📊 **Microsoft Office & TIK:** Pengenalan Ms Office, Word, Excel (rumus IF, VLOOKUP), PowerPoint, dan Mail Merge.\n` +
                   `- 🕵️ **Literasi Digital & Cek Fakta:** Trik mengenali hoaks, domain resmi (.go.id), dan reverse image search.\n` +
                   `- 🌐 **Infrastruktur Jaringan:** Perbedaan Hub vs Switch vs Router, topologi, dan kabel UTP vs Fiber Optic.\n` +
                   `- 🛡️ **Keamanan Digital:** Bahaya Wi-Fi publik, modus penipuan phishing APK, Firewall, dan tips password kuat.\n` +
                   `- 🧠 **Berpikir Komputasional & Algoritma:** Logika pemecahan masalah, struktur data, sorting, dan pseudocode.\n\n` +
                   `Silakan pilih topik di atas atau ketik pertanyaan materi yang ingin kamu pelajari! 🚀`;
        }

        // 📚 FALLBACK RESPON EDUKATIF CERDAS
        return `### 📖 Asisten Belajar Informatika Siswa\n\n` +
               `Pertanyaanmu sangat menarik! Sebagai asisten belajar, fokus utama saya adalah membantu pemahaman konsep materi pembelajaran Informatika Fase E.\n\n` +
               `Kamu bisa mengeksplorasi konsep-konsep kunci berikut:\n` +
               `- 📊 *"Apa itu Microsoft Office dan fungsi aplikasi di dalamnya?"*\n` +
               `- 📈 *"Bagaimana rumus IF bertingkat dan VLOOKUP di Excel?"*\n` +
               `- 📝 *"Bagaimana cara membuat Mail Merge otomatis di Word?"*\n` +
               `- 🕵️ *"Bagaimana cara cek keaslian foto berita dengan Google Lens?"*\n` +
               `- 🌐 *"Mengapa Switch lebih efisien daripada Hub dalam jaringan LAN?"*\n` +
               `- 🔒 *"Apa itu serangan Man-in-the-Middle di Wi-Fi publik?"*\n` +
               `- 🛡️ *"Bagaimana cara kerja Ransomware dan cara mencegahnya?"*\n` +
               `- 🧱 *"Apa peran Firewall dalam melindungi komputer sekolah?"*\n` +
               `- 🔑 *"Bagaimana cara membuat kata sandi yang tidak mudah ditebak peretas?"*\n\n` +
               `*Ketik pertanyaan spesifik mengenai materi di atas ya! Semangat belajarnya!* 🌟`;
    }

    // 👩‍🏫 6. ENGINE RESPON ASISTEN GURU (ANALISIS EMPIRIS REKAPITULASI & PETA BELAJAR REAL-TIME)
    function generateTeacherAiResponse(userPrompt) {
        const ctx = getLiveTeacherContext();
        const p = userPrompt.toLowerCase().trim();
        const targetClass = parseClassFromQuery(p);

        // ============================================================
        // 🧪 INTENT KHUSUS: KELAS & AKUN DEMO QA (ISOLASI DATA)
        // ============================================================
        if (/\b(demo|kelas\s*demo|akun\s*demo|uji\s*coba|percobaan|simulasi)\b/i.test(p)) {
            let reply = `### 🧪 Panduan Kelas Demo & Akun Pengujian QA (Terisolasi 100%)\n\n`;
            reply += `Untuk keperluan simulasi, presentasi di depan dosen penguji, dan verifikasi fitur tanpa mengganggu data riil:\n\n`;
            reply += `1. **Arsitektur Pemisahan Data (Data Isolation):**\n`;
            reply += `   - **Data Resmi:** Meliputi **216 siswa asli** di kelas **X E 1 s.d X E 6** (SMAN 4 Padang).\n`;
            reply += `   - **Data Demo:** Disimpan di kelas khusus bernama **\`KELAS DEMO\`** dan **TIDAK PERNAH** mencemari atau mengubah nilai rapor siswa resmi.\n\n`;
            reply += `2. **Daftar Akun Demo yang Tersedia:**\n`;
            reply += `   - \`MUHAMMAD HAFIDH (AKUN DEMO)\` (Akun Siswa untuk Penguji/Presenter)\n`;
            reply += `   - \`DOSEN PENGUJI (AUDITOR QA)\` (Akun Khusus Penguji)\n`;
            reply += `   - \`DEMO SISWA TUNTAS (SKOR 85)\` (Simulasi Siswa Lulus KKM 80)\n`;
            reply += `   - \`DEMO SISWA REMEDIAL (SKOR 65)\` (Simulasi Siswa Butuh Remedial)\n`;
            reply += `   - \`DEMO SISWA SEMPURNA (SKOR 100)\` (Simulasi Nilai Maksimal)\n`;
            reply += `   - \`DEMO SISWA BARU (BELUM MENGERJAKAN)\` (Simulasi Pelacakan Siswa Belum Ujian)\n\n`;
            reply += `3. **Cara Mengakses di Halaman Utama (Lobby):**\n`;
            reply += `   Pilih kelas **🧪 KELAS DEMO**, lalu pilih salah satu nama akun di atas dan klik *Mulai Misi Kuis*. Kuis langsung dapat dikerjakan tanpa terhalang jadwal pelajaran.\n\n`;
            reply += `4. **Pembersihan Sekali Klik:**\n`;
            reply += `   Pada Dasbor Guru, pilih filter **KELAS DEMO**, lalu klik tombol merah **🧹 Reset Hasil Uji Coba Demo** untuk mengosongkan riwayat simulasi kapan pun dibutuhkan.`;
            return reply;
        }

        // ============================================================
        // A. INTENT: PETA MISKONSEPSI & BUTIR SOAL TERSULIT (PRIORITAS TINGGI)
        // ============================================================
        const isMisconceptionQuery = /\b(mis+konsepsi|salah\s*paham|terkecoh|sulit|susah|paling\s*banyak\s*salah|soal\s*tersulit|butir\s*soal|analisis\s*butir|daya\s*serap|kelemahan|titik\s*buta)\b/i.test(p);
        if (isMisconceptionQuery) {
            const worstFakta = ctx.worstFaktaQuestions.slice(0, 3);
            const worstJaringan = ctx.worstJaringanQuestions.slice(0, 3);

            let reply = `### 🩺 Peta Miskonsepsi Kritis & Butir Soal Paling Banyak Salah Dijawab\n\n`;
            reply += `Berdasarkan analisis empiris jawaban **216 siswa (Kelas X E 1 s.d X E 6)** secara *real-time*:\n\n`;

            reply += `**1. 🛡️ Modul 2: Keamanan Jaringan & Sistem Informasi (Penilaian Harian Aktif):**\n`;
            reply += `- **Soal #18 (Enkripsi Wi-Fi Publik vs Sensor Sidik Jari Layar):**\n`;
            reply += `  *Jumlah salah:* \`${worstJaringan[0] ? worstJaringan[0].errorCount : 0} siswa\` (${worstJaringan[0] ? worstJaringan[0].errorPct : 0}%)\n`;
            reply += `  *Akar Miskonsepsi:* Siswa mengira sensor sidik jari (*Authentication*) di layar ponsel otomatis melindungi paket data yang dikirim melalui Wi-Fi publik terbuka. Siswa belum membedakan antara penguncian fisik perangkat dengan enkripsi transmisi data di udara (*Sniffing*).\n`;
            reply += `  *💡 Masukan Guru:* Gunakan analogi brankas uang (kunci sidik jari mengunci pintu brankas, namun saat uang dikirim keluar menggunakan kurir tanpa kotak lapis baja/VPN, siapa pun di jalan raya bisa merampasnya).\n\n`;

            reply += `- **Soal #7 (Perbedaan Broadcast Hub vs Unicast Switch):**\n`;
            reply += `  *Jumlah salah:* \`${worstJaringan[1] ? worstJaringan[1].errorCount : 0} siswa\` (${worstJaringan[1] ? worstJaringan[1].errorPct : 0}%)\n`;
            reply += `  *Akar Miskonsepsi:* Siswa mengira Switch dan Hub bekerja identik. Siswa belum memahami bahwa Hub menyebarkan frame ke semua port (*Broadcast*), sedangkan Switch membaca tabel MAC Address untuk mengirim data khusus ke port tujuan (*Unicast*).\n\n`;

            reply += `- **Soal #12 (Kriptografi Asimetris RSA vs Kunci Simetris AES):**\n`;
            reply += `  *Jumlah salah:* \`${worstJaringan[2] ? worstJaringan[2].errorCount : 0} siswa\` (${worstJaringan[2] ? worstJaringan[2].errorPct : 0}%)\n`;
            reply += `  *Akar Miskonsepsi:* Siswa sering terbalik antara *Public Key* (bebas dibagikan untuk mengunci/mengenkripsi) dengan *Private Key* (rahasia penerima untuk membuka/mendekripsi).\n\n`;

            reply += `**2. 🕵️ Modul 1: Detektif Fakta Digital (Literasi Digital):**\n`;
            reply += `- **Soal #5 (Kewenangan Lembaga Cek Fakta vs Penegak Hukum):**\n`;
            reply += `  *Akar Miskonsepsi:* Siswa cenderung mengira komunitas pemeriksa fakta memiliki wewenang memblokir akun atau menangkap penyebar hoaks seperti aparat kepolisian siber.\n`;
            reply += `- **Soal #14 (Pembedaan Domain Resmi \`.go.id\`):**\n`;
            reply += `  *Akar Miskonsepsi:* Siswa kerap terkecoh domain tiruan gratisan (\`.blogspot.com\` atau \`.xyz\`) yang mengatasnamakan instansi pemerintah.\n\n`;

            reply += `📚 **3 Rekomendasi Pedagogis Guru di Kelas Berikutnya:**\n`;
            reply += `1. **Praktik Nyata:** Tunjukkan simulasi Wi-Fi publik di kelas dan demonstrasikan bagaimana data HTTP tanpa SSL terlihat telanjang di udara.\n`;
            reply += `2. **Aktivasi Remedial:** Dorong siswa dengan nilai $<80$ untuk mengakses kuis remedial agar butir soal yang salah dapat diperbaiki.\n`;
            reply += `3. **Penguatan Konsep:** Luangkan waktu 10 menit di awal jam pelajaran untuk klarifikasi Hub vs Switch.`;

            return reply;
        }

        // ============================================================
        // 0. INTENT PRIORITAS: PENCARIAN PROFIL & REKAP LENGKAP SISWA TERTENTU (5 MODUL)
        // ============================================================
        const findMatchedStudents = () => {
            const fullMatches = ctx.studentProfiles.filter(s =>
                p.includes(s.name.toLowerCase()) || (p.length >= 4 && s.name.toLowerCase().includes(p))
            );
            if (fullMatches.length > 0) return fullMatches;

            const stopWords = new Set(['nilai', 'rekap', 'rapor', 'raport', 'modul', 'kuis', 'ujian', 'tryout', 'to', 'ph', 'ph1', 'ph2', 'ph3', 'ph4', 'jaringan', 'fakta', 'detektif', 'hki', 'profesi', 'budaya', 'panduan', 'etika', 'privasi', 'keamanan', 'kelas', 'siswa', 'anak', 'siapa', 'sudah', 'belum', 'bagaimana', 'gimana', 'cek', 'lihat', 'cari', 'tampilkan', 'status', 'remedial', 'tuntas', 'lulus', 'yang', 'dari', 'dan', 'atau', 'untuk', 'pada', 'apa', 'apakah', 'saja']);
            const queryTokens = p.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length >= 4 && !stopWords.has(t));
            if (queryTokens.length === 0) return [];

            return ctx.studentProfiles.filter(s => {
                const nameWords = s.name.toLowerCase().split(/\s+/);
                return queryTokens.every(qt => nameWords.some(nw => nw.includes(qt)));
            });
        };

        const matchedStudents = findMatchedStudents();
        if (matchedStudents.length > 0 && matchedStudents.length <= 8 && !targetClass) {
            let reply = `### 👤 Profil Capaian Lengkap Siswa (5 Modul Evaluasi)\n\n`;
            matchedStudents.slice(0, 5).forEach(s => {
                reply += `**${s.name}** (${s.class}) — Progres: **${s.doneCount}/${ctx.modules.length} Modul**${s.avgScore !== null ? ` • Rata-rata: **${s.avgScore}**` : ''}\n`;
                ctx.modules.forEach(m => {
                    const modData = s.modules[m.id];
                    if (modData && modData.has && modData.rec) {
                        const r = modData.rec;
                        const statusTxt = modData.score >= 80 ? '✅ Tuntas' : '⚠️ Perlu Remedial';
                        const extraFlags = [
                            r.isRemedial ? '🔁 Remedial' : '',
                            r.adjustedByTeacher ? '📝 Ditetapkan Guru' : ''
                        ].filter(Boolean).join(', ');
                        const stamp = [r.date, r.time].filter(x => x && x !== '-').join(' • ');
                        reply += `- ${m.emoji} **${m.shortLabel}:** Skor \`${modData.score}\` (${statusTxt})${extraFlags ? ` *(${extraFlags})*` : ''}${stamp ? ` — *${stamp}*` : ''}\n`;
                    } else {
                        reply += `- ${m.emoji} **${m.shortLabel}:** ⏳ *Belum Mengerjakan*\n`;
                    }
                });
                reply += `\n`;
            });
            return reply;
        }

        // Helper: deteksi modul spesifik dari query guru
        const detectTargetModule = () => {
            if (/\b(tryout|try\s*out|\bto\b|60\s*soal|terpadu)\b/i.test(p)) return ctx.modules[4];
            if (/\b(etika|privasi|keamanan\s*digital|ph\s*4|modul\s*4|kuis\s*4|modul\s*keempat)\b/i.test(p)) return ctx.modules[3];
            if (/\b(hki|profesi|budaya|panduan|teknologi\s*digital|ph\s*3|modul\s*3|kuis\s*3|modul\s*ketiga)\b/i.test(p)) return ctx.modules[2];
            if (/\b(jaringan|jki|ph\s*2|kuis\s*2|modul\s*2|cyber|kuis\s*kedua|modul\s*kedua)\b/i.test(p)) return ctx.modules[1];
            if (/\b(fakta|detektif|literasi|hoaks|ph\s*1|kuis\s*1|modul\s*1|kuis\s*pertama|modul\s*pertama)\b/i.test(p)) return ctx.modules[0];
            return null;
        };
        const targetMod = detectTargetModule();

        // ============================================================
        // B. INTENT: PETA PROSES BELAJAR MENGAJAR REAL-TIME & MASUKAN GURU (5 MODUL)
        // ============================================================
        const isLiveMapQuery = /\b(peta\s*belajar|peta\s*proses|proses\s*belajar|sedang\s*terjadi|apa\s*yang\s*terjadi|realtime|real-time|kondisi\s*kelas|situasi\s*kelas|masukan|rekomendasi|evaluasi\s*kelas)\b/i.test(p);
        if (isLiveMapQuery) {
            const pctAll = Math.round((ctx.finishedAll5.length / ctx.totalEnrolled) * 100);
            const pctPartial = Math.round((ctx.finishedPartial5.length / ctx.totalEnrolled) * 100);
            const pctNone = Math.round((ctx.finishedNone5.length / ctx.totalEnrolled) * 100);

            let reply = `### 🗺️ Peta Proses Belajar Mengajar Real-time & Masukan Analitis (5 Modul)\n\n`;
            reply += `Berikut potret menyeluruh aktivitas belajar **${ctx.totalEnrolled} siswa SMAN 4 Padang (X E 1 – X E 6)** saat ini:\n\n`;

            reply += `**1. 📊 Status Ketuntasan Kelengkapan 5 Modul (4 PH + Tryout):**\n`;
            reply += `- **Lengkap 5/5 Modul:** \`${ctx.finishedAll5.length} Siswa\` (${pctAll}%)\n`;
            reply += `- **Parsial (1–4 Modul):** \`${ctx.finishedPartial5.length} Siswa\` (${pctPartial}%)\n`;
            reply += `- **Belum Ujian Sama Sekali (0/5):** \`${ctx.finishedNone5.length} Siswa\` (${pctNone}%)\n\n`;

            reply += `**2. 🩺 Rekap Capaian per Modul (KKM 80):**\n`;
            reply += `| Modul | Sudah Ujian | Tuntas (>=80) | Remedial (<80) | Belum Ujian | Rata-rata |\n`;
            reply += `| :--- | :---: | :---: | :---: | :---: | :---: |\n`;
            ctx.modules.forEach(m => {
                const ms = ctx.moduleStats[m.id];
                reply += `| ${m.emoji} **${m.shortLabel}** | ${ms.doneList.length} | ${ms.tuntasList.length} | ${ms.remedialList.length} | ${ms.missingList.length} | ${ms.avg !== null ? ms.avg : '-'} |\n`;
            });

            reply += `\n**3. 🏫 Matriks Partisipasi per Kelas:**\n`;
            reply += `| Kelas | Terdaftar | Lengkap 5/5 | Parsial (1-4) | Belum (0/5) |\n`;
            reply += `| :--- | :---: | :---: | :---: | :---: |\n`;
            ctx.classes.forEach(cls => {
                const c = ctx.classStats[cls];
                reply += `| **${cls}** | ${c.totalStudents} | ${c.doneAll5.length} | ${c.donePartial5.length} | ${c.doneNone5.length} |\n`;
            });

            const totalRemedialAny = ctx.studentProfiles.filter(s => ctx.modules.some(m => s.modules[m.id].has && s.modules[m.id].score < 80)).length;
            reply += `\n**4. 💡 Masukan & Rekomendasi Tindakan Guru:**\n`;
            reply += `1. **Pengingat Grup Kelas:** Sebanyak \`${ctx.finishedNone5.length} siswa\` belum mengerjakan satu pun modul, dan \`${ctx.moduleStats['modul_tryout_terpadu'].missingList.length} siswa\` belum mengerjakan Tryout Terpadu. Gunakan fitur **Pengingat WhatsApp** di dasbor.\n`;
            reply += `2. **Fokus Remedial:** Terdapat \`${totalRemedialAny} siswa\` yang masih memiliki minimal 1 modul bernilai \`< 80\`.`;

            return reply;
        }

        // ============================================================
        // C. INTENT: SISWA BELUM MENGERJAKAN SAMA SEKALI (0 MODUL)
        // ============================================================
        const isBelumSemuaQuery = /\b(belum.*(kedua|2\s*modul|dua\s*modul|semua\s*modul|5\s*modul|lima\s*modul|kedua\s*kuis|2\s*kuis|sama\s*sekali)|belum\s*ujian\s*sama\s*sekali|0\s*kuis|0\s*modul|kosong)\b/i.test(p);
        if (isBelumSemuaQuery) {
            let list = ctx.finishedNone5;
            if (targetClass) list = list.filter(s => s.class === targetClass);

            let reply = `### ❌ Siswa yang BELUM Mengerjakan Kedua Modul Sama Sekali / 0 Modul ${targetClass ? `(${targetClass})` : ''}\n\n`;
            reply += `Ditemukan **${list.length} siswa** ${targetClass ? `di kelas **${targetClass}**` : 'di seluruh kelas'} yang belum memiliki nilai di semua 5 modul (4 PH + Tryout):\n\n`;

            if (list.length === 0) {
                reply += `🎉 **Luar biasa! Seluruh siswa ${targetClass ? `kelas ${targetClass}` : ''} telah mengerjakan minimal 1 modul.**\n`;
            } else {
                reply += list.map((s, i) => `${i + 1}. **${s.name}** (${s.class}) — *Belum ada respon di 5 modul*`).join('\n');
                reply += `\n\n📲 **Tindakan Guru:** Gunakan tombol **"Pengingat WhatsApp"** atau **"Salin Belum Ujian"** di Dasbor Guru untuk membagikan daftar ini ke wali kelas.`;
            }
            return reply;
        }

        // ============================================================
        // D. INTENT: SISWA BELUM LENGKAP / PARSIAL (1-4 MODUL)
        // ============================================================
        const isBelumSalahSatuQuery = /\b(salah\s*satu|baru\s*1|baru\s*satu|hanya\s*1|hanya\s*satu|parsial|belum\s*lengkap|1\s*modul\s*saja|satu\s*modul\s*saja)\b/i.test(p);
        if (isBelumSalahSatuQuery) {
            let list = ctx.finishedPartial5;
            if (targetClass) list = list.filter(s => s.class === targetClass);

            let reply = `### ⚠️ Siswa yang Baru Mengerjakan Salah Satu Modul Saja / Parsial (1–4 dari 5 Modul) ${targetClass ? `(${targetClass})` : ''}\n\n`;
            reply += `Terdapat **${list.length} siswa** ${targetClass ? `di kelas **${targetClass}**` : ''} yang statusnya masih parsial:\n\n`;

            if (list.length === 0) {
                reply += `✅ **Tidak ada siswa berstatus parsial pada kriteria ini.**\n`;
            } else {
                const sample = list.slice(0, targetClass ? 36 : 25);
                reply += sample.map((s, i) => {
                    const missing = ctx.modules.filter(m => !s.modules[m.id].has).map(m => m.shortLabel.split(' (')[0]);
                    return `${i + 1}. **${s.name}** (${s.class}) — *${s.doneCount}/5 selesai*, belum: **${missing.join(', ')}**`;
                }).join('\n');
                if (!targetClass && list.length > 25) {
                    reply += `\n\n*...dan ${list.length - 25} siswa lainnya. Sebutkan nama kelas (misal: "belum lengkap di X E 1") untuk melihat seluruh kelas.*`;
                }
            }
            return reply;
        }

        // ============================================================
        // E. INTENT: SISWA YANG SUDAH MENYELESAIKAN SEMUA 5 MODUL
        // ============================================================
        const isSudahSemuaQuery = /\b(sudah|tuntas|selesai).*(kedua|2\s*modul|dua\s*modul|semua\s*modul|5\s*modul|lima\s*modul|lengkap|kedua\s*kuis|2\s*kuis)\b/i.test(p);
        if (isSudahSemuaQuery) {
            let list = ctx.finishedAll5;
            if (targetClass) list = list.filter(s => s.class === targetClass);

            let reply = `### 🟢 Siswa yang Sudah Menyelesaikan Lengkap 5 Modul ${targetClass ? `(${targetClass})` : ''}\n\n`;
            reply += `Ditemukan **${list.length} siswa** yang sudah menuntaskan seluruh 4 PH + Tryout Terpadu:\n\n`;

            if (list.length === 0) {
                reply += `*(Belum ada siswa yang menyelesaikan ke-5 modul pada kriteria ini)*\n`;
            } else {
                const sample = list.slice(0, targetClass ? 36 : 25);
                reply += sample.map((s, i) => `${i + 1}. **${s.name}** (${s.class}) — PH1:\`${s.scoreFakta}\` PH2:\`${s.scoreJaringan}\` PH3:\`${s.scorePanduan}\` PH4:\`${s.scorePrivasi}\` TO:\`${s.scoreTryout}\` | Rata2: **${s.avgScore}**`).join('\n');
                if (!targetClass && list.length > 25) {
                    reply += `\n\n*...dan ${list.length - 25} siswa lainnya (dapat dilihat lengkap pada tabel Rekap Nilai dasbor).*`;
                }
            }
            return reply;
        }

        // ============================================================
        // F. INTENT: SISWA REMEDIAL & NILAI DI BAWAH KKM 80 (4 PH — TRYOUT TIDAK BISA REMEDIAL)
        // ============================================================
        const isRemedialQuery = /\b(remedial|remedi|di\s*bawah\s*80|kurang\s*dari\s*80|tidak\s*tuntas|belum\s*tuntas|tidak\s*lulus|gagal|skor\s*rendah)\b/i.test(p);
        if (isRemedialQuery) {
            if (targetMod && targetMod.id === 'modul_tryout_terpadu') {
                return `### ℹ️ Tryout Terpadu Tidak Memiliki Fitur Remedial\n\n` +
                       `Sesuai aturan sistem, **Tryout Terpadu (60 Soal)** hanya dapat dikerjakan **1 kali** dan **tidak bisa remedial**. Remedial hanya berlaku untuk **PH 1 – PH 4**.`;
            }
            const modsToInspect = targetMod ? [targetMod] : ctx.modules.filter(m => m.id !== 'modul_tryout_terpadu');
            let reply = `### 🩺 Siswa Perlu Remedial (Skor < KKM 80) ${targetClass ? `(${targetClass})` : ''}\n\n`;

            modsToInspect.forEach((m, idx) => {
                let list = ctx.studentProfiles.filter(s => s.modules[m.id].has && s.modules[m.id].score < 80);
                if (targetClass) list = list.filter(s => s.class === targetClass);
                reply += `**${idx + 1}. ${m.emoji} ${m.shortLabel}:**\n`;
                if (list.length === 0) {
                    reply += `✅ Seluruh siswa ${targetClass ? `di kelas ${targetClass}` : ''} yang sudah mengerjakan modul ini telah tuntas (>= 80).\n\n`;
                } else {
                    reply += `Terdapat **${list.length} siswa** di bawah KKM 80:\n`;
                    reply += list.map((s, i) => `${i + 1}. **${s.name}** (${s.class}) — Skor: \`${s.modules[m.id].score}\``).join('\n') + `\n\n`;
                }
            });

            reply += `💡 **Rekomendasi:** Aktifkan **Mode Remedial** atau gunakan tombol **Pengingat WhatsApp** untuk mengarahkan siswa memperbaiki modul yang belum tuntas.`;
            return reply;
        }

        // ============================================================
        // G/H. INTENT: SISWA BELUM MENGERJAKAN MODUL SPESIFIK (PH 1..4 ATAU TRYOUT)
        // ============================================================
        const isBelumSpecificMod = (/\b(belum|blm|tidak|tdk)\b/i.test(p)) && !!targetMod;
        if (isBelumSpecificMod) {
            let list = ctx.studentProfiles.filter(s => !s.modules[targetMod.id].has);
            if (targetClass) list = list.filter(s => s.class === targetClass);

            let reply = `### ${targetMod.emoji} Siswa yang BELUM Mengerjakan ${targetMod.shortLabel} ${targetClass ? `(${targetClass})` : ''}\n\n`;
            reply += `Terdapat **${list.length} siswa** ${targetClass ? `di kelas **${targetClass}**` : 'di seluruh kelas'} yang belum memiliki nilai pada modul ini:\n\n`;

            if (list.length === 0) {
                reply += `🎉 **Luar biasa! Seluruh siswa ${targetClass ? `kelas ${targetClass}` : ''} telah menyelesaikan ${targetMod.shortLabel}.**\n`;
            } else {
                const sample = list.slice(0, targetClass ? 36 : 40);
                reply += sample.map((s, i) => `${i + 1}. **${s.name}** (${s.class}) — *Progres saat ini: ${s.doneCount}/5 modul*`).join('\n');
                if (!targetClass && list.length > 40) {
                    reply += `\n\n*...dan ${list.length - 40} siswa lainnya. Sebutkan kelas (misal: "belum ${targetMod.key.toLowerCase()} di X E 1") untuk daftar lengkap per kelas.*`;
                }
                reply += `\n\n📲 **Tindakan:** Gunakan tombol **Pengingat WhatsApp** di Dasbor Guru untuk mengingatkan siswa-siswa tersebut.`;
            }
            return reply;
        }

        // ============================================================
        // I. INTENT: PERTANYAAN UMUM BELUM MENGERJAKAN (OVERVIEW 5 MODUL)
        // ============================================================
        const isGeneralBelumQuery = /\b(siapa.*belum|belum\s*mengerjakan|belum\s*ujian|belum\s*kuis|blm\s*ngerjain|daftar\s*belum|menegrjkana|menegrkana)\b/i.test(p);
        if (isGeneralBelumQuery) {
            let reply = `### ⏳ Rekapitulasi Siswa yang BELUM Mengerjakan ${targetClass ? `(${targetClass})` : '(Semua 5 Modul)'}\n\n`;
            ctx.modules.forEach((m, idx) => {
                let unsub = ctx.studentProfiles.filter(s => !s.modules[m.id].has);
                if (targetClass) unsub = unsub.filter(s => s.class === targetClass);
                reply += `**${idx + 1}. ${m.emoji} Belum ${m.shortLabel}:** \`${unsub.length} siswa\`\n`;
                if (targetClass && unsub.length > 0) {
                    reply += unsub.map((s, i) => `   ${i + 1}. ${s.name}`).join('\n') + `\n`;
                }
            });

            let unsubNone = ctx.finishedNone5;
            if (targetClass) unsubNone = unsubNone.filter(s => s.class === targetClass);
            reply += `\n❌ **Belum Ujian Sama Sekali (0/5 Modul):** \`${unsubNone.length} siswa\`\n\n`;
            reply += `💡 *Tips: Tanyakan lebih spesifik, misal **"siapa belum tryout di X E 1"** atau **"siapa belum etika privasi di E3"**.*`;
            return reply;
        }

        // ============================================================
        // J. INTENT: NILAI TERTINGGI / TERENDAH (SEMUA 5 MODUL)
        // ============================================================
        if (p.includes('tertinggi') || p.includes('terendah') || p.includes('ranking') || p.includes('juara') || p.includes('rekor') || p.includes('paling rendah') || p.includes('paling tinggi')) {
            const isLowest = p.includes('terendah') || p.includes('paling rendah') || p.includes('kecil') || p.includes('jelek') || p.includes('buruk');
            const isHighest = !isLowest;
            const topOrBot = isHighest ? 'Tertinggi' : 'Terendah';
            const emoji = isHighest ? '🏆' : '⚠️';

            if (targetClass) {
                const c = ctx.classStats[targetClass];
                if (!c) return `Mohon maaf Ibu Guru, data untuk kelas **${targetClass}** belum tersedia.`;

                let reply = `### ${emoji} Analisis Nilai ${topOrBot} — Kelas ${targetClass} (5 Modul)\n\n`;
                ctx.modules.forEach((m, idx) => {
                    const pm = c.perMod[m.id];
                    reply += `**${idx + 1}. ${m.emoji} ${m.shortLabel}:**\n`;
                    if (pm && pm.done.length > 0) {
                        const score = isHighest ? pm.highest : pm.lowest;
                        const students = isHighest ? pm.topStudents : pm.bottomStudents;
                        reply += `- **Nilai ${topOrBot}:** \`${score}\` — ${students.map(s => `**${s.name}**`).join(', ')}\n\n`;
                    } else {
                        reply += `*(Belum ada siswa kelas ${targetClass} yang mengerjakan modul ini)*\n\n`;
                    }
                });
                return reply;
            } else {
                let reply = `### ${emoji} Nilai ${topOrBot} per Kelas & Modul (X E 1 – X E 6)\n\n`;
                reply += `| Kelas | PH 1 | PH 2 | PH 3 | PH 4 | Tryout |\n`;
                reply += `| :--- | :---: | :---: | :---: | :---: | :---: |\n`;
                ctx.classes.forEach(cls => {
                    const c = ctx.classStats[cls];
                    const vals = ctx.modules.map(m => {
                        const pm = c.perMod[m.id];
                        const v = pm ? (isHighest ? pm.highest : pm.lowest) : null;
                        return v !== null ? v : '-';
                    });
                    reply += `| **${cls}** | ${vals.join(' | ')} |\n`;
                });
                reply += `\n*Tips: Sebutkan kelas tertentu untuk melihat nama siswanya, misal: "Siapa nilai tertinggi di X E 4?"*`;
                return reply;
            }
        }

        // ============================================================
        // K. INTENT: DAFTAR RESMI ANGGOTA KELAS / ABSEN ROSTER (5 MODUL)
        // ============================================================
        if (targetClass && (p.includes('daftar') || p.includes('absen') || p.includes('roster') || p.includes('semua siswa') || p.includes('nama siswa') || p.includes('anggota') || p.includes('rekap') || p.includes('nilai'))) {
            const list = ctx.studentProfiles.filter(s => s.class === targetClass);
            let reply = `### 📋 Rekap Nilai 36 Siswa Kelas ${targetClass} — SMAN 4 Padang\n\n`;
            reply += list.map((s, i) => {
                const ph1 = s.hasFakta ? s.scoreFakta : '-';
                const ph2 = s.hasJaringan ? s.scoreJaringan : '-';
                const ph3 = s.hasPanduan ? s.scorePanduan : '-';
                const ph4 = s.hasPrivasi ? s.scorePrivasi : '-';
                const to = s.hasTryout ? s.scoreTryout : '-';
                const avg = s.avgScore !== null ? s.avgScore : '-';
                return `${i + 1}. **${s.name}** — PH1:\`${ph1}\` PH2:\`${ph2}\` PH3:\`${ph3}\` PH4:\`${ph4}\` TO:\`${to}\` | Rata2: **${avg}** (${s.doneCount}/5)`;
            }).join('\n');
            return reply;
        }

        // ============================================================
        // L. INTENT: RINGKASAN / OVERVIEW KELAS (SEMUA 5 MODUL)
        // ============================================================
        if (p.includes('ringkasan') || p.includes('rekap') || p.includes('laporan') || p.includes('overview') || p.includes('seluruh') || p.includes('performa') || p.includes('kelas')) {
            let reply = `### 📊 Ringkasan Eksekutif Hasil Belajar Siswa (5 Modul Evaluasi)\n\n`;
            reply += `- **Total Siswa Terdaftar:** \`${ctx.totalEnrolled} Siswa\` (Kelas X E 1 – X E 6)\n`;
            reply += `- **Lengkap 5/5 Modul (4 PH + Tryout):** \`${ctx.finishedAll5.length} Siswa\` (${Math.round((ctx.finishedAll5.length / ctx.totalEnrolled) * 100)}%)\n`;
            reply += `- **Parsial (1–4 Modul):** \`${ctx.finishedPartial5.length} Siswa\`\n`;
            reply += `- **Belum Ujian Sama Sekali (0/5):** \`${ctx.finishedNone5.length} Siswa\`\n\n`;

            reply += `**Capaian per Modul:**\n`;
            ctx.modules.forEach(m => {
                const ms = ctx.moduleStats[m.id];
                reply += `- ${m.emoji} **${m.shortLabel}:** Sudah \`${ms.doneList.length}\` (Tuntas: \`${ms.tuntasList.length}\`, Remedial: \`${ms.remedialList.length}\`, Belum: \`${ms.missingList.length}\`)\n`;
            });

            reply += `\n**Rincian Partisipasi per Kelas:**\n`;
            reply += `| Kelas | Terdaftar | Lengkap 5/5 | Parsial | Belum |\n`;
            reply += `| :--- | :---: | :---: | :---: | :---: |\n`;
            ctx.classes.forEach(cls => {
                const c = ctx.classStats[cls];
                reply += `| **${cls}** | ${c.totalStudents} | ${c.doneAll5.length} | ${c.donePartial5.length} | ${c.doneNone5.length} |\n`;
            });

            reply += `\n*Silakan sebutkan nama siswa atau kelas tertentu untuk rincian lebih mendalam.*`;
            return reply;
        }

        // Jika pertanyaan Guru berkaitan dengan materi pengajaran kurikulum TIK
        const learningReply = generateStudentLearningResponse(userPrompt);
        if (!learningReply.startsWith('### 🔒 Akses Terbatas') && !learningReply.startsWith('### 📖') && !learningReply.startsWith('### 🎓')) {
            return learningReply;
        }

        // ============================================================
        // DEFAULT: PANDUAN KONSULTATIF CERDAS UNTUK GURU
        // ============================================================
        return `Halo Ibu Guru! Saya adalah **Asisten Analisis Pintar Gemini** untuk QuizMaster SMAN 4 Padang.\n\n` +
               `Saya memahami rekapitulasi nilai **${ctx.totalEnrolled} siswa** (Kelas **X E 1 – X E 6**) di **semua 5 Modul Evaluasi (4 PH + Tryout Terpadu)** secara *real-time*.\n\n` +
               `Ibu Guru dapat menanyakan hal-hal berikut:\n` +
               `- 👤 *"Bagaimana nilai Fahmi Arrahman?"* / *"Cek nilai Keizya Angelica"*\n` +
               `- 📋 *"Tampilkan rekap nilai kelas X E 1"*\n` +
               `- 🗺️ *"Tampilkan peta proses belajar mengajar dan masukan"*\n` +
               `- ⏳ *"Siapa saja yang belum mengerjakan tryout di X E 4?"*\n` +
               `- 🩺 *"Siapa saja siswa yang perlu remedial (nilai di bawah 80)?"*\n` +
               `- 🏆 *"Siapa nilai tertinggi di kelas X E 6?"*\n` +
               `- 📊 *"Tampilkan ringkasan seluruh kelas"*`;
    }

    // 🔀 7. DISPATCHER UTAMA DENGAN VALIDASI ROLE
    function handleChatbotQuery(userPrompt) {
        if (isTeacherMode()) {
            // Mode Guru: Diberikan kebebasan penuh untuk menganalisis nilai, ranking, dan capaian siswa
            return generateTeacherAiResponse(userPrompt);
        } else {
            // Mode Siswa: DIBATASI KETAT - Tidak tahu urusan rekap/nilai/terendah/tertinggi!
            return generateStudentLearningResponse(userPrompt);
        }
    }
    window.handleChatbotQuery = handleChatbotQuery;

    // 🎨 8. DYNAMIC UI ADAPTATION & RENDERING
    function updateTeacherChatbotModeUi() {
        const isTeacher = isTeacherMode();
        const floatBtn = document.getElementById('teacher-chatbot-trigger-btn');
        const floatLabel = document.getElementById('chatbot-trigger-label');
        const titleEl = document.getElementById('chatbot-ui-title');
        const badgeEl = document.getElementById('chatbot-ui-badge');
        const subEl = document.getElementById('chatbot-ui-sub');
        const chipsBar = document.getElementById('chatbot-chips-bar');
        const inputEl = document.getElementById('teacher-chatbot-input');
        const avatarEl = document.getElementById('chatbot-avatar-icon');

        if (floatBtn) {
            floatBtn.title = isTeacher 
                ? 'Tanya Asisten Analisis Guru (Peta Belajar & Diagnostik Kelas)' 
                : 'Tanya Teman Belajar Siswa (Materi & Konsep Pembelajaran)';
        }
        if (floatLabel) {
            floatLabel.textContent = isTeacher ? 'Tanya AI Guru' : 'Teman Belajar AI';
        }

        if (isTeacher) {
            if (titleEl) titleEl.textContent = 'Asisten Analisis Pintar Guru';
            if (badgeEl) {
                badgeEl.textContent = 'Mode Guru • Gemini EdTech';
                badgeEl.className = 'chatbot-badge-ai badge-teacher';
            }
            if (subEl) subEl.textContent = 'Peta Pembelajaran Real-time, Miskonsepsi & Analitik Kelas • SMAN 4 Padang';
            if (inputEl) inputEl.placeholder = 'Ketik pertanyaan analitis (misal: Di mana banyak miskonsepsi, siapa belum kedua modul)...';
            if (avatarEl) avatarEl.textContent = '✨';

            if (chipsBar) {
                chipsBar.innerHTML = `
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Di mana banyak miskonsepsi?')">🩺 Peta Miskonsepsi</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Tampilkan peta proses belajar mengajar dan masukan')">🗺️ Peta Belajar & Masukan</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Siapa yang belum mengerjakan kedua modul?')">❌ Belum Kedua Modul</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Siapa yang belum mengerjakan salah satu modul?')">⚠️ Belum Salah Satu</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Siapa saja yang remedial?')">🩺 Siswa Remedial (<80)</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Siapa yang belum mengerjakan modul jaringan?')">⏳ Belum Modul Jaringan</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Siapa nilai tertinggi di kelas 10E6?')">🏆 Tertinggi 10E6</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Tampilkan ringkasan seluruh kelas')">📊 Ringkasan Kelas</button>
                `;
            }
        } else {
            if (titleEl) titleEl.textContent = 'Teman Belajar Pintar Siswa';
            if (badgeEl) {
                badgeEl.textContent = 'Mode Siswa • Teman Belajar Gemini';
                badgeEl.className = 'chatbot-badge-ai badge-student';
            }
            if (subEl) subEl.textContent = 'Teman Diskusi Asik Konsep Informatika Fase E • SMAN 4 Padang';
            if (inputEl) inputEl.placeholder = 'Tanyakan konsep materi belajar (misal: Perbedaan Hub dan Switch)...';
            if (avatarEl) avatarEl.textContent = '🎓';

            if (chipsBar) {
                chipsBar.innerHTML = `
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Apa perbedaan mendasar antara Switch dan Hub?')">🌐 Hub vs Switch</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Bagaimana rumus IF dan VLOOKUP di Excel?')">📈 Rumus Excel</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Mengapa Wi-Fi publik berbahaya tanpa VPN?')">🔒 Bahaya Wi-Fi Publik</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Apa saja aturan dalam UU ITE dan UU PDP?')">⚖️ Etika Digital & UU ITE</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Bagaimana cara kerja LLM dan Generative AI?')">🤖 Konsep AI & LLM</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Apa saja ciri-ciri pesan phishing atau APK palsu?')">🛡️ Hindari Phishing</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Apa 4 fondasi utama berpikir komputasional?')">🧠 Berpikir Komputasional</button>
                    <button type="button" class="chatbot-chip" onclick="askTeacherQuick('Apa itu Microsoft Office dan aplikasi di dalamnya?')">📊 Ms. Office & TIK</button>
                `;
            }
        }
    }
    window.updateTeacherChatbotModeUi = updateTeacherChatbotModeUi;

    function initTeacherChatbotUi() {
        if (document.getElementById('teacher-chatbot-container')) return;

        // Container Chatbot Drawer / Tab Panel
        const chatContainer = document.createElement('div');
        chatContainer.id = 'teacher-chatbot-container';
        chatContainer.className = 'teacher-chatbot-wrapper';
        chatContainer.innerHTML = `
            <div class="chatbot-header">
                <div class="chatbot-header-brand">
                    <div class="chatbot-avatar-gemini">
                        <span id="chatbot-avatar-icon">🎓</span>
                    </div>
                    <div>
                        <div class="chatbot-title">
                            <span id="chatbot-ui-title">Teman Belajar Pintar Siswa</span>
                            <span id="chatbot-ui-badge" class="chatbot-badge-ai badge-student">Mode Siswa • Teman Belajar Gemini</span>
                        </div>
                        <div class="chatbot-sub" id="chatbot-ui-sub">Teman Diskusi Asik Konsep Informatika Fase E • SMAN 4 Padang</div>
                    </div>
                </div>
                <div class="chatbot-header-actions">
                    <button type="button" class="chatbot-ctrl-btn" onclick="clearTeacherChat()" title="Bersihkan Percakapan">🗑️</button>
                    <button type="button" class="chatbot-ctrl-btn" onclick="toggleTeacherChatbot(false)" title="Tutup Chatbot">✕</button>
                </div>
            </div>

            <!-- Suggestion Quick Chips -->
            <div class="chatbot-chips-bar" id="chatbot-chips-bar">
                <!-- Dynamically populated by updateTeacherChatbotModeUi -->
            </div>

            <!-- Messages Stream Area -->
            <div class="chatbot-messages-area" id="chatbot-messages-area">
                <!-- Dynamically populated on load/clear -->
            </div>

            <!-- Input Bar -->
            <div class="chatbot-input-bar">
                <input type="text" id="teacher-chatbot-input" class="chatbot-input-field" placeholder="Tanyakan materi pembelajaran..." onkeydown="if(event.key==='Enter')sendTeacherChatMessage();">
                <button type="button" id="btn-chatbot-send" class="chatbot-send-btn" onclick="sendTeacherChatMessage()" title="Kirim Pesan">
                    <span>Kirim</span>
                    <span>➔</span>
                </button>
            </div>
        `;

        document.body.appendChild(chatContainer);

        // Floating Trigger Button di pojok kanan bawah
        if (!document.getElementById('teacher-chatbot-trigger-btn')) {
            const floatBtn = document.createElement('button');
            floatBtn.id = 'teacher-chatbot-trigger-btn';
            floatBtn.type = 'button';
            floatBtn.className = 'chatbot-float-trigger';
            floatBtn.title = 'Tanya Teman Belajar Siswa (Materi & Konsep)';
            floatBtn.innerHTML = `
                <span class="trigger-sparkle">✨</span>
                <span class="trigger-label" id="chatbot-trigger-label">Teman Belajar AI</span>
            `;
            floatBtn.onclick = () => toggleTeacherChatbot(true);
            document.body.appendChild(floatBtn);
        }

        // Sinkronkan UI awal
        updateTeacherChatbotModeUi();
        clearTeacherChat();
    }

    function toggleTeacherChatbot(isOpen) {
        const container = document.getElementById('teacher-chatbot-container');
        if (!container) return;
        if (isOpen) {
            updateTeacherChatbotModeUi();
            container.classList.add('active');
            const inp = document.getElementById('teacher-chatbot-input');
            if (inp) setTimeout(() => inp.focus(), 150);
        } else {
            container.classList.remove('active');
        }
    }
    window.toggleTeacherChatbot = toggleTeacherChatbot;

    function clearTeacherChat() {
        const area = document.getElementById('chatbot-messages-area');
        if (!area) return;
        const isTeacher = isTeacherMode();

        if (isTeacher) {
            area.innerHTML = `
                <div class="chatbot-msg bot">
                    <div class="msg-avatar">✨</div>
                    <div class="msg-content">
                        <p>Selamat datang, Ibu Guru! Saya adalah <strong>Asisten Analisis Pintar Gemini</strong>. Saya memahami rekap nilai seluruh <strong>216 siswa (Kelas X E 1 s.d X E 6)</strong> di <strong>semua 5 modul (4 PH + Tryout Terpadu)</strong> secara <em>real-time</em>.</p>
                        <p>Ibu Guru dapat menanyakan <strong>nilai siswa tertentu</strong> (misal <em>"nilai Fahmi Arrahman"</em>), <strong>rekap per kelas</strong>, <strong>siapa yang remedial (&lt; 80)</strong>, serta <strong>siapa yang belum mengerjakan PH 1–4 atau Tryout</strong>.</p>
                    </div>
                </div>
            `;
        } else {
            area.innerHTML = `
                <div class="chatbot-msg bot">
                    <div class="msg-avatar">🎓</div>
                    <div class="msg-content">
                        <p>Halo teman belajarku! Aku <strong>Teman Belajar Pintar Siswa</strong> untuk mata pelajaran Informatika SMAN 4 Padang 🚀✨</p>
                        <p>Yuk eksplorasi konsep-konsep seru seperti perbedaan Hub vs Switch, bahaya Wi-Fi publik, rumus sakti Excel, dan tips aman bermedia digital!</p>
                        <p style="font-size:0.82rem; opacity:0.8; margin-top:8px;"><em>🔒 Catatan Integritas: Aku tidak memberikan contekan jawaban saat ujian berlangsung dan menjaga kerahasiaan nilai teman-teman ya. Mari kita pahami konsepnya bareng-bareng!</em></p>
                    </div>
                </div>
            `;
        }
    }
    window.clearTeacherChat = clearTeacherChat;

    function askTeacherQuick(question) {
        const inp = document.getElementById('teacher-chatbot-input');
        if (inp) {
            inp.value = question;
            sendTeacherChatMessage();
        }
    }
    window.askTeacherQuick = askTeacherQuick;

    function renderMarkdownToHtml(md) {
        if (!md) return '';
        let h = md
            .replace(/^### (.*$)/gim, '<h4 class="ai-heading">$1</h4>')
            .replace(/^## (.*$)/gim, '<h3 class="ai-heading">$1</h3>')
            .replace(/^> (.*$)/gim, '<blockquote class="ai-quote">$1</blockquote>')
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\*(.*?)\*/g, '<em>$1</em>')
            .replace(/`([^`]+)`/g, '<code class="ai-code">$1</code>')
            .replace(/\n\n/g, '<br><br>')
            .replace(/\n- (.*)/g, '<li class="ai-li">$1</li>');

        // Handle simple markdown tables
        if (h.includes('|')) {
            const lines = h.split('<br><br>');
            const formatted = lines.map(line => {
                if (line.includes('|')) {
                    const rows = line.split('\n').filter(r => r.trim().startsWith('|'));
                    if (rows.length >= 2) {
                        let tableHtml = '<div class="ai-table-wrap"><table class="ai-table">';
                        rows.forEach((r, idx) => {
                            if (r.includes('---')) return; // Separator row
                            const cols = r.split('|').filter((_, cIdx, arr) => cIdx > 0 && cIdx < arr.length - 1);
                            tableHtml += '<tr>';
                            cols.forEach(c => {
                                const tag = idx === 0 ? 'th' : 'td';
                                tableHtml += `<${tag}>${c.trim()}</${tag}>`;
                            });
                            tableHtml += '</tr>';
                        });
                        tableHtml += '</table></div>';
                        return tableHtml;
                    }
                }
                return line;
            });
            h = formatted.join('<br><br>');
        }

        return h;
    }

    function appendMessage(sender, text) {
        const area = document.getElementById('chatbot-messages-area');
        if (!area) return;

        const isTeacher = isTeacherMode();
        const msgDiv = document.createElement('div');
        msgDiv.className = `chatbot-msg ${sender}`;
        
        let avatar = '✨';
        if (sender === 'user') {
            avatar = isTeacher ? '👩‍🏫' : '🧑‍🎓';
        } else {
            avatar = isTeacher ? '✨' : '🎓';
        }

        const formattedHtml = sender === 'user' 
            ? `<p>${escapeHtml(text)}</p>` 
            : renderMarkdownToHtml(text);

        msgDiv.innerHTML = `
            <div class="msg-avatar">${avatar}</div>
            <div class="msg-content">${formattedHtml}</div>
        `;

        area.appendChild(msgDiv);
        area.scrollTop = area.scrollHeight;
    }

    // 🌊 STREAM CHAT ENGINE (ANIMASI STREAMING REAL-TIME ALA CHATGPT/GEMINI)
    let _activeStreamTimer = null;
    let _isStreamingNow = false;

    function stopCurrentStream() {
        if (_activeStreamTimer) {
            clearInterval(_activeStreamTimer);
            _activeStreamTimer = null;
        }
        _isStreamingNow = false;

        const cursor = document.getElementById('active-stream-cursor');
        if (cursor && cursor.parentNode) cursor.parentNode.removeChild(cursor);

        const stopBtn = document.getElementById('chatbot-active-stop-btn');
        if (stopBtn && stopBtn.parentNode) stopBtn.parentNode.removeChild(stopBtn);

        const streamEl = document.getElementById('active-streaming-msg');
        if (streamEl) {
            streamEl.classList.remove('streaming');
            streamEl.removeAttribute('id');
            const streamText = streamEl.querySelector('.stream-text');
            if (streamText) streamText.removeAttribute('id');
        }

        const sendBtn = document.getElementById('btn-chatbot-send');
        if (sendBtn) sendBtn.disabled = false;
    }
    window.stopCurrentStream = stopCurrentStream;

    function safeRenderStreamMarkdown(partialMd) {
        if (!partialMd) return '';
        let text = partialMd;
        // Tutup format bold jika jumlah ** ganjil
        const boldMatches = text.match(/\*\*/g);
        if (boldMatches && boldMatches.length % 2 !== 0) {
            text += '**';
        }
        // Tutup inline code jika jumlah ` ganjil
        const backtickMatches = text.match(/(?<!`)`(?!`)/g);
        if (backtickMatches && backtickMatches.length % 2 !== 0) {
            text += '`';
        }
        return renderMarkdownToHtml(text);
    }

    function streamBotMessage(fullText, botAvatar = '🎓') {
        const area = document.getElementById('chatbot-messages-area');
        if (!area) return;

        // Hentikan stream yang sedang berjalan sebelumnya
        stopCurrentStream();

        const msgDiv = document.createElement('div');
        msgDiv.className = 'chatbot-msg bot streaming';
        msgDiv.id = 'active-streaming-msg';
        msgDiv.innerHTML = `
            <div class="msg-avatar">${botAvatar}</div>
            <div class="msg-content">
                <div class="stream-text" id="active-stream-text"></div>
                <span class="stream-cursor" id="active-stream-cursor">▌</span>
                <div class="stream-action-bar">
                    <button type="button" class="chatbot-stop-btn" id="chatbot-active-stop-btn" onclick="stopCurrentStream()" title="Hentikan Stream">
                        <span>⏹ Hentikan Teks</span>
                    </button>
                </div>
            </div>
        `;
        area.appendChild(msgDiv);
        area.scrollTop = area.scrollHeight;

        const textContainer = msgDiv.querySelector('.stream-text');
        const cursor = msgDiv.querySelector('.stream-cursor');
        const stopBtn = msgDiv.querySelector('.chatbot-stop-btn');
        const sendBtn = document.getElementById('btn-chatbot-send');
        if (sendBtn) sendBtn.disabled = true;

        _isStreamingNow = true;
        let charIndex = 0;
        const totalChars = fullText.length;

        // Kecepatan streaming alami:
        // Text pendek -> 2-3 karakter per tick (16ms)
        // Text panjang -> 4-6 karakter per tick (16ms)
        const step = Math.max(2, Math.min(6, Math.ceil(totalChars / 110)));

        _activeStreamTimer = setInterval(() => {
            if (!_isStreamingNow) {
                stopCurrentStream();
                return;
            }

            charIndex += step;
            if (charIndex >= totalChars) {
                charIndex = totalChars;
                // Selesai streaming
                clearInterval(_activeStreamTimer);
                _activeStreamTimer = null;
                _isStreamingNow = false;

                if (textContainer) {
                    textContainer.innerHTML = renderMarkdownToHtml(fullText);
                    textContainer.removeAttribute('id');
                }
                if (cursor && cursor.parentNode) cursor.parentNode.removeChild(cursor);
                if (stopBtn && stopBtn.parentNode) stopBtn.parentNode.removeChild(stopBtn);
                msgDiv.classList.remove('streaming');
                msgDiv.removeAttribute('id');
                if (sendBtn) sendBtn.disabled = false;
                area.scrollTop = area.scrollHeight;
                return;
            }

            const currentSlice = fullText.substring(0, charIndex);
            if (textContainer) {
                textContainer.innerHTML = safeRenderStreamMarkdown(currentSlice);
            }
            area.scrollTop = area.scrollHeight;
        }, 16);
    }
    window.streamBotMessage = streamBotMessage;

    function sendTeacherChatMessage() {
        const inp = document.getElementById('teacher-chatbot-input');
        if (!inp) return;
        const text = inp.value.trim();
        if (!text) return;

        // Hentikan stream yang sedang berjalan jika ada
        if (_isStreamingNow) {
            stopCurrentStream();
        }

        inp.value = '';
        appendMessage('user', text);

        // Typing indicator sebentar (140ms) memberi jeda berpikir yang hidup
        const isTeacher = isTeacherMode();
        const botAvatar = isTeacher ? '✨' : '🎓';
        const area = document.getElementById('chatbot-messages-area');
        if (area) {
            const typingDiv = document.createElement('div');
            typingDiv.className = 'chatbot-msg bot typing-msg';
            typingDiv.id = 'chatbot-typing-indicator';
            typingDiv.innerHTML = `
                <div class="msg-avatar">${botAvatar}</div>
                <div class="msg-content">
                    <div class="typing-dots">
                        <span></span><span></span><span></span>
                    </div>
                </div>
            `;
            area.appendChild(typingDiv);
            area.scrollTop = area.scrollHeight;
        }

        setTimeout(() => {
            const typingEl = document.getElementById('chatbot-typing-indicator');
            if (typingEl && typingEl.parentNode) typingEl.parentNode.removeChild(typingEl);

            const aiReply = handleChatbotQuery(text);
            // Streaming respons AI ke layar obrolan!
            streamBotMessage(aiReply, botAvatar);
        }, 140);
    }
    window.sendTeacherChatMessage = sendTeacherChatMessage;

    // Inisialisasi saat DOM siap
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initTeacherChatbotUi);
    } else {
        initTeacherChatbotUi();
    }

    window.initTeacherChatbotUi = initTeacherChatbotUi;
})();
