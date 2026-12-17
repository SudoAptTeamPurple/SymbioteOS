/* Account 2 storage for the embedded Calendar & Mail.
   Installed app: one JSON file in this Linux account's home (~/.config/gun-mail/data.json),
   so it never mixes with the SymbioteOS Calendar & Mail app's saved data.
   Browser preview: localStorage only. Mimics the small part of the db API the app uses. */
window.GUN_EMB=(()=>{try{return window.parent!==window&&!!window.parent.document}catch{return false}})();
window.gunDesktop=async()=>{if(GUN_EMB)return window.parent.__sosDk||null;try{return await window.claude?.use?.('desktop')||null}catch{return null}};
window.gunStore=(()=>{
 let data=null,dk=null,file=null,loading=null;const subs=[];
 async function load(){
  if(data)return data;if(loading)return loading;
  loading=(async()=>{
   dk=await gunDesktop();
   if(dk?.fs&&dk.os){const h=await dk.os.homedir();file=h+'/.config/gun-mail/data.json';
    const t=await dk.fs.readFile(file,'utf8').catch(()=>null);try{data=t?JSON.parse(t):{}}catch{data={}}}
   else{try{data=JSON.parse(localStorage.getItem('gun.calmail')||'{}')}catch{data={}}}
   if(!data||typeof data!=='object')data={};return data})();
  return loading}
 async function persist(){
  if(file){const dir=file.slice(0,file.lastIndexOf('/'));await dk.fs.mkdir(dir,{recursive:true});
   await dk.fs.writeFile(file,JSON.stringify(data,null,1),'utf8')}
  else localStorage.setItem('gun.calmail',JSON.stringify(data))}
 const snap=c=>({docs:Object.entries(data[c]||{}).map(([id,v])=>({id,data:()=>v})),metadata:{fromCache:false}});
 const emit=c=>subs.filter(s=>s.c===c).forEach(s=>{try{s.cb(snap(c))}catch{}});
 return {
  where:()=>file||'this browser',
  collection:c=>({onSnapshot(cb,err){subs.push({c,cb});load().then(()=>cb(snap(c))).catch(e=>err&&err(e));return()=>{}}}),
  doc:p=>{const[c,id]=p.split('/');return{
   async set(v){await load();(data[c]=data[c]||{})[id]=v;await persist();emit(c)},
   async delete(){await load();if(data[c])delete data[c][id];await persist();emit(c)}}}
 }})();
