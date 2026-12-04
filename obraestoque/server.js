import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.env.DATA_DIR||'data'; mkdirSync(dir,{recursive:true});
const db=new DatabaseSync(join(dir,'stock.db')); db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT NOT NULL UNIQUE,hash TEXT NOT NULL,role TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS works(id INTEGER PRIMARY KEY,name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS suppliers(id INTEGER PRIMARY KEY,name TEXT NOT NULL,contact TEXT);
CREATE TABLE IF NOT EXISTS materials(id INTEGER PRIMARY KEY,code TEXT UNIQUE NOT NULL,name TEXT NOT NULL,category TEXT,unit TEXT NOT NULL,minimum REAL NOT NULL,cost REAL NOT NULL);
CREATE TABLE IF NOT EXISTS stock(material INTEGER REFERENCES materials(id),work INTEGER REFERENCES works(id),qty REAL NOT NULL CHECK(qty>=0),PRIMARY KEY(material,work));
CREATE TABLE IF NOT EXISTS moves(id INTEGER PRIMARY KEY,material INTEGER REFERENCES materials(id),work INTEGER REFERENCES works(id),kind TEXT NOT NULL,qty REAL NOT NULL,detail TEXT,actor TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user INTEGER REFERENCES users(id),expires INTEGER);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,actor TEXT,action TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);`);
const all=(q,...p)=>db.prepare(q).all(...p), one=(q,...p)=>db.prepare(q).get(...p), run=(q,...p)=>db.prepare(q).run(...p);
const hash=(p,s=randomBytes(16).toString('hex'))=>s+':'+scryptSync(p,s,64).toString('hex');
if(!one('SELECT id FROM users LIMIT 1')){const p=process.env.ADMIN_PASSWORD;if(!p||p.length<12)throw Error('Defina ADMIN_PASSWORD com pelo menos 12 caracteres');run('INSERT INTO users(name,hash,role) VALUES(?,?,?)',process.env.ADMIN_USER||'admin',hash(p),'admin');}
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const str=(v,max=200)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail('Texto obrigatório ou inválido');return v.trim()};
const num=(v,min=0)=>{if(v===''||v===null||v===undefined||!Number.isFinite(Number(v))||Number(v)<min||Number(v)>1e12)fail('Número inválido');return Number(v)};
const id=v=>{const n=num(v,1);if(!Number.isInteger(n))fail('ID inválido');return n};
const audit=(u,a)=>run('INSERT INTO audit(actor,action) VALUES(?,?)',u.name,a);
function transaction(fn){db.exec('BEGIN IMMEDIATE');try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}
function move(m,w,k,q,d,u){if(!one('SELECT id FROM materials WHERE id=?',m)||!one('SELECT id FROM works WHERE id=?',w))fail('Material ou obra inexistente');const old=one('SELECT qty FROM stock WHERE material=? AND work=?',m,w)?.qty||0;const next=Math.round((old+q)*1e6)/1e6;if(next<0)fail('Saldo insuficiente');run('INSERT INTO stock VALUES(?,?,?) ON CONFLICT(material,work) DO UPDATE SET qty=excluded.qty',m,w,next);run('INSERT INTO moves(material,work,kind,qty,detail,actor) VALUES(?,?,?,?,?,?)',m,w,k,q,d,u.name)}
const attempts=new Map();
const server=http.createServer(async(req,res)=>{const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};try{
res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'");
const path=new URL(req.url,'http://localhost').pathname, method=req.method;
if(!path.startsWith('/api/')){const files={'/':'index.html','/app.js':'app.js','/style.css':'style.css'};if(!files[path])return send(404,{error:'Não encontrado'});res.setHeader('Content-Type',path==='/app.js'?'text/javascript':path==='/style.css'?'text/css':'text/html; charset=utf-8');return res.end(readFileSync(new URL('./public/'+files[path],import.meta.url)))}
if(path==='/api/health')return send(200,{status:'online'});
let b={};if(method!=='GET'){if(!req.headers['content-type']?.startsWith('application/json'))fail('Use JSON',415);let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>65536)fail('Dados excessivos',413)}try{b=JSON.parse(raw)}catch{fail('JSON inválido')}}
if(path==='/api/login'&&method==='POST'){const key=req.socket.remoteAddress;const now=Date.now();const a=attempts.get(key)||{n:0,t:now};if(now-a.t>600000){a.n=0;a.t=now}if(a.n>=10)fail('Tente novamente em 10 minutos',429);a.n++;attempts.set(key,a);const u=one('SELECT * FROM users WHERE name=?',str(b.name));const p=str(b.password,256);if(!u||!timingSafeEqual(Buffer.from(hash(p,u.hash.split(':')[0])),Buffer.from(u.hash)))fail('Credenciais inválidas',401);attempts.delete(key);const token=randomBytes(32).toString('hex');run('DELETE FROM sessions WHERE expires<?',now);run('INSERT INTO sessions VALUES(?,?,?)',token,u.id,now+43200000);res.setHeader('Set-Cookie',`session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${process.env.SECURE_COOKIE==='true'?'; Secure':''}`);return send(200,{name:u.name,role:u.role})}
const token=req.headers.cookie?.match(/(?:^|; )session=([a-f0-9]+)/)?.[1]||'';const u=one('SELECT users.id,name,role FROM sessions JOIN users ON users.id=sessions.user WHERE token=? AND expires>?',token,Date.now());if(!u)fail('Faça login',401);
if(path==='/api/logout'&&method==='POST'){run('DELETE FROM sessions WHERE token=?',token);res.setHeader('Set-Cookie','session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict');return send(200,{ok:true})}
if(path==='/api/state'&&method==='GET')return send(200,{user:u,works:all('SELECT * FROM works ORDER BY name'),suppliers:all('SELECT * FROM suppliers ORDER BY name'),materials:all('SELECT * FROM materials ORDER BY name'),stock:all('SELECT stock.*,materials.name,materials.code,materials.unit,materials.minimum,materials.cost,works.name AS obra FROM stock JOIN materials ON materials.id=material JOIN works ON works.id=work'),moves:all('SELECT moves.*,materials.name,materials.unit,works.name AS obra FROM moves JOIN materials ON materials.id=material JOIN works ON works.id=work ORDER BY moves.id DESC'),users:u.role==='admin'?all('SELECT id,name,role FROM users'):[],audit:u.role==='admin'?all('SELECT * FROM audit ORDER BY id DESC'):[]});
if(method!=='POST')fail('Rota inexistente',404);if(u.role==='viewer')fail('Acesso somente para consulta',403);
transaction(()=>{switch(path){
case '/api/works':run('INSERT INTO works(name) VALUES(?)',str(b.name));break;
case '/api/suppliers':run('INSERT INTO suppliers(name,contact) VALUES(?,?)',str(b.name),String(b.contact||'').slice(0,200));break;
case '/api/materials':{const values=[str(b.code),str(b.name),String(b.category||'').slice(0,200),str(b.unit),num(b.minimum),num(b.cost)];if(b.id){if(!one('SELECT id FROM materials WHERE id=?',id(b.id)))fail('Material inexistente');run('UPDATE materials SET code=?,name=?,category=?,unit=?,minimum=?,cost=? WHERE id=?',...values,id(b.id))}else run('INSERT INTO materials(code,name,category,unit,minimum,cost) VALUES(?,?,?,?,?,?)',...values);break}
case '/api/moves':{const m=id(b.material),w=id(b.work),q=num(b.qty,b.kind==='inventory'?0:0.000001),d=str(b.detail,500);if(b.kind==='in')move(m,w,'Entrada',q,d,u);else if(b.kind==='out')move(m,w,'Saída',-q,d,u);else if(b.kind==='transfer'){const dest=id(b.destination);if(dest===w)fail('Selecione outra obra');move(m,w,'Transferência saída',-q,d+' | destino '+dest,u);move(m,dest,'Transferência entrada',q,d+' | origem '+w,u)}else if(b.kind==='inventory'){const old=one('SELECT qty FROM stock WHERE material=? AND work=?',m,w)?.qty||0;move(m,w,'Inventário',q-old,d,u)}else fail('Tipo inválido');break}
case '/api/users':if(u.role!=='admin')fail('Somente administrador',403);if(!['admin','operator','viewer'].includes(b.role))fail('Perfil inválido');if(str(b.password,256).length<12)fail('Senha mínima de 12 caracteres');run('INSERT INTO users(name,hash,role) VALUES(?,?,?)',str(b.name),hash(b.password),b.role);break;
default:fail('Rota inexistente',404)}audit(u,path+' '+(b.code||b.name||b.kind||''))});send(200,{ok:true});
}catch(e){if(!e.status)console.error(e.message);send(e.status||400,{error:e.status?e.message:'Não foi possível salvar. Verifique dados duplicados ou inválidos.'})}});
server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('ObraStock online'));
