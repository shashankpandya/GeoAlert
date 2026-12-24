/** Inline CSS and script for the Crisis Mode document. Kept small: the whole page must stay under 100 KB. */

export const CSS = `
:root{--bg:#f6f5f1;--card:#fff;--fg:#0f1c24;--mu:#46565e;--bd:#8a857a;--ac:#0b4f63;--x:#881337;--v:#7c2d12;--m:#713f12;--n:#14532d;--u:#334155;--wbg:#fffbeb}
[data-theme=dark]{--bg:#071318;--card:#0d1f27;--fg:#eef5f7;--mu:#b7c7ce;--bd:#56727e;--ac:#67d3ea;--x:#fda4af;--v:#fdba74;--m:#fcd34d;--n:#86efac;--u:#cbd5e1;--wbg:#231b0b}
[data-contrast=high]{--bg:#fff;--card:#fff;--fg:#000;--mu:#000;--bd:#000;--ac:#00324a}
[data-contrast=high][data-theme=dark]{--bg:#000;--card:#000;--fg:#fff;--mu:#fff;--bd:#fff;--ac:#9ff}
*{box-sizing:border-box;margin:0;padding:0}
html{font-size:calc(100% * var(--ts,1));scroll-padding-top:5rem}
body{background:var(--bg);color:var(--fg);font:1rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
a{color:var(--ac)}
a:focus-visible,button:focus-visible,summary:focus-visible,input:focus-visible{outline:3px solid var(--ac);outline-offset:2px}
.skip{position:absolute;left:-999em}.skip:focus{position:static;display:block;padding:.5rem}
nav,main,.hot,footer{max-width:56rem;margin:0 auto;padding:.5rem 1rem}
nav ul,.hot ul,.row{display:flex;flex-wrap:wrap;gap:.5rem;list-style:none;align-items:center}
nav a,.hot a,button,summary{display:inline-block;min-height:2.75rem;padding:.5rem .75rem;border:1px solid var(--bd);border-radius:6px;cursor:pointer}
nav a[aria-current]{background:var(--fg);color:var(--bg)}
button{font:inherit;background:var(--card);color:var(--fg)}
button[aria-pressed=true]{background:var(--fg);color:var(--bg)}
.hot{background:var(--card);border-bottom:3px solid var(--x)}
.hot a{font-weight:800;color:var(--x);text-decoration:none}
@media(min-height:500px) and (min-width:600px){.hot{position:sticky;top:0;z-index:2}}
h1{font-size:1.6rem;line-height:1.2;margin:.5rem 0}h2{font-size:1.2rem;margin:1.25rem 0 .5rem}h3{font-size:1.05rem;line-height:1.3}
.warn{background:var(--wbg);border:2px solid var(--m);border-radius:6px;padding:.75rem;margin:.75rem 0}
ol.l{list-style:none}
.c{background:var(--card);border:1px solid var(--bd);border-left:.4rem solid var(--u);border-radius:6px;padding:.75rem;margin:.6rem 0}
.c p{margin-top:.35rem}.c.in{outline:3px solid var(--x)}
.sx{border-left-color:var(--x)}.sv{border-left-color:var(--v)}.sm{border-left-color:var(--m)}.sn{border-left-color:var(--n)}
.sx b.sev{color:var(--x)}.sv b.sev{color:var(--v)}.sm b.sev{color:var(--m)}.sn b.sev{color:var(--n)}.su b.sev{color:var(--u)}
svg.i{width:.8em;height:.8em;fill:currentColor;margin-right:.3em}
.do{border:2px solid var(--ac);border-radius:6px;padding:.5rem;margin-top:.5rem;white-space:pre-line}
.pre{white-space:pre-line}
.community{border:2px dashed var(--bd);border-radius:8px;padding:0 .75rem .75rem;margin-top:1.5rem}
.community .c{border-style:dashed}
.s{color:var(--mu);font-size:.9rem}
.js-only{display:none}.js .js-only{display:revert}.js .row.js-only{display:flex}
[hidden]{display:none!important}
[data-motion=reduce] *{animation:none!important;transition:none!important;scroll-behavior:auto!important}
@media print{nav,.js-only,.skip{display:none!important}.hot{position:static}}
`;

/** Runs before first paint so saved display choices never flash. */
export const BOOT = `var h=document.documentElement;h.classList.add('js');try{var t=localStorage.getItem('ga-theme');h.setAttribute('data-theme',t||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));var p=JSON.parse(localStorage.getItem('geoalert-a11y-prefs')||'{}');if(p.textScale)h.style.setProperty('--ts',p.textScale/100);if(p.highContrast)h.setAttribute('data-contrast','high');if(p.reducedMotion)h.setAttribute('data-motion','reduce')}catch(e){}`;

