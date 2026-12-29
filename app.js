"use strict";
const initialProducts=[
['28구 딸기 육묘포트','28穴 イチゴ育苗ポット'],['32구 딸기 육묘포트','32穴 イチゴ育苗ポット'],['24구 딸기 육묘포트','24穴 イチゴ育苗ポット'],['6구 화분','6穴 ポット'],['8구 화분','8穴 ポット'],['대운스마트 점적호스 / 점적테이프','点滴灌水ホース・テープ']
];
const cfg=window.DAEUN_CONFIG||{},configured=Boolean(cfg.supabaseUrl&&cfg.supabaseAnonKey);
const base=(cfg.supabaseUrl||'').replace(/\/$/,''),key=cfg.supabaseAnonKey||'';
const $=id=>document.getElementById(id);
let lang='ko',products=[],session=null,isAdmin=false;
function status(msg){$('adminStatus').textContent=msg||''}
function safeText(value){return String(value??'')}
function make(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=safeText(txt);return e}
function getAuthHeaders(auth=false){return {'apikey':key,'Authorization':'Bearer '+(auth&&session?session.access_token:key)}}
async function request(path,opts={}){
 const {auth=false,body,headers={},...rest}=opts;
 const res=await fetch(base+path,{...rest,headers:{...getAuthHeaders(auth),...(body instanceof FormData?{}:{'Content-Type':'application/json'}),...headers},body:body instanceof FormData?body:body===undefined?undefined:JSON.stringify(body)});
 if(!res.ok){let detail='';try{const e=await res.json();detail=e.message||e.error_description||e.msg||e.error||''}catch{}throw Error(detail||'요청 실패 ('+res.status+')')}
 if(res.status===204)return null;
 const txt=await res.text();return txt?JSON.parse(txt):null;
}
async function loadProducts(){
 if(!configured){products=initialProducts.map((p,i)=>({id:i,name_ko:p[0],name_ja:p[1],spec_ko:'',spec_ja:'',description_ko:'',description_ja:'',image_path:null,sort_order:i}));$('siteMessage').hidden=false;$('siteMessage').textContent='현재 초기 미리보기입니다. 관리자가 서버 연결을 완료하면 제품 정보가 자동으로 표시됩니다.';render();return}
 try{products=await request('/rest/v1/products?select=*&order=sort_order.asc,created_at.asc');$('siteMessage').hidden=true;render();if(isAdmin)renderAdmin()}
 catch(e){$('siteMessage').hidden=false;$('siteMessage').textContent='제품 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';console.error(e)}
}
function photoPaths(value){
 if(!value)return [];
 if(Array.isArray(value))return value.filter(x=>typeof x==='string'&&x);
 if(typeof value!=='string')return [];
 if(value.trim().startsWith('[')){
  try{const arr=JSON.parse(value);if(Array.isArray(arr))return arr.filter(x=>typeof x==='string'&&x)}catch{}
 }
 return [value];
}
function encodePhotoPaths(paths){return paths.length?paths.length===1?paths[0]:JSON.stringify(paths):null}
function imageUrl(path){if(!path)return '';return base+'/storage/v1/object/public/product-images/'+path.split('/').map(encodeURIComponent).join('/')}
let detailProduct=null,detailIndex=0,editingPhotos=[],detailReturnFocus=null,zoomReturnFocus=null;
// 익명 방문/조회 집계: 개인식별정보·쿠키를 저장하지 않으며 통계 설치 전에는 조용히 건너뜁니다.

const analyticsPending=new Set();

async function trackEvent(eventType,productId=null){
 if(!configured||!['page_view','product_view'].includes(eventType))return;

 try{
  if(localStorage.getItem('daeun_analytics_excluded')==='1')return;
 }catch{}

 if(isAdmin)return;
 if(session&&await authenticate())return;

 const today=new Date(Date.now()+9*60*60*1000)
  .toISOString().slice(0,10);

 const storageKey='daeun_daily_analytics';
 const eventKey=eventType==='page_view'
  ?'page_view'
  :'product_view_'+String(productId);

 const pendingKey=today+'_'+eventKey;

 function readDaily(){
  try{
   const data=JSON.parse(localStorage.getItem(storageKey)||'null');
   if(data&&data.date===today&&Array.isArray(data.events))return data;
  }catch{}
  return {date:today,events:[]};
 }

 async function recordOnce(){
  if(isAdmin)return;

  try{
   if(localStorage.getItem('daeun_analytics_excluded')==='1')return;
  }catch{}

  if(readDaily().events.includes(eventKey))return;

  await request('/rest/v1/rpc/record_site_event',{
   method:'POST',
   body:{
    p_event_type:eventType,
    p_product_id:productId
   }
  });

  try{
   const daily=readDaily();
   if(!daily.events.includes(eventKey))daily.events.push(eventKey);
   localStorage.setItem(storageKey,JSON.stringify(daily));
  }catch{}
 }

 if(analyticsPending.has(pendingKey))return;
 analyticsPending.add(pendingKey);

 try{
  if(navigator.locks){
   await navigator.locks.request('daeun_analytics_lock',recordOnce);
  }else{
   await recordOnce();
  }
 }catch(e){
  console.debug('방문 기록 실패:',e.message);
 }finally{
  analyticsPending.delete(pendingKey);
 }
}


async function loadAnalytics(){
 if(!isAdmin)return;

 const root=$('analyticsSummary');
 const table=$('analyticsProducts');
 const message=$('analyticsStatus');


root.replaceChildren();
table.replaceChildren();
message.textContent='방문 통계를 불러오는 중입니다...';

const oldSetting=$('analyticsExcludeSetting');
if(oldSetting)oldSetting.remove();

const setting=make('div');
setting.id='analyticsExcludeSetting';
setting.style.cssText='padding:14px;margin:12px 0;background:#f0f7f2;border:1px solid #d8e8dc;border-radius:10px';

const settingLabel=make('label');
settingLabel.style.cssText='display:flex;align-items:center;gap:10px;font-weight:600;cursor:pointer;color:#276449';

const excludeCheck=make('input');
excludeCheck.type='checkbox';
excludeCheck.style.cssText='width:18px;height:18px;accent-color:#276449';

try{
 excludeCheck.checked=localStorage.getItem('daeun_analytics_excluded')==='1';
}catch{}

const settingText=make('span','','이 브라우저의 방문 집계 제외');
const settingHint=make('p');
settingHint.style.cssText='font-size:12px;color:#64776a;margin:8px 0 0;line-height:1.6';

function updateExcludeHint(){
 settingHint.textContent=excludeCheck.checked
  ?'집계 제외 중입니다. 로그아웃 상태에서도 이 브라우저의 방문은 기록되지 않습니다.'
  :'관리자 로그인 상태는 자동으로 제외됩니다. 로그아웃 상태의 방문은 일반 방문으로 집계됩니다.';
}

excludeCheck.onchange=()=>{
 try{
  localStorage.setItem(
   'daeun_analytics_excluded',
   excludeCheck.checked?'1':'0'
  );
  updateExcludeHint();
 }catch{
  excludeCheck.checked=!excludeCheck.checked;
  settingHint.textContent='브라우저 설정을 저장하지 못했습니다.';
 }
};

settingLabel.append(excludeCheck,settingText);
setting.append(settingLabel,settingHint);
root.before(setting);
updateExcludeHint();


 try{
  const DAY=86400000;
  const KST=9*60*60*1000;
  const now=new Date();

  const dayKey=d=>new Date(
   new Date(d).getTime()+KST
  ).toISOString().slice(0,10);

  const todayKey=dayKey(now);
  const yesterdayKey=dayKey(now.getTime()-DAY);
  const weekKey=dayKey(now.getTime()-6*DAY);
  const monthKey=todayKey.slice(0,7);
  const monthStart=monthKey+'-01';

  const startKey=weekKey<monthStart?weekKey:monthStart;
  const since=new Date(startKey+'T00:00:00+09:00').toISOString();

  const events=[];
  const batchSize=500;
  let offset=0;

  while(true){
   const batch=await request(
    '/rest/v1/site_events?select=event_type,product_id,created_at'
    +'&created_at=gte.'+encodeURIComponent(since)
    +'&created_at=lte.'+encodeURIComponent(now.toISOString())
    +'&order=created_at.desc'
    +'&limit='+batchSize
    +'&offset='+offset,
    {auth:true}
   );

   if(!Array.isArray(batch))throw Error('통계 데이터 확인 실패');
   if(!batch.length)break;
   events.push(...batch);
   offset+=batch.length;
  }

  const pageViews=events.filter(e=>e.event_type==='page_view');

  const todayViews=pageViews.filter(
   e=>dayKey(e.created_at)===todayKey
  ).length;

  const yesterdayViews=pageViews.filter(
   e=>dayKey(e.created_at)===yesterdayKey
  ).length;

  const weekViews=pageViews.filter(
   e=>dayKey(e.created_at)>=weekKey
  ).length;

  const monthViews=pageViews.filter(
   e=>dayKey(e.created_at).slice(0,7)===monthKey
  ).length;

  root.style.gridTemplateColumns='repeat(2,minmax(0,1fr))';

  const stats=[
   ['오늘 방문',todayViews,todayKey],
   ['어제 방문',yesterdayViews,yesterdayKey],
   ['최근 7일 방문',weekViews,weekKey+' ~ '+todayKey],
   ['이번 달 방문',monthViews,monthStart+' ~ 현재']
  ];

  for(const [label,count,period] of stats){
   const card=make('div','analytics-stat');
   const title=make('span','',label);
   const number=make('strong','',count.toLocaleString('ko-KR')+'회');
   const date=make('span','',period);

   number.style.color='#276449';
   number.style.margin='5px 0';
   date.style.display='block';
   date.style.fontSize='11px';

   card.append(title,number,date);
   root.append(card);
  }

  const chartTitle=make('h4','','최근 7일 방문 현황');
  chartTitle.style.margin='24px 0 12px';

  const chart=make('div');
  chart.style.cssText='display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:7px;padding:14px 8px;background:#f6faf7;border-radius:10px';

  const daily=[];

  for(let i=6;i>=0;i--){
   const date=dayKey(now.getTime()-i*DAY);
   const count=pageViews.filter(
    e=>dayKey(e.created_at)===date
   ).length;

   daily.push({date,count});
  }

  const max=Math.max(1,...daily.map(d=>d.count));

  for(const item of daily){
   const col=make('div');
   col.style.cssText='display:flex;flex-direction:column;align-items:center;min-width:0';

   const barArea=make('div');
   barArea.style.cssText='height:115px;width:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center';

   const number=make('span','',String(item.count));
   number.style.cssText='font-size:12px;font-weight:700;color:#276449;margin-bottom:4px';

   const bar=make('div');
   bar.style.cssText='width:65%;max-width:42px;background:#4c9270;border-radius:5px 5px 0 0;height:'+(item.count/max*85)+'px';

   const date=make('span','',item.date.slice(5).replace('-','/'));
   date.style.cssText='font-size:11px;color:#64776a;margin-top:7px';

   barArea.append(number,bar);
   col.append(barArea,date);
   chart.append(col);
  }

  table.append(chartTitle,chart);

  const productViews=events.filter(
   e=>e.event_type==='product_view'
   &&dayKey(e.created_at).slice(0,7)===monthKey
  );

  const counts=new Map();

  for(const e of productViews){
   const k=String(e.product_id);
   counts.set(k,(counts.get(k)||0)+1);
  }

  const heading=make('h4','','이번 달 제품별 상세보기 조회 수');
  heading.style.margin='24px 0 8px';

  const total=make('p','analytics-hint',
   '이번 달 전체 제품 조회: '+productViews.length.toLocaleString('ko-KR')+'회'
  );

  const tbl=make('table');
  const thead=make('thead');
  const tr=make('tr');

  tr.append(
   make('th','','제품명'),
   make('th','','조회 수')
  );

  thead.append(tr);
  tbl.append(thead);

  const tbody=make('tbody');

  const rows=products.map(p=>({
   name:p.name_ko||p.name_ja||'제품',
   count:counts.get(String(p.id))||0
  })).sort((a,b)=>b.count-a.count);

  for(const item of rows){
   const row=make('tr');

   row.append(
    make('td','',item.name),
    make('td','',item.count.toLocaleString('ko-KR')+'회')
   );

   tbody.append(row);
  }

  tbl.append(tbody);
  table.append(heading,total,tbl);

 message.textContent=
 '한국 시간 기준으로 집계합니다. 변경 이후 동일 브라우저의 방문 및 동일 제품 조회는 하루 1회만 집계하며 관리자 로그인 상태의 방문은 제외합니다. 월간 통계는 매월 1일부터 새롭게 집계됩니다. 기존 기록은 보존됩니다.';

 }catch(e){
  message.textContent='방문 통계를 불러오지 못했습니다. ('+e.message+')';
 }
}


