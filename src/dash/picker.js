// "Make them you": each partner picks outfit, skin, hair and hair colour; the dancing couple changes as you tap.
// Saved on this computer only (localStorage).
import { S, onDuo } from './share.js';
{const $=(s,r=document)=>r.querySelector(s);
 const SKIN=['#f6d2b8','#f0bd9b','#e2a77e','#c98a60','#b9774c','#8a5536','#5e3a26'],
  HAIRC=[['#17110f','Black'],['#3b2418','Dark brown'],['#6b3a22','Brown'],['#8a4f2c','Auburn'],['#c99a5b','Blonde'],['#9a9592','Grey'],['#e7e1dc','White']],
  STYLE=[['crop','Short'],['quiff','Quiff'],['bun','Bun'],['topknot','Top knot'],['bob','Bob'],['long','Long'],['curly','Curly'],['bald','None']],
  WEAR=[['gown','Gown'],['navy','Navy suit'],['light','Light suit']];
 const DEF=[{skin:'#f0bd9b',hair:'#8a4f2c',style:'bun',outfit:'gown'},{skin:'#b9774c',hair:'#1d1514',style:'crop',outfit:'navy'}];
 let cast;try{cast=JSON.parse(localStorage.getItem('dash.cast'))}catch{}cast=Array.isArray(cast)&&cast.length===2?cast:structuredClone(DEF);
 let who=0;const apply=()=>{try{S.duo?.recast(cast[0],cast[1])}catch(e){console.warn(e)}try{localStorage.setItem('dash.cast',JSON.stringify(cast))}catch{}};
 const same=JSON.stringify(cast)!==JSON.stringify(DEF);onDuo(()=>{if(same)apply()});if(S.duo&&same)apply();
 const sw=(k,v,label,on,color)=>`<button type="button" class="${color?'sw':'pk'}" data-k="${k}" data-v="${v}" aria-pressed="${on}" aria-label="${label}"${color?` style="--c:${v}"`:''}>${color?'':label}</button>`;
 const box=document.createElement('section');box.className='picker';box.setAttribute('role','dialog');box.setAttribute('aria-label','Your characters');box.hidden=true;document.body.append(box);
 const draw=()=>{const c=cast[who];box.innerHTML=`<div class="ph1"><h2>Make them you</h2><button type="button" class="x" data-close aria-label="Close">✕</button></div>
  <div class="seg" role="group" aria-label="Who">${['Partner 1','Partner 2'].map((n,i)=>`<button type="button" data-who="${i}" aria-pressed="${i===who}">${n}</button>`).join('')}</div>
  <h3>Outfit</h3><div class="pks">${WEAR.map(([v,l])=>sw('outfit',v,l,c.outfit===v)).join('')}</div>
  <h3>Skin</h3><div class="sws">${SKIN.map((v,i)=>sw('skin',v,'Skin tone '+(i+1),c.skin===v,1)).join('')}</div>
  <h3>Hair</h3><div class="pks">${STYLE.map(([v,l])=>sw('style',v,l,c.style===v)).join('')}</div>
  <h3>Hair colour</h3><div class="sws">${HAIRC.map(([v,l])=>sw('hair',v,l,c.hair===v,1)).join('')}</div>
  <div class="ft"><button type="button" class="link" data-reset>Start again</button><button type="button" class="btn" data-close>Done</button></div>`};
 const open=()=>{draw();box.hidden=false;document.documentElement.classList.add('picking');scrollTo({top:0,behavior:'smooth'});requestAnimationFrame(()=>box.classList.add('on'));box.querySelector('[aria-pressed=true]')?.focus()};
 const close=()=>{box.classList.remove('on');document.documentElement.classList.remove('picking');setTimeout(()=>{box.hidden=true},300);$('#pickopen')?.focus()};
 document.addEventListener('click',e=>{if(e.target.closest('#pickopen'))return open();const t=e.target.closest('.picker button');if(!t)return;
  if(t.dataset.close!==undefined)return close();if(t.dataset.reset!==undefined){cast=structuredClone(DEF);apply();return draw()}
  if(t.dataset.who){who=+t.dataset.who;return draw()}cast[who][t.dataset.k]=t.dataset.v;apply();draw();box.querySelector(`[data-k="${t.dataset.k}"][data-v="${t.dataset.v}"]`)?.focus()});
 addEventListener('keydown',e=>{if(e.key==='Escape'&&!box.hidden)close()});addEventListener('hashchange',()=>{if(!box.hidden)close()});
}
