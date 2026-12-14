// Presentation only. Membership comes exclusively from the existing verified
// materialSeries projection; names and package prefixes never establish a series.
export function libraryPackChoices(packs,series){
 const available=packs.filter(p=>p.installed!==false),byKey=new Map(available.map(p=>[p.key,p])),grouped=new Set(),choices=[];
 for(const s of series){
  const members=s.members.map(m=>byKey.get(m.key)).filter(Boolean);
  if(!members.length)continue;
  for(const p of members)grouped.add(p.key);
  choices.push({key:'series:'+s.id,name:s.name,series:s,members,cover:members[0]});
 }
 for(const p of available)if(!grouped.has(p.key))choices.push({key:p.key,name:p.name,members:[p],cover:p});
 return choices;
}
export function filterLibraryPackChoices(choices,query){
 const text=query.trim().toLowerCase();
 return text?choices.filter(c=>(c.name+' '+c.members.map(p=>p.name).join(' ')).toLowerCase().includes(text)):choices;
}