function productName(p){return p['name_'+lang]||p.name_ko||''}
function productCategory(p){
 const name=String(p.name_ko||p.name_ja||'').toLowerCase();
 if(/육묘|育苗|모종|seedling/.test(name))return 'seed';
 if(/점적|호스|테이프|灌水|ホース|テープ|irrigation/.test(name))return 'water';
 if(/화분|ポット|pot/.test(name))return 'pot';
 return 'other';
}
let catalogueCategory='all';
const categoryDefs=[['all','전체','すべて'],['seed','육묘포트','育苗ポット'],['pot','농업용 화분','農業用ポット'],['water','점적테이프','点滴灌水テープ'],['other','기타 제품','その他']];
const normalizeQuery=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s/g,'');
function updateCategoryPhotos(){
 document.querySelectorAll('[data-photo-id]').forEach(img=>{let p=products.find(p=>String(p.id)===img.dataset.photoId&&photoPaths(p.image_path).length)||products.find(p=>productCategory(p)===img.dataset.photoCategory&&photoPaths(p.image_path).length);const paths=photoPaths(p?.image_path);if(paths.length){img.src=imageUrl(paths[Number(img.dataset.photoIndex)||0]||paths[0]);img.alt=(productName(p)|| (lang==='ko'?'농업용 제품':'農業用製品'))+(lang==='ko'?' 제품 사진':' 製品写真');img.hidden=false}else{img.removeAttribute('src');img.hidden=true}});
}
/* Separate, linkable public screens; preserve catalogue, admin and modal logic. */
const publicScreens=new Set(['home','products','about','contact']);
function screenFromHash(){const screen=location.hash.slice(1);return publicScreens.has(screen)?screen:'home'}
function rememberCatalogue(){if(document.documentElement.dataset.screen==='products')history.replaceState({...history.state,category:catalogueCategory,query:$('productSearch').value},'')}
function setPublicScreen(screen,{push=false,focus=false,restore=false}={}){
 if(!publicScreens.has(screen))screen='home';
 const previous=document.documentElement.dataset.screen;
 if(push&&screen!==previous)history.pushState({screen,category:catalogueCategory,query:$('productSearch').value},'','#'+screen);
 document.documentElement.dataset.screen=screen;
 document.querySelectorAll('#nav a').forEach(a=>{if(a.getAttribute('href')==='#'+screen)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 $('nav').classList.remove('open');$('menuToggle').setAttribute('aria-expanded','false');
 if(screen==='products'){
  if(restore){const s=history.state||{};catalogueCategory=categoryDefs.some(([c])=>c===s.category)?s.category:'all';$('productSearch').value=typeof s.query==='string'?s.query:''}
  applyFilters();rememberCatalogue();
 }else {$('productSearch').value=''}
 if(previous!==screen||push||focus){window.scrollTo({top:0,left:0,behavior:'instant'});if(focus&&screen!=='home')$(screen).focus({preventScroll:true})}
}
function chooseCatalogueCategory(c,navigate=true){catalogueCategory=c;$('productSearch').value='';if(navigate)setPublicScreen('products',{push:true,focus:true});else applyFilters()}
function applyFilters(){
 const q=normalizeQuery($('productSearch').value),cards=[...$('cards').querySelectorAll('.card')],present=new Set(cards.map(el=>el.dataset.category));
 if(cards.length&&catalogueCategory!=='all'&&!present.has(catalogueCategory))catalogueCategory='all';
 $('categoryFilters').replaceChildren(...categoryDefs.filter(([c])=>c==='all'||present.has(c)).map(([c,ko,ja])=>{const b=make('button',c===catalogueCategory?'active':'',lang==='ko'?ko:ja);b.type='button';b.setAttribute('aria-pressed',String(catalogueCategory===c));b.onclick=()=>{catalogueCategory=c;applyFilters();rememberCatalogue()};return b}));
 let count=0;cards.forEach((card,i)=>{const p=products[i];const text=normalizeQuery([p.name_ko,p.name_ja,p.spec_ko,p.spec_ja,p.pot_spec_ko,p.pot_spec_ja,p.description_ko,p.description_ja].join(' '));const ok=(!q||text.includes(q))&&(catalogueCategory==='all'||card.dataset.category===catalogueCategory);card.hidden=!ok;if(ok)count++});
 const cat=categoryDefs.find(c=>c[0]===catalogueCategory)||categoryDefs[0];
 $('categoryHeading').textContent=catalogueCategory==='all'?(q?(lang==='ko'?'검색 결과':'検索結果'):(lang==='ko'?'제품 소개':'製品紹介')):cat[lang==='ko'?1:2];
 $('catalogCount').textContent=(catalogueCategory==='all'&&!q?(lang==='ko'?'전체 ':'すべて '):'')+count+(lang==='ko'?'개 제품':'件の製品');
 $('queryLabel').textContent=q?(lang==='ko'?'검색어: ':'検索: ')+$('productSearch').value:'';
 $('clearSearch').hidden=!q;$('noSearchResults').hidden=count>0||(!products.length&&!q);$('noSearchResults').textContent=lang==='ko'?'검색 결과가 없습니다.':'検索結果がありません。';
 $('productSearch').placeholder=lang==='ko'?'제품명 또는 규격을 검색하세요':'製品名・サイズを検索';
 document.querySelectorAll('.category').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.category===catalogueCategory)));
}
function initCatalogue(){
 document.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>chooseCatalogueCategory(b.dataset.category));
 $('heroLink').onclick=()=>chooseCatalogueCategory('all');
 $('headerSearch').onsubmit=e=>{e.preventDefault();catalogueCategory='all';setPublicScreen('products',{push:true,focus:true})};
 $('productSearch').oninput=()=>{catalogueCategory='all';if(document.documentElement.dataset.screen==='products'){applyFilters();rememberCatalogue()}};
 $('clearSearch').onclick=()=>{$('productSearch').value='';applyFilters();rememberCatalogue()};
 $('menuToggle').onclick=()=>{const open=$('nav').classList.toggle('open');$('menuToggle').setAttribute('aria-expanded',String(open))};
 document.querySelectorAll('a[href="#home"],a[href="#products"],a[href="#about"],a[href="#contact"]').forEach(a=>{if(a.id==='detailContact')return;a.addEventListener('click',e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();const screen=a.getAttribute('href').slice(1);if(screen==='products')chooseCatalogueCategory('all');else setPublicScreen(screen,{push:true,focus:true})})});
 const restoreScreen=()=>setPublicScreen(screenFromHash(),{restore:true});
 window.addEventListener('popstate',restoreScreen);window.addEventListener('hashchange',restoreScreen);
 setPublicScreen(screenFromHash(),{restore:true});
 if(location.hash&&publicScreens.has(location.hash.slice(1)))window.addEventListener('load',()=>window.scrollTo({top:0,left:0,behavior:'instant'}),{once:true});
}
function render(){
 document.documentElement.lang=lang;
 if(window.DAEUN_HERO?.updateAlt)window.DAEUN_HERO.updateAlt();
 document.querySelectorAll('[data-ko]').forEach(e=>{e.innerHTML=e.dataset[lang]});
 updateCompanyPhotoText();
 ['ko','ja'].forEach(l=>{$(l).classList.toggle('active',l===lang);$(l).setAttribute('aria-pressed',String(l===lang))});
 const cards=$('cards');cards.replaceChildren();
 if(!products.length){applyFilters();return}
 for(const p of products){
  const card=make('article','card'),photo=make('div','photo'),paths=photoPaths(p.image_path);
   card.dataset.category=productCategory(p);card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label',productName(p)+' 상세정보');
  if(paths.length){
   const img=make('img');img.src=imageUrl(paths[0]);img.alt=productName(p)||(lang==='ko'?'농업용 제품 사진':'農業用製品写真');img.loading='lazy';
   img.onerror=()=>{photo.replaceChildren(make('span','',lang==='ko'?'사진 준비 중':'写真準備中'))};photo.append(img);
  }else photo.textContent=lang==='ko'?'제품 사진 준비 중':'製品写真 準備中';

const content=make('div','content');
const heading=make('h3');
const productLink=make('a','catalogue-product-link',productName(p));

productLink.href='./products/'+encodeURIComponent(p.id)+'.html';
productLink.style.color='inherit';
productLink.style.textDecoration='none';

productLink.onclick=e=>{
  if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  e.preventDefault();
  e.stopPropagation();
  openDetail(p);
};

heading.append(productLink);
content.append(heading);

const spec=p['spec_'+lang]||p.spec_ko;if(spec)content.append(make('p','spec',(productCategory(p)==='water'?(lang==='ko'?'제품 규격: ':'製品規格：'):(lang==='ko'?'전체 제품 규격: ':'製品全体サイズ：'))+spec));
  const potSpec=p['pot_spec_'+lang]||p.pot_spec_ko;if(potSpec)content.append(make('p','spec',(lang==='ko'?'개별 포트 규격: ':'各ポットサイズ：')+potSpec));
    // 검색용 제품 페이지는 GitHub와 사이트맵에 유지하며, 목록에서는 중복 링크를 숨깁니다.
    card.onclick=e=>{if(e.target.closest('a'))return;openDetail(p)};
   card.onkeydown=e=>{if(e.target.closest('a'))return;if(e.key==='Enter'||e.key===' '){e.preventDefault();openDetail(p)}};
  card.append(photo,content);cards.append(card);
 }
 updateCategoryPhotos();applyFilters();
}
function openDetail(p){
 trackEvent('product_view',p.id);detailReturnFocus=document.activeElement?.closest('.card')||document.activeElement;detailProduct=p;detailIndex=0;
 $('detailModal').hidden=false;renderDetail();$('detailModal').querySelector('.detail-panel').scrollTop=0;$('detailClose').focus({preventScroll:true});
}
function closeDetail(){
 $('detailModal').hidden=true;detailProduct=null;$('detailGallery').replaceChildren();
 if(detailReturnFocus?.isConnected)detailReturnFocus.focus({preventScroll:true});detailReturnFocus=null;
}

