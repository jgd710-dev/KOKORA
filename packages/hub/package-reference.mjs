// Read-only, indexed package examples. Never expands native read/workspace permissions.
import fs from 'node:fs/promises';import path from 'node:path';import crypto from 'node:crypto';import {packageResource} from './package-animation.mjs';
export async function readPackageReference(packages,project,{packageId,version,ref,offset=0,limit=12000}){
 if(typeof ref!=='string'||!/^.+\.(gd|tscn|tres|json|md|txt|godot|cfg)$/.test(ref)||/auth|credential|secret|runtime\.local|\.env/i.test(path.basename(ref)))throw Error('REFERENCE_TEXT_REQUIRED');
 const record=await packages.verifyMetadata(packages.record(packageId,version)),raw=await fs.readFile(path.join(record.folder,'integrity.json'));
 if(crypto.createHash('sha256').update(raw).digest('hex')!==record.receipt.integrityHash)throw Error('ASSET_SOURCE_CHANGED');
 const index=JSON.parse(raw),entry=index.files.find(f=>f.path===ref);if(!entry)throw Error('REFERENCE_SIZE_OR_IDENTITY_INVALID');
 if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>48000)throw Error('REFERENCE_RANGE_INVALID');
 const item=packageResource(record,ref,index),text=item.bytes.toString('utf8');
 return {projectId:project.projectId,packageId,version,ref,sha256:item.sha256,text:text.slice(offset,offset+limit),offset,nextOffset:Math.min(text.length,offset+limit),totalCharacters:text.length,truncated:offset+limit<text.length,readOnly:true,engineExecuted:false};
}
