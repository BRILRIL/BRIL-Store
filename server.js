const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {DatabaseSync}=require('node:sqlite');
const {pipeline}=require('stream/promises');
const E=process.env, PASS=E.ADMIN_PASSWORD||'', ADMIN='/'+(E.ADMIN_PATH||'bril-control');
if(PASS.length<10){console.error('Задайте ADMIN_PASSWORD (минимум 10 символов)');process.exit(1)}
const SECRET=E.SECRET||crypto.randomBytes(32).toString('hex');
const DATA=path.resolve(E.DATA_DIR||path.join(__dirname,'data')), UP=path.join(DATA,'files'), PUB=path.join(__dirname,'public');
fs.mkdirSync(UP,{recursive:true});
const db=new DatabaseSync(path.join(DATA,'bril.db'));
db.exec(`CREATE TABLE IF NOT EXISTS games(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,description TEXT DEFAULT '',category TEXT DEFAULT 'Другое',version TEXT DEFAULT '1.0',notes TEXT DEFAULT '',featured INTEGER DEFAULT 0,published INTEGER DEFAULT 0,cover TEXT,video TEXT,apk TEXT,apk_size INTEGER DEFAULT 0,shots TEXT DEFAULT '[]',downloads INTEGER DEFAULT 0,updated INTEGER)`);
try{db.exec('ALTER TABLE games ADD COLUMN soon INTEGER DEFAULT 0')}catch{}
try{db.exec('ALTER TABLE games ADD COLUMN music TEXT')}catch{}
const TYPES={'.js':'text/javascript; charset=utf-8','.mp3':'audio/mpeg','.m4a':'audio/mp4','.ogg':'audio/ogg','.wav':'audio/wav','.html':'text/html; charset=utf-8','.json':'application/manifest+json','.svg':'image/svg+xml','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.mp4':'video/mp4','.webm':'video/webm','.apk':'application/vnd.android.package-archive'};
const KINDS={music:[['.mp3','.m4a','.ogg','.wav'],30],cover:[['.jpg','.jpeg','.png','.webp'],10],shot:[['.jpg','.jpeg','.png','.webp'],10],video:[['.mp4','.webm'],300],apk:[['.apk'],2048]};
const hash=s=>crypto.createHash('sha256').update(s).digest();
const sign=x=>crypto.createHmac('sha256',SECRET).update(x).digest('hex');
const authed=q=>{const [x,s]=(q.headers.authorization||'').replace('Bearer ','').split('.');return !!s&&+x>Date.now()&&s.length===64&&crypto.timingSafeEqual(Buffer.from(s),Buffer.from(sign(x)).subarray(0,64))};
const view=g=>g&&{...g,shots:JSON.parse(g.shots)};
const get=id=>view(db.prepare('SELECT * FROM games WHERE id=?').get(id));
const drop=f=>f&&fs.rm(path.join(UP,path.basename(f)),{force:true},()=>{});
const send=(r,code,body)=>{r.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});r.end(JSON.stringify(body))};
const fail=(c,m)=>Object.assign(new Error(m),{code:c});
async function body(q){let s='';for await(const c of q){s+=c;if(s.length>1e5)throw fail(413,'Слишком большой запрос')}try{return JSON.parse(s||'{}')}catch{throw fail(400,'Неверный JSON')}}
function file(q,r,p,extra={}){
  let st;try{st=fs.statSync(p);if(!st.isFile())throw 0}catch{return send(r,404,{error:'Не найдено'})}
  const h={'Content-Type':TYPES[path.extname(p)]||'application/octet-stream','Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff',...extra};
  let start=0,end=st.size-1,code=200;const m=/^bytes=(\d+)-(\d*)$/.exec(q.headers.range||'');
  if(m){start=+m[1];if(m[2])end=Math.min(+m[2],end);if(start>end){r.writeHead(416);return r.end()}code=206;h['Content-Range']=`bytes ${start}-${end}/${st.size}`}
  h['Content-Length']=Math.max(0,end-start+1);r.writeHead(code,h);
  if(q.method==='HEAD'||!st.size)return r.end();
  pipeline(fs.createReadStream(p,{start,end}),r).catch(()=>{});
}
let fails=0,since=Date.now();
const homeSong=()=>fs.readdirSync(UP).find(f=>f.startsWith('home-music.'));
const users=require('./users')({db,UP,DATA,send,fail,body,drop});
async function api(q,r,url){
  if(await users(q,r,url))return;
  const p=url.pathname,M=q.method;let m;
  if(p==='/api/games'&&M==='GET')return send(r,200,db.prepare('SELECT * FROM games WHERE published=1 ORDER BY updated DESC').all().map(view));
  if((m=/^\/api\/download\/(\d+)$/.exec(p))){const g=get(m[1]);if(!g||!g.published||g.soon||!g.apk)throw fail(404,'Файл недоступен');
    if(M==='GET'&&!q.headers.range)db.prepare('UPDATE games SET downloads=downloads+1 WHERE id=?').run(g.id);
    return file(q,r,path.join(UP,g.apk),{'Content-Disposition':`attachment; filename="bril-${g.id}-${g.version.replace(/[^\w.-]/g,'_')}.apk"`})}
  if(p==='/api/admin/login'&&M==='POST'){
    if(Date.now()-since>9e5){fails=0;since=Date.now()}
    if(fails>=10)throw fail(429,'Много попыток, подождите 15 минут');
    const {password}=await body(q);
    if(!crypto.timingSafeEqual(hash(String(password)),hash(PASS))){fails++;throw fail(401,'Неверный пароль')}
    const x=String(Date.now()+432e5);return send(r,200,{token:x+'.'+sign(x)})}
  if(!p.startsWith('/api/admin/'))throw fail(404,'Не найдено');
  if(!authed(q))throw fail(401,'Войдите заново');
  if(p==='/api/admin/home'&&M==='DELETE'){drop(homeSong());return send(r,200,{ok:true})}
  if(p==='/api/admin/home'&&M==='PUT'){
    const ext=path.extname(url.searchParams.get('name')||'').toLowerCase();if(!KINDS.music[0].includes(ext))throw fail(400,'Нужен файл mp3, m4a, ogg или wav');
    const tmp=path.join(UP,'upload-'+crypto.randomUUID());let size=0;
    try{await pipeline(q,async function*(src){for await(const c of src){size+=c.length;if(size>30*1048576)throw fail(413,'Лимит 30 МБ');yield c}},fs.createWriteStream(tmp));if(!size)throw fail(400,'Пустой файл')}catch(e){drop(tmp);throw e}
    const old=homeSong();if(old)fs.rmSync(path.join(UP,old),{force:true});fs.renameSync(tmp,path.join(UP,'home-music'+ext));return send(r,200,{ok:true})}
  if(p==='/api/admin/games'&&M==='GET')return send(r,200,db.prepare('SELECT * FROM games ORDER BY updated DESC').all().map(view));
  if((m=/^\/api\/admin\/reviews\/(\d+)(?:\/(\d+))?$/.exec(p))){if(M==='DELETE'&&m[2])db.prepare('DELETE FROM reviews WHERE game=? AND user=?').run(m[1],m[2]);return send(r,200,db.prepare('SELECT r.user,r.text,r.stars,u.name FROM reviews r JOIN users u ON u.id=r.user WHERE game=?').all(m[1]))}
  if(!(m=/^\/api\/admin\/games(?:\/(\d+))?(?:\/(cover|shot|video|apk|music))?$/.exec(p)))throw fail(404,'Не найдено');
  let [,id,kind]=m;const old=id&&get(id);if(id&&!old)throw fail(404,'Игра не найдена');
  if(kind&&M==='PUT'){
    const ext=path.extname(url.searchParams.get('name')||'').toLowerCase(),[exts,mb]=KINDS[kind];
    if(!old||!exts.includes(ext))throw fail(400,'Нужен файл: '+exts.join(', '));
    const name=crypto.randomUUID()+ext,dest=path.join(UP,name);let size=0;
    try{await pipeline(q,async function*(src){for await(const c of src){size+=c.length;if(size>mb*1048576)throw fail(413,`Лимит ${mb} МБ`);yield c}},fs.createWriteStream(dest));
      if(!size)throw fail(400,'Пустой файл');
      if(kind==='apk'){const fd=fs.openSync(dest,'r'),b=Buffer.alloc(2);fs.readSync(fd,b,0,2,0);fs.closeSync(fd);if(b.toString()!=='PK')throw fail(400,'Это не APK')}
    }catch(e){drop(name);throw e}
    const cur=get(id);if(!cur){drop(name);throw fail(404,'Игра удалена')}
    if(kind==='shot')db.prepare('UPDATE games SET shots=?,updated=? WHERE id=?').run(JSON.stringify([...cur.shots,name]),Date.now(),id);
    else{db.prepare(`UPDATE games SET ${kind}=?,updated=? WHERE id=?`).run(name,Date.now(),id);drop(cur[kind]);
      if(kind==='apk')db.prepare('UPDATE games SET apk_size=? WHERE id=?').run(size,id)}
    return send(r,200,get(id))}
  if(kind==='shot'&&M==='DELETE'){old.shots.forEach(drop);db.prepare("UPDATE games SET shots='[]' WHERE id=?").run(id);return send(r,200,get(id))}
  if(kind==='music'&&M==='DELETE'){drop(old.music);db.prepare('UPDATE games SET music=NULL,updated=? WHERE id=?').run(Date.now(),id);return send(r,200,get(id))}
  if(!kind&&(M==='POST'&&!id||M==='PATCH'&&id)){
    const b={...(old||{}),...await body(q)};const t=String(b.title||'').trim();if(!t)throw fail(400,'Введите название');
    if(b.published&&!b.soon&&!old?.apk)throw fail(400,'Перед публикацией загрузите APK');
    const v=[t,String(b.description||''),String(b.category||'Другое'),String(b.version||'1.0'),String(b.notes||''),b.featured?1:0,b.published?1:0,b.soon?1:0,Date.now()];
    if(id)db.prepare('UPDATE games SET title=?,description=?,category=?,version=?,notes=?,featured=?,published=?,soon=?,updated=? WHERE id=?').run(...v,id);
    else id=db.prepare('INSERT INTO games(title,description,category,version,notes,featured,published,soon,updated) VALUES(?,?,?,?,?,?,?,?,?)').run(...v).lastInsertRowid;
    return send(r,200,get(id))}
  if(!kind&&M==='DELETE'&&id){[old.cover,old.music,old.video,old.apk,...old.shots].forEach(drop);db.prepare('DELETE FROM games WHERE id=?').run(id);db.prepare('DELETE FROM reviews WHERE game=?').run(id);return send(r,200,{ok:true})}
  throw fail(405,'Метод не поддерживается');
}
const server=http.createServer(async(q,r)=>{
  try{const url=new URL(q.url,'http://x'),p=url.pathname;
    if(p.startsWith('/api/'))return await api(q,r,url);
    if(p.startsWith('/files/')){const n=path.basename(p);return n.endsWith('.apk')?send(r,404,{}):file(q,r,path.join(UP,n))}
    if(p==='/home-music'){const f=homeSong();return f?file(q,r,path.join(UP,f),{'Cache-Control':'no-store'}):send(r,404,{})}
    const page={'/':'index.html',[ADMIN]:'admin.html','/manifest.json':'manifest.json','/icon.svg':'icon.svg','/extra.js':'extra.js'}[p];
    if(!page)return send(r,404,{error:'Не найдено'});
    file(q,r,path.join(PUB,page),{'Cache-Control':'no-cache'});
  }catch(e){if(!r.headersSent)send(r,typeof e.code==='number'?e.code:500,{error:typeof e.code==='number'?e.message:'Ошибка сервера'});if(typeof e.code!=='number')console.error(e)}
});
server.requestTimeout=0;
server.listen(E.PORT||3000,()=>console.log('BRIL STORE: порт '+(E.PORT||3000)+', админка '+ADMIN));