/* Catalogue descriptions: only use registered facts and the supplied specification sheets. */
function catalogueDescription(p){
 const existing=String(p['description_'+lang]||p.description_ko||'').trim();
 if(existing)return existing;
 const category=productCategory(p),m=String(p.name_ko||'').match(/(\d+)\s*구/),count=m?.[1];
 if(category==='seed')return lang==='ko'
  ?(count?count+'개의 육묘 공간으로 구성된 딸기 육묘용 포트입니다.':'딸기 육묘용 포트입니다.')
  :(count?count+'穴のイチゴ育苗用ポットです。':'イチゴ育苗用ポットです。');
 if(category==='pot')return lang==='ko'
  ?(count?count+'개의 식재 공간으로 구성된 농업용 화분입니다.':'농업용 화분입니다.')
  :(count?count+'穴の農業用ポットです。':'農業用ポットです。');
 return lang==='ko'?'자세한 제품 정보는 문의해 주세요.':'詳しくはお問い合わせください。';
}
const suppliedDripSheets={
 '7352c408-8f52-402b-ac15-9afb8578ce74.png':[5,'0.8'],
 '227346af-04d5-473a-8365-c9cf6b537370.png':[7,'0.8'],
 'bc2d0014-97db-45e4-a2e5-e515321f22f3.png':[10,'1.0'],
 '45ebbd5c-b046-49e6-8d27-7c8a2be5710e.png':[15,'1.2'],
 '30f9fd0b-240f-4a86-be1a-ef9cef36a3da.png':[20,'1.2']
};
const registeredPhotoNotes={
 '55989842-136d-4c07-82de-5b690b2796a9.jpg':['제품 하단 구조','원뿔형 포트 하단과 격자 형태의 연결부, 하단 구멍 배치를 확인할 수 있습니다.','製品の底面構造','円錐形ポットの底部、格子状の連結部、底面の穴の配置をご確認いただけます。'],
 'd0747945-b63e-47b9-af4f-8af2220dafce.jpg':['하단 추가 사진','개별 포트의 하단 형태와 중앙부 구멍을 여러 사진에서 비교할 수 있습니다.','底面の追加写真','各ポットの底面形状と中央部の穴を別の写真でもご確認いただけます。'],
 'b75694a3-531f-4db4-ad4d-52ed996842bc.png':['32구 포트 하단','32개의 돌출된 포트와 격자형 연결 구조, 하단 구멍의 형태를 확인할 수 있습니다.','32穴ポットの底面','32個のポットと格子状の連結構造、底面の穴の形状をご確認いただけます。'],
 '89d56fb7-e98a-4651-a27e-957faddb6b35.png':['제품 하단 구조','개별 포트의 하단 형태와 구멍 배치를 확인할 수 있습니다.','製品の底面構造','各ポットの底面形状と穴の配置をご確認いただけます。'],
 '667c9fe0-9d68-471e-9cb1-a79b1791bf22.png':['6구 화분 하단','6개 식재 공간의 하단 형태와 구멍 배치를 확인할 수 있습니다.','6穴ポットの底面','6つの植栽部の底面形状と穴の配置をご確認いただけます。'],
 '07e6e25a-0a20-4bf2-b751-9011c42821de.png':['8구 화분 하단','2열로 배열된 8개 화분의 하단과 가장자리 구멍을 확인할 수 있습니다.','8穴ポットの底面','2列に並んだ8個のポットの底面と縁の穴をご確認いただけます。'],
 '5d69e1a1-eff3-42c4-a00a-c92684d2c183.png':['화분 개구부 구조','2열로 배열된 10개 개구부와 격자형 연결 구조를 확인할 수 있습니다.','ポット開口部の構造','2列に並んだ10個の開口部と格子状の連結構造をご確認いただけます。'],
 '5e8124ae-b490-45c9-aab6-1c75d31e8c34.png':['NO.24-3 하단 구조','원뿔형 포트의 하단, 구멍 배치와 격자형 연결부를 확인할 수 있습니다.','NO.24-3の底面構造','円錐形ポットの底部、穴の配置と格子状の連結部をご確認いただけます。'],
 '140b5b7b-054f-4590-bd58-d45c6b5355d2.png':['NO.24-4 하단 구조','포트 하단과 개별 구멍의 배치를 확인할 수 있습니다.','NO.24-4の底面構造','ポットの底面と各穴の配置をご確認いただけます。'],
 '6561f266-121e-4cb3-b480-e396b7d1b7e9.png':['NO.24-5 하단 구조','원뿔형 포트 하단과 포트 사이의 격자 구조를 확인할 수 있습니다.','NO.24-5の底面構造','円錐形ポットの底部とポット間の格子構造をご確認いただけます。']
};
function detailPhotoInfo(p,path,index){
 const file=path.split('/').pop(),sheet=productCategory(p)==='water'?suppliedDripSheets[file]:null;
 if(sheet){const [cm,flow]=sheet;return {sheet:true,title:(lang==='ko'?'칩 간격 ':'チップ間隔 ')+cm+' cm ('+cm*10+' mm)',description:(lang==='ko'?'유량 ':'流量 ')+flow+' L/h · '+(lang==='ko'?'칩 방식(내장형)':'内蔵チップ方式')}}
 const category=productCategory(p),note=registeredPhotoNotes[file];
 if(note)return {sheet:false,title:note[lang==='ko'?0:2],description:note[lang==='ko'?1:3]};
 const title=index===0?(lang==='ko'?'제품 형태 및 구조':'製品の形状・構造'):(lang==='ko'?'추가 제품 사진':'製品の追加写真');
 const spec=p['spec_'+lang]||p.spec_ko,potSpec=p['pot_spec_'+lang]||p.pot_spec_ko;
 const description=index===0&&(category==='seed'||category==='pot')?[spec&&((lang==='ko'?'전체 규격 ':'全体サイズ ')+spec),potSpec&&((lang==='ko'?'개별 포트 규격 ':'各ポットサイズ ')+potSpec)].filter(Boolean).join('\n'):'';
 return {sheet:false,title,description};
}
function renderDetail(refreshGallery=true){
 if(!detailProduct)return;
 const p=detailProduct,paths=photoPaths(p.image_path),photo=$('detailPhoto');photo.replaceChildren();
 $('detailTitle').textContent=productName(p);
 const category=categoryDefs.find(def=>def[0]===productCategory(p));
 $('detailCategoryLabel').textContent=category?category[lang==='ko'?1:2]:'';
 $('detailSpecLabel').textContent=productCategory(p)==='water'?(lang==='ko'?'제품 규격':'製品規格'):(lang==='ko'?'전체 제품 규격':'製品全体サイズ');
 $('detailDescLabel').textContent=lang==='ko'?'제품 설명':'製品説明';
 $('detailSpec').textContent=p['spec_'+lang]||p.spec_ko||(lang==='ko'?'규격은 문의해 주세요.':'規格はお問い合わせください。');
 const potSpec=p['pot_spec_'+lang]||p.pot_spec_ko||'';
 $('detailPotSpecWrap').hidden=!potSpec;
 $('detailPotSpecLabel').textContent=lang==='ko'?'개별 포트 규격':'各ポットサイズ';
 $('detailPotSpec').textContent=potSpec;
 $('detailDesc').textContent=catalogueDescription(p);
 $('detailContact').textContent=lang==='ko'?'제품 문의하기':'製品のお問い合わせ';
  photo.classList.remove('has-thumbnails');
  if(paths.length){
   detailIndex=(detailIndex+paths.length)%paths.length;
   photo.classList.remove('empty');
   const main=make('button','detail-main-image'),img=make('img');
   main.type='button';main.setAttribute('aria-label',lang==='ko'?'선택한 제품 사진 확대':'選択した製品写真を拡大');
   img.src=imageUrl(paths[detailIndex]);img.alt=productName(p)+(lang==='ko'?' 제품 사진 ':' 製品写真 ')+(detailIndex+1);
   img.onerror=()=>{main.disabled=true;main.replaceChildren(make('span','',lang==='ko'?'사진을 불러오지 못했습니다.':'写真を読み込めませんでした。'))};
   main.append(img);main.onclick=()=>openZoom(img.src,img.alt,main);photo.append(main);photo.onclick=null;
   if(paths.length>1){
    photo.classList.add('has-thumbnails');
    const strip=make('div','detail-thumbnails');strip.setAttribute('aria-label',lang==='ko'?'제품 사진 미리보기':'製品写真のサムネイル');
    paths.forEach((path,i)=>{
     const button=make('button','detail-thumbnail'+(i===detailIndex?' is-selected':''));
     button.type='button';button.setAttribute('aria-label',(lang==='ko'?'사진 ':'写真 ')+(i+1));
     button.setAttribute('aria-pressed',String(i===detailIndex));
     const thumb=make('img');thumb.src=imageUrl(path);thumb.alt=productName(p)+(lang==='ko'?' 미리보기 ':' サムネイル ')+(i+1);thumb.loading='lazy';
     button.append(thumb);button.onclick=()=>{detailIndex=i;renderDetail(false);photo.querySelectorAll('.detail-thumbnail')[i]?.focus({preventScroll:true})};strip.append(button);
    });
    photo.append(strip);
   }
  }else{photo.classList.add('empty');photo.textContent=lang==='ko'?'제품 사진 준비 중':'製品写真 準備中';photo.onclick=null}
 $('detailCounter').textContent=paths.length?(detailIndex+1)+' / '+paths.length:'';
 $('detailPrev').disabled=paths.length<2;$('detailNext').disabled=paths.length<2;
 $('detailPrev').setAttribute('aria-label',lang==='ko'?'이전 사진':'前の写真');$('detailNext').setAttribute('aria-label',lang==='ko'?'다음 사진':'次の写真');
 $('detailGallerySection').hidden=paths.length<2;$('detailMore').hidden=paths.length<2;
 if(refreshGallery){
  const gallery=$('detailGallery');gallery.replaceChildren();
  paths.slice(1).forEach((path,i)=>{
   const button=make('button','detail-gallery-image'),img=make('img');
   const info=detailPhotoInfo(p,path,i);
   const figure=make('figure','detail-photo-item'+(info.sheet?' is-spec-sheet':''));
   const caption=make('figcaption','detail-photo-caption');
   caption.append(make('h3','',info.title));
   if(info.description)caption.append(make('p','',info.description));
   const label=productName(p)+' · '+info.title;
   button.type='button';button.setAttribute('aria-label',label+(lang==='ko'?' 확대':' 拡大'));
   img.src=imageUrl(path);img.alt=label;img.loading='lazy';img.decoding='async';
   img.onerror=()=>{button.disabled=true;button.replaceChildren(make('span','',lang==='ko'?'사진을 불러오지 못했습니다.':'写真を読み込めませんでした。'))};
   button.append(img);button.onclick=()=>openZoom(img.src,img.alt,button);
   figure.append(caption,button);gallery.append(figure);
  });
 }
}
function openZoom(src,alt,trigger){zoomReturnFocus=trigger||document.activeElement;$('zoomImage').src=src;$('zoomImage').alt=alt||(lang==='ko'?'제품 사진 크게 보기':'製品写真の拡大表示');$('zoomModal').hidden=false;$('zoomClose').focus()}
function closeZoom(){$('zoomModal').hidden=true;if(zoomReturnFocus?.isConnected)zoomReturnFocus.focus({preventScroll:true});zoomReturnFocus=null}
window.setLang=l=>{lang=l;render();renderContactMethods();if(detailProduct&&!$('detailModal').hidden)renderDetail()};
function saveSession(s){session=s;try{if(s)localStorage.setItem('daeun_session',JSON.stringify(s));else localStorage.removeItem('daeun_session')}catch{}}
async function refreshSession(){if(!session?.refresh_token)return false;
 try{const s=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token}});saveSession(s);return true}catch{saveSession(null);return false}}
