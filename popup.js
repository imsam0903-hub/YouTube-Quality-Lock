const C=globalThis.__YTQualityLockCore,$=id=>document.getElementById(id);
const bools=['enabled','enforce','preferPremium','respectManual','showBadge'],selects=['quality','quality30','quality60','shortsQuality','recovery'];
const states={waiting:'영상 준비 중',matched:'설정 화질 적용됨',applying:'화질 전환 요청 · 확인 중',ad:'광고 재생 중',off:'자동 적용 꺼짐',auto:'유튜브 자동 화질',unsupported:'화질 제어 확인 필요',manual:'수동 선택 유지 중',recovery:'재생 복구 설정 적용 중'};
for(const id of ['quality','quality30','quality60','shortsQuality']){
 const values=id==='quality'?[]:['inherit'];values.push('highest','auto','hd4320','hd2880','hd2160','hd1440','hd1080','hd720','large','medium','small','tiny');
 for(const value of values){const o=document.createElement('option');o.value=value;o.textContent=value==='inherit'?(id==='shortsQuality'?'FPS별 / 기본 설정 사용':'기본 설정 사용'):C.label(value);$(id).append(o);}
}
async function refresh(){try{
 const r=await chrome.runtime.sendMessage({type:'get-active-status'}),s=r?.status;
 $('state').textContent=r?.notYouTube?'유튜브 영상 탭에서 확인하세요':s?(states[s.state]||'상태 확인 중'):r?.ok?'플레이어 연결 대기 중':'탭 연결 확인 필요';
 $('target').textContent=s?.target?C.label(s.target):'—';$('current').textContent=s?.current?(s.currentLabel||C.label(s.current)):'—';
 $('premium').textContent=({confirmed:'Premium 확인됨',requested:'요청됨 · 확인 중',unavailable:'일반 화질로 적용',off:'우선 선택 꺼짐'})[s?.premium]||'—';
 $('frame').textContent=s?.width&&s?.height?`${s.width} × ${s.height}`:'—';$('fps').textContent=s?.fps?`${s.fps} fps`:'확인 중';$('profile').textContent=s?.profile||'—';
 $('detail').textContent=s?.reason||r?.reason||'화질 및 프레임 크기는 전환 후 늦게 갱신될 수 있습니다.';
}catch{$('state').textContent='연결을 다시 확인해 주세요';}}
async function init(){try{const {settings}=await chrome.storage.local.get('settings'),s=C.normalize(settings);for(const k of bools)$(k).checked=s[k];for(const k of selects)$(k).value=s[k];}catch{$('notice').textContent='설정을 불러오지 못했습니다. 팝업을 다시 열어 주세요.';}await refresh();}
$('save').addEventListener('click',async()=>{$('save').disabled=true;try{
 const s={};for(const k of bools)s[k]=$(k).checked;for(const k of selects)s[k]=$(k).value;
 await chrome.storage.local.set({settings:C.normalize(s)});const r=await chrome.runtime.sendMessage({type:'apply-all'});
 $('notice').textContent=r?.ok?(r.total?`저장 완료 · ${r.connected}/${r.total}개 유튜브 탭 연결`:'저장 완료 · 다음 영상부터 적용됩니다.'):'설정은 저장됨 · 유튜브 탭을 새로고침해 주세요.';await refresh();
}catch{$('notice').textContent='저장 또는 연결 실패 · 팝업을 다시 열어 확인해 주세요.';}finally{$('save').disabled=false;}});
$('refresh').addEventListener('click',refresh);init();setInterval(refresh,2000);
