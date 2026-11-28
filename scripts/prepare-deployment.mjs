import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
const migrations=new URL('../supabase/migrations/',import.meta.url),out=new URL('../output/deployment/',import.meta.url);
mkdirSync(out,{recursive:true});
const files=readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort();
const sql='-- FairShare schema installation: inspect the existing database first.\n-- Run only migrations not already installed. Contains NO seed or staff credentials.\n\n'+files.map(name=>'-- BEGIN FILE '+name+'\n'+readFileSync(new URL(name,migrations),'utf8')+'\n-- END FILE '+name).join('\n\n');
writeFileSync(new URL('supabase-migrations.sql',out),sql);
console.log('Prepared '+files.length+' migrations in output/deployment/supabase-migrations.sql (no hosted changes).');