async function authenticate(){if(!session)return false;
 if(session.expires_at&&Date.now()/1000>session.expires_at-60){if(!await refreshSession()){isAdmin=false;return false}}
 try{const data=await request('/rest/v1/admin_users?select=user_id&limit=1',{auth:true});isAdmin=Array.isArray(data)&&data.length>0;return isAdmin}
 catch(e){if(await refreshSession()){try{const data=await request('/rest/v1/admin_users?select=user_id&limit=1',{auth:true});isAdmin=data.length>0;return isAdmin}catch{}}isAdmin=false;return false}
}

// 메인 사진은 Supabase hero_slides 테이블에 저장합니다. 테이블 설치 전에는 기본 사진을 표시합니다.
let heroItems=[];
// A dedicated company photo row uses the already-authorized hero_slides storage.
// The reserved path prefix keeps it separate from the public carousel and its editor.
const COMPANY_PHOTO_PREFIX='company-intro-';
const COMPANY_PHOTO_ORDER=900000;
const COMPANY_PHOTO_DEFAULT='./hero-2.webp';
let companyPhotoItem=null,companyPhotoReady=false,companyPhotoBusy=false,companyDraftUrl='';
function isCompanyPhoto(row){return typeof row?.image_path==='string'&&row.image_path.startsWith(COMPANY_PHOTO_PREFIX)}
function companyPhotoUrl(){return companyPhotoItem?imageUrl(companyPhotoItem.image_path):COMPANY_PHOTO_DEFAULT}
function companyPhotoAlt(custom){return lang==='ko'?(custom?'대운산업 회사 소개 사진':'딸기 모종 육묘 모습'):(custom?'大運産業の会社紹介写真':'イチゴ育苗の様子')}
function updateCompanyPhotoText(){
 document.querySelectorAll('[data-company-photo]').forEach(img=>{img.alt=companyPhotoAlt(!!companyPhotoItem&&img.dataset.fallback!=='true')});
 const img=document.querySelector('#about [data-company-photo]');
 $('companyPhotoCaption').textContent=lang==='ko'?(companyPhotoItem&&img?.dataset.fallback!=='true'?'회사 소개 사진':'딸기 육묘 모습'):(companyPhotoItem&&img?.dataset.fallback!=='true'?'会社紹介写真':'イチゴ育苗の様子');
}
function renderCompanyPhoto(){
 const url=companyPhotoUrl();
 document.querySelectorAll('[data-company-photo]').forEach(img=>{
  img.dataset.fallback='false';
  img.onerror=()=>{if(img.getAttribute('src')===COMPANY_PHOTO_DEFAULT)return;img.dataset.fallback='true';img.src=COMPANY_PHOTO_DEFAULT;updateCompanyPhotoText()};
  img.src=url;
 });
 updateCompanyPhotoText();
 if(isAdmin)renderCompanyPhotoAdmin();
}
function renderCompanyPhotoAdmin(){
 const input=$('companyPhotoFile'),preview=$('companyPhotoPreview');
 if(!companyDraftUrl){preview.src=companyPhotoUrl();preview.alt='현재 회사 소개 사진';$('companyPhotoLabel').textContent=companyPhotoItem?'현재 등록된 사진':'현재 기본 사진'}
 $('companyPhotoSave').disabled=companyPhotoBusy||!companyPhotoReady||!input.files.length||!companyDraftUrl;
 $('companyPhotoCancel').disabled=companyPhotoBusy||!input.files.length;
 $('companyPhotoReset').disabled=companyPhotoBusy||!companyPhotoReady||!companyPhotoItem;
 $('companyPhotoRefresh').disabled=companyPhotoBusy;
 input.disabled=companyPhotoBusy||!companyPhotoReady;
}
function clearCompanyPhotoDraft(){
 if(companyDraftUrl){URL.revokeObjectURL(companyDraftUrl);companyDraftUrl=''}
 $('companyPhotoFile').value='';
 renderCompanyPhotoAdmin();
}
function chooseCompanyPhoto(){
 const input=$('companyPhotoFile'),file=input.files[0],out=$('companyPhotoStatus');
 if(companyDraftUrl)URL.revokeObjectURL(companyDraftUrl);
 companyDraftUrl='';
 if(!file){renderCompanyPhotoAdmin();return}
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024||!file.size){
  input.value='';out.textContent='JPG, PNG, WEBP 형식의 5MB 이하 사진을 선택해 주세요.';renderCompanyPhotoAdmin();return
 }
 const url=URL.createObjectURL(file);companyDraftUrl=url;
 const preview=$('companyPhotoPreview');
 preview.src=url;preview.alt='새로 선택한 회사 소개 사진';
 $('companyPhotoLabel').textContent='선택한 사진 미리보기 (저장 전)';
 out.textContent='미리보기를 확인한 후 사진 저장하기를 눌러 주세요.';
 renderCompanyPhotoAdmin();
}
async function loadCompanyPhotoAdmin(){
 if(!isAdmin)return;
 clearCompanyPhotoDraft();$('companyPhotoStatus').textContent='현재 사진을 불러오는 중입니다…';
 const ok=await loadHeroSlides();
 $('companyPhotoStatus').textContent=ok?'새 사진을 선택하여 저장할 수 있습니다.':'사진 정보를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.';
 renderCompanyPhotoAdmin();
}
async function saveCompanyPhoto(e){
 e.preventDefault();
 if(!isAdmin||companyPhotoBusy||!companyPhotoReady||!companyDraftUrl)return;
 const file=$('companyPhotoFile').files[0];if(!file)return;
 companyPhotoBusy=true;renderCompanyPhotoAdmin();
 const out=$('companyPhotoStatus');out.textContent='사진을 저장하는 중입니다…';
 const previous=companyPhotoItem;let newPath='';
 try{
  if(!await authenticate())throw Error('관리자 로그인이 필요합니다. 다시 로그인해 주세요.');
  newPath=await uploadImage(file,COMPANY_PHOTO_PREFIX);
  const rows=await request(previous?'/rest/v1/hero_slides?id=eq.'+encodeURIComponent(previous.id):'/rest/v1/hero_slides',{
   method:previous?'PATCH':'POST',auth:true,body:previous?{image_path:newPath}:{image_path:newPath,sort_order:COMPANY_PHOTO_ORDER},headers:{Prefer:'return=representation'}});
  const saved=Array.isArray(rows)?rows.find(row=>row.image_path===newPath):null;
  if(!saved)throw Error('저장 결과를 확인하지 못했습니다.');
  companyPhotoItem=saved;clearCompanyPhotoDraft();renderCompanyPhoto();
  if(previous&&previous.image_path!==newPath)await removeImage(previous.image_path);
  out.textContent='저장했습니다. 홈페이지와 회사 소개에 반영되었습니다.';
 }catch(err){
  // A failed response may still mean a successful write. Confirm the saved row before cleanup.
  const checked=newPath?await loadHeroSlides():false;
  if(checked&&companyPhotoItem?.image_path===newPath){clearCompanyPhotoDraft();out.textContent='저장되었습니다. 홈페이지에 반영되었습니다.'}
  else{if(checked&&newPath)await removeImage(newPath);out.textContent='저장하지 못했습니다: '+err.message}
 }finally{companyPhotoBusy=false;renderCompanyPhotoAdmin()}
}
async function resetCompanyPhoto(){
 if(!isAdmin||companyPhotoBusy||!companyPhotoReady||!companyPhotoItem)return;
 if(!confirm('기본 사진으로 되돌릴까요? 현재 등록한 회사 소개 사진은 제거됩니다.'))return;
 companyPhotoBusy=true;renderCompanyPhotoAdmin();const old=companyPhotoItem,out=$('companyPhotoStatus');out.textContent='기본 사진으로 복원하는 중입니다…';
 try{
  if(!await authenticate())throw Error('관리자 로그인이 필요합니다. 다시 로그인해 주세요.');
  const removed=await request('/rest/v1/hero_slides?id=eq.'+encodeURIComponent(old.id),{method:'DELETE',auth:true,headers:{Prefer:'return=representation'}});
  if(!Array.isArray(removed)||!removed.some(row=>String(row.id)===String(old.id)))throw Error('복원 결과를 확인하지 못했습니다.');
  companyPhotoItem=null;clearCompanyPhotoDraft();renderCompanyPhoto();await removeImage(old.image_path);
  out.textContent='기본 사진으로 복원했습니다.';
 }catch(err){await loadHeroSlides();out.textContent='복원 상태를 확인해 주세요: '+err.message}
 finally{companyPhotoBusy=false;renderCompanyPhotoAdmin()}
}
async function loadHeroSlides(){
 if(!configured)return false;
 try{
  const data=await request('/rest/v1/hero_slides?select=id,image_path,sort_order&order=sort_order.asc,id.asc');
  if(!Array.isArray(data))throw Error('사진 목록을 불러오지 못했습니다.');
  companyPhotoItem=data.find(isCompanyPhoto)||null;
  heroItems=data.filter(row=>!isCompanyPhoto(row));
  companyPhotoReady=true;
  if(window.DAEUN_HERO)window.DAEUN_HERO.render(heroItems.length?heroItems.map(p=>imageUrl(p.image_path)):['./hero-1.webp','./hero-2.webp','./hero-3.webp']);
  renderCompanyPhoto();
  if(isAdmin)renderHeroAdmin();
  return true;
 }catch(e){
  companyPhotoReady=false;if(isAdmin){$('heroAdminStatus').textContent='사진 목록을 불러오지 못했습니다. ('+e.message+')';renderCompanyPhotoAdmin()}else console.debug('메인 사진 기본값 사용:',e.message);
  return false;
 }
}
function renderHeroAdmin(){
 const root=$('heroAdminList');if(!root)return;root.replaceChildren();
 if(!heroItems.length){root.append(make('p','hint','등록된 관리자 사진이 없으면 기본 사진 3장이 표시됩니다.'));return}
 heroItems.forEach((p,i)=>{
  const row=make('div','hero-admin-item'),img=make('img');img.src=imageUrl(p.image_path);img.alt='메인 사진 '+(i+1);
  row.append(img,make('span','',String(i+1)+'번째 사진'));
  const actions=make('div','actions');
  for(const [label,action,disabled] of [['↑',()=>moveHero(i,-1),i===0],['↓',()=>moveHero(i,1),i===heroItems.length-1],['교체',()=>replaceHero(p),false],['삭제',()=>deleteHero(p),false]]){
   const b=make('button','',label);b.type='button';b.disabled=disabled;b.onclick=action;actions.append(b)
  }
  row.append(actions);root.append(row)
 });
}
async function heroTask(fn){
 const statusEl=$('heroAdminStatus'),add=$('heroAdd');add.disabled=true;statusEl.textContent='처리 중입니다...';
 try{
  if(!isAdmin)throw Error('관리자 로그인이 필요합니다.');
  if(session?.expires_at&&Date.now()/1000>session.expires_at-60&&!await refreshSession())throw Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
  await fn();statusEl.textContent='저장되었습니다. 홈페이지를 새로고침하면 변경된 사진을 확인할 수 있습니다.';await loadHeroSlides();
 }catch(e){statusEl.textContent='작업 실패: '+e.message}finally{add.disabled=false}
}
async function addHero(){
 const input=$('heroFile'),files=[...input.files];
 if(!files.length)return $('heroAdminStatus').textContent='먼저 사진을 선택해 주세요.';
 if(heroItems.length+files.length>6)return $('heroAdminStatus').textContent='메인 사진은 최대 6장까지 등록할 수 있습니다.';
 await heroTask(async()=>{
  const uploaded=[];
  try{
   for(const file of files)uploaded.push(await uploadImage(file));
   const rows=uploaded.map((path,i)=>({image_path:path,sort_order:heroItems.length+i}));
   await request('/rest/v1/hero_slides',{method:'POST',auth:true,body:rows,headers:{Prefer:'return=minimal'}});
   input.value='';
  }catch(e){for(const path of uploaded)await removeImage(path);throw e}
 });
}
async function replaceHero(item){
 const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png,image/webp';
 input.onchange=()=>{const file=input.files[0];if(!file)return;heroTask(async()=>{
  const path=await uploadImage(file);
  try{await request('/rest/v1/hero_slides?id=eq.'+encodeURIComponent(item.id),{method:'PATCH',auth:true,body:{image_path:path}})}catch(e){await removeImage(path);throw e}
  await removeImage(item.image_path);
 })};input.click();
}
async function deleteHero(item){
 if(!confirm('이 메인 사진을 삭제할까요?'))return;
 await heroTask(async()=>{
  await request('/rest/v1/hero_slides?id=eq.'+encodeURIComponent(item.id),{method:'DELETE',auth:true});
  await removeImage(item.image_path);
  // 모두 삭제한 경우에는 기본 사진 3장으로 돌아갑니다.
  if(heroItems.length===1&&window.DAEUN_HERO)window.DAEUN_HERO.render(['./hero-1.webp','./hero-2.webp','./hero-3.webp']);
 });
}
async function moveHero(i,delta){
 const j=i+delta;if(j<0||j>=heroItems.length)return;
 await heroTask(async()=>{
  // 순서 값이 겹치지 않도록 임시 큰 숫자로 이동합니다.
  const first=heroItems[i],second=heroItems[j],a=first.sort_order,b=second.sort_order;
  await request('/rest/v1/hero_slides?id=eq.'+encodeURIComponent(first.id),{method:'PATCH',auth:true,body:{sort_order:100000+i}});
  await request('/rest/v1/hero_slides?id=eq.'+encodeURIComponent(second.id),{method:'PATCH',auth:true,body:{sort_order:a}});
  await request('/rest/v1/hero_slides?id=eq.'+encodeURIComponent(first.id),{method:'PATCH',auth:true,body:{sort_order:b}});
 });
}
let adminPage='products',editDirty=false;
function allowLeaveEditor(){return adminPage!=='edit'||!editDirty||confirm('저장하지 않은 변경 사항이 있습니다. 이동하시겠습니까?')}
function showAdminPage(page,force=false){
 if(!isAdmin)return false;
 if(!force&&page!==adminPage&&!allowLeaveEditor())return false;
 if(page!=='edit'){editDirty=false;$('productForm').hidden=true}
 adminPage=page;
 document.querySelectorAll('[data-admin-view]').forEach(el=>el.hidden=el.dataset.adminView!==page);
 document.querySelectorAll('[data-admin-page]').forEach(el=>{const active=el.dataset.adminPage===page;el.classList.toggle('active',active);el.setAttribute('aria-current',active?'page':'false')});
 $('adminMain').scrollTop=0;
 if(page==='analytics')loadAnalytics();
 if(page==='hero')loadHeroSlides();
 if(page==='company')loadCompanyPhotoAdmin();
 if(page==='contact')loadContactAdmin();
 if(page==='inquiries')loadInquiryAdmin();
 if(page==='products')renderAdmin();
 if(page==='order')renderOrderManager();
 return true;
}
function showManage(){ $('loginArea').hidden=isAdmin;$('manageArea').hidden=!isAdmin;if(isAdmin){showAdminPage('products',true)} }
function openAdminShell(){$('adminModal').hidden=false;document.querySelectorAll('.site-header,main,footer').forEach(el=>el.inert=true);$('adminClose').focus()}
function closeAdmin(){if(!allowLeaveEditor())return;$('inquiryAdminList').replaceChildren();editDirty=false;$('adminModal').hidden=true;document.querySelectorAll('.site-header,main,footer').forEach(el=>el.inert=false);$('adminOpen').focus()}
function filterAdmin(){const q=$('adminProductSearch').value.trim().toLowerCase().replace(/\s/g,'');let visible=0;for(const row of $('adminList').children){const ok=String(row.dataset.search||'').toLowerCase().replace(/\s/g,'').includes(q);row.hidden=!ok;if(ok)visible++}$('adminProductCount').textContent=visible+'개 제품';$('adminEmpty').hidden=visible>0}
async function signIn(email,password){const s=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});saveSession(s);if(!await authenticate()){saveSession(null);throw Error('이 계정은 관리자 권한이 없습니다. Supabase의 admin_users 등록을 확인하세요.')}}
function renderAdmin(){
 renderOrderManager();
 const root=$('adminList');root.replaceChildren();
 for(const p of products){const row=make('div','admin-row'),paths=photoPaths(p.image_path);row.dataset.search=[p.name_ko,p.name_ja,p.spec_ko,p.spec_ja].join(' ');
  if(paths.length){const img=make('img');img.src=imageUrl(paths[0]);img.alt='';img.style.objectFit='contain';row.append(img)}else row.append(make('span','admin-no-photo','사진 없음'));
  row.append(make('span','row-title',p.name_ko));const edit=make('button','','수정'),del=make('button','','삭제');edit.type='button';del.type='button';
  edit.addEventListener('click',()=>editProduct(p));del.addEventListener('click',()=>deleteProduct(p));row.append(edit,del);root.append(row)}
 filterAdmin();
}
// Batch order editor: only the Save button writes to Supabase.
let orderDraft=null;
let orderSaving=false;
function renderOrderManager(){
 const root=$('orderManagerList');if(!root)return;
 if(!orderDraft||orderDraft.length!==products.length||orderDraft.some(id=>!products.some(p=>String(p.id)===id))){orderDraft=products.map(p=>String(p.id));}
 root.replaceChildren();
 orderDraft.forEach((id,i)=>{
  const p=products.find(x=>String(x.id)===id);if(!p)return;
  const row=make('div','order-manager-row'),num=make('span','order-manager-number',String(i+1)),name=make('span','order-manager-title',p.name_ko),actions=make('div','order-manager-actions');
  const up=make('button','','↑'),down=make('button','','↓');up.type=down.type='button';up.title='위로 이동';down.title='아래로 이동';up.disabled=orderSaving||i===0;down.disabled=orderSaving||i===orderDraft.length-1;
  up.onclick=()=>moveOrder(i,-1);down.onclick=()=>moveOrder(i,1);actions.append(up,down);row.append(num,name,actions);root.append(row);
 });
 const dirty=orderDraft.some((id,i)=>id!==String(products[i]?.id));
 $('orderSave').disabled=orderSaving||!dirty;$('orderReset').disabled=orderSaving||!dirty;
 if(!dirty&&!orderSaving)$('orderStatus').textContent='현재 홈페이지 표시 순서와 동일합니다.';
}
function moveOrder(i,d){if(orderSaving)return;const j=i+d;if(j<0||j>=orderDraft.length)return;[orderDraft[i],orderDraft[j]]=[orderDraft[j],orderDraft[i]];$('orderStatus').textContent='순서가 변경되었습니다. 아직 저장되지 않았습니다.';renderOrderManager()}
function resetOrder(){if(orderSaving)return;orderDraft=products.map(p=>String(p.id));renderOrderManager()}
async function saveOrder(){
 if(!isAdmin||orderSaving||!orderDraft)return;
 const desired=[...orderDraft];if(desired.length!==products.length||desired.some(id=>!products.some(p=>String(p.id)===id)))return $('orderStatus').textContent='제품 목록이 변경되었습니다. 새로고침 후 다시 시도해 주세요.';
 orderSaving=true;renderOrderManager();$('orderStatus').textContent='순서를 저장하고 있습니다. 창을 닫지 마세요...';
 try{
  if(session?.expires_at&&Date.now()/1000>session.expires_at-60&&!await refreshSession())throw Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
  // Use a temporary unique high range so existing sort values cannot conflict.
  const high=Math.max(100000,...products.map(p=>Number(p.sort_order)||0))+desired.length+10;
  for(let i=0;i<desired.length;i++)await request('/rest/v1/products?id=eq.'+encodeURIComponent(desired[i]),{method:'PATCH',auth:true,body:{sort_order:high+i}});
  for(let i=0;i<desired.length;i++)await request('/rest/v1/products?id=eq.'+encodeURIComponent(desired[i]),{method:'PATCH',auth:true,body:{sort_order:i+1}});
  $('orderStatus').textContent='저장되었습니다. 홈페이지의 제품 순서도 변경되었습니다.';
  await loadProducts();
 }catch(e){$('orderStatus').textContent='저장 중 오류: '+e.message+' 일부 순서만 반영되었을 수 있습니다. 새로고침 후 확인해 주세요.';await loadProducts().catch(()=>{});}
 finally{orderSaving=false;renderOrderManager()}
}
function renderGalleryEditor(){
 const root=$('galleryList');root.replaceChildren();
 editingPhotos.forEach((path,i)=>{
  const item=make('div','gallery-item'),img=make('img');img.src=imageUrl(path);img.alt='제품 사진 '+(i+1);item.append(img);
  item.append(make('small','',i===0?'대표 사진':'사진 '+(i+1)));
  const actions=make('div','gallery-actions');
  const left=make('button','','←'),right=make('button','','→'),remove=make('button','','삭제');
  left.type=right.type=remove.type='button';left.disabled=i===0;right.disabled=i===editingPhotos.length-1;
  left.onclick=()=>{[editingPhotos[i-1],editingPhotos[i]]=[editingPhotos[i],editingPhotos[i-1]];editDirty=true;renderGalleryEditor()};
  right.onclick=()=>{[editingPhotos[i+1],editingPhotos[i]]=[editingPhotos[i],editingPhotos[i+1]];editDirty=true;renderGalleryEditor()};
  remove.onclick=()=>{editingPhotos.splice(i,1);editDirty=true;renderGalleryEditor()};
  actions.append(left,right);item.append(actions,remove);root.append(item);
 });
}
function editProduct(p){
 if(!allowLeaveEditor())return;editDirty=false;showAdminPage('edit',true);
 $('productForm').hidden=false;$('formTitle').textContent=p?'제품 수정':'새 제품 등록';
 for(const [id,field] of Object.entries({productId:'id',nameKo:'name_ko',nameJa:'name_ja',specKo:'spec_ko',specJa:'spec_ja',potSpecKo:'pot_spec_ko',potSpecJa:'pot_spec_ja',descKo:'description_ko',descJa:'description_ja',sortOrder:'sort_order'}))$(id).value=p?(p[field]??''):id==='sortOrder'?String(products.length):'';
 editingPhotos=p?photoPaths(p.image_path).slice():[];renderGalleryEditor();
 $('imageFile').value='';$('imagePreview').hidden=true;
 $('adminMain').scrollTop=0;
}
async function uploadImage(file,prefix=''){if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('JPG, PNG, WEBP 사진만 업로드할 수 있습니다.');if(file.size>5*1024*1024)throw Error('사진 크기는 5MB 이하로 선택해 주세요.');
 const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type],path=prefix+crypto.randomUUID()+'.'+ext;
 const res=await fetch(base+'/storage/v1/object/product-images/'+path,{method:'POST',headers:{...getAuthHeaders(true),'Content-Type':file.type,'x-upsert':'false'},body:file});
 if(!res.ok){let e={};try{e=await res.json()}catch{}throw Error(e.message||'사진 업로드에 실패했습니다. 저장소 정책을 확인하세요.')};return path}
