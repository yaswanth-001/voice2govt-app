import {readFile, writeFile, rename, realpath, stat, unlink, access} from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {dataDirectory} from './config.js';
import {hashPassword} from './auth.js';

const databaseFile = path.join(dataDirectory, 'db.json');
export const roles = ['ADMIN','CITIZEN','VOLUNTEER','MEDIATOR','COLLECTOR','DEPARTMENT_WORKER'];
export const permissions = {
  CITIZEN: ['report','feedback','communicate'],
  VOLUNTEER: ['report','assist','communicate','forward'],
  MEDIATOR: ['review','assign','assist','communicate'],
  COLLECTOR: ['coordinate','assist','finance'],
  DEPARTMENT_WORKER: ['work','communicate'],
  ADMIN: []
};

function firstDatabase() {
  const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.INITIAL_ADMIN_PASSWORD;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password ||
      password.trim().length < 20 || password.length > 128) {
    throw new Error('No database found. Check the disk first. A new installation requires INITIAL_ADMIN_EMAIL and a unique INITIAL_ADMIN_PASSWORD (20-128 characters).');
  }
  const admin = {id:id('user'), username:'admin', role:'ADMIN', name:'Platform administrator',
    email, active:true, passwordHash:hashPassword(password)};
  return {
    schema:2, users:[admin], areas:[], issues:[], posts:[], notifications:[], feedback:[], disabled:{},
    categories:['Roads','Water supply','Electricity','Waste management','Public safety','Healthcare','Drainage','Streetlights','Environment','Transport','Other'],
    departments:['Municipal Administration','Water Supply','Electricity','Roads and Municipal Engineering','Sanitation and Garbage','Drainage','Streetlights','Public Health','Environment','Transport','Other Public Services']
  };
}

async function save(db) {
  const temp = databaseFile + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, JSON.stringify(db), {flag:'wx', mode:0o600, flush:true});
    await rename(temp, databaseFile);
  } finally {
    await unlink(temp).catch(e=>{if(e.code!=='ENOENT') throw e;});
  }
}

async function load() {
  const db = JSON.parse(await readFile(databaseFile, 'utf8'));
  const collections = ['users','issues','areas','posts','notifications','categories','departments','feedback'];
  if (db?.schema !== 2 || !db.disabled || !collections.every(key=>Array.isArray(db[key])) ||
      !db.users.some(u=>u.active && u.role==='ADMIN' && u.passwordHash)) {
    throw new Error('Unsupported or incomplete database. Check storage before restarting.');
  }
  return db;
}

export async function storageReady() {
  await access(dataDirectory, constants.W_OK);
  await access(databaseFile, constants.R_OK | constants.W_OK);
}

export async function initializeStorage() {
  if (!(await stat(dataDirectory)).isDirectory()) throw new Error('DATA_DIR must be a directory.');
  if (process.env.RENDER === 'true') {
    // Reject a writable but ephemeral directory in place of the configured volume.
    const mount = await realpath(dataDirectory);
    const mounts = await readFile('/proc/self/mountinfo','utf8');
    if (!mounts.split('\n').some(line=>line.split(' ')[4]===mount && mount!=='/')) {
      throw new Error('DATA_DIR must be the persistent disk mount point on Render.');
    }
  }
  const probe = path.join(dataDirectory, '.write-check-' + randomUUID());
  await writeFile(probe, '', {flag:'wx', mode:0o600});
  await unlink(probe);
  try {
    await load();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await save(firstDatabase());
  }
  delete process.env.INITIAL_ADMIN_PASSWORD;
  delete process.env.INITIAL_ADMIN_EMAIL;
  await storageReady();
}

let queue=Promise.resolve();
function serialized(task){
  const result=queue.then(task);
  queue=result.catch(()=>{});
  return result;
}
export function readDatabase(){ return serialized(load); }
export function updateDatabase(mutator){
  return serialized(async()=>{
    const db=await load();
    const result=await mutator(db);
    await save(db);
    return result;
  });
}

export function id(prefix) {
  return `${prefix}-${randomUUID()}`;
}
