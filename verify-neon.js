import 'dotenv/config';
import pg from 'pg';
import {verifyPassword} from './backend/auth.js';
const url=new URL(process.env.DATABASE_URL);
if(url.searchParams.get('sslmode')==='require')url.searchParams.set('sslmode','verify-full');
const pool=new pg.Pool({connectionString:url.toString(),connectionTimeoutMillis:20000});
try {
  const r=await pool.query('SELECT data FROM voice2govt_live.app_state WHERE id=1');
  const db=r.rows[0]?.data;
  if(!db || db.schema!==2) throw new Error('Storage missing or invalid');
  const admin=db.users.find(u=>u.role==='ADMIN'&&u.active&&u.username==='admin');
  console.log('Neon data verified. Users:',db.users.length,'Issues:',db.issues.length,'Active admin:',!!admin);
  if(process.env.INITIAL_ADMIN_PASSWORD) {
    const valid=!!admin&&verifyPassword(process.env.INITIAL_ADMIN_PASSWORD,admin.passwordHash);
    console.log('Stored admin password matches:',valid);
    if(!valid)process.exitCode=1;
  }
  const base='http://localhost:'+(process.env.PORT||4174);
  try{
    const health=await fetch(base+'/api/health',{signal:AbortSignal.timeout(20000)});
    console.log('Local HTTP health:',health.status);
    if(!health.ok || !(await health.json()).ok)process.exitCode=1;
    if(process.env.INITIAL_ADMIN_PASSWORD){
      const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{origin:process.env.PUBLIC_ORIGIN||base,'content-type':'application/json'},body:JSON.stringify({username:'admin',password:process.env.INITIAL_ADMIN_PASSWORD})});
      const cookie=login.headers.get('set-cookie')?.split(';')[0];
      console.log('Local admin login:',login.status);
      if(!login.ok||!cookie)process.exitCode=1;
      else{
        const me=await fetch(base+'/api/me',{headers:{cookie}});
        const verified=me.ok&&(await me.json()).user?.role==='ADMIN';
        console.log('Authenticated admin session:',verified);
        if(!verified)process.exitCode=1;
        const logout=await fetch(base+'/api/auth/logout',{method:'POST',headers:{cookie,origin:process.env.PUBLIC_ORIGIN||base,'content-type':'application/json'},body:'{}'});
        console.log('Test session logout:',logout.status);
        if(!logout.ok)process.exitCode=1;
      }
    }
  }catch(e){console.log('Local HTTP verification unavailable:',e.name);process.exitCode=1;}
}catch(e){console.error('Neon verification failed:',e.code||e.name);process.exitCode=1;}
finally{await pool.end();}