async function removeImage(path){if(!path)return;try{await request('/storage/v1/object/product-images',{method:'DELETE',auth:true,body:{prefixes:[path]}})}catch(e){console.warn('이전 사진 정리 실패:',e)}}
async function saveProduct(ev){
 ev.preventDefault();if(!isAdmin)return;const btn=$('saveProduct');btn.disabled=true;status('저장 중입니다...');const uploaded=[];
 try{
  if(session?.expires_at&&Date.now()/1000>session.expires_at-60&&!await refreshSession())throw Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
  const id=$('productId').value,old=products.find(p=>String(p.id)===id),files=Array.from($('imageFile').files);
  if(!['nameKo','nameJa'].every(field=>$(field).value.trim()))throw Error('한국어·일본어 제품명을 모두 입력해 주세요.');
  if(editingPhotos.length+files.length>20)throw Error('사진은 제품당 최대 20장까지 등록할 수 있습니다.');
  for(const file of files){uploaded.push(await uploadImage(file))}
  const nextPaths=[...editingPhotos,...uploaded];
  const obj={name_ko:$('nameKo').value.trim(),name_ja:$('nameJa').value.trim(),spec_ko:$('specKo').value.trim(),spec_ja:$('specJa').value.trim(),pot_spec_ko:$('potSpecKo').value.trim(),pot_spec_ja:$('potSpecJa').value.trim(),description_ko:$('descKo').value.trim(),description_ja:$('descJa').value.trim(),sort_order:Number($('sortOrder').value),image_path:encodePhotoPaths(nextPaths)};
  await request('/rest/v1/products'+(id?'?id=eq.'+encodeURIComponent(id):''),{method:id?'PATCH':'POST',auth:true,body:id?obj:[obj],headers:{Prefer:'return=minimal'}});
  const oldPaths=old?photoPaths(old.image_path):[];
  for(const path of oldPaths){if(!nextPaths.includes(path))await removeImage(path)}
  editDirty=false;$('productForm').hidden=true;status('제품 정보가 저장되었습니다.');await loadProducts();showAdminPage('products',true);
 }catch(e){for(const path of uploaded)await removeImage(path);status('저장 실패: '+e.message)}finally{btn.disabled=false}
}
async function deleteProduct(p){
 if(!confirm('정말 "'+p.name_ko+'" 제품을 삭제할까요?'))return;
 try{
  if(session?.expires_at&&Date.now()/1000>session.expires_at-60&&!await refreshSession())throw Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
  await request('/rest/v1/products?id=eq.'+encodeURIComponent(p.id),{method:'DELETE',auth:true});
  for(const path of photoPaths(p.image_path))await removeImage(path);
  status('제품이 삭제되었습니다.');await loadProducts();
 }catch(e){status('삭제 실패: '+e.message)}
}

