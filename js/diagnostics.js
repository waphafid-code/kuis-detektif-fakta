/* Multi-material misconception map. Uses detailedAnswers synced from Firebase only. */
(function(){
'use strict';
const MODULES=[
{id:'modul_detektif_fakta',title:'Ekosistem Periksa Fakta',bank:()=>window.DEFAULT_BUILTIN_QUESTIONS||[]},
{id:'modul_jaringan_keamanan',title:'Jaringan Komputer & Keamanan Siber',bank:()=>window.NETWORK_SECURITY_BUILTIN_QUESTIONS||[]},
{id:'modul_hki_profesi_budaya',title:'Teknologi Digital, Profesi Informatika & HKI',bank:()=>window.HKI_CULTURE_BUILTIN_QUESTIONS||[]},
{id:'modul_etika_privasi_keamanan',title:'Etika, Privasi & Keamanan Digital',bank:()=>window.ETIKA_PRIVASI_BUILTIN_QUESTIONS||[]},
{id:'modul_tryout_terpadu',title:'Tryout Terpadu (6 Materi)',bank:()=>window.TRYOUT_TERPADU_BUILTIN_QUESTIONS||[]}
];
const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let classFilter='all',materialFilter='all';
const getRecords=()=>{const a=typeof loadRecords==='function'?loadRecords():(window.OFFICIAL_EXAM_RESULTS||[]);return Array.isArray(a)?a.filter(Boolean):[];};
const norm=id=>typeof normalizeModuleId==='function'?normalizeModuleId(id):(id==='modul_keamanan_jaringan'?'modul_jaringan_keamanan':id||'modul_detektif_fakta');
const getClasses=()=>[...new Set(getRecords().map(r=>String(r.class||'').trim()).filter(Boolean))].sort();
function items(){
 const rs=getRecords().filter(r=>classFilter==='all'||String(r.class||'').trim().toUpperCase()===classFilter.trim().toUpperCase());
 const mods=materialFilter==='all'?MODULES:MODULES.filter(m=>m.id===materialFilter),out=[];
 mods.forEach(m=>{
  const bank=m.bank(),mr=rs.filter(r=>norm(r.moduleId)===m.id);
  if(!Array.isArray(bank)||!bank.length||!mr.length)return;
  bank.forEach((q,qi)=>{
   let answered=0,wrong=0,correct=0,correctSet=[],counts={};
   mr.forEach(r=>{
    const a=Array.isArray(r.detailedAnswers)?r.detailedAnswers:[];
    const d=a.find((x,i)=>Number(x&&x.qIndex!==undefined?x.qIndex:i)===qi);
    if(!d)return; answered++; d.isCorrect===true?correct++:wrong++;
    (Array.isArray(d.correctIndices)?d.correctIndices:[]).forEach(i=>{if(!correctSet.includes(Number(i)))correctSet.push(Number(i));});
    (Array.isArray(d.selectedIndices)?d.selectedIndices:[]).forEach(i=>{counts[i]=(counts[i]||0)+1;});
   });
   if(!answered)return;
   const fail=Math.round(wrong/answered*100),opts=Array.isArray(q.options)?q.options:(q.statements||[]);
   const distractors=Object.keys(counts).map(Number).filter(i=>!correctSet.includes(i)).map(i=>({i,text:opts[i]||('Opsi '+(i+1)),n:counts[i]})).sort((a,b)=>b.n-a.n);
   out.push({key:m.id+':'+qi,moduleId:m.id,moduleTitle:m.title,index:qi,num:qi+1,q,answered,wrong,correct,fail,mastery:Math.round(correct/answered*100),status:fail>=50?'critical':fail>=25?'warning':'mastered',correctSet,counts,distractors});
  });
 });
 return out.sort((a,b)=>b.fail-a.fail||a.moduleTitle.localeCompare(b.moduleTitle)||a.num-b.num);
}
function render(){
 const cs=document.getElementById('diag-class-select');
 if(cs){cs.innerHTML='<option value="all">Semua Kelas</option>'+getClasses().map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');cs.value=classFilter;}
 const ms=document.getElementById('diag-material-select');
 if(ms){ms.innerHTML='<option value="all">🌐 Semua Materi</option>'+MODULES.map(m=>'<option value="'+m.id+'">'+esc(m.title)+'</option>').join('');ms.value=materialFilter;}
 const data=items(),k=document.getElementById('diag-kpi-container');
 if(k){const n=new Set(getRecords().filter(r=>(classFilter==='all'||String(r.class||'').trim().toUpperCase()===classFilter.trim().toUpperCase())&&(materialFilter==='all'||norm(r.moduleId)===materialFilter)).map(r=>String(r.name||'')+'|'+String(r.class||''))).size,avg=data.length?Math.round(data.reduce((s,x)=>s+x.fail,0)/data.length):0;
 k.innerHTML=[['👥',n,'Siswa dengan respons'],['📝',data.length,'Butir dianalisis'],['🔴',data.filter(x=>x.status==='critical').length,'Miskonsepsi kritis'],['📊',avg+'%','Rata-rata kesalahan']].map(x=>'<div class="diag-kpi-card"><div class="diag-kpi-icon">'+x[0]+'</div><div class="diag-kpi-content"><div class="diag-kpi-val">'+x[1]+'</div><div class="diag-kpi-label">'+x[2]+'</div></div></div>').join('');}
 const body=document.getElementById('diag-table-body');
 if(body)body.innerHTML=data.length?data.map(x=>'<tr class="diag-row-'+x.status+'"><td>#'+x.num+'</td><td><b>'+esc(x.moduleTitle)+'</b><div>'+esc(x.q.q||x.q.question||'')+'</div></td><td>'+x.answered+'</td><td>'+x.wrong+'</td><td><b>'+x.fail+'%</b><div class="diag-heatbar-track"><div class="diag-heatbar-fill" style="width:'+x.fail+'%;background:'+(x.fail>=50?'#e11d48':x.fail>=25?'#d97706':'#059669')+'"></div></div></td><td>'+(x.status==='critical'?'Miskonsepsi kritis':x.status==='warning'?'Perlu penguatan':'Relatif dikuasai')+'</td><td><button type="button" class="btn-table-action" onclick="openQuestionDiagnosticModalByKey(\''+x.key+'\')">🔍 Bedah</button></td></tr>').join(''):'<tr><td colspan="7" style="text-align:center;padding:24px">Belum ada jawaban rinci Firebase untuk pilihan ini. Nilai total tidak digunakan untuk mengarang jawaban per soal.</td></tr>';
 const plan=document.getElementById('diag-action-plan-container');
 if(plan)plan.innerHTML='<div class="action-plan-header-banner"><h4>Prioritas Penguatan Materi</h4><p>Urutan berdasarkan proporsi jawaban salah dari respons per butir.</p></div>'+(data.length?'<div class="action-plan-grid">'+data.slice(0,5).map(x=>'<div class="action-plan-item"><div class="action-plan-body"><b>'+esc(x.moduleTitle)+' · Soal #'+x.num+'</b><p>'+esc(x.q.q||'')+'</p><p>'+x.fail+'% salah ('+x.wrong+'/'+x.answered+')</p><button class="btn-micro-inspect" onclick="openQuestionDiagnosticModalByKey(\''+x.key+'\')">Bedah langkah soal</button></div></div>').join('')+'</div>':'<p>Belum ada respons rinci untuk dianalisis.</p>');
}
function openKey(key){
 const x=items().find(v=>v.key===key);if(!x)return;
 const modal=document.getElementById('modal-diag-question');if(!modal)return;
 const opts=Array.isArray(x.q.options)?x.q.options:(x.q.statements||[]);
 const title=document.getElementById('modal-diag-title'),summary=document.getElementById('modal-diag-stats-summary'),qb=document.getElementById('modal-diag-qbody'),p=document.getElementById('modal-diag-pillars');
 if(title)title.textContent='Bedah Soal #'+x.num+' · '+x.moduleTitle;
 if(summary)summary.innerHTML='<span class="diag-tag-chip">Respons: '+x.answered+'</span><span class="diag-tag-chip chip-danger">Salah: '+x.wrong+' ('+x.fail+'%)</span>';
 if(qb)qb.innerHTML=(x.q.caseStudy?'<div class="modal-diag-casestudy">'+esc(x.q.caseStudy)+'</div>':'')+'<div class="modal-diag-qtext">'+esc(x.q.q||x.q.question||'')+'</div><div class="modal-diag-options-list">'+opts.map((o,i)=>'<div class="modal-diag-option '+(x.correctSet.includes(i)?'option-correct':'option-standard')+'"><span>'+ (x.correctSet.includes(i)?'✅':'⚪')+'</span><span class="opt-text">'+esc(o)+'</span><small style="margin-left:auto">'+(x.counts[i]||0)+' memilih</small></div>').join('')+'</div>';
 const ds=x.distractors.length?'<ul>'+x.distractors.map(d=>'<li><b>'+esc(d.text)+'</b>: '+d.n+' siswa ('+Math.round(d.n/x.answered*100)+'%).</li>').join('')+'</ul>':'Belum ada data pilihan pengecoh yang dapat dihitung.';
 const keyText=x.correctSet.length?x.correctSet.map(i=>opts[i]||('Opsi '+(i+1))).join('; '):'Kunci tidak dapat dipastikan dari respons rinci yang tersedia.';
 if(p)p.innerHTML='<div class="tri-pillar-card"><div class="pillar-box pillar-concept"><div class="pillar-header">🎯 Konsep inti & pembahasan</div><div class="pillar-content">'+esc(x.q.explanation||'Pembahasan tidak tersedia di bank soal yang termuat.')+'</div></div><div class="pillar-box pillar-distractor"><div class="pillar-header">🔍 Pola pengecoh yang dipilih</div><div class="pillar-content">'+ds+'<p>Ini adalah indikasi area kebingungan, bukan bukti pasti alasan berpikir siswa. Konfirmasi melalui tanya jawab.</p></div></div><div class="pillar-box pillar-insight"><div class="pillar-header">🧭 Bedah langkah penyelesaian</div><div class="pillar-content"><ol><li>Baca stimulus dan tandai kata kunci serta masalah yang ditanyakan.</li><li>Tentukan konsep/prinsip materi yang relevan sebelum melihat opsi.</li><li>Uji setiap opsi; gugurkan yang bertentangan dengan konsep atau stimulus.</li><li>Bandingkan dengan kunci yang tercatat pada respons Firebase: <b>'+esc(keyText)+'</b></li><li>Jelaskan alasan pilihan benar dan mengapa pengecoh tidak sesuai.</li></ol><b>Tindak lanjut:</b> ajarkan ulang konsep, gunakan contoh pembanding, lalu minta siswa menjelaskan alasan jawabannya.</div></div></div>';
 modal.style.display='flex';modal.classList.add('active');
}
window.renderDiagnosticsDashboard=function(c){if(c!==undefined&&c!==null)classFilter=c;render();};
window.onDiagnosticClassChange=v=>{classFilter=v||'all';render();};
window.onDiagnosticMaterialChange=v=>{materialFilter=v||'all';render();};
window.openQuestionDiagnosticModalByKey=openKey;
window.openQuestionDiagnosticModal=i=>{const x=items().find(v=>v.index===Number(i));if(x)openKey(x.key);};
window.closeQuestionDiagnosticModal=()=>{const m=document.getElementById('modal-diag-question');if(m){m.style.display='none';m.classList.remove('active');}};
window.calculateDiagnosticStats=c=>{const prev=classFilter;if(c!==undefined)classFilter=c;const a=items();classFilter=prev;return{items:a,totalStudents:getRecords().length,criticalCount:a.filter(x=>x.status==='critical').length,warningCount:a.filter(x=>x.status==='warning').length,masteredCount:a.filter(x=>x.status==='mastered').length,topCritical:a.slice(0,3)};};
window.getAvailableRecordClasses=getClasses;window.printDiagnosticReport=()=>window.print();
document.addEventListener('DOMContentLoaded',render);
})();