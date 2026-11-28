// Alter only migration text installed into generated disposable test databases.
import { spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
const seed=String(process.env.FAIRSHARE_SEED??randomInt(1,2147483647));
for(const mutation of ['revision','fulfillment']) {
  const result=spawnSync(process.execPath,['--experimental-strip-types','--test','--test-skip-pattern=multi-center histories','tests/backend/flows.test.ts'],{
    encoding:'utf8',windowsHide:true,timeout:180000,
    env:{...process.env,FAIRSHARE_SEED:seed,FAIRSHARE_SQL_MUTATION:mutation},
  });
  if(result.error)throw result.error;
  const output=result.stdout+result.stderr;
  if(result.status===0||!output.includes('ERR_ASSERTION'))throw new Error('SQL mutant survived or failed without assertion evidence: '+mutation+'\n'+output);
  console.log(JSON.stringify({mutation,killed:true,seed,evidence:output.split('\n').filter(line=>line.includes('✖')||line.includes('ERR_ASSERTION'))}));
}