/* Customer links and private online inquiries. */
let contactSettings=null,contactSupportsLine=false,selectedInquiryProduct='',inquiryReturnFocus=null,contactRequestVersion=0;
function validContactUrl(value,kind){
 const raw=String(value||'').trim();if(!raw||raw.length>500)return '';
 try{const u=new URL(raw),hosts={kakao:['pf.kakao.com'],line:['lin.ee','line.me','page.line.me'],band:['band.us','www.band.us']}[kind]||[];
 return u.protocol==='https:'&&hosts.includes(u.hostname)&&!u.username&&!u.password&&!u.port&&u.pathname.length>1?u.href:''}catch{return ''}
}
function onlineIsEnabled(){return Boolean(contactSettings?.online_enabled&&String(contactSettings.notice_ko||'').trim()&&String(contactSettings.notice_ja||'').trim())}
function renderContactMethods(){
 for(const [id,enabled] of [['contactOnline',onlineIsEnabled()],['contactKakao',!!validContactUrl(contactSettings?.kakao_url,'kakao')],['contactLine',!!validContactUrl(contactSettings?.line_url,'line')],['contactBand',!!validContactUrl(contactSettings?.band_url,'band')]]){$(id).disabled=!enabled;$(id+'State').hidden=enabled}
 const parent=$('contactOnline').parentElement;
 const order=lang==='ja'?['contactOnline','contactLine','contactKakao','contactBand']:['contactOnline','contactKakao','contactLine','contactBand'];
 if(Array.from(parent.children).map(el=>el.id).join(',')!==order.join(','))order.forEach(id=>parent.append($(id)));
}
async function loadContactSettings(){
 const version=++contactRequestVersion;
 if(!configured){contactSettings=null;contactSupportsLine=false;renderContactMethods();return false}
 const baseColumns='kakao_url,band_url,online_enabled,notice_ko,notice_ja';
 let rows=null,supportsLine=false;
 try{rows=await request('/rest/v1/contact_settings?select='+baseColumns+',line_url&id=eq.1',{cache:'no-store'});supportsLine=true}
 catch{
  // Existing installations may not yet have the LINE column. Keep all previous inquiry channels available.
  try{rows=await request('/rest/v1/contact_settings?select='+baseColumns+'&id=eq.1',{cache:'no-store'})}catch{}
 }
 if(version!==contactRequestVersion)return !!contactSettings;
 contactSettings=Array.isArray(rows)?rows[0]||null:null;contactSupportsLine=!!contactSettings&&supportsLine;
 renderContactMethods();return !!contactSettings;
}
function openContactLink(kind){const url=validContactUrl(contactSettings?.[kind+'_url'],kind);if(url)window.open(url,'_blank','noopener,noreferrer')}
function openOnlineInquiry(){
 if(!onlineIsEnabled())return;
 inquiryReturnFocus=document.activeElement;
 const select=$('inquiryProduct');select.replaceChildren(new Option(lang==='ko'?'선택하지 않음':'選択なし',''));
 for(const p of products)select.append(new Option(productName(p),String(p.id)));
 if([...select.options].some(o=>o.value===selectedInquiryProduct))select.value=selectedInquiryProduct;
 $('inquiryNotice').textContent=lang==='ko'?contactSettings.notice_ko:contactSettings.notice_ja;
 $('inquiryStatus').textContent='';$('inquiryModal').hidden=false;$('inquiryName').focus();
}
function closeOnlineInquiry(){
 $('inquiryModal').hidden=true;if(inquiryReturnFocus?.isConnected)inquiryReturnFocus.focus({preventScroll:true});inquiryReturnFocus=null;
}
async function submitOnlineInquiry(e){
 e.preventDefault();if(!onlineIsEnabled())return;
 const form=$('inquiryForm'),btn=$('inquirySubmit'),out=$('inquiryStatus');if(btn.disabled||!form.reportValidity())return;
 const name=$('inquiryName').value.trim(),phone=$('inquiryPhone').value.trim(),message=$('inquiryMessage').value.trim(),digits=phone.replace(/\D/g,'');
 if(!name||!message||!/^\+?[0-9() .-]+$/.test(phone)||digits.length<7||digits.length>20){out.textContent=lang==='ko'?'성함, 연락처 및 문의 내용을 다시 확인해 주세요.':'氏名、連絡先、内容をご確認ください。';return}
 if($('inquiryTrap').value){out.textContent=lang==='ko'?'접수하지 못했습니다. 전화로 문의해 주세요.':'送信できません。お電話でお問い合わせください。';return}
 btn.disabled=true;out.textContent=lang==='ko'?'접수 중입니다…':'送信中…';
 try{
  const sel=$('inquiryProduct'),product=sel.value?sel.options[sel.selectedIndex].text:'';
  const confirmed=await request('/rest/v1/rpc/submit_contact_inquiry',{method:'POST',body:{p_name:name,p_phone:phone,p_product:product,p_message:message,p_consent:$('inquiryConsent').checked,p_locale:lang,p_trap:$('inquiryTrap').value}});
  if(confirmed!==true)throw Error('Not accepted');
  form.reset();selectedInquiryProduct='';out.textContent=lang==='ko'?'문의가 정상적으로 접수되었습니다. 확인 후 연락드리겠습니다.':'お問い合わせを受け付けました。確認後ご連絡いたします。';
 }catch{out.textContent=lang==='ko'?'접수하지 못했습니다. 잠시 후 다시 시도하거나 전화로 문의해 주세요.':'送信できませんでした。時間をおいて再試行するか、お電話ください。'}
 finally{btn.disabled=false}
}
async function loadContactAdmin(){
 if(!isAdmin)return;const out=$('contactAdminStatus'),save=$('contactSave');save.disabled=true;$('lineUrl').disabled=true;$('lineSetupHint').hidden=true;out.textContent='문의 설정을 불러오는 중입니다…';
 if(!await authenticate()){out.textContent='다시 로그인해 주세요.';return}
 if(!await loadContactSettings()){out.textContent='문의 관리용 데이터베이스가 아직 연결되지 않았습니다. contact-setup.sql을 Supabase SQL Editor에서 한 번 실행한 후 새로고침해 주세요.';return}
 if(!isAdmin)return;
 $('kakaoUrl').value=contactSettings.kakao_url||'';$('bandUrl').value=contactSettings.band_url||'';
 $('lineUrl').value=contactSettings.line_url||'';$('lineUrl').disabled=!contactSupportsLine;$('lineSetupHint').hidden=contactSupportsLine;
 $('onlineEnabled').checked=!!contactSettings.online_enabled;$('noticeKo').value=contactSettings.notice_ko||'';$('noticeJa').value=contactSettings.notice_ja||'';
 save.disabled=false;out.textContent='주소를 비워 두면 고객 화면에서 준비 중으로 표시됩니다.';
}
async function saveContactSettings(e){
 e.preventDefault();if(!isAdmin||!contactSettings)return;const out=$('contactAdminStatus'),btn=$('contactSave');if(btn.disabled)return;
 const kakaoRaw=$('kakaoUrl').value.trim(),bandRaw=$('bandUrl').value.trim(),lineRaw=contactSupportsLine?$('lineUrl').value.trim():'',kakao=validContactUrl(kakaoRaw,'kakao'),band=validContactUrl(bandRaw,'band'),line=validContactUrl(lineRaw,'line');
 if((kakaoRaw&&!kakao)||(bandRaw&&!band)||(lineRaw&&!line)){out.textContent='카카오톡(pf.kakao.com), LINE(lin.ee 또는 line.me), 밴드(band.us)의 올바른 https 상담 주소를 입력해 주세요.';return}
 const enable=$('onlineEnabled').checked,ko=$('noticeKo').value.trim(),ja=$('noticeJa').value.trim();
 if(enable&&(!ko||!ja)){out.textContent='온라인 문의를 활성화하려면 한국어와 일본어 개인정보 수집·이용 안내를 모두 작성해 주세요.';return}
 btn.disabled=true;out.textContent='저장 중…';
 try{if(!await authenticate())throw Error('다시 로그인해 주세요.');
 const rows=await request('/rest/v1/contact_settings?id=eq.1',{method:'PATCH',auth:true,headers:{Prefer:'return=representation'},body:{kakao_url:kakao,band_url:band,...(contactSupportsLine?{line_url:line}:{}),online_enabled:enable,notice_ko:ko,notice_ja:ja}});
 if(!Array.isArray(rows)||rows.length!==1)throw Error('저장 권한을 확인해 주세요.');
 if(!await loadContactSettings())throw Error('저장 확인을 위해 새로고침해 주세요.');out.textContent='저장했습니다. 홈페이지에 반영되었습니다.'}
 catch(err){out.textContent='저장 실패: '+err.message}finally{btn.disabled=false}
}
async function loadInquiryAdmin(){
 const out=$('inquiryAdminStatus'),list=$('inquiryAdminList');list.replaceChildren();if(!isAdmin)return;out.textContent='불러오는 중…';
 try{
 if(!await authenticate())throw Error('다시 로그인해 주세요.');
 const rows=await request('/rest/v1/contact_inquiries?select=id,created_at,customer_name,customer_phone,product_name,message,status,locale&order=created_at.desc&limit=100',{auth:true,cache:'no-store'});
 if(!isAdmin||$('adminModal').hidden)return;if(!Array.isArray(rows))throw Error('문의 정보를 불러오지 못했습니다.');
 out.textContent=rows.length?rows.length+'건의 문의':'접수된 문의가 없습니다.';
 for(const row of rows){
  const card=make('article','inquiry-admin-card'),head=make('div','inquiry-admin-head'),title=make('strong','',row.customer_name),date=make('span','hint',new Date(row.created_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}));
  head.append(title,date);card.append(head,make('p','',row.customer_phone),make('p','hint',row.product_name||'제품 선택 없음'),make('p','inquiry-admin-message',row.message));
  const actions=make('div','toolbar'),state=make('select');state.setAttribute('aria-label','상담 상태');state.append(new Option('답변 대기','new'),new Option('상담 완료','done'));state.value=row.status;
  const save=make('button','','상태 저장');save.type='button';save.onclick=async()=>{save.disabled=true;try{if(!await authenticate())throw Error('다시 로그인해 주세요.');const result=await request('/rest/v1/contact_inquiries?id=eq.'+encodeURIComponent(row.id),{method:'PATCH',auth:true,body:{status:state.value},headers:{Prefer:'return=representation'}});if(!result?.length)throw Error('저장 권한을 확인해 주세요.');out.textContent='상담 상태를 저장했습니다.'}catch(err){out.textContent='저장 실패: '+err.message}finally{save.disabled=false}};
  const del=make('button','','문의 삭제');del.type='button';del.onclick=async()=>{if(!confirm('이 문의와 연락처를 영구 삭제할까요?'))return;del.disabled=true;try{if(!await authenticate())throw Error('다시 로그인해 주세요.');await request('/rest/v1/contact_inquiries?id=eq.'+encodeURIComponent(row.id),{method:'DELETE',auth:true});await loadInquiryAdmin()}catch(err){out.textContent='삭제 실패: '+err.message;del.disabled=false}};
  actions.append(state,save,del);card.append(actions);list.append(card);
 }
 }catch(err){out.textContent='문의 관리용 데이터베이스를 연결한 후 사용하세요. ('+err.message+')'}
}

