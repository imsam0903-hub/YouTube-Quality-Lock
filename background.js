importScripts('core.js');
const C=globalThis.__YTQualityLockCore;
const matches=['https://www.youtube.com/*','https://m.youtube.com/*'];
const isYT=url=>/^https:\/\/(www\.|m\.)youtube\.com\//.test(url||'');
async function connect(tabId,message){
 try{return await chrome.tabs.sendMessage(tabId,message);}catch{
  await chrome.scripting.executeScript({target:{tabId},world:'MAIN',files:['core.js','engine.js']});
  await chrome.scripting.executeScript({target:{tabId},files:['bridge.js']});
  return await chrome.tabs.sendMessage(tabId,message);
 }
}
async function setBadge(tabId,s){
 const {settings}=await chrome.storage.local.get('settings');const config=C.normalize(settings);
 const text=config.showBadge?(config.enabled?C.badge(s):'OFF'):'';
 await chrome.action.setBadgeText({tabId,text});
 await chrome.action.setBadgeBackgroundColor({tabId,color:s?.state==='manual'?'#7c3aed':s?.state==='recovery'?'#b45309':'#2563eb'});
 const label=s?.current?C.label(s.current):'확인 중';
 const state=s?.state==='manual'?' · 수동 선택 유지':s?.state==='recovery'?' · 재생 복구 중':'';
 await chrome.action.setTitle({tabId,title:'유튜브 화질 고정 · '+label+state});
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message?.type==='quality-report'){
  if(sender.tab?.id!=null&&isYT(sender.url||sender.tab.url)&&(!sender.frameId||sender.frameId===0))setBadge(sender.tab.id,message.status).catch(()=>{});
  return;
 }
 if(message?.type==='apply-all'){
  (async()=>{const tabs=await chrome.tabs.query({url:matches});
   const results=await Promise.allSettled(tabs.map(t=>connect(t.id,{type:'quality-apply'})));
   reply({ok:true,total:tabs.length,connected:results.filter(r=>r.status==='fulfilled').length});
  })().catch(()=>reply({ok:false}));return true;
 }
 if(message?.type==='get-active-status'){
  (async()=>{const[tab]=await chrome.tabs.query({active:true,currentWindow:true});
   if(tab?.id==null||!isYT(tab.url)){reply({ok:true,notYouTube:true});return;}
   reply(await connect(tab.id,{type:'quality-status'}));
  })().catch(()=>reply({ok:false,reason:'탭 연결을 확인할 수 없습니다. 유튜브 페이지를 새로고침해 주세요.'}));return true;
 }
});
chrome.tabs.onUpdated.addListener((tabId,change)=>{
 if(change.status==='loading')Promise.all([chrome.action.setBadgeText({tabId,text:''}),chrome.action.setTitle({tabId,title:'유튜브 화질 고정'})]).catch(()=>{});
});
chrome.storage.onChanged.addListener((changes,area)=>{
 if(area!=='local'||!changes.settings)return;
 (async()=>{const ts=await chrome.tabs.query({url:matches});for(const t of ts){try{const r=await connect(t.id,{type:'quality-status'});await setBadge(t.id,r.status);}catch{}}})().catch(()=>{});
});