/** Location is matched here, in the page. It is never put in a URL, request or cookie. */
export const SCRIPT = String.raw`(function(){
var d=document,h=d.documentElement,B=d.body,$=function(i){return d.getElementById(i)};
function el(t,x,c){var e=d.createElement(t);if(x)e.textContent=x;if(c)e.className=c;return e}

/* times in the viewer's zone, always with UTC */
var tz;try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone}catch(e){}tz=tz||'UTC';
function clock(t,z){var o={timeZone:z,hourCycle:'h23',hour:'2-digit',minute:'2-digit',day:'numeric',month:'short',timeZoneName:'short'};var s=new Intl.DateTimeFormat('en-GB',o).format(t);return /Kolkata|Calcutta/.test(z)?s.replace('GMT+5:30','IST'):s}
function age(t){var m=Math.round((Date.now()-t)/6e4),a=Math.abs(m),s=a<60?a+'m':a<2880?Math.floor(a/60)+'h':Math.floor(a/1440)+'d';return m===0?'just now':m>0?s+' ago':'in '+s}
function timing(sent,exp){var t=Date.parse(exp||sent);if(!t)return 'time unknown';var verb=!exp?'Issued':t<=Date.now()?'Expired':'Expires';return age(Date.parse(sent))+' · '+verb+' '+clock(t,tz)+(tz==='UTC'?'':' / '+clock(t,'UTC'))}
function times(){d.querySelectorAll('time[data-s]').forEach(function(n){n.textContent=timing(n.getAttribute('data-s'),n.getAttribute('data-e'))})}
times();setInterval(times,6e4);

/* display choices */
var K='geoalert-a11y-prefs',P;try{P=JSON.parse(localStorage.getItem(K))}catch(e){}
P=Object.assign({highContrast:false,textScale:100,screenReaderOptimized:false,reducedMotion:false},P||{});
function apply(){h.style.setProperty('--ts',P.textScale/100);P.highContrast?h.setAttribute('data-contrast','high'):h.removeAttribute('data-contrast');P.reducedMotion?h.setAttribute('data-motion','reduce'):h.removeAttribute('data-motion');
d.querySelectorAll('[data-ts]').forEach(function(b){b.setAttribute('aria-pressed',String(+b.getAttribute('data-ts')===P.textScale))});$('hc').checked=!!P.highContrast;$('rm').checked=!!P.reducedMotion;$('dk').checked=h.getAttribute('data-theme')==='dark'}
function store(){try{localStorage.setItem(K,JSON.stringify(P))}catch(e){}apply()}
d.querySelectorAll('[data-ts]').forEach(function(b){b.onclick=function(){P.textScale=+b.getAttribute('data-ts');store()}});
$('hc').onchange=function(){P.highContrast=this.checked;store()};
$('rm').onchange=function(){P.reducedMotion=this.checked;store()};
$('dk').onchange=function(){var t=this.checked?'dark':'light';h.setAttribute('data-theme',t);try{localStorage.setItem('ga-theme',t)}catch(e){}};
apply();
d.addEventListener('keydown',function(e){var m=$('disp');if(e.key==='Escape'&&m.open){m.open=false;m.querySelector('summary').focus()}});

/* on-device storage */
function db(){return new Promise(function(ok,no){var r=indexedDB.open('geoalert-offline',2);r.onupgradeneeded=function(){['saved','prefs'].forEach(function(s){if(!r.result.objectStoreNames.contains(s))r.result.createObjectStore(s,{keyPath:'key'})})};r.onsuccess=function(){ok(r.result)};r.onerror=function(){no(r.error)}})}
function run(s,mode,fn){return db().then(function(x){return new Promise(function(ok,no){var t=x.transaction(s,mode),q=fn(t.objectStore(s));t.oncomplete=function(){x.close();ok(q.result)};t.onerror=t.onabort=function(){x.close();no(t.error)}})})}

/* location */
function inRing(x,y,r){var c=false;for(var i=0,j=r.length-1;i<r.length;j=i++){var a=r[i],b=r[j];if(a[1]>y!==b[1]>y&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])c=!c}return c}
function seg(x,y,a,b){var k=Math.cos(y*Math.PI/180),ax=(a[0]-x)*k,ay=a[1]-y,dx=(b[0]-x)*k-ax,dy=b[1]-y-ay,t=dx||dy?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy))):0;return Math.hypot(ax+t*dx,ay+t*dy)*111.195}
function dist(g,x,y){if(typeof g[0]==='number')return seg(x,y,g,g);var best=1e9;for(var i=0;i<g.length;i++){var p=g[i];if(inRing(x,y,p[0])&&!p.slice(1).some(function(o){return inRing(x,y,o)}))return 0;p.forEach(function(r){for(var j=1;j<r.length;j++)best=Math.min(best,seg(x,y,r[j-1],r[j]))})}return best}
function check(pos){var out=$('near'),hit=[],near=[],n=0;out.textContent='';
d.querySelectorAll('li.c[data-g]').forEach(function(li){n++;li.classList.remove('in');var k=dist(JSON.parse(li.getAttribute('data-g')),pos.lon,pos.lat);if(k===0){hit.push([li,0]);li.classList.add('in')}else if(k<=75)near.push([li,k])});
near.sort(function(a,b){return a[1]-b[1]});
var box=el('div',0,'warn');
box.appendChild(el('strong',hit.length?'You appear to be inside '+hit.length+' listed alert area(s).':near.length?'No listed alert area covers you, but '+near.length+' are within 75 km.':'No listed alert with a mapped area is within 75 km of you.'));
var ul=el('ul');hit.concat(near).slice(0,10).forEach(function(x){var li=el('li'),a=el('a',x[0].getAttribute('data-n')+(x[1]?' (about '+Math.round(x[1])+' km)':' (covers your location)'+(x[0].hasAttribute('data-a')?', general area':'')));a.href='#'+x[0].id;li.appendChild(a);ul.appendChild(li)});box.appendChild(ul);
box.appendChild(el('p','Checked '+n+' mapped entries on this page. Entries without a map shape, and any not listed here, are not checked. This is not a guarantee of safety.','s'));
out.appendChild(box);$('forget').hidden=false}
$('loc').onclick=function(){var out=$('near');if(!navigator.geolocation){out.textContent='This browser has no location support.';return}out.textContent='Finding your location…';
navigator.geolocation.getCurrentPosition(function(p){var v={lat:Math.round(p.coords.latitude*100)/100,lon:Math.round(p.coords.longitude*100)/100};check(v);run('prefs','readwrite',function(s){return s.put({key:'location',lat:v.lat,lon:v.lon})}).catch(function(){})},function(e){out.textContent=e.code===1?'Location permission was denied. Read the area names in the list below.':'Could not get your location. Read the area names in the list below.'},{enableHighAccuracy:false,timeout:10000,maximumAge:3e5})};
$('forget').onclick=function(){var b=this;run('prefs','readwrite',function(s){return s.delete('location')}).catch(function(){}).then(function(){$('near').textContent='Location removed from this device.';b.hidden=true;d.querySelectorAll('li.in').forEach(function(l){l.classList.remove('in')})})};
run('prefs','readonly',function(s){return s.get('location')}).then(function(v){if(v)check(v)}).catch(function(){});

/* saved alerts */
function urgent(a){return a.authority==='official'&&(a.severity==='Extreme'||a.urgency==='Immediate'||[a.info].concat(a.otherInfo||[]).some(function(i){return(i.response||[]).indexOf('Evacuate')>-1||/\bevacuat/i.test(i.instruction||'')}))}
function live(a){return a.msgType!=='Cancel'&&!(a.expires&&Date.parse(a.expires)<=Date.now())}
function showSaved(){return run('saved','readonly',function(s){return s.get('alerts')}).then(function(v){var out=$('saved');out.textContent='';if(!v||!v.alerts.length){out.textContent='Nothing is saved on this device yet.';return}
out.appendChild(el('h2','Saved on this device ('+v.alerts.length+')'));out.appendChild(el('p','Saved '+age(Date.parse(v.savedAt))+'. These may be out of date.','warn'));
var ol=el('ol',0,'l');var all=v.alerts.filter(live);all.filter(urgent).concat(all.filter(function(a){return !urgent(a)}).slice(0,100)).forEach(function(a){var li=el('li',0,'c');li.appendChild(el('h3',a.info.event));
li.appendChild(el('p',(a.severity==='Unknown'?'Unrated':a.severity)+' · '+(a.authority==='community'?'Community report, unverified':a.authority==='official'?'Official':'Observed event')+' · '+a.sender,'s'));
li.appendChild(el('p',a.info.headline));if(a.info.instruction)li.appendChild(el('p',a.info.instruction,'do'));li.appendChild(el('p',a.area.areaDesc,'s'));li.appendChild(el('p',timing(a.sent,a.expires),'s'));ol.appendChild(li)});out.appendChild(ol)}).catch(function(){$('saved').textContent='This browser is blocking on-device storage.'})}
$('save').onclick=function(){var m=$('msg');m.textContent='Saving…';fetch('/api/alerts'+(B.getAttribute('data-region')?'?region=india':'')).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){
var list=j.alerts.filter(live);if(!list.length){m.textContent='Nothing to save: nothing current was received.';return}
var at=Math.max.apply(null,list.map(function(a){return Date.parse(a.fetchedAt)||0}))||Date.now();return run('saved','readwrite',function(s){return s.put({key:'alerts',alerts:list,savedAt:new Date(at).toISOString()})}).then(function(){m.textContent='Saved '+list.length+' alerts on this device (data from '+age(at)+').'})}).catch(function(){m.textContent='Could not save. Check your connection and storage settings.'})};
$('view').onclick=showSaved;

/* staleness */
var made=Date.parse(B.getAttribute('data-made'));
function stale(){var off=navigator.onLine===false,old=Date.now()-made>3e5,b=$('old');b.hidden=!(off||old);if(!b.hidden)$('oldt').textContent=(off?'You are offline. ':'')+'This copy was made '+age(made)+' and may be out of date.'}
stale();addEventListener('online',stale);addEventListener('offline',function(){stale();showSaved()});if(navigator.onLine===false)showSaved();
setInterval(function(){stale();if(navigator.onLine!==false&&!d.hidden&&scrollY<50&&!d.querySelector('details[open]')&&(!d.activeElement||d.activeElement===B))location.reload()},12e4);
})();`;