let phoneReturnFocus=null;
function showPhoneInquiry(e){
 e?.preventDefault();phoneReturnFocus=document.activeElement;
 const ja=lang==='ja';
 $('phoneModalTitle').textContent=ja?'製品・お取引のお問い合わせ':'제품 및 거래 문의';
 $('phoneModalDesc').textContent=ja?'製品については下記の電話番号までお問い合わせください。':'제품에 관한 문의는 아래 번호로 연락해 주세요.';
 $('phoneDisplay').textContent=ja?'+82-10-3823-6637':'010-3823-6637';
 $('phoneCall').href='tel:+821038236637';
 $('phoneCopy').textContent=ja?'電話番号をコピー':'전화번호 복사';
 $('phoneCall').textContent=ja?'電話する':'전화하기';
 $('phoneAddressLabel').textContent=ja?'会社所在地':'회사 주소';
 $('phoneAddress').textContent=ja?'韓国 慶尚北道 漆谷郡 北三邑 漆谷大路274':'경상북도 칠곡군 북삼읍 칠곡대로 274';
 $('phoneClose').textContent=ja?'閉じる ×':'닫기 ×';
 $('phoneCopyStatus').textContent='';
 $('phoneModal').hidden=false;$('phoneCopy').focus();
}
function closePhoneInquiry(){$('phoneModal').hidden=true;$('phoneDisplay').textContent='';$('phoneCall').removeAttribute('href');if(phoneReturnFocus?.isConnected)phoneReturnFocus.focus({preventScroll:true});phoneReturnFocus=null}
function init(){ $('ko').onclick=()=>setLang('ko');$('ja').onclick=()=>setLang('ja');
 $('contactPhone').onclick=showPhoneInquiry;
 $('detailContact').onclick=e=>{e.preventDefault();selectedInquiryProduct=detailProduct?String(detailProduct.id):'';closeDetail();setPublicScreen('contact',{push:true});$('contactPhone').focus({preventScroll:true})};
 $('contactOnline').onclick=openOnlineInquiry;
 $('contactKakao').onclick=()=>openContactLink('kakao');
 $('contactLine').onclick=()=>openContactLink('line');
 $('contactBand').onclick=()=>openContactLink('band');
 $('inquiryClose').onclick=closeOnlineInquiry;
 $('inquiryModal').onclick=e=>{if(e.target===$('inquiryModal'))closeOnlineInquiry()};
 $('inquiryForm').onsubmit=submitOnlineInquiry;
 $('contactSettingsForm').onsubmit=saveContactSettings;
 $('contactRefresh').onclick=loadContactAdmin;
 $('inquiryRefresh').onclick=loadInquiryAdmin;
 initCatalogue();
 $('phoneClose').onclick=closePhoneInquiry;
 $('phoneModal').addEventListener('click',e=>{if(e.target===$('phoneModal'))closePhoneInquiry()});
 $('phoneCopy').onclick=async()=>{
  const number=$('phoneDisplay').textContent;
  try{await navigator.clipboard.writeText(number);$('phoneCopyStatus').textContent=lang==='ja'?'電話番号をコピーしました。':'전화번호를 복사했어요.'}
  catch{const temp=document.createElement('textarea');temp.value=number;temp.style.position='fixed';temp.style.opacity='0';document.body.appendChild(temp);temp.select();const ok=document.execCommand('copy');temp.remove();$('phoneCopyStatus').textContent=ok?(lang==='ja'?'電話番号をコピーしました。':'전화번호를 복사했어요.'):(lang==='ja'?'上の番号を選択してコピーしてください。':'위 전화번호를 선택해 복사해 주세요.')}
 };
 $('adminOpen').onclick=async()=>{openAdminShell();status(configured?'':'config.js에 Supabase 연결 정보를 먼저 입력해 주세요.');if(session){await authenticate();showManage()}};
 $('adminClose').onclick=closeAdmin;
 $('adminModal').addEventListener('click',e=>{if(e.target===$('adminModal'))closeAdmin()});
 $('detailClose').onclick=closeDetail;
 $('detailModal').onclick=e=>{if(e.target===$('detailModal'))closeDetail()};
 $('detailMore').onclick=()=>{$('detailGallerySection').scrollIntoView({block:'start',behavior:'auto'})};
 $('detailPrev').onclick=()=>{detailIndex--;renderDetail(false)};
 $('detailNext').onclick=()=>{detailIndex++;renderDetail(false)};
 $('zoomClose').onclick=closeZoom;
 $('zoomModal').onclick=e=>{if(e.target===$('zoomModal'))closeZoom()};
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('inquiryModal').hidden){closeOnlineInquiry();return}
  if(e.key==='Escape'&&!$('phoneModal').hidden){closePhoneInquiry();return}
  if(e.key==='Escape'){if(!$('zoomModal').hidden)closeZoom();else if(!$('detailModal').hidden)closeDetail();else if(!$('adminModal').hidden)closeAdmin()}
  if(!$('detailModal').hidden&&$('zoomModal').hidden&&e.key==='ArrowLeft'){$('detailPrev').click()}
  if(!$('detailModal').hidden&&$('zoomModal').hidden&&e.key==='ArrowRight'){$('detailNext').click()}
 });
 $('loginForm').onsubmit=async e=>{e.preventDefault();if(!configured)return status('서버 연결 설정을 먼저 완료해 주세요.');status('로그인 확인 중...');try{await signIn($('email').value.trim(),$('password').value);$('password').value='';status('관리자로 로그인했습니다.');showManage()}catch(err){status('로그인 실패: '+err.message)}};
 $('logout').onclick=async()=>{$('inquiryAdminList').replaceChildren();try{if(session)await request('/auth/v1/logout',{method:'POST',auth:true})}catch{}saveSession(null);isAdmin=false;showManage();status('로그아웃했습니다.')};
 $('refreshAnalytics').onclick=loadAnalytics;
 $('heroAdd').onclick=addHero; $('heroRefresh').onclick=loadHeroSlides;
 $('companyPhotoFile').onchange=chooseCompanyPhoto;
 $('companyPhotoForm').onsubmit=saveCompanyPhoto;
 $('companyPhotoCancel').onclick=()=>{clearCompanyPhotoDraft();$('companyPhotoStatus').textContent='사진 선택을 취소했습니다.'};
 $('companyPhotoRefresh').onclick=loadCompanyPhotoAdmin;
 $('companyPhotoReset').onclick=resetCompanyPhoto;
 $('orderSave').onclick=saveOrder; $('orderReset').onclick=resetOrder;
 $('newProduct').onclick=()=>editProduct(null);$('cancelEdit').onclick=()=>showAdminPage('products');$('productForm').onsubmit=saveProduct;
 document.querySelectorAll('[data-admin-page]').forEach(b=>b.onclick=()=>b.dataset.adminPage==='edit'?editProduct(null):showAdminPage(b.dataset.adminPage));
 $('adminProductSearch').oninput=filterAdmin;$('productForm').addEventListener('input',()=>{editDirty=true});
 $('imageFile').onchange=()=>{editDirty=true;const files=Array.from($('imageFile').files);status(files.length?files.length+'장의 사진을 선택했습니다. 저장하면 기존 사진 뒤에 추가됩니다.':'');$('imagePreview').hidden=true};
 $('resetPassword').onclick=async()=>{const email=$('email').value.trim();if(!email)return status('먼저 관리자 이메일을 입력해 주세요.');try{await request('/auth/v1/recover',{method:'POST',body:{email}});status('등록된 이메일이라면 비밀번호 재설정 메일이 발송됩니다.')}catch(e){status('재설정 요청 실패: '+e.message)}};
 $('changePassword').onclick=async()=>{const password=prompt('새 비밀번호를 입력하세요 (12자 이상 권장).');if(password===null)return;if(password.length<12)return status('12자 이상의 비밀번호를 입력해 주세요.');try{if(session?.expires_at&&Date.now()/1000>session.expires_at-60&&!await refreshSession())throw Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');await request('/auth/v1/user',{method:'PUT',auth:true,body:{password}});status('비밀번호가 변경되었습니다.')}catch(e){status('비밀번호 변경 실패: '+e.message)}};
 try{session=JSON.parse(localStorage.getItem('daeun_session')||'null')}catch{};
 loadProducts();
 loadHeroSlides();
 loadContactSettings();
 trackEvent('page_view');
}
init();

