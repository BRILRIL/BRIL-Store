const bg=new Audio;bg.loop=true;
let session=load('session',null),sound=load('sound',true),fav=load('fav',{});
function music(){const h=location.hash.slice(1)||'home',g=games.find(g=>'g'+g.id===h),v=$('video');
 const src=h==='home'?'/home-music':g&&g.music?'/files/'+g.music:'';
 if(bg.dataset.src!==src){bg.pause();bg.dataset.src=src;if(src)bg.src=src}
 if(!src||!sound||document.hidden||(v&&!v.paused&&!v.ended))bg.pause();else{if(bg.error)bg.load();bg.play().catch(()=>{})}}
for(const e of ['play','pause','ended','click'])document.addEventListener(e,music,true);
async function call(u,method='GET',b){const r=await fetch('/api/'+u,{method,body:b,headers:session?{Authorization:'Bearer '+session.token}:{}});const d=await r.json();
 if(!r.ok){if(r.status===401&&session&&u!=='signin'){session=null;save('session',null)}throw Error(d.error)}return d}
const ava=f=>`<img src="${f?'/files/'+esc(f):'/icon.svg'}" alt="" style="width:48px;height:48px;border-radius:50%;object-fit:cover;vertical-align:middle">`;
function extra(){const h=location.hash.slice(1),a=$('#app'),box=document.createElement('div');
 const act=f=>async()=>{try{await f()}catch(e){box.querySelector('.err').textContent=e.message}};
 if(h==='profile'){a.innerHTML='';a.append(box);
  if(!session){box.innerHTML='<h1>Аккаунт</h1><input id="un" placeholder="Имя" maxlength="20"> <input id="pw" type="password" placeholder="Пароль"><p><button id="in" class="main">Войти</button> <button id="reg">Создать аккаунт</button></p><p class="err"></p>';
   for(const [id,u] of [['#in','signin'],['#reg','register']])$(id).onclick=act(async()=>{session=await call(u,'POST',JSON.stringify({name:$('#un').value,password:$('#pw').value}));save('session',session);render()})}
  else{box.innerHTML=`<h1>${ava(session.user.avatar)} ${esc(session.user.name)}</h1><label>Сменить аватарку: <input type="file" id="av" accept="image/png,image/jpeg,image/webp"></label><p><button id="out">Выйти</button></p><p class="err"></p>`;
   $('#av').onchange=act(async()=>{const f=$('#av').files[0];session.user=await call('avatar?name='+encodeURIComponent(f.name),'PUT',f);save('session',session);render()});
   $('#out').onclick=()=>{session=null;save('session',null);render()}}
  box.insertAdjacentHTML('beforeend',`<button id="snd">Музыка: ${sound?'включена':'выключена'}</button>`);
  $('#snd').onclick=()=>{sound=!sound;save('sound',sound);render();music()};return}
 if(h==='library')a.insertAdjacentHTML('beforeend',row('Избранное',games.filter(g=>fav[g.id])));
 const g=games.find(g=>'g'+g.id===h);if(!g)return;a.append(box);
 box.innerHTML=`<p><button id="fav">${fav[g.id]?'♥ В избранном':'♡ В избранное'}</button></p><h2 id="avg">Отзывы</h2>${session?'<select id="st"><option value="5">★★★★★</option><option value="4">★★★★</option><option value="3">★★★</option><option value="2">★★</option><option value="1">★</option></select> <textarea id="tx" maxlength="500" placeholder="Ваш отзыв" style="width:100%;font:inherit;background:#231b48;color:inherit;border-radius:12px;padding:12px"></textarea><button id="snd" class="main">Отправить</button>':'<p><a class="btn" href="#profile">Войдите, чтобы оставить отзыв</a></p>'}<p class="err"></p><div id="rv"></div>`;
 $('#fav').onclick=()=>{fav[g.id]=!fav[g.id];save('fav',fav);render()};
 const show=l=>{if(!box.isConnected)return;box.querySelector('#avg').textContent=l.length?`Отзывы: ★ ${(l.reduce((s,x)=>s+x.stars,0)/l.length).toFixed(1)} (${l.length})`:'Отзывов пока нет';
  box.querySelector('#rv').innerHTML=l.map(x=>`<p>${ava(x.avatar)} <b>${esc(x.name)}</b> ${'★'.repeat(x.stars)}<br>${esc(x.text)}</p>`).join('')};
 act(async()=>show(await call('reviews/'+g.id)))();
 if(session)box.querySelector('#snd').onclick=act(async()=>show(await call('reviews/'+g.id,'POST',JSON.stringify({stars:$('#st').value,text:$('#tx').value}))))}
const base=render;render=()=>{base();extra()};
onhashchange=()=>{scrollTo(0,0);render();const g=games.find(g=>'#g'+g.id===location.hash),v=$('video');if(v&&!g.music)v.play().catch(()=>{});music()};
document.onvisibilitychange=()=>{music();document.hidden||sync()};
render();music();
