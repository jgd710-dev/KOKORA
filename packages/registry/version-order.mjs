// Version order for installed package versions like 0.1.0-stage6.2 or 1.2.0-candidate.6 (numbers compared as numbers, a release is newer than its pre-release, pre-release parts compared piece by piece).
const parse=v=>{const m=/^(\d+)\.(\d+)\.(\d+)(?:-([A-Za-z0-9.-]+))?$/.exec(String(v||''));return m?{core:[+m[1],+m[2],+m[3]],pre:m[4]?m[4].split('.'):null}:null;};
const piece=(a,b)=>{const na=/^\d+$/.test(a),nb=/^\d+$/.test(b);if(na&&nb)return Math.sign(+a-+b);if(na)return -1;if(nb)return 1;return a<b?-1:a>b?1:0;};
// -1, 0, 1; an unparsable version sorts below every valid one.
export function compareVersions(a,b){
  const x=parse(a),y=parse(b);if(!x&&!y)return 0;if(!x)return -1;if(!y)return 1;
  for(let i=0;i<3;i++)if(x.core[i]!==y.core[i])return Math.sign(x.core[i]-y.core[i]);
  if(!x.pre&&!y.pre)return 0;if(!x.pre)return 1;if(!y.pre)return -1;
  // pre-release pieces: "stage6.2" is one dotted piece list ["stage6","2"]; a trailing number inside a word (stage6 vs stage10) is compared numerically too
  const split=p=>p.flatMap(t=>{const m=/^([A-Za-z-]*)(\d+)$/.exec(t);return m&&m[1]?[m[1],m[2]]:[t];});
  const p=split(x.pre),q=split(y.pre);
  for(let i=0;i<Math.max(p.length,q.length);i++){if(p[i]===undefined)return -1;if(q[i]===undefined)return 1;const c=piece(p[i],q[i]);if(c)return c;}
  return 0;
}
export const newestVersion=list=>[...list].sort(compareVersions).at(-1);
