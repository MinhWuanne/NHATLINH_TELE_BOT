import {prepare} from './office-db.js';
try{
  const {env}=await import('../src/config/env.js');
  await prepare(env.db,process.argv[2]==='--apply');
}catch(e){
  console.error(e.code||e.message);
  process.exitCode=1;
}
