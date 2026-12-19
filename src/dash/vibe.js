// v2 motion: time of day per screen, pointer parallax, tilting doors, screens that rise in, times that roll
import { build3 } from '../home/load3d.js';
import { S, dpr, route as view, setDuo } from './share.js';
{const root=document.documentElement,calm=matchMedia('(prefers-reduced-motion: reduce)');
 // golden hour on Home, the light follows the day plan, night for voice notes and photos
 const TOD={home:1,day:.65,seating:.4,photos:0,voice:0,suppliers:.25,budget:.25,guest:.5,claude:.2,dj:.25,more:.3};
 const light=()=>{root.style.setProperty('--day',TOD[view()]??.3);root.dataset.v=view()};
 addEventListener('hashchange',light);light();
 // parallax: the scene drifts a little with the pointer
 addEventListener('pointermove',e=>{if(calm.matches||e.pointerType!=='mouse')return;root.style.setProperty('--px',(e.clientX/innerWidth-.5)*-18+'px');root.style.setProperty('--py',(e.clientY/innerHeight-.5)*-12+'px')},{passive:true});
 // doors lean toward the pointer, with a light where it is
 addEventListener('pointermove',e=>{const d=e.target.closest?.('.door');document.querySelectorAll('.door').forEach(x=>{if(x!==d){x.style.removeProperty('--rx');x.style.removeProperty('--ry')}});if(!d||calm.matches)return;
  const b=d.getBoundingClientRect(),x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height;d.style.setProperty('--ry',(x-.5)*14+'deg');d.style.setProperty('--rx',(.5-y)*10+'deg');d.style.setProperty('--gx',x*100+'%');d.style.setProperty('--gy',y*100+'%')},{passive:true});
 // new screen: its parts rise in one after another; a moved time rolls
 const main=document.getElementById('main');let was=view(),old=new Map();
 const times=()=>new Map([...main.querySelectorAll('.day .row time, .lb b')].map(t=>[t.closest('[data-m]')?.dataset.m+'|'+t.parentElement.className,t.textContent]));
 new MutationObserver(()=>{const v=view();if(v!==was){was=v;[...main.children].forEach((c,i)=>{c.classList.remove('in-up');void c.offsetWidth;c.style.setProperty('--i',i);c.classList.add('in-up')})}
  else main.querySelectorAll('.day .row time').forEach(t=>{const k=t.closest('[data-m]')?.dataset.m;if(k&&old.has(k)&&old.get(k)!==t.textContent){t.classList.add('roll')}});
  old=new Map([...main.querySelectorAll('.day .row time')].map(t=>[t.closest('[data-m]')?.dataset.m,t.textContent]))}).observe(main,{childList:true,subtree:true});
 [...main.children].forEach((c,i)=>{c.style.setProperty('--i',i);c.classList.add('in-up')});

 // Home: the homepage's live 3D couple, dancing; a tap sets off a firework. The picture stays if 3D is off or fails
 let duo=null,c=document.createElement('canvas');const mount=()=>{const box=main.querySelector('.duo');if(!box||!duo||box.contains(c))return;box.append(c);box.classList.add('live');size()};
 const size=()=>{const b=c?.parentElement?.getBoundingClientRect();if(duo&&b?.width)duo.size(b.width,b.height,dpr(1.8))};
 // only when 3D is on (Hide 3D is remembered); if the browser takes the graphics memory back, the picture stays
 if(S.want3)build3('founders',c,{still:()=>calm.matches},()=>{duo=null;setDuo(null);c.parentElement?.classList.remove('live');c.remove()}).then(o=>{duo=o;setDuo(o);duo.enter(performance.now());mount();
  c.addEventListener('pointerdown',e=>{const b=c.getBoundingClientRect();duo.tap((e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height,performance.now())});
  let mx=0,my=0;addEventListener('pointermove',e=>{mx=e.clientX/innerWidth-.5;my=e.clientY/innerHeight-.5},{passive:true});
  requestAnimationFrame(function f(n){requestAnimationFrame(f);if(duo&&c.isConnected&&!document.hidden)duo.draw(n,mx,my)})}).catch(()=>{});
 new MutationObserver(mount).observe(main,{childList:true,subtree:true});addEventListener('resize',size);
}
