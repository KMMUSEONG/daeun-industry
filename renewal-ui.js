/* Presentation only. All live database/authentication requests remain in app.js. */
(()=>{
const byId=id=>document.getElementById(id);
const hero=byId('heroArt'),dots=byId('heroDots'),pause=byId('pauseSlide');
let photos=[],i=0,timer,paused=false;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
function show(n){if(!photos.length)return;i=(n+photos.length)%photos.length;[...hero.children].forEach((el,j)=>el.classList.toggle('is-active',i===j));[...dots.children].forEach((el,j)=>{el.classList.toggle('active',i===j);el.setAttribute('aria-current',String(i===j))})}
function start(){clearInterval(timer);if(!paused&&!document.hidden&&!reduced&&photos.length>1)timer=setInterval(()=>show(i+1),3000)}
function altText(j){return document.documentElement.lang==='ja'?'Daeun Industry メインバナー写真 '+(j+1):'대운산업 농업용 제품 소개 배너 사진 '+(j+1)}
function updateAlt(){hero.querySelectorAll('img').forEach((img,j)=>{img.alt=altText(j)})}
function render(urls){if(!urls.length)return;photos=urls.slice(0,6);hero.replaceChildren();dots.replaceChildren();photos.forEach((src,j)=>{const d=document.createElement('div'),img=document.createElement('img');d.className='hero-slide';img.src=src;img.alt=altText(j);d.append(img);hero.append(d);const b=document.createElement('button');b.className='slide-dot';b.type='button';b.setAttribute('aria-label','대표 사진 '+(j+1));b.onclick=()=>{show(j);start()};dots.append(b)});show(0);start()}
byId('prevSlide').onclick=()=>{show(i-1);start()};byId('nextSlide').onclick=()=>{show(i+1);start()};pause.onclick=()=>{paused=!paused;pause.textContent=paused?'▶':'Ⅱ';pause.setAttribute('aria-label',paused?'슬라이드 자동 재생 시작':'슬라이드 자동 재생 일시 정지');start()};document.addEventListener('visibilitychange',start);
window.DAEUN_HERO={render,updateAlt};render(['./hero-1.webp','./hero-2.webp','./hero-3.webp']);
})();
