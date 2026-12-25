import {origin,port} from './config.js';
import http from 'node:http';
import {createHash,randomBytes} from 'node:crypto';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolveMx } from 'node:dns/promises';
import { createRequestId, createSession, getSessionUserId, getToken, hashPassword, removeSession, safeUser, sessionCookie, verifyPassword } from './auth.js';
import { id, readDatabase, updateDatabase, initializeStorage, storageReady } from './db.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const webDirectory = path.join(root, '..', 'frontend');
import {roles, permissions} from './db.js';
import {check, local, district, visible, present, assignArea, manage, activities, workflow} from './workflow.js';

const staffRoles=['MEDIATOR','COLLECTOR','DEPARTMENT_WORKER','ADMIN'];
const digest=value=>createHash('sha256').update(value).digest('hex');
function issueInvitation(account,admin,reason){
  const code=randomBytes(18).toString('base64url');
  account.active=false;account.pendingInvite=true;account.inviteHash=digest(code);
  account.inviteExpires=new Date(Date.now()+24*60*60*1000).toISOString();
  account.authorization={by:admin.id,reason,at:new Date().toISOString()};
  return code;
}
function confirmAdmin(db,user,input){
  const admin=db.users.find(x=>x.active&&x.role==='ADMIN'&&x.id===user.id);
  check(admin&&verifyPassword(input.adminPassword,admin.passwordHash),'Enter your current Admin password to authorize access.',403);
  return admin;
}
const disposableDomains = new Set([
  'mailinator.com', '10minutemail.com', 'tempmail.com', 'guerrillamail.com',
  'yopmail.com', 'throwawaymail.com', 'trashmail.com'
]);

function passwordError(password) {
  if(typeof password!=='string'||password.length>128)return 'Password must be a string of at most 128 characters.';
  const value=password;
  if (value.length < 8) return 'Password must contain at least 8 characters.';
  if (!/[A-Z]/.test(value)) return 'Password must contain at least one uppercase letter.';
  if (!/[a-z]/.test(value)) return 'Password must contain at least one lowercase letter.';
  if (!/[0-9]/.test(value)) return 'Password must contain at least one number.';
  if (!/[^A-Za-z0-9]/.test(value)) return 'Password must contain at least one special character.';
  return null;
}

async function validEmailAddress(email) {
  const value = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) || value.length > 254) return 'Enter a valid email address.';
  const domain = value.split('@')[1];
  if (domain.endsWith('.local') || domain.endsWith('.invalid') || disposableDomains.has(domain)) {
    return 'Use a real, non-disposable email address.';
  }
  try {
    const records = await resolveMx(domain);
    if (!records?.length) return 'This email domain cannot receive mail.';
  } catch {
    return 'This email domain cannot receive mail.';
  }
  return null;
}

async function recaptchaVerified(request, token) {
  const secret = process.env.RECAPTCHA_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  const body = new URLSearchParams({
    secret,
    response: token
  });
  try {
    const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body, signal: AbortSignal.timeout(8000)
    });
    const result = await response.json();
    return result.success === true && result.hostname === new URL(origin).hostname;
  } catch {
    return false;
  }
}

function json(response, status, payload, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  response.end(JSON.stringify(payload));
}

async function body(request) {
  const limit = request.url.startsWith('/api/issues') ? 45000000 : 131072;
  check(!(Number(request.headers['content-length']) > limit),'Request too large.',413);
  const chunks = [];
  let size=0;
  for await (const chunk of request) { size+=chunk.length; check(size<=limit,'Upload too large.',413); chunks.push(chunk); }
  if (!chunks.length) return {};
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data; 
    throw new Error();
  } catch {
    check(false,'Request body must be valid JSON',400);
  }
}

function error(response, status, message, requestId) {
  json(response, status, { error: message, requestId });
}

