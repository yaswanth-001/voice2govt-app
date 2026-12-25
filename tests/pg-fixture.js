// File-backed test double for the specific PostgreSQL statements used by db.js.
// Never loaded by the production application.
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
export default {Pool: class {
  on() {}
  async connect() {
    const pool = this;
    let pending;
    return {
      release() {},
      async query(sql, values) {
        const q = sql.trim().replace(/\s+/g,' ');
        if (q === 'BEGIN' || q.startsWith('LOCK TABLE')) return {};
        if (q === 'ROLLBACK') {pending=undefined; return {};}
        if (q === 'COMMIT') {
          if (pending !== undefined) await writeFile(join(process.env.TEST_DATA_DIR,'db.json'),pending);
          return {};
        }
        if (/^(INSERT INTO|UPDATE) voice2govt_live\.app_state/.test(q)) {
          pending=values[0];
          return {rowCount:1,rows:[]};
        }
        return pool.query(q);
      }
    };
  }
  async query(sql) {
    if (!/^SELECT (1|data) FROM voice2govt_live\.app_state/.test(sql.trim().replace(/\s+/g,' '))) throw new Error('Unexpected SQL in test');
    try {
      const data=JSON.parse(await readFile(join(process.env.TEST_DATA_DIR,'db.json'),'utf8'));
      return {rowCount:1, rows:[{data}]};
    } catch(e) {
      if(e.code==='ENOENT') return {rowCount:0,rows:[]};
      throw e;
    }
  }
}};

