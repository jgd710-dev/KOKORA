'use strict';
const path=require('node:path');
function within(parent,child){const r=path.relative(path.resolve(parent),path.resolve(child));return r===''||(!r.startsWith('..')&&!path.isAbsolute(r));}
function workspaceAllowed(folder,installRoot){return path.isAbsolute(folder)&&!within(installRoot,folder)&&!within(folder,installRoot)&&path.parse(folder).root!==path.resolve(folder);}
function localNavigation(value,ports=['19300','19351']){try{const u=new URL(value);return u.protocol==='http:'&&u.hostname==='127.0.0.1'&&ports.map(String).includes(u.port)&&(u.pathname.startsWith('/hub/')||/^\/desktop-api\/hub\/open(?:\/|$)/.test(u.pathname));}catch{return false;}}
function externalNavigation(value){try{const u=new URL(value);return u.protocol==='https:';}catch{return false;}}
module.exports={within,workspaceAllowed,localNavigation,externalNavigation};
