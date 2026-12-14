import fs from 'node:fs';
import {atomicJson,readJson} from '../../settings/ownership.mjs';
// Same Draft file and writer. Only a confirmed NOT_WRITTEN Windows replace may
// be retried briefly, with the unchanged base checked on every attempt.
export function saveDesign(file,value,base){
 const before=JSON.stringify(base),after=JSON.stringify(value);
 for(let n=0;n<4;n++){
  if(JSON.stringify(readJson(file))!==before)throw Error('CREATOR_REVISION_CONFLICT');
  try{atomicJson(file,value,{expectedBase:base});}
  catch(error){if(!['EPERM','EACCES','EBUSY'].includes(error.code))throw error;
   if(JSON.stringify(readJson(file))!==before)throw Error('CREATOR_SAVE_RESULT_UNCONFIRMED');
   if(n===3)throw Error('CREATOR_SAVE_BLOCKED: current design was not replaced; input remains in the window');
   Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,(n+1)*20);continue;
  }
  if(JSON.stringify(readJson(file))!==after)throw Error('CREATOR_SAVE_RESULT_UNCONFIRMED');
  return;
 }
}
