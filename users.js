const fs=require('fs'),path=require('path'),crypto=require('crypto');
module.exports=({db,UP,DATA,send,fail,body,drop})=>{
  db.exec('CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE COLLATE NOCASE,salt TEXT,hash TEXT,avatar TEXT);CREATE TABLE IF NOT EXISTS reviews(game INTEGER,user INTEGER,stars INTEGER,text TEXT,PRIMARY KEY(game,user))');
  const sf=path.join(DATA,'secret');if(!fs.existsSync(sf))fs.writeFileSync(sf,crypto.randomBytes(32).toString('hex'),{mode:0o600});
  const key=fs.readFileSync(sf,'utf8'),sign=x=>crypto.createHmac('sha256',key).update(x).digest('hex');
  const scrypt=(p,s)=>crypto.scryptSync(p,s,32).toString('hex');
  const pub=u=>({id:u.id,name:u.name,avatar:u.avatar});
  const session=u=>{const x=u.id+'.'+(Date.now()+2592e6);return{token:x+'.'+sign(x),user:pub(u)}};
  const me=q=>{const [id,exp,s]=(q.headers.authorization||'').replace('Bearer ','').split('.');
    const u=s===sign(id+'.'+exp)&&+exp>Date.now()&&db.prepare('SELECT * FROM users WHERE id=?').get(id);if(!u)throw fail(401,'Войдите в аккаунт');return u};
  let hits=0,since=Date.now();
  return async(q,r,url)=>{
    const p=url.pathname,M=q.method;let m;
    if(M==='POST'&&(p==='/api/register'||p==='/api/signin')){
      if(Date.now()-since>6e5){hits=0;since=Date.now()}if(++hits>60)throw fail(429,'Много попыток, подождите 10 минут');
      const b=await body(q),name=String(b.name||'').trim(),pw=String(b.password||'');
      let u=db.prepare('SELECT * FROM users WHERE name=?').get(name);
      if(p==='/api/register'){
        if(!/^[\p{L}\p{N}_ -]{3,20}$/u.test(name))throw fail(400,'Имя: от 3 до 20 букв или цифр');
        if(pw.length<6||pw.length>100)throw fail(400,'Пароль: минимум 6 знаков');if(u)throw fail(400,'Это имя занято');
        const salt=crypto.randomBytes(16).toString('hex');db.prepare('INSERT INTO users(name,salt,hash) VALUES(?,?,?)').run(name,salt,scrypt(pw,salt));
        u=db.prepare('SELECT * FROM users WHERE name=?').get(name)}
      else if(!u||scrypt(pw,u.salt)!==u.hash)throw fail(401,'Неверное имя или пароль');
      send(r,200,session(u));return true}
    if(p==='/api/me'){send(r,200,pub(me(q)));return true}
    if(p==='/api/avatar'&&M==='PUT'){const u=me(q),ext=path.extname(url.searchParams.get('name')||'').toLowerCase();
      if(!['.jpg','.jpeg','.png','.webp'].includes(ext))throw fail(400,'Нужна картинка jpg, png или webp');
      const parts=[];let n=0;for await(const c of q){n+=c.length;if(n>5242880)throw fail(413,'Картинка больше 5 МБ');parts.push(c)}
      const f='av-'+crypto.randomUUID()+ext;fs.writeFileSync(path.join(UP,f),Buffer.concat(parts));drop(u.avatar);
      db.prepare('UPDATE users SET avatar=? WHERE id=?').run(f,u.id);send(r,200,pub({...u,avatar:f}));return true}
    if((m=/^\/api\/reviews\/(\d+)$/.exec(p))){
      if(M==='POST'){const u=me(q),b=await body(q),stars=Number(b.stars),text=String(b.text||'').trim().slice(0,500);
        if(![1,2,3,4,5].includes(stars))throw fail(400,'Выберите оценку');
        if(!db.prepare('SELECT 1 FROM games WHERE id=? AND published=1').get(m[1]))throw fail(404,'Игра не найдена');
        db.prepare('INSERT OR REPLACE INTO reviews VALUES(?,?,?,?)').run(m[1],u.id,stars,text)}
      send(r,200,db.prepare('SELECT r.user,r.stars,r.text,u.name,u.avatar FROM reviews r JOIN users u ON u.id=r.user WHERE game=?').all(m[1]));return true}
    return false};
};
