import {DatabaseSync,backup} from 'node:sqlite';
import {mkdirSync,renameSync,readdirSync} from 'node:fs';
import {dirname,join} from 'node:path';

const path=process.env.VIEWSCOPE_DB_PATH;
if(!path) throw new Error('Missing database path');
const directory=join(dirname(path),'backups');
mkdirSync(directory,{recursive:true,mode:0o700});
const stamp=new Date().toISOString().replace(/[:.]/g,'-');
const name=join(directory,'viewscope-'+stamp+'.sqlite');
const temporary=name+'.partial';
const database=new DatabaseSync(path,{readOnly:true});
try {
  await backup(database,temporary);
  const check=new DatabaseSync(temporary,{readOnly:true});
  try {
    if(check.prepare('PRAGMA quick_check').get().quick_check!=='ok') throw new Error('Invalid backup');
  } finally {check.close();}
  renameSync(temporary,name);
  const available=readdirSync(directory).filter(f=>/^viewscope-[\dTZ-]+\.sqlite$/.test(f));
  console.log(JSON.stringify({backup:name,available:available.length}));
} finally {database.close();}