async function currentUser(request,database) {
  const userId = getSessionUserId(getToken(request),database);
  if (!userId) return null;
  return database.users.find((user) => user.id === userId && user.active !== false) || null;
}

function requireRole(user, allowedRoles) {
  return user && allowedRoles.includes(user.role);
}

async function routeApi(request, response, pathname, requestId) {
  const method = request.method || 'GET';
  if (pathname === '/api/health' && method === 'GET') {
    try { await storageReady(); }
    catch { return json(response,503,{ok:false}); }
    return json(response,200,{ok:true,service:'Voice2Govt API'});
  }
  if (method !== 'GET' && method !== 'HEAD') {
    check(request.headers.origin === origin, 'Request origin not allowed.');
    check(request.headers['content-type']?.split(';')[0].trim().toLowerCase()==='application/json','JSON required.',415);
  }
  if (pathname === '/api/config') {
    const db=await readDatabase();
    return json(response, 200, {
      areas:db.areas.filter(a=>a.active),
      recaptchaSiteKey: process.env.RECAPTCHA_SITE_KEY || '',
      recaptchaEnabled: Boolean(process.env.RECAPTCHA_SECRET_KEY && process.env.RECAPTCHA_SITE_KEY)
    });
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const input = await body(request);
    if (!input.username || !String(input.name||'').trim() || !input.email || !input.password || !input.areaId) return error(response, 400, 'Username, name, email, password, and local area are required.', requestId);
    if (!/^[A-Za-z0-9_.-]{3,30}$/.test(String(input.username).trim())) return error(response, 400, 'Username must be 3-30 characters and use only letters, numbers, dots, underscores, or hyphens.', requestId);
    const passwordIssue = passwordError(input.password);
    if (passwordIssue) return error(response, 400, passwordIssue, requestId);
    const emailIssue = await validEmailAddress(input.email);
    if (emailIssue) return error(response, 400, emailIssue, requestId);
    if (!await recaptchaVerified(request, input.recaptchaToken)) return error(response, 400, 'Complete the Google reCAPTCHA verification and try again.', requestId);
    const result = await updateDatabase((database) => {
      if (database.users.some((user) => user.username.toLowerCase() === String(input.username).trim().toLowerCase())) return { duplicateField: 'Username' };
      if (database.users.some((user) => user.email.toLowerCase() === String(input.email).trim().toLowerCase())) return { duplicateField: 'Email' };
      const user = { id: id('user'), username: String(input.username).trim(), name: String(input.name).trim(), email: String(input.email).trim().toLowerCase(), passwordHash: hashPassword(input.password), role: input.role||'CITIZEN', active: input.role!=='VOLUNTEER', pending:input.role==='VOLUNTEER', emailVerified:false };
      check(['CITIZEN','VOLUNTEER'].includes(user.role));
      assignArea(database,user,input);
      database.users.push(user);
      return { user };
    });
    if (result.duplicateField) return error(response, 409, `${result.duplicateField} is already registered.`, requestId);
    if(result.user.pending) return json(response,201,{pending:true});
    const token = createSession(result.user.id);
    return json(response, 201, { user: safeUser(result.user) }, { 'Set-Cookie': sessionCookie(token) });
  }

  if(pathname==='/api/auth/activate'&&method==='POST'){
    const input=await body(request);
    const issue=passwordError(input.password);check(!issue,issue,400);
    const username=String(input.username||'').trim().toLowerCase();
    const code=String(input.code||'').trim();
    const result=await updateDatabase(db=>{
      const account=db.users.find(x=>x.username.toLowerCase()===username);
      check(account&&account.pendingInvite&&account.inviteHash===digest(code)&&Date.parse(account.inviteExpires)>Date.now(),'Invalid or expired invitation. Ask Admin for a new code.',400);
      account.active=true;
      assignArea(db,account,{areaId:account.areaId,department:account.department});
      account.passwordHash=hashPassword(input.password);
      account.pendingInvite=false;delete account.inviteHash;delete account.inviteExpires;
      account.activatedAt=new Date().toISOString();
      return account;
    });
    return json(response,200,{user:safeUser(result)},{'Set-Cookie':sessionCookie(createSession(result.id,result.sessionVersion))});
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const input = await body(request);
    const database = await readDatabase();
    const identifier = String(input.username || '').trim();
    if (!identifier) return error(response, 400, 'Enter your username or email.', requestId);
    const key=identifier.toLowerCase().replace(/^@/,'');
    const user=database.users.find(x=>x.username.toLowerCase()===key||x.email.toLowerCase()===key);
    if(!user||!verifyPassword(input.password||'',user.passwordHash))return error(response,401,'Sign-in failed. Check your username or email and password. New staff must activate their invitation first.',requestId);
    if(!user.active)return error(response,403,user.pending?'Waiting for Admin approval.':'Account suspended. Contact Admin.',requestId);
    const token = createSession(user.id,user.sessionVersion);
    return json(response, 200, { user: safeUser(user) }, { 'Set-Cookie': sessionCookie(token) });
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    const token = getToken(request);
    if (token && getSessionUserId(token,await readDatabase())) await updateDatabase(db=>removeSession(db,token));
    return json(response, 200, { ok: true }, { 'Set-Cookie': sessionCookie('') });
  }

  const database = await readDatabase();
  const user = await currentUser(request,database);
  if (pathname === '/api/me' && method === 'GET') return json(response, 200, { user: safeUser(user) });
  if (!user) return error(response, 401, 'Authentication required.', requestId);

  const scoped=()=>database.issues.filter(i=>visible(user,i));
  const posts=()=>database.posts.filter(p=>p.published&&(user.role==='ADMIN'||(!p.areaId&&!p.district)|| (user.role==='COLLECTOR'||!p.areaId?district(user,p):local(user,p))));
  if(pathname==='/api/dashboard'&&method==='GET'){
    const list=scoped();
    const counts={total:list.length};
    for(const item of list)counts[item.status]=(counts[item.status]||0)+1;
    const admin=user.role==='ADMIN';
    const areas=database.areas.filter(a=>admin||(user.role==='COLLECTOR'?district(user,a):local(user,a)));
    const rejected=user.role==='DEPARTMENT_WORKER'?database.issues.filter(i=>local(user,i))
      .flatMap(i=>i.assignments.filter(a=>a.workerId===user.id&&a.department===user.department&&a.reason).map(a=>({id:i.id,reason:a.reason,at:a.rejectedAt}))):[];
    return json(response,200,{counts,areas,rejected,activities,categories:database.categories,departments:database.departments,
      permissions:admin?permissions:undefined,disabled:admin?database.disabled:undefined,posts:posts().slice(-5).reverse()});
  }
  if(pathname==='/api/issues'&&method==='GET')return json(response,200,{issues:scoped().map(i=>present(database,user,i))});
  const parts=pathname.split('/');
  if(parts[2]==='issues'&&parts[3]&&parts.length===4&&method==='GET'){
    const issue=scoped().find(i=>i.id===parts[3]);check(issue);
    return json(response,200,{issue:present(database,user,issue)});
  }
  const create=pathname==='/api/issues'&&method==='POST';
  const feedback=pathname==='/api/feedback'&&method==='POST';
  if(create||feedback||(parts[2]==='issues'&&parts[3]&&parts.length===5&&parts[4]==='actions'&&method==='PATCH')){
    const input=await body(request);
    if(feedback){check(input.issueId,'Choose a resolved complaint.',400);input.action='feedback';input.note=input.comment;}
    if(create)input.action='submit';
    const result=await updateDatabase(db=>workflow(db,user.id,create?null:feedback?input.issueId:parts[3],input));
    return json(response,create?201:200,result);
  }
  if(pathname==='/api/manage'&&method==='PATCH'){
    const input=await body(request);
    return json(response,200,await updateDatabase(db=>{
      const target=db.users.find(x=>x.id===input.userId);
      if(input.action==='account'&&target&&staffRoles.includes(target.role))confirmAdmin(db,user,input);
      return manage(db,db.users.find(x=>x.active&&x.id===user.id)||{},input);
    }));
  }
  if(pathname==='/api/workers'&&method==='GET'){
    check(user.role==='MEDIATOR');
    const workers=database.users.filter(x=>x.active&&x.role==='DEPARTMENT_WORKER'&&local(user,x)).map(({id,name,department,areaId})=>({id,name,department,areaId}));
    return json(response,200,{workers});
  }
  if (pathname === '/api/notifications' && method === 'GET') return json(response, 200, { notifications: database.notifications.filter(n=>n.userId===user.id&&(!n.issueId||database.issues.some(i=>i.id===n.issueId&&visible(user,i)))).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
  const notificationMatch = pathname.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (notificationMatch && method === 'PATCH') {
    await updateDatabase((data) => { const notification = data.notifications.find((candidate) => candidate.id === notificationMatch[1] && candidate.userId === user.id); if (notification) notification.read = true; });
    return json(response, 200, { ok: true });
  }

  if (pathname === '/api/posts' && method === 'POST') {
    if (!requireRole(user, ['CITIZEN', 'ADMIN', 'COLLECTOR', 'MEDIATOR'])) return error(response, 403, 'Your role cannot publish posts.', requestId);
    const input = await body(request);
    if (!input.title?.trim() || !input.content?.trim()) return error(response, 400, 'Title and content are required.', requestId);
    const post = { district:user.district,state:user.state,areaId:user.role==='COLLECTOR'?null:user.areaId,id: id('post'), title: input.title.trim(), content: input.content.trim(), constituency: user.constituency || input.constituency || '', authorId: user.id, authorName: user.name, authorRole: user.role, createdAt: new Date().toISOString(), published: true };
    await updateDatabase((data) => data.posts.push(post));
    return json(response, 201, { post });
  }
  if (pathname === '/api/posts' && method === 'GET') {
    return json(response,200,{posts:posts()});
  }
  const postMatch = pathname.match(/^\/api\/posts\/([^/]+)$/);
  if (postMatch && method === 'DELETE') {
    if (!requireRole(user, ['CITIZEN', 'COLLECTOR', 'MEDIATOR', 'ADMIN'])) return error(response, 403, 'You cannot delete posts.', requestId);
    await updateDatabase((data) => { const post = data.posts.find((candidate) => candidate.id === postMatch[1]); if (post && (post.authorId === user.id || user.role === 'ADMIN')) post.published = false; });
    return json(response, 200, { ok: true });
  }
  if(pathname==='/api/users/invite'&&method==='POST'){
    const input=await body(request);
    const result=await updateDatabase(db=>{
      const admin=confirmAdmin(db,user,input);
      const account=db.users.find(x=>x.id===input.userId&&staffRoles.includes(x.role)&&!x.active);
      check(account,'Only inactive staff accounts can receive invitations.',400);
      check(String(input.reason||'').trim().length>=10,'Enter an authorization reference.',400);
      account.active=true;assignArea(db,account,{areaId:account.areaId,department:account.department});
      account.passwordHash='';
      const code=issueInvitation(account,admin,String(input.reason).trim());
      return {user:safeUser(account),invitation:code};
    });
    return json(response,200,result);
  }
  if (pathname === '/api/users' && method === 'GET') {
    if (user.role !== 'ADMIN') return error(response, 403, 'Administrator access required.', requestId);
    return json(response, 200, { users: database.users.map(safeUser) });
  }
  if (pathname === '/api/users' && method === 'POST') {
    if (user.role !== 'ADMIN') return error(response, 403, 'Administrator access required.', requestId);
    const input = await body(request);
    if (!String(input.name||'').trim() || !input.email || !input.role) return error(response, 400, 'Name, email, and role are required.', requestId);
    if (!roles.includes(input.role)) return error(response, 400, 'Unsupported account role.', requestId);
    const emailIssue = await validEmailAddress(input.email);
    if (emailIssue) return error(response, 400, emailIssue, requestId);
    const staff=staffRoles.includes(input.role);
    check(/^[A-Za-z0-9_.-]{3,30}$/.test(String(input.username||'').trim()),'Choose a username (3-30 letters, numbers, dots, hyphens or underscores).',400);
    if(!staff){const issue=passwordError(input.password);check(!issue,issue,400);}
    else check(String(input.reason||'').trim().length>=10,'Enter an appointment or authorization reference (at least 10 characters).',400);
    const result = await updateDatabase((data) => {
      const normalizedEmail = String(input.email).trim().toLowerCase();
      if (data.users.some((candidate) => candidate.email.toLowerCase() === normalizedEmail)) return { duplicate: true };
      const username=String(input.username).trim();
      check(!data.users.some(x=>x.username.toLowerCase()===username.toLowerCase()),'Username already exists.',409);
      const admin=confirmAdmin(data,user,input);
      const account={id:id('user'),username,name:String(input.name).trim(),email:normalizedEmail,role:input.role,active:true,emailVerified:false};
      assignArea(data,account,input);
      let code;
      if(staff){
        check(input.role!=='COLLECTOR'||!data.users.some(x=>x.role==='COLLECTOR'&&x.pendingInvite&&Date.parse(x.inviteExpires)>Date.now()&&district(x,account)),'A Collector invitation already exists for this district.',409);
        code=issueInvitation(account,admin,String(input.reason).trim());
      }else account.passwordHash=hashPassword(input.password);
      data.users.push(account);
      return {account,code};
    });
    if (result.duplicate) return error(response, 409, 'Email is already registered.', requestId);
    return json(response,201,{user:safeUser(result.account),invitation:result.code});
  }
  return error(response, 404, 'API route not found.', requestId);
}

async function serveStatic(request, response, pathname) {
  const requestedPath = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.resolve(webDirectory, `.${requestedPath}`);
  if (filePath !== webDirectory && !filePath.startsWith(`${webDirectory}${path.sep}`)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }
  const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
  try {
    const content = await readFile(filePath);
    response.writeHead(200, { 'Content-Type': contentTypes[path.extname(filePath)] || 'application/octet-stream' });
    response.end(content);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
}

export async function handle(request, response) {
  response.setHeader('X-Content-Type-Options','nosniff');
  response.setHeader('X-Frame-Options','DENY');
  response.setHeader('Cache-Control','no-store');
  response.setHeader('Strict-Transport-Security','max-age=31536000');
  response.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  response.setHeader('Permissions-Policy','camera=(), geolocation=(), microphone=(self)');
  response.setHeader('Content-Security-Policy',[
    "default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'none'",
    "form-action 'self'", "img-src 'self' data: https://www.gstatic.com",
    "media-src 'self' data: blob:", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/",
    "frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/",
    "connect-src 'self' https://www.google.com/recaptcha/"
  ].join('; '));
  const requestId = createRequestId(request);
  try {
    const pathname = new URL(request.url, origin).pathname;
    if (pathname.startsWith('/api/')) await routeApi(request, response, pathname, requestId);
    else await serveStatic(request, response, pathname);
  } catch (requestError) {
    if(requestError.status) return error(response,requestError.status,requestError.message,requestId);
    console.error('Request failed',requestId,requestError.code || requestError.name);
    error(response, 500, 'The request could not be completed.', requestId);
  }
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  await initializeStorage();
  const server = http.createServer(handle);
  server.listen(port,'0.0.0.0',()=>console.log('Voice2Govt listening on port '+port));
  process.once('SIGTERM',()=>server.close());
}
