import {cp,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
export async function copyTestBackend(dir, includeFrontend=false) {
  for (const file of ['backend','package.json',...(includeFrontend?['frontend']:[])]) {
    await cp(file,join(dir,file),{recursive:true});
  }
  await cp('tests/pg-fixture.js',join(dir,'backend','pg-fixture.js'));
  const db=join(dir,'backend','db.js');
  await writeFile(db,(await readFile(db,'utf8')).replace("from 'pg'","from './pg-fixture.js'"));
  const config=join(dir,'backend','config.js');
  await writeFile(config,(await readFile(config,'utf8')).replace("import 'dotenv/config';",""));
}

