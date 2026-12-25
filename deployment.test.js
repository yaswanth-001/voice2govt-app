import test from 'node:test';
import {copyTestBackend} from './tests/copy-backend.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtemp, readFile, rm, writeFile, rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';

async function availablePort() {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = String(listener.address().port);
  await new Promise(resolve=>listener.close(resolve));
  return port;
}

test('HTTP service on the host port, isolated storage and session lifecycle', {timeout:60000}, async t=>{
  const data = await mkdtemp(join(tmpdir(),'voice-storage-'));
  const file = join(data,'db.json');
  const dir = await mkdtemp(join(tmpdir(),'voice-app-'));
  await copyTestBackend(dir,true);
  const port = await availablePort();
  const base = 'http://127.0.0.1:'+port;
  const origin = 'https://voice.example.org';
  const password = randomBytes(25).toString('hex');
  const env = {
    PATH:process.env.PATH, SystemRoot:process.env.SystemRoot || '', NODE_ENV:'production',
    PORT:port, TEST_DATA_DIR:data, DATABASE_URL:'postgresql://test:test@localhost/test', RENDER_EXTERNAL_URL:origin,
    JWT_SECRET:randomBytes(48).toString('hex'), JWT_TTL_SECONDS:'1800',
    INITIAL_ADMIN_EMAIL:'owner@example.org', INITIAL_ADMIN_PASSWORD:password
  };
  let child;
  async function stop() {
    if (child && child.exitCode===null && child.signalCode===null) {
      const done = once(child,'exit');
      child.kill();
      await done;
    }
  }
  t.after(async()=>{await stop();await rm(data,{recursive:true,force:true});await rm(dir,{recursive:true,force:true});});

  async function start(extra={}, expectedFailure='') {
    child = spawn(process.execPath, ['backend/server.js'], {cwd:dir,env:{...env,...extra}, windowsHide:true});
    let errors='';
    child.stderr.on('data',chunk=>{errors+=chunk;});
    const result = await new Promise((resolve,reject)=>{
      child.once('error',reject);
      child.once('exit',code=>resolve(code));
      let out=''; child.stdout.on('data',chunk=>{out+=chunk; if(out.includes('Voice2Govt listening on port '+port))resolve('Voice2Govt listening on port '+port);});
    });
    if (expectedFailure) {
      assert.equal(typeof result,'number');
      assert.notEqual(result,0);
      assert.ok(errors.includes(expectedFailure),errors);
    } else {
      assert.equal(result,'Voice2Govt listening on port '+port,errors);
    }
  }
  function request(path,method='GET',body,cookie='',from=origin) {
    return fetch(base+path,{method,headers:{origin:from,'content-type':'application/json',cookie,connection:'close'},
      body:JSON.stringify(body)});
  }
  await start({JWT_SECRET:''},'JWT_SECRET');
  await start({PORT:'99999'},'PORT');
  await start({DATABASE_URL:''},'DATABASE_URL');
  await start({PUBLIC_ORIGIN:'http://voice.example.org'},'PUBLIC_ORIGIN');
  await start({INITIAL_ADMIN_PASSWORD:''},'Valid initial admin credentials');
  await start();
  assert.equal((await request('/api/health')).status,200);
  const home = await request('/');
  assert.equal(home.status,200);
  assert.match(await home.text(),/Voice2Govt/);
  assert.match(home.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.match(home.headers.get('strict-transport-security'),/max-age=/);
  for (const path of ['/data/db.json','/db.json','/.env','/backend/auth.js','/package.json','/render.yaml']) {
    assert.equal((await request(path)).status,404);
  }
  for (const path of ['/app.js','/styles.css']) {
    const response=await request(path);
    assert.equal(response.status,200);
    assert.doesNotMatch(await response.text(),/practice-logins|Practice accounts/);
  }
  const login={username:'admin',password};
  assert.equal((await request('/api/auth/login','POST',login,'','https://elsewhere.invalid')).status,403);
  const signedIn=await request('/api/auth/login','POST',login);
  assert.equal(signedIn.status,200);
  const header=signedIn.headers.get('set-cookie');
  assert.match(header,/^__Host-/);
  for (const attr of ['Secure','HttpOnly','Path=/','SameSite=Lax','Max-Age=1800']) assert.ok(header.includes(attr));
  assert.equal(signedIn.headers.get('cache-control'),'no-store');
  const cookie=header.split(';')[0];
  const me=async()=> (await (await request('/api/me','GET',undefined,cookie)).json()).user;
  assert.equal((await me()).role,'ADMIN');
  assert.equal((await me()).passwordHash,undefined);
  const area={action:'area',kind:'Urban',state:'Test',district:'North',constituency:'West',region:'City',locality:'Block'};
  assert.equal((await request('/api/manage','PATCH',area,cookie)).status,200);
  assert.ok(!(await readFile(file,'utf8')).includes(password));
  await stop();
  delete env.INITIAL_ADMIN_PASSWORD;
  delete env.INITIAL_ADMIN_EMAIL;
  await start();
  assert.equal((await me()).role,'ADMIN');
  assert.equal((await (await request('/api/config')).json()).areas[0].locality,'Block');
  const logout=await request('/api/auth/logout','POST',{},cookie);
  assert.match(logout.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Lax; Path=\/; Max-Age=0/);
  assert.equal(await me(),null);
  await stop();
  await start();
  assert.equal(await me(),null);
  await rename(file,file+'.saved');
  assert.equal((await request('/api/health')).status,503);
  await stop();
  await writeFile(file,'{}');
  await start({},'Unsupported or incomplete database');
  assert.equal(await readFile(file,'utf8'),'{}');
});
